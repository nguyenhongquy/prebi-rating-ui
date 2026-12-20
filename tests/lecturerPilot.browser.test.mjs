import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { clickReviews, enterReviewWorkbench, readDurableSession, readWorkspaceState } from './wp7/browserHelpers.mjs'
import { syntheticMultiPagePdf, syntheticPdf } from './pdfFixtures.mjs'

const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const require = createRequire(import.meta.url)
const JSZip = require('jszip')
const { defaultFeedbackLetterConfiguration } = require(join(dirname(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE), 'feedbackLetterConfiguration.js'))
const { resolveApprovedStudentContent } = require(process.env.PREBI_FEEDBACK_FINALIZATION_MODULE)
const { createStudentLetterPresentation } = require(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE)
const { deriveStudentPdfFilenames } = require(process.env.PREBI_STUDENT_PDF_BATCH_SNAPSHOT_MODULE)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const buildRoot = resolve(fileURLToPath(new URL('../dist-lecturer-pilot/', import.meta.url)))
const backendProbe = fileURLToPath(new URL('./backend_contract_probe.py', import.meta.url))
const backendCommit = 'e6d6fc3070fdd2abe67f32fbba36bd77dffa71c0'
const contentTypes = new Map([
  ['.css', 'text/css'],
  ['.html', 'text/html'],
  ['.js', 'text/javascript'],
  ['.mjs', 'text/javascript'],
  ['.png', 'image/png'],
  ['.ttf', 'font/ttf'],
])

let server
let browser
let origin
const apiRequests = []
const loadedResources = []
const browserErrors = []
const blockedRequests = []

