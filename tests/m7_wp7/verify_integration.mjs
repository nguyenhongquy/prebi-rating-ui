import assert from 'node:assert/strict'
import { createServer as createHttpServer, request as httpRequest } from 'node:http'
import { createRequire } from 'node:module'
import { existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer, preview } from 'vite'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const backendRoot = process.env.PREBI_G1_BACKEND_PATH
const backendCommit = '52b9a55704a9f9219ab262f99f92012093c9d80f'
const backendPort = 8000
const sandboxProfile = '(version 1) (allow default) (deny network*) (allow network-bind (local ip "localhost:*")) (allow network-inbound (local ip "localhost:*")) (allow network-outbound (remote ip "localhost:*"))'
const readFixture = path => JSON.parse(readFileSync(path, 'utf8'))
const clone = value => structuredClone(value)
const journeyResults = Object.fromEntries(['B01', 'B02', 'B03', 'B04', 'B05'].map(id => [id, 'NOT RUN']))

if (!backendRoot) throw new Error('Set PREBI_G1_BACKEND_PATH to the approved clean backend worktree.')
const python = join(backendRoot, '.venv/bin/python')
const expectedHead = spawnSync('git', ['-C', backendRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' })
assert.equal(expectedHead.status, 0)
assert.equal(expectedHead.stdout.trim(), backendCommit)
const dirty = spawnSync('git', ['-C', backendRoot, 'status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' })
assert.equal(dirty.status, 0)
assert.equal(dirty.stdout, '', 'Backend working tree must remain clean for commit provenance.')
assert.equal(existsSync(join(projectRoot, 'dist/index.html')), true, 'Build the production frontend first.')

const requireFromUserGuide = createRequire(join(projectRoot, 'docs/user-guide/package.json'))
const playwrightPackage = requireFromUserGuide('playwright/package.json')
assert.equal(playwrightPackage.version, '1.65.1', 'WP7 uses isolated Playwright 1.65.1 tooling.')
const { chromium } = requireFromUserGuide('playwright')

const stateDirectory = mkdtempSync(join(projectRoot, 'node_modules/.prebi-wp7-state-'))
const stateFile = join(stateDirectory, 'synthetic-state.json')
const limiterFile = join(stateDirectory, 'rate-limit.state')
writeFileSync(stateFile, JSON.stringify({
  http_requests: [],
  model_invocations: 0,
  model_prompt_sha256: [],
}), 'utf8')

let backend
let proxy
let previewServer
let gateway
let browser
let page
const originalBackendTarget = process.env.PREBI_G1_BACKEND_URL
let backendOutput = ''

function listen(server) {
  return new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolveListen(server.address().port)
    })
  })
}

function closeHttp(server) {
  return new Promise((resolveClose, reject) => {
    if (!server?.listening) return resolveClose()
    server.close(error => error ? reject(error) : resolveClose())
  })
}

async function assertPortAvailable(port) {
  const server = createHttpServer()
  await new Promise((resolvePort, rejectPort) => {
    server.once('error', rejectPort)
    server.listen(port, '127.0.0.1', () => {
      server.off('error', rejectPort)
      server.close(error => error ? rejectPort(error) : resolvePort())
    })
  })
}

async function waitForBackend(child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Synthetic backend exited early: ${backendOutput}`)
    try {
      const response = await fetch(`http://127.0.0.1:${backendPort}/openapi.json`)
      if (response.ok) return
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
    }
    await delay(100)
  }
  throw new Error(`Synthetic backend did not become ready: ${backendOutput}`)
}

