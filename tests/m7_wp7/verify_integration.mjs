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
const readFixture = path => JSON.parse(readFileSync(path, 'utf8'))
const clone = value => structuredClone(value)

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

  const safeEnvironment = { ...process.env }
  for (const name of [
    'GOOGLE_API_KEY',
    'GEMINI_API_KEY',
    'LANGSMITH_API_KEY',
    'LANGCHAIN_API_KEY',
    'PREBI_G1_BACKEND_URL',
  ]) delete safeEnvironment[name]
  safeEnvironment.LANGSMITH_TRACING = 'false'
  safeEnvironment.LANGCHAIN_TRACING_V2 = 'false'

  backend = spawn(python, [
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
  assert.equal(
    proxy.config.server.proxy['/api'].rewrite('/api/v2/feedback'),
    '/v2/feedback',
    'The effective generic proxy rewrite must be recorded as the observed route.',
  )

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
  const page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))
  await page.goto(origin, { waitUntil: 'networkidle' })
  const proxyResult = await page.evaluate(async payload => {
    const response = await fetch('/api/v2/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
      redirect: 'error',
    })
    return { status: response.status, body: await response.json() }
  }, request)
  assert.equal(proxyResult.status, 404)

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

  const state = readFixture(stateFile)
  const proxyObservation = state.http_requests.find(item => item.path === '/v2/feedback')
  assert.deepEqual(proxyObservation, { path: '/v2/feedback', status: 404 })
  assert.equal(state.model_invocations, 4)
  assert.equal(state.model_prompt_sha256.length, 4)
  assert.equal(state.model_prompt_sha256[0], state.model_prompt_sha256[1])
  assert.notEqual(state.model_prompt_sha256[2], state.model_prompt_sha256[3])
  assert.equal(blockedHttp, 0)
  assert.equal(blockedWebSockets, 0)
  assert.equal(pageErrors.length, 0)
  assert.equal(context.serviceWorkers().length, 0)

  process.stdout.write(`${JSON.stringify({
    frontendBuild: 'dist',
    playwright: playwrightPackage.version,
    browser: browser.version(),
    proxyEndpoint: '/api/v2/feedback',
    rewrittenBackendPath: proxyObservation.path,
    proxiedStatus: proxyObservation.status,
    directBackendRequests: artifacts.length,
    actualBackendCommit: artifacts[0].provenance.backend_commit,
    model: 'scripted synthetic fixture',
    modelInvocations: state.model_invocations,
    g1PromptInvariant: state.model_prompt_sha256[0] === state.model_prompt_sha256[1],
    g11PromptChangesForAnalyticsVariant: state.model_prompt_sha256[2] !== state.model_prompt_sha256[3],
    blockedExternalHttp: blockedHttp,
    blockedWebSockets,
    pageErrors: pageErrors.length,
    result: 'BLOCKED: frontend proxy strips the API prefix required by FastAPI',
  })}\n`)
} finally {
  if (browser) await browser.close()
  if (gateway) await closeHttp(gateway)
  if (proxy) await proxy.close()
  if (previewServer) await closeHttp(previewServer.httpServer)
  if (backend && backend.exitCode === null) {
    backend.kill('SIGTERM')
    await Promise.race([
      new Promise(resolveExit => backend.once('exit', resolveExit)),
      delay(5_000).then(() => { throw new Error('Backend launcher did not stop cleanly.') }),
    ])
  }
  if (originalBackendTarget === undefined) delete process.env.PREBI_G1_BACKEND_URL
  else process.env.PREBI_G1_BACKEND_URL = originalBackendTarget
  rmSync(stateDirectory, { recursive: true, force: true })
}