function probeBackend(method, pathname, body, fixture) {
  const result = spawnSync(process.env.PREBI_PYTHON ?? 'python3', [backendProbe], {
    cwd: resolve(fileURLToPath(new URL('../', import.meta.url))),
    env: { ...process.env, PREBI_BACKEND_ROOT: process.env.PREBI_BACKEND_ROOT, PREBI_STATIC_DIR: buildRoot },
    input: JSON.stringify({ method, path: pathname, ...(body === undefined ? {} : { body }), ...(fixture ? { fixture } : {}) }),
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0, `Pinned backend probe failed: ${result.stderr}`)
  return JSON.parse(result.stdout)
}

function responseBody(response) {
  try { return JSON.parse(response.body) }
  catch { return undefined }
}

async function downloadBytes(download) {
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

function workspaceSessions(state) {
  return Object.values(state).filter(value => value && typeof value === 'object'
    && typeof value.session_id === 'string' && typeof value.reflection_id === 'string')
    .map(value => domain.parseResearchSession(value))
}

async function waitForSession(page, sessionId, predicate, description) {
  const deadline = Date.now() + 30000
  let latest
  while (Date.now() < deadline) {
    latest = await readDurableSession(page, sessionId)
    const reached = predicate === 'analytics_review'
      ? latest?.stage === 'analytics_review' && latest.analytics_request?.state === 'succeeded'
      : predicate === 'analytics_confirmed'
        ? latest?.stage === 'analytics_confirmed'
        : predicate === 'feedback_review'
          ? latest?.stage === 'feedback_review'
          : predicate === 'approved' || predicate === 'feedback_rejected'
            ? latest?.stage === predicate
            : false
    if (reached) return latest
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.fail(`${description}; latest state: ${JSON.stringify(latest)}`)
}

async function waitForPreparationDraft(page, predicate, description) {
  const deadline = Date.now() + 30000
  let latest
  while (Date.now() < deadline) {
    latest = (await readWorkspaceState(page))['g1.1-preparation::draft']
    if (predicate(latest)) return latest
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  assert.fail(`${description}; latest draft: ${JSON.stringify(latest)}`)
}

async function waitForFeedbackReviewInputs(page) {
  await page.waitForFunction(() => {
    const input = document.querySelector('.feedback-review-workbench input[name="outcome-assessment"]')
    return Boolean(input && !input.disabled)
  }, null, { timeout: 15000 })
}

before(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname.startsWith('/api/')) {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      const rawBody = Buffer.concat(chunks).toString('utf8')
      const body = rawBody ? JSON.parse(rawBody) : undefined
      const result = probeBackend(request.method ?? 'GET', url.pathname, body)
      apiRequests.push({
        method: request.method,
        path: url.pathname,
        body,
        status: result.status,
        headers: result.headers,
        response: responseBody(result),
      })
      response.writeHead(result.status, {
        'Content-Type': result.headers['content-type'] ?? 'application/json',
        ...(result.headers['backend-commit'] ? { 'X-PReBi-Backend-Commit': result.headers['backend-commit'] } : {}),
        ...(result.headers.allow ? { Allow: result.headers.allow } : {}),
      }).end(result.body)
      return
    }

    const pathname = url.pathname === '/' ? '/lecturer.html' : decodeURIComponent(url.pathname)
    const file = resolve(buildRoot, `.${pathname}`)
    if (file !== buildRoot && !file.startsWith(`${buildRoot}${sep}`)) {
      response.writeHead(404).end()
      return
    }
    try {
      const body = await readFile(file)
      const extension = file.slice(file.lastIndexOf('.'))
      response.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': contentTypes.get(extension) ?? 'application/octet-stream',
      }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  origin = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
  await new Promise(resolveClose => server?.close(resolveClose))
})

test('built lecturer app starts in preparation, fails closed on excluded routes, and navigates its workflow', async () => {
  const page = await browser.newPage()
  page.on('request', request => loadedResources.push(new URL(request.url()).pathname))
  try {
    await page.goto(`${origin}/lecturer.html`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Experten', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'Expertenevaluation', exact: true }).count(), 0)

    await page.goto(`${origin}/lecturer.html?workflow=pairwise`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=preparation')

    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.getByRole('heading', { name: 'Reflexionsanalyse' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=analysis')
    await page.getByLabel('Arbeitsbereichscode').fill('wp1-synthetic')
    await page.getByRole('button', { name: 'Arbeitsbereich initialisieren' }).click()
    await page.getByRole('region', { name: 'Forschungsvoraussetzungen' }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Experten', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'Expertenevaluation', exact: true }).count(), 0)

    await page.getByRole('link', { name: 'Feedback', exact: true }).click()
    await page.getByRole('heading', { name: 'Rückmeldungen', exact: true }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=feedback')
    assert.equal(await page.getByRole('link', { name: 'Feedback', exact: true }).getAttribute('aria-current'), 'page')

    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByRole('heading', { name: 'Export', exact: true }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=export')

    await page.goto(`${origin}/lecturer.html?workflow=review`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=preparation')

    assert.deepEqual(apiRequests, [], 'navigation must not call generation endpoints')
    assert.equal(loadedResources.some(path => /PairwiseEvaluationWorkbench|RatingWorkbench|ReviewWorkbench|G1Workbench|LecturerWorkbench/.test(path)), false)
  } finally {
    await page.close()
  }
})

test('one synthetic lecturer transaction covers preparation, analytics, feedback review, restore and student export', async () => {
  assert.ok(process.env.PREBI_BACKEND_ROOT, 'PREBI_BACKEND_ROOT must point to the detached pinned backend worktree')
  assert.equal(probeBackend('GET', '/api/does-not-exist').status, 404)
  assert.equal(responseBody(probeBackend('GET', '/api/does-not-exist')).code, 'not_found')
  const legacyResponse = probeBackend('POST', '/api/g1.1/feedback', undefined, 'valid_feedback_request')
  assert.equal(legacyResponse.status, 200)
  assert.equal(legacyResponse.headers['backend-commit'], backendCommit)
  assert.equal(responseBody(legacyResponse).schema_version, '1.0.0')
  const invalidResponse = probeBackend('POST', '/api/v2/feedback', {})
  assert.equal(invalidResponse.status, 422)
  assert.equal(responseBody(invalidResponse).code, 'invalid_request')

  apiRequests.length = 0
  loadedResources.length = 0
  browserErrors.length = 0
  blockedRequests.length = 0
  const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', error => browserErrors.push(error.message))
  const dialogs = []
  page.on('dialog', async dialog => {
    dialogs.push(dialog.message())
    await dialog.accept()
  })
  page.on('request', request => loadedResources.push(new URL(request.url()).pathname))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      blockedRequests.push(url.href)
      return route.abort()
    }
    return route.continue()
  })

  const originalFilename = 'synthetic-original.pdf'
  const preparedText = 'Learner 017 describes a synthetic classroom reflection with one concrete observation.'
  const secondPreparedText = 'Learner 018 describes a second synthetic reflection used to verify rejection.'
  const syntheticPdfBytes = syntheticMultiPagePdf([
    'BT /F1 12 Tf 40 730 Td (Cover page excluded from the research text.) Tj ET',
    'BT /F1 12 Tf 40 730 Td (Student Example describes a synthetic classroom reflection with one concrete observation.) Tj ET',
    'BT /F1 12 Tf 40 730 Td (Administrative notes excluded from the research text.) Tj ET',
  ])
  let exportedWorkspaceBytes
  let identity
  try {
    await page.goto(`${origin}/lecturer.html`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=preparation')
    assert.equal(await page.getByRole('link', { name: 'Experten', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'Expertenevaluation', exact: true }).count(), 0)

    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'PDFs auswählen' }).click(),
    ])
    await chooser.setFiles({
      name: originalFilename,
      mimeType: 'application/pdf',
      buffer: syntheticPdfBytes,
    })
    await page.getByRole('heading', { name: '2. R001 prüfen' }).waitFor()
    const preparationDraft = await waitForPreparationDraft(
      page,
      draft => draft?.documents?.[0]?.page_count === 3 && draft.documents[0].extracted_pages?.length === 3,
      'the first PDF should have been extracted locally',
    )
    const preparedReflectionId = preparationDraft.documents[0].reflection_id
    assert.equal(preparationDraft.documents[0].original_filename, originalFilename)
    assert.equal(preparationDraft.documents[0].page_count, 3)

    await page.getByLabel('Welche Seiten sollen für diese Reflexion verwendet werden?').selectOption('range')
    await page.getByLabel('Von Seite').fill('2')
    await page.getByLabel('Bis Seite').fill('2')
    await page.getByRole('button', { name: 'Seiten erneut extrahieren' }).click()
    const preparedTextField = page.getByLabel('Extrahierter und vorbereiteter Reflexionstext')
    await page.waitForFunction(() => {
      const field = document.querySelector('.prepared-text-label textarea')
      return field?.value.includes('Student Example')
        && !field.value.includes('Cover page excluded')
        && !field.value.includes('Administrative notes excluded')
    })
    assert.equal((await preparedTextField.inputValue()).trim(), 'Student Example describes a synthetic classroom reflection with one concrete observation.')
    await preparedTextField.fill(preparedText)
    assert.equal(await page.getByRole('button', { name: 'Textprüfung und Pseudonymisierung bestätigen' }).isDisabled(), false)
    await page.getByRole('button', { name: 'Textprüfung und Pseudonymisierung bestätigen' }).click()
    await page.getByText('Für die aktuellen Seiten bestätigt').waitFor()
    assert.equal(apiRequests.length, 0, 'PDF parsing and pseudonymization must remain local')

    const secondPdf = syntheticPdf('BT /F1 12 Tf 40 730 Td (Student Other describes a second synthetic reflection used to verify rejection.) Tj ET')
    const [secondChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'PDFs auswählen' }).click(),
    ])
    await secondChooser.setFiles({
      name: 'synthetic-second.pdf',
      mimeType: 'application/pdf',
      buffer: secondPdf,
    })
    await page.waitForFunction(() => document.querySelectorAll('.preparation-document-list .document-select').length === 2)
    await page.locator('.preparation-document-list .document-select').nth(1).click()
    await page.getByRole('heading', { name: '2. R002 prüfen' }).waitFor()
    const secondTextField = page.getByLabel('Extrahierter und vorbereiteter Reflexionstext')
    await page.waitForFunction(() => document.querySelector('.prepared-text-label textarea')?.value.includes('Student Other'))
    assert.equal((await secondTextField.inputValue()).trim(), 'Student Other describes a second synthetic reflection used to verify rejection.')
    await secondTextField.fill(secondPreparedText)
    await page.getByRole('button', { name: 'Textprüfung und Pseudonymisierung bestätigen' }).click()
    await page.getByText('Für die aktuellen Seiten bestätigt').waitFor()

    await page.getByRole('button', { name: 'Vorbereitung abschließen' }).click()
    const mappingAcknowledgement = page.getByRole('button', { name: 'Sichere Aufbewahrung bestätigen' })
    assert.equal(await mappingAcknowledgement.isDisabled(), true, 'mapping storage cannot be acknowledged before download')
    const mappingDownloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Zuordnungsdatei herunterladen' }).click()
    const mappingDownload = await mappingDownloadPromise
    const mappingCsv = (await downloadBytes(mappingDownload)).toString('utf8')
    assert.match(mappingCsv, /synthetic-original\.pdf/)
    assert.equal(await mappingAcknowledgement.isDisabled(), false)
    await mappingAcknowledgement.click()
    await page.getByText('Sichere Aufbewahrung der Zuordnungsdatei bestätigt.').waitFor()
    await page.getByLabel('Ihr Pseudonym als Lehrperson').fill('LP-SYNTHETIC-017')
    await page.getByRole('button', { name: 'Übertragen und zur Analyse' }).click()
    await page.getByRole('heading', { name: 'Reflexionsanalyse' }).waitFor()
    assert.equal(new URL(page.url()).searchParams.get('workflow'), 'g1.1')
    assert.equal(new URL(page.url()).searchParams.get('view'), 'analysis')
    let workspaceState = await readWorkspaceState(page)
    let sessions = workspaceSessions(workspaceState)
    assert.equal(sessions.length, 2)
    const firstSession = sessions.find(session => session.reflection_label === 'R001')
    const secondSession = sessions.find(session => session.reflection_label === 'R002')
    assert.ok(firstSession && secondSession)
    assert.equal(firstSession.reflection_id, preparedReflectionId)
    assert.equal(firstSession.prepared_text, preparedText)
    assert.equal(secondSession.prepared_text, secondPreparedText)
    assert.equal(firstSession.lecturer_id, 'LP-SYNTHETIC-017')
    assert.equal(secondSession.lecturer_id, firstSession.lecturer_id)
    identity = {
      sessionId: firstSession.session_id,
      reflectionId: firstSession.reflection_id,
      bundleId: firstSession.bundle_id,
      lecturerId: firstSession.lecturer_id,
    }
    const secondIdentity = {
      sessionId: secondSession.session_id,
      reflectionId: secondSession.reflection_id,
      bundleId: secondSession.bundle_id,
      lecturerId: secondSession.lecturer_id,
    }
    const preparedTextById = new Map(sessions.map(session => [session.reflection_id, session.prepared_text]))
    assert.equal(secondIdentity.bundleId, identity.bundleId)
    assert.notEqual(secondIdentity.sessionId, identity.sessionId)
    assert.notEqual(secondIdentity.reflectionId, identity.reflectionId)
    assert.deepEqual(workspaceState['g1.1-preparation::draft']?.documents, [], 'successful handoff removes documents from the active preparation draft')

    const researchConsent = page.locator('.g11-research-consent input[type=checkbox]')
    const startAnalytics = page.getByRole('button', { name: 'Analyse für diese Reflexion starten' })
    assert.equal(await researchConsent.isChecked(), false)
    assert.equal(await startAnalytics.isDisabled(), true)
    await researchConsent.check()
    assert.equal(await startAnalytics.isDisabled(), true, 'external-processing consent is independently required')
    const externalConsent = page.locator('.g11-generation label.g11-consent input[type=checkbox]')
    await externalConsent.check()
    assert.equal(await externalConsent.isChecked(), true)
    await page.getByText('Analyse kann gestartet werden.', { exact: false }).waitFor()
    assert.equal(await startAnalytics.isDisabled(), false, JSON.stringify({
      research: await researchConsent.isChecked(),
      external: await externalConsent.isChecked(),
      section: await page.locator('.g11-generation').innerText(),
    }))

    async function generateAndConfirmAnalytics(sessionId) {
      const before = apiRequests.length
      await page.getByRole('button', { name: 'Analyse für diese Reflexion starten' }).click()
      await waitForSession(page, sessionId, 'analytics_review', 'analytics generation must be durably reviewed')
      assert.equal(apiRequests.length, before + 1, JSON.stringify({
        message: 'one explicit analytics action must make exactly one request',
        requests: apiRequests,
        apiResources: loadedResources.filter(path => path.startsWith('/api')),
        state: await readDurableSession(page, sessionId),
      }))
      await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
      await page.getByRole('button', { name: 'Zuordnung bearbeiten' }).click()
      await page.getByLabel('UA · Ursachen analysieren').check()
      await page.getByRole('button', { name: 'Zuordnung speichern' }).click()
      await page.getByRole('button', { name: '2. Bewertung und Abschluss' }).click()
      await page.getByRole('button', { name: 'Analytik bestätigen' }).click()
      const confirmation = page.getByRole('alertdialog')
      await confirmation.getByRole('button', { name: 'Bestätigen und Abschluss speichern' }).click()
      await waitForSession(page, sessionId, 'analytics_confirmed', 'explicit analytics confirmation must be durable')
      const durable = await readDurableSession(page, sessionId)
      assert.equal(durable.analytics.generation_backend_commit, backendCommit)
      assert.equal(durable.analytics.reviewed.state, 'confirmed')
      assert.deepEqual(durable.analytics.reviewed.segments[0].process_labels.map(item => item.label).sort(), ['SW', 'UA'])
      assert.ok(durable.analytics.reviewed.segments[0].edit_history.some(item => item.operation === 'reclassified'
        || item.operation === 'relabeled'), 'the lecturer classification correction must be preserved')
      return durable
    }

    await generateAndConfirmAnalytics(identity.sessionId)
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    await generateAndConfirmAnalytics(secondIdentity.sessionId)

    await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
    for (const [label, sessionId] of [['R001', identity.sessionId], ['R002', secondIdentity.sessionId]]) {
      await page.getByRole('button', { name: `Reflexion ${label} öffnen` }).click()
      const before = apiRequests.length
      await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
      await page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' }).waitFor()
      assert.equal(apiRequests.length, before + 2, 'one paired feedback action must make exactly two requests')
      const durable = await readDurableSession(page, sessionId)
      assert.equal(durable.analytics.generation_backend_commit, backendCommit)
      assert.deepEqual(Object.keys(durable.feedback.conditions).sort(), ['G1', 'G1.1'])
      for (const condition of ['G1', 'G1.1']) {
        assert.equal(durable.feedback.conditions[condition].original.provenance.backend_commit, backendCommit)
      }
    }

    await clickReviews(page, 'R001')
    await enterReviewWorkbench(page)
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByLabel('Freigabebereitschaft').nth(0).selectOption('ready')
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('edit')
    await page.getByLabel('Kandidat A', { exact: true }).check()
    await page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
    const revisedStrength = 'RC01 lecturer-reviewed synthetic evidence-backed strength.'
    const strengthField = page.getByLabel('Stärken 1')
    await strengthField.fill(revisedStrength)
    await strengthField.press('Tab')
    await page.getByRole('button', { name: 'Original und aktuelle Fassung vergleichen' }).first().click()
    await page.getByRole('button', { name: 'Zur aktuellen Fassung' }).click()
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    const approvedDraft = await readDurableSession(page, identity.sessionId)
    assert.equal(domain.latestSelectedFeedbackCheckpoint(approvedDraft).feedback.feedback.strengths[0].message, revisedStrength)
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const outcomeGroups = page.locator('.feedback-review-editor fieldset')
    await waitForFeedbackReviewInputs(page)
    await outcomeGroups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await waitForFeedbackReviewInputs(page)
    await outcomeGroups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const approved = await readDurableSession(page, identity.sessionId)
    assert.equal(approved.stage, 'approved')
    assert.equal(approved.feedback.review.selected_review.decision.artifact.revision,
      domain.latestSelectedFeedbackCheckpoint(approved).artifact.revision)
    assert.equal(resolveApprovedStudentContent(approved).scope, 'annotated_reflection_and_feedback')

    await clickReviews(page, 'R002')
    await enterReviewWorkbench(page)
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByLabel('Freigabebereitschaft').nth(0).selectOption('ready')
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('edit')
    await page.getByLabel('Kandidat A', { exact: true }).check()
    await page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const secondOutcomeGroups = page.locator('.feedback-review-editor fieldset')
    await waitForFeedbackReviewInputs(page)
    await secondOutcomeGroups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await waitForFeedbackReviewInputs(page)
    await secondOutcomeGroups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    await page.getByRole('checkbox', { name: 'Inhaltlich fehlerhaft' }).check()
    await page.getByRole('button', { name: 'Rückmeldung mit Begründung ablehnen' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung abgelehnt' }).waitFor()
    const rejected = await readDurableSession(page, secondIdentity.sessionId)
    assert.equal(rejected.stage, 'feedback_rejected')
    assert.equal(rejected.events.filter(event => event.type === 'feedback_rejected').length, 1)

    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByRole('heading', { name: 'Export', exact: true }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=export')
    const exportConsent = page.locator('.g11-export-consent input[type=checkbox]')
    const zipButton = page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' })
    assert.equal(await exportConsent.isChecked(), false)
    assert.equal(await zipButton.isDisabled(), true, 'student export remains blocked without its separate consent')
    await exportConsent.check()
    assert.equal(await zipButton.isDisabled(), false)
    await zipButton.click()
    await page.waitForFunction(() => /Exportstatus: (Vollständig|Teilweise erfolgreich|Fehlgeschlagen|ZIP-Erstellung fehlgeschlagen|Arbeitsbereich geändert)/.test(
      document.querySelector('.g11-export [aria-live="polite"]')?.innerText ?? '',
    ), null, { timeout: 30000 }).catch(async error => {
      throw new Error(`${error.message}; export status: ${await page.locator('.g11-export').innerText()}`)
    })
    const exportStatus = await page.locator('.g11-export [aria-live="polite"]').innerText()
    assert.match(exportStatus, /Exportstatus: Vollständig/, exportStatus)
    const [studentDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
    ])
    assert.equal(studentDownload.suggestedFilename(), 'PReBi_Rueckmeldungen.zip')
    const zipBytes = await downloadBytes(studentDownload)
    const exportedZip = await JSZip.loadAsync(zipBytes)
    const pdfNames = deriveStudentPdfFilenames([approved, rejected].map(session => ({
      sessionId: session.session_id,
      reflectionId: session.reflection_id,
      reflectionLabel: session.reflection_label,
    })))
    const approvedPdfName = pdfNames.get(approved.reflection_id)
    assert.deepEqual(Object.keys(exportedZip.files).filter(name => !exportedZip.files[name].dir).sort(), [approvedPdfName])
    assert.equal(exportedZip.file(pdfNames.get(rejected.reflection_id)), null, 'the rejected session must never be exported')
    const pdfBytes = await exportedZip.file(approvedPdfName).async('uint8array')
    assert.equal(Buffer.from(pdfBytes.subarray(0, 5)).toString(), '%PDF-')
    const pdfTask = pdfjs.getDocument({ data: pdfBytes.slice(), useSystemFonts: true })
    const pdf = await pdfTask.promise
    assert.ok(pdf.numPages >= 1)
    let studentPdfText = ''
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const items = (await (await pdf.getPage(pageNumber)).getTextContent()).items
      assert.ok(items.some(item => item.str.includes(`Seite ${pageNumber} / ${pdf.numPages}`)))
      studentPdfText += items.map(item => item.str).join(' ') + '\n'
    }
    const approvedProjection = resolveApprovedStudentContent(approved)
    const approvedPresentation = createStudentLetterPresentation(approved, defaultFeedbackLetterConfiguration())
    assert.equal(approvedPresentation.content.scope, approvedProjection.scope)
    assert.ok(studentPdfText.includes('R001'))
    assert.ok(studentPdfText.includes('Learner 017'))
    assert.ok(studentPdfText.includes(revisedStrength))
    for (const forbidden of [
      'Student Example',
      'Cover page excluded',
      'Administrative notes excluded',
      originalFilename,
      identity.sessionId,
      identity.reflectionId,
      identity.bundleId,
      identity.lecturerId,
      rejected.session_id,
      rejected.reflection_id,
    ]) assert.equal(studentPdfText.includes(forbidden), false, `student PDF must not contain ${forbidden}`)
    await pdfTask.destroy()

    const workspaceExportButton = page.locator('.g11-export').getByRole('button', { name: 'Arbeitsstand exportieren' })
    assert.equal(await workspaceExportButton.isDisabled(), false)
    const workspaceDownloadPromise = page.waitForEvent('download', { timeout: 5000 })
    await workspaceExportButton.click()
    const workspaceDownload = await workspaceDownloadPromise.catch(async error => {
      throw new Error(`${error.message}; export UI: ${await page.locator('body').innerText()}`)
    })
    exportedWorkspaceBytes = await downloadBytes(workspaceDownload)
    const parsedExport = domain.parseWorkspaceExport(JSON.parse(exportedWorkspaceBytes.toString('utf8')))
    assert.equal(parsedExport.sessions.length, 2)
    assert.deepEqual(parsedExport.sessions.map(session => session.session_id).sort(), [identity.sessionId, secondIdentity.sessionId].sort())
    assert.equal(parsedExport.sessions.find(session => session.session_id === identity.sessionId).stage, 'approved')
    assert.equal(parsedExport.sessions.find(session => session.session_id === secondIdentity.sessionId).stage, 'feedback_rejected')

    await page.reload()
    await page.getByRole('heading', { name: 'Export', exact: true }).waitFor()
    workspaceState = await readWorkspaceState(page)
    sessions = workspaceSessions(workspaceState)
    assert.deepEqual(sessions.map(session => session.session_id).sort(), [identity.sessionId, secondIdentity.sessionId].sort())
    assert.equal(sessions.find(session => session.session_id === identity.sessionId).analytics.generation_backend_commit, backendCommit)
    assert.equal(sessions.find(session => session.session_id === secondIdentity.sessionId).stage, 'feedback_rejected')

    const letterEditor = page.locator('.g11-export .g11-letter-editor')
    await letterEditor.getByText('Briefvorlage bearbeiten', { exact: true }).click()
    await letterEditor.getByLabel('Titel').fill('RC01 temporary restore marker')
    await letterEditor.getByRole('button', { name: 'Briefvorlage speichern' }).click()
    await page.getByText('Die Briefvorlage wurde lokal gespeichert.').waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'Export', exact: true }).waitFor()
    const management = page.locator('.g11-management')
    await management.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const [restoreChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      management.getByRole('button', { name: 'Arbeitsstand wiederherstellen' }).click(),
    ])
    await restoreChooser.setFiles({
      name: 'rc01-synthetic-workspace.json',
      mimeType: 'application/json',
      buffer: exportedWorkspaceBytes,
    })
    await page.getByText(/Arbeitsbereich wiederhergestellt|identisch/, { exact: false }).waitFor()
    workspaceState = await readWorkspaceState(page)
    sessions = workspaceSessions(workspaceState)
    assert.deepEqual(sessions.map(session => session.session_id).sort(), [identity.sessionId, secondIdentity.sessionId].sort())
    assert.equal(sessions.find(session => session.session_id === identity.sessionId).reflection_id, identity.reflectionId)
    assert.equal(sessions.find(session => session.session_id === identity.sessionId).feedback.review.selected_review.decision.status, 'approved')
    assert.equal(workspaceState['g1.1::workspace'].letter_configuration.title, defaultFeedbackLetterConfiguration().title)
    assert.equal(apiRequests.length, 6, 'neither reload nor restore may trigger API requests or automatic retries')

    const expectedPaths = [
      '/api/g1.1/analytics',
      '/api/g1.1/analytics',
      '/api/v2/feedback',
      '/api/v2/feedback',
      '/api/v2/feedback',
      '/api/v2/feedback',
    ]
    assert.deepEqual(apiRequests.map(item => item.path), expectedPaths)
    assert.ok(apiRequests.every(item => item.method === 'POST' && item.status === 200
      && item.headers['backend-commit'] === backendCommit))
    for (const request of apiRequests.filter(item => item.path === '/api/g1.1/analytics')) {
      assert.deepEqual(Object.keys(request.body).sort(), ['document_id', 'reflection_text'])
      assert.equal(request.body.reflection_text, preparedTextById.get(request.body.document_id))
      assert.ok([identity.reflectionId, secondIdentity.reflectionId].includes(request.body.document_id))
    }
    const feedbackRequests = apiRequests.filter(item => item.path === '/api/v2/feedback')
    assert.deepEqual(feedbackRequests.map(item => item.body.condition).sort(), ['G1', 'G1', 'G1.1', 'G1.1'])
    for (const request of feedbackRequests) {
      assert.deepEqual(Object.keys(request.body).sort(), ['condition', 'confirmed_analytics', 'confirmed_analytics_reference'])
      assert.equal(request.body.confirmed_analytics.state, 'confirmed')
      assert.equal(request.body.confirmed_analytics.document_text,
        preparedTextById.get(request.body.confirmed_analytics.document_id))
    }
    assert.equal(browserErrors.length, 0, `unexpected browser errors: ${browserErrors.join('; ')}`)
    assert.equal(blockedRequests.length, 0, `external network requests were blocked: ${blockedRequests.join(', ')}`)
    assert.equal(loadedResources.some(path => /PairwiseEvaluationWorkbench|RatingWorkbench|ReviewWorkbench|G1Workbench|LecturerWorkbench/.test(path)), false)
    assert.ok(dialogs.some(message => message.includes('Ausgangsbewertung')))
    assert.ok(dialogs.some(message => message.includes('abschließenden Fragebogen')))
    assert.ok(apiRequests.every(item => !JSON.stringify(item.body).includes('Student Example')))
    console.log(JSON.stringify({
      frontendCommit: 'ca85b86117c4a3192402caaa01ea0deeba10feb9',
      backendCommit,
      sessionIds: [identity.sessionId, secondIdentity.sessionId],
      requests: apiRequests.map(({ method, path, status, headers, body }) => ({
        method, path, status, backendCommit: headers['backend-commit'],
        fields: Object.keys(body).sort(),
        condition: body.condition,
      })),
      studentZipEntries: Object.keys(exportedZip.files).filter(name => !exportedZip.files[name].dir),
      studentPdfPages: pdf.numPages,
      restore: 'workspace session identities and default provenance restored',
    }))
  } finally {
    await context.close()
  }
})