async function postBackend(payload) {
  const response = await fetch(`http://127.0.0.1:${backendPort}/api/v2/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await response.json()
  assert.equal(response.status, 200, JSON.stringify(body))
  assert.equal(body.schema_version, '1.1.0')
  assert.equal(body.document_id, payload.confirmed_analytics.document_id)
  assert.deepEqual(body.confirmed_analytics_reference, payload.confirmed_analytics_reference)
  assert.equal(body.provenance.condition, payload.condition)
  assert.equal(body.provenance.backend_commit, response.headers.get('X-PReBi-Backend-Commit'))
  assert.equal(body.provenance.backend_commit, backendCommit)
  return body
}

try {
  await assertPortAvailable(backendPort)

  const safeEnvironment = {
    HOME: stateDirectory,
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
    LANGSMITH_TRACING: 'false',
    LANGCHAIN_TRACING_V2: 'false',
    LANGCHAIN_TRACING: 'false',
    G1_ENABLE_TRACING: 'false',
  }

  backend = spawn('/usr/bin/sandbox-exec', [
    '-p', sandboxProfile,
    python,
    join(projectRoot, 'tests/m7_wp7/backend_launcher.py'),
    '--expected-commit', backendCommit,
    '--port', String(backendPort),
    '--state-file', stateFile,
    '--rate-limit-file', limiterFile,
  ], { cwd: backendRoot, env: safeEnvironment, stdio: ['ignore', 'pipe', 'pipe'] })
  backend.stdout.setEncoding('utf8').on('data', chunk => { backendOutput += chunk })
  backend.stderr.setEncoding('utf8').on('data', chunk => { backendOutput += chunk })
  await waitForBackend(backend)

  process.env.PREBI_G1_BACKEND_URL = `http://127.0.0.1:${backendPort}`
  proxy = await createViteServer({
    configFile: resolve(projectRoot, 'vite.config.ts'),
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  await proxy.listen()
  const proxyAddress = proxy.httpServer.address()
  assert.ok(proxyAddress && typeof proxyAddress !== 'string')
  const proxyPort = proxyAddress.port
  const expectedTarget = `http://127.0.0.1:${backendPort}`
  for (const route of ['/api/g1.1', '/api/g1', '/api/v2/feedback', '/api']) {
    assert.equal(proxy.config.server.proxy[route].target, expectedTarget)
  }
  assert.equal(proxy.config.server.proxy['/api/v2/feedback'].rewrite, undefined)
  assert.equal(proxy.config.server.proxy['/api'].rewrite('/api/v1/synthetic'), '/v1/synthetic')

  previewServer = await preview({
    configFile: resolve(projectRoot, 'vite.config.ts'),
    logLevel: 'silent',
    preview: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  const previewAddress = previewServer.httpServer.address()
  assert.ok(previewAddress && typeof previewAddress !== 'string')

  gateway = createHttpServer((incoming, outgoing) => {
    const upstreamPort = incoming.url.startsWith('/api')
      ? proxyPort
      : previewAddress.port
    const upstream = httpRequest({
      host: '127.0.0.1',
      port: upstreamPort,
      path: incoming.url,
      method: incoming.method,
      headers: { ...incoming.headers, host: `127.0.0.1:${upstreamPort}` },
    }, response => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers)
      response.pipe(outgoing)
    })
    upstream.on('error', () => {
      if (!outgoing.headersSent) outgoing.writeHead(502)
      outgoing.end()
    })
    incoming.pipe(upstream)
  })
  const gatewayPort = await listen(gateway)
  const origin = `http://127.0.0.1:${gatewayPort}`
  const fixtureRoot = join(projectRoot, 'schemas/g1.1/fixtures/feedback-generation/1.1.0')
  const request = readFixture(join(fixtureRoot, 'g1-request.json'))

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ serviceWorkers: 'block' })
  let blockedHttp = 0
  let blockedWebSockets = 0
  const pageErrors = []
  const browserFeedbackRequests = []
  const browserFeedbackResponses = []
  await context.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== origin) {
      blockedHttp++
      await route.abort()
      return
    }
    await route.continue()
  })
  context.routeWebSocket('**/*', socket => {
    blockedWebSockets++
    socket.close()
  })
  page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('request', browserRequest => {
    if (new URL(browserRequest.url()).pathname === '/api/v2/feedback') {
      browserFeedbackRequests.push(browserRequest.postDataJSON())
    }
  })
  page.on('response', response => {
    if (new URL(response.url()).pathname === '/api/v2/feedback'
        && response.request().method() === 'POST' && response.status() === 200) {
      browserFeedbackResponses.push(response.json())
    }
  })
  await page.goto(origin, { waitUntil: 'networkidle' })
  const proxyResult = await page.evaluate(async payload => {
    const response = await fetch('/api/v2/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      redirect: 'error',
    })
    return {
      status: response.status,
      body: await response.json(),
      commit: response.headers.get('X-PReBi-Backend-Commit'),
    }
  }, request)
  assert.equal(proxyResult.status, 200)
  assert.equal(proxyResult.body.provenance.condition, 'G1')
  assert.equal(proxyResult.body.provenance.backend_commit, backendCommit)
  assert.equal(proxyResult.commit, backendCommit)

  const historicalResponse = await fetch(`http://127.0.0.1:${backendPort}/api/g1/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      document_id: 'synthetic-historical-disabled',
      segments: [{ segment_id: 's1', text: 'SYNTHETIC WP7 historical.', order: 0 }],
    }),
  })
  assert.equal(historicalResponse.status, 503)

  const variant = clone(request.confirmed_analytics)
  variant.segments[0].process_labels[0].label = 'SW'
  assert.equal(variant.original_text, request.confirmed_analytics.original_text)
  assert.equal(variant.document_text, request.confirmed_analytics.document_text)
  assert.deepEqual(
    variant.segments.map(({ segment_id, text, char_offset_start, char_offset_end, order }) =>
      ({ segment_id, text, char_offset_start, char_offset_end, order })),
    request.confirmed_analytics.segments.map(({ segment_id, text, char_offset_start, char_offset_end, order }) =>
      ({ segment_id, text, char_offset_start, char_offset_end, order })),
  )

  const artifacts = []
  for (const condition of ['G1', 'G1.1']) {
    for (const analytics of [request.confirmed_analytics, variant]) {
      artifacts.push(await postBackend({
        condition,
        confirmed_analytics: analytics,
        confirmed_analytics_reference: request.confirmed_analytics_reference,
      }))
    }
  }
  assert.equal(artifacts.filter(artifact => artifact.provenance.condition === 'G1').length, 2)
  const methodState = readFixture(stateFile)
  assert.equal(methodState.model_invocations, 5)
  assert.equal(methodState.model_prompt_sha256[1], methodState.model_prompt_sha256[2])
  assert.notEqual(methodState.model_prompt_sha256[3], methodState.model_prompt_sha256[4])

  journeyResults.B01 = 'RUNNING'
  await page.goto(`${origin}/?workflow=g1.1`, { waitUntil: 'networkidle' })
  await page.getByLabel('Arbeitsbereichscode').fill('synthetic-wp7')
  await page.getByRole('button', { name: 'Arbeitsbereich initialisieren' }).click()
  await page.getByText('Arbeitsbereich verwalten').click()
  const syntheticText = 'SYNTHETIC WP7 A prepared reflection.'
  const bundle = {
    kind: 'prebi_reflection_bundle',
    schema_version: '1.0.0',
    bundle_id: '550e8400-e29b-41d4-a716-446655440000',
    created_at: '2026-12-01T10:00:00.000Z',
    reflections: [{
      reflection_id: '550e8400-e29b-41d4-a716-446655440001',
      reflection_label: 'R001',
      prepared_text: syntheticText,
    }],
  }
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'synthetic-wp7-bundle.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(bundle)),
  })
  const analyticsButton = page.getByRole('button', { name: 'Analyse für diese Reflexion starten' })
  await analyticsButton.waitFor()
  await page.locator('.g11-generation input[type=checkbox]').check()
  await analyticsButton.click()
  await page.getByRole('button', { name: '2. Bewertung und Abschluss' }).waitFor({ timeout: 45_000 })
  await page.getByRole('button', { name: '2. Bewertung und Abschluss' }).click()
  await page.getByRole('button', { name: 'Analytik bestätigen', exact: true }).click()
  await page.getByRole('button', { name: 'Bestätigen und Abschluss speichern' }).click()
  await page.getByRole('heading', { name: 'Analytikprüfung bestätigt' }).waitFor()
  const [confirmedDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
  ])
  const confirmedChunks = []
  for await (const chunk of await confirmedDownload.createReadStream()) confirmedChunks.push(chunk)
  const confirmedExport = Buffer.concat(confirmedChunks).toString('utf8')
  await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
  const generatePair = page.getByRole('button', { name: 'Beide Rückmeldungen generieren' })
  await generatePair.waitFor()
  const [workflowResponse] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/v2/feedback') && response.request().method() === 'POST'),
    generatePair.click(),
  ])
  assert.equal(workflowResponse.status(), 200)
  const workflowArtifact = await workflowResponse.json()
  assert.equal(workflowArtifact.provenance.backend_commit, backendCommit)
  assert.equal(workflowResponse.headers()['x-prebi-backend-commit'], backendCommit)
  await page.getByText('Bereit zum Rückmeldungsvergleich.', { exact: false }).first().waitFor({ timeout: 60_000 })

  async function persistedSessions(targetPage = page) {
    return targetPage.evaluate(async () => new Promise((resolvePromise, reject) => {
      const request = indexedDB.open('prebi-local-sessions', 1)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const transaction = request.result.transaction('sessions', 'readonly')
        const result = transaction.objectStore('sessions').getAll()
        result.onerror = () => reject(result.error)
        result.onsuccess = () => {
          request.result.close()
          resolvePromise(result.result
            .filter(entry => entry.key.startsWith('g1.1::session::'))
            .map(entry => entry.value))
        }
      }
    }))
  }
  const [persisted] = await persistedSessions()
  assert.equal(persisted.prepared_text, syntheticText)
  assert.equal(persisted.stage, 'feedback_review')
  assert.ok(persisted.analytics.locked_at)
  assert.equal(persisted.analytics.original.document_text, syntheticText)
  assert.equal(persisted.analytics.reviewed.document_text, syntheticText)
  assert.equal(persisted.feedback.format, 'paired_document_generation')
  assert.deepEqual(browserFeedbackRequests.slice(-2).map(item => item.condition), ['G1', 'G1.1'])
  for (const feedbackRequest of browserFeedbackRequests.slice(-2)) {
    assert.deepEqual(feedbackRequest.confirmed_analytics, persisted.analytics.reviewed)
    assert.deepEqual(feedbackRequest.confirmed_analytics_reference, {
      type: 'analytics', revision: 0, state: 'confirmed', confirmed_at: persisted.analytics.confirmed_at,
    })
  }
  const g1Original = persisted.feedback.conditions.G1.original
  const g11Original = persisted.feedback.conditions['G1.1'].original
  const workflowResponses = (await Promise.all(browserFeedbackResponses)).slice(-2)
  assert.ok(g1Original && g11Original)
  assert.notEqual(g1Original.provenance.run_id, g11Original.provenance.run_id)
  assert.equal(g1Original.provenance.backend_commit, backendCommit)
  assert.equal(g1Original.provenance.generation_timestamp, workflowArtifact.provenance.generation_timestamp)
  assert.equal(g1Original.provenance.generation_timestamp, workflowResponses[0].provenance.generation_timestamp)
  assert.equal(g11Original.provenance.generation_timestamp, workflowResponses[1].provenance.generation_timestamp)
  assert.equal(g11Original.provenance.backend_commit, backendCommit)
  assert.equal(persisted.feedback.conditions.G1.attempt_ids.length, 1)
  assert.equal(persisted.feedback.conditions['G1.1'].attempt_ids.length, 1)
  assert.equal('draft' in persisted.feedback, false)
  assert.equal('revisions' in persisted.feedback, false)
  await page.reload({ waitUntil: 'networkidle' })
  const [restored] = await persistedSessions()
  assert.deepEqual(restored.feedback.conditions.G1.original, g1Original)
  assert.deepEqual(restored.feedback.conditions['G1.1'].original, g11Original)
  assert.equal(browserFeedbackRequests.length, 3)

  await page.getByText('Arbeitsbereich verwalten').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
  ])
  const downloadStream = await download.createReadStream()
  const chunks = []
  for await (const chunk of downloadStream) chunks.push(chunk)
  const exportedText = Buffer.concat(chunks).toString('utf8')
  const exported = JSON.parse(exportedText)
  const exportedSession = exported.sessions.find(item => item.session_id === persisted.session_id)
  assert.deepEqual(exportedSession.feedback.conditions.G1.original, g1Original)
  assert.deepEqual(exportedSession.feedback.conditions['G1.1'].original, g11Original)

  const restoreContext = await browser.newContext({ serviceWorkers: 'block' })
  await restoreContext.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== origin) {
      blockedHttp++
      await route.abort()
    } else await route.continue()
  })
  restoreContext.routeWebSocket('**/*', socket => {
    blockedWebSockets++
    socket.close()
  })
  const restorePage = await restoreContext.newPage()
  restorePage.on('pageerror', error => pageErrors.push(error.message))
  restorePage.on('dialog', dialog => dialog.accept())
  restorePage.on('request', browserRequest => {
    if (new URL(browserRequest.url()).pathname === '/api/v2/feedback') {
      browserFeedbackRequests.push(browserRequest.postDataJSON())
    }
  })
  await restorePage.goto(`${origin}/?workflow=g1.1`, { waitUntil: 'networkidle' })
  await restorePage.getByLabel('Arbeitsbereichscode').fill('synthetic-wp7-restore')
  await restorePage.getByRole('button', { name: 'Arbeitsbereich initialisieren' }).click()
  await restorePage.getByText('Arbeitsbereich verwalten').click()
  await restorePage.locator('input[type=file]').nth(1).setInputFiles({
    name: 'synthetic-workspace-export.json', mimeType: 'application/json', buffer: Buffer.from(exportedText),
  })
  await restorePage.getByText('Arbeitsbereich wiederhergestellt.', { exact: true }).waitFor()
  const [imported] = await persistedSessions(restorePage)
  assert.deepEqual(imported.feedback.conditions.G1.original, g1Original)
  assert.deepEqual(imported.feedback.conditions['G1.1'].original, g11Original)
  assert.equal(browserFeedbackRequests.length, 3)
  assert.equal(restoreContext.serviceWorkers().length, 0)
  await restoreContext.close()

  const state = readFixture(stateFile)
  const proxyObservation = state.http_requests.filter(item => item.path === '/api/v2/feedback')
  assert.equal(proxyObservation.length, 7)
  assert.deepEqual(proxyObservation[0], { path: '/api/v2/feedback', status: 200 })
  assert.equal(state.model_invocations, 7)
  assert.equal(state.analytics_model_invocations, 1)
  assert.equal(state.model_prompt_sha256.length, 7)
  assert.equal(state.model_prompt_sha256[1], state.model_prompt_sha256[2])
  assert.notEqual(state.model_prompt_sha256[3], state.model_prompt_sha256[4])
  assert.equal(blockedHttp, 0)
  assert.equal(blockedWebSockets, 0)
  assert.equal(pageErrors.length, 0)
  assert.equal(context.serviceWorkers().length, 0)
  journeyResults.B01 = 'PASS'

  const { runRemainingJourneys } = await import('./browser_journeys.mjs')
  await runRemainingJourneys({
    browser, origin, confirmedExport, completedExport: exportedText, stateFile, journeyResults,
  })
  assert.deepEqual(journeyResults, Object.fromEntries(Object.keys(journeyResults).map(id => [id, 'PASS'])),
    'Every mandatory browser journey must pass.')
  for (const [id, result] of Object.entries(journeyResults)) {
    process.stdout.write(`${id}: ${result}\n`)
  }
  const finalState = readFixture(stateFile)

  process.stdout.write(`${JSON.stringify({
    frontendBuild: 'dist',
    playwright: playwrightPackage.version,
    browser: browser.version(),
    proxyEndpoint: '/api/v2/feedback',
    backendPath: proxyObservation[0].path,
    proxiedStatus: proxyObservation[0].status,
    directBackendRequests: artifacts.length,
    actualBackendCommit: artifacts[0].provenance.backend_commit,
    model: 'scripted synthetic fixture',
    b01AndMethodModelInvocations: state.model_invocations,
    totalFeedbackModelInvocations: finalState.model_invocations,
    totalFeedbackHttpResponses: finalState.http_requests.filter(item => item.path === '/api/v2/feedback').length,
    analyticsModelInvocations: state.analytics_model_invocations,
    browserWorkflowFeedbackDispatches: browserFeedbackRequests.length - 1,
    browserWorkflowPersistedOriginals: 2,
    browserWorkflowReloadRestored: true,
    browserWorkspaceExportRestore: true,
    g1PromptInvariant: state.model_prompt_sha256[1] === state.model_prompt_sha256[2],
    g11PromptChangesForAnalyticsVariant: state.model_prompt_sha256[3] !== state.model_prompt_sha256[4],
    blockedExternalHttp: blockedHttp,
    blockedWebSockets,
    pageErrors: pageErrors.length,
    result: 'PASS: B01-B05',
  })}\n`)
} catch (error) {
  for (const id of Object.keys(journeyResults)) {
    if (journeyResults[id] === 'RUNNING') journeyResults[id] = 'FAILED'
  }
  for (const [id, result] of Object.entries(journeyResults)) {
    process.stderr.write(`${id}: ${result}\n`)
  }
  process.stderr.write(`${error.stack ?? error}\n`)
  process.stderr.write(`Synthetic backend state: ${readFileSync(stateFile, 'utf8')}\n${backendOutput}\n`)
  throw error
} finally {
  let forcedBackendShutdown = false
  if (browser) await browser.close()
  if (gateway) await closeHttp(gateway)
  if (proxy) await proxy.close()
  if (previewServer) await closeHttp(previewServer.httpServer)
  if (backend && backend.exitCode === null && backend.signalCode === null) {
    const exited = new Promise(resolveExit => backend.once('exit', resolveExit))
    backend.kill('SIGTERM')
    const stopped = await Promise.race([
      exited,
      delay(15_000).then(() => false),
    ])
    if (stopped === false) {
      forcedBackendShutdown = true
      backend.kill('SIGKILL')
      await exited
      process.stderr.write('Synthetic backend required forced termination during cleanup.\n')
    }
  }
  if (originalBackendTarget === undefined) delete process.env.PREBI_G1_BACKEND_URL
  else process.env.PREBI_G1_BACKEND_URL = originalBackendTarget
  rmSync(stateDirectory, { recursive: true, force: true })
  if (forcedBackendShutdown) throw new Error('Synthetic backend required forced termination.')
}
