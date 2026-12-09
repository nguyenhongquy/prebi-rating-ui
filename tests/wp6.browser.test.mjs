import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const requirePlaywright = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))
let chromium
try {
  ;({ chromium } = requirePlaywright('playwright'))
} catch (error) {
  throw new Error('WP6 browser tests require the existing isolated WP7 Playwright installation at docs/user-guide/node_modules.', { cause: error })
}

let server
let browser
let origin

before(async () => {
  server = await createServer({
    configFile: false,
    plugins: [react()],
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  await server.listen()
  origin = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
  await server?.close()
})

function selectedSession(provenanceChange) {
  const pair = confirmPair(createConfirmedSession({ text: 'Synthetic reflection for interaction tests.' }))
  if (provenanceChange) {
    Object.assign(pair.feedback.conditions.G1.original.provenance, provenanceChange)
    Object.assign(pair.feedback.conditions['G1.1'].original.provenance, provenanceChange)
  }
  const assigned = domain.initializeFeedbackReview(pair, now, () => 0)
  const selected = domain.selectFeedbackCandidate(domain.skipPairedFeedbackEvaluation(assigned, now), 'A', now)
  return domain.recordEvaluation(selected, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: domain.latestSelectedFeedbackCheckpoint(selected).artifact,
    timestamp: now,
  }, now, 'skipped')
}

function withChangedFeedback(session, value) {
  const content = domain.currentSelectedFeedbackDraft(session)
  content.feedback.strengths[0].message = value
  return domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(session, content, now), 'field_blur', now)
}

function withChangedAssessment(session, value) {
  const content = domain.currentSelectedFeedbackDraft(session)
  content.assessment.component_assessments[0].justification = value
  return domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(session, content, now), 'field_blur', now)
}

async function open(session, ready = 'Stärken 1', initScript) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const errors = []
  const blockedRequests = []
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin !== origin) {
      blockedRequests.push(route.request().url())
      return route.abort()
    }
    return route.continue()
  })
  await context.addInitScript(seed => { window.wp6Seed = seed }, session)
  if (initScript) await context.addInitScript(initScript)
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  await page.goto(`${origin}/tests/wp6_ui/harness.html`)
  if (ready) await page.getByLabel(ready).waitFor()
  return {
    page,
    async close() {
      await context.close()
      assert.deepEqual(errors, [], 'Unexpected browser errors')
      assert.deepEqual(blockedRequests, [], 'Unexpected external network requests')
    },
  }
}

const baselineQuestionnaire = JSON.parse(readFileSync(new URL('../questionnaires/g1.1/feedback-baseline-1.0.0.json', import.meta.url)))
const finalQuestionnaire = JSON.parse(readFileSync(new URL('../questionnaires/g1.1/feedback-final-1.0.0.json', import.meta.url)))
const rubricBytes = readFileSync(new URL('../rubrics/g1.1/unterrichtsreflexion-expert-1.3.0.json', import.meta.url))
const rubric = JSON.parse(rubricBytes)

async function assertQuestionnaire(page, questionnaire) {
  for (const item of questionnaire.items) {
    const label = page.locator('label').filter({ hasText: item.label })
      .filter({ has: page.locator(item.type === 'scale' ? 'select' : 'textarea') })
    assert.equal(await label.count(), 1)
    assert.equal(await label.evaluate(node => [...node.childNodes]
      .filter(child => child.nodeType === Node.TEXT_NODE).map(child => child.textContent).join('').trim()), item.label)
    if (item.scale) {
      assert.deepEqual(await label.locator('option').allTextContents(), [
        'Nicht beantwortet',
        ...Object.entries(item.scale.labels).map(([value, label]) => `${value} – ${label}`),
      ])
    }
  }
}

for (const bit of [0, 1]) test(`blinded comparison and selected baseline with assignment ${bit} disclose only permitted content and exact questions`, async () => {
  const pair = confirmPair(createConfirmedSession({ text: 'Synthetic blinded reflection.' }))
  const assigned = domain.initializeFeedbackReview(pair, now, () => bit)
  const ui = await open(assigned, null)
  const { page } = ui
  try {
    await page.getByRole('heading', { name: 'Verblindeter Vergleich' }).waitFor()
    await page.getByLabel('Kommentar zu Kandidat A').waitFor()
    const assertNoInternalDisclosure = async () => {
      const markup = await page.locator('.feedback-review-workbench').evaluate(node => node.outerHTML)
      for (const marker of [
        pair.feedback.conditions.G1.original.provenance.run_id,
        pair.feedback.conditions['G1.1'].original.provenance.run_id,
        pair.feedback.conditions.G1.original.provenance.rubric_artifact_sha256,
        pair.feedback.conditions.G1.original.provenance.model_name,
        pair.feedback.conditions.G1.original.provenance.backend_commit,
        pair.session_id,
        'provenance',
      ]) assert.equal(markup.includes(marker), false, `Internal data in rendered DOM or attributes: ${marker}`)
      assert.doesNotMatch(markup, /\bG1(?:\.1)?\b/)
    }
    await assertNoInternalDisclosure()
    assert.equal(await page.getByRole('tab', { name: 'Bewertung' }).count(), 0)
    assert.equal(await page.getByText('Rubrikanker und Bewertungshinweise').count(), 0)
    await page.getByRole('button', { name: 'Gesamte Bewertung ausdrücklich überspringen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()
    await assertQuestionnaire(page, baselineQuestionnaire)
    await assertNoInternalDisclosure()
    assert.equal(await page.getByRole('tab', { name: 'Bewertung' }).count(), 0)
    assert.equal(await page.getByText('Rubrikanker und Bewertungshinweise').count(), 0)
    assert.equal((await durable(page)).feedback.review.selection.label, 'A')
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByLabel('Stärken 1').waitFor()
    assert.equal((await durable(page)).evaluations.find(item => item.questionnaire_id === 'feedback_baseline').status, 'skipped')
  } finally { await ui.close() }
})

test('selected artifact provenance resolves the exact approved rubric anchors and scoring rules', async () => {
  const digest = createHash('sha256').update(rubricBytes).digest('hex')
  assert.equal(digest, 'a44919040b64274985d3a086441ac41f07e58d716175336b4825c64f5d2fbcc0')
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await page.getByRole('tab', { name: 'Bewertung', exact: true }).click()
    const summary = page.getByText('Rubrikanker und Bewertungshinweise', { exact: true })
    await summary.waitFor()
    await summary.click()
    assert.ok((await page.locator('.feedback-review-editor').innerText()).includes(digest))
    for (const dimension of rubric.dimensions) {
      await page.getByRole('heading', { name: `${dimension.dimension_id} – ${dimension.name}` }).waitFor()
      for (const anchor of Object.values(dimension.bands)) assert.equal(await page.getByText(anchor, { exact: true }).count(), 1)
    }
    for (const guidance of [rubric.assessment_principles.decision_rule, rubric.assessment_principles.scoring_precision]) {
      assert.equal(await page.getByText(guidance, { exact: true }).count(), 1)
    }
  } finally { await ui.close() }
})

for (const provenance of [
  { rubric_id: 'other-rubric' },
  { rubric_version: '9.9.9' },
  { rubric_artifact_sha256: 'f'.repeat(64) },
]) {
  test(`mismatched rubric ${Object.keys(provenance)[0]} never displays scoring guidance`, async () => {
    const ui = await open(selectedSession(provenance))
    const { page } = ui
    try {
      await page.getByRole('tab', { name: 'Bewertung', exact: true }).click()
      await page.getByText('Für die Rubrik der ausgewählten Rückmeldung liegt kein überprüfbarer Bewertungsleitfaden vor.').waitFor()
      assert.equal(await page.getByText('Rubrikanker und Bewertungshinweise').count(), 0)
    } finally { await ui.close() }
  })
}

for (const [scenario, initScript] of [
  ['digest failure', () => {
    Object.defineProperty(crypto.subtle, 'digest', { value: () => Promise.reject(new Error('Synthetic digest failure')) })
  }],
  ['digest mismatch', () => {
    Object.defineProperty(crypto.subtle, 'digest', { value: () => Promise.resolve(new Uint8Array(32).buffer) })
  }],
]) {
  test(`rubric ${scenario} explicitly withholds guidance`, async () => {
    const ui = await open(selectedSession(), 'Stärken 1', initScript)
    const { page } = ui
    try {
      await page.getByRole('tab', { name: 'Bewertung', exact: true }).click()
      await page.getByRole('alert').getByText('Die Rubrikdatei konnte nicht anhand ihrer Prüfsumme überprüft werden. Bewertungsanker werden nicht angezeigt.').waitFor()
      assert.equal(await page.getByText('Rubrikanker und Bewertungshinweise').count(), 0)
    } finally { await ui.close() }
  })
}

test('keyboard editing, exact questionnaire and evidence destinations lead to durable approval', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    const editor = page.getByLabel('Stärken 1')
    await editor.focus()
    await page.keyboard.press('Meta+A')
    await page.keyboard.insertText('Synthetic keyboard edit')
    await editor.blur()
    await waitForStrength(page, 'Synthetic keyboard edit')
    const lecturerRef = page.locator('.feedback-review-editor').getByRole('button', { name: 'S1', exact: true }).first()
    await lecturerRef.click()
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'feedback-review-lecturer-S1')
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await assertQuestionnaire(page, finalQuestionnaire)
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.waitForFunction(() => document.querySelector('input[name="outcome-assessment"]')?.checked)
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.waitForFunction(() => document.querySelector('input[name="outcome-feedback"]')?.checked)
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    const preview = page.locator('.feedback-review-preview')
    await preview.waitFor()
    await preview.getByRole('button', { name: 'S1', exact: true }).first().click()
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'feedback-review-preview-S1')
    const approve = page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' })
    await approve.waitFor({ state: 'visible' })
    await approve.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor({ timeout: 5000 })
    const saved = await durable(page)
    assert.equal(saved.stage, 'approved')
    assert.equal(strength(saved), 'Synthetic keyboard edit')
  } finally { await ui.close() }
})

test('empty feedback is not approved and can be rejected with a reason', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('')
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').check()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').check()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).isDisabled(), true)
    await page.getByLabel('Inhaltlich fehlerhaft').check()
    await page.getByRole('button', { name: 'Rückmeldung mit Begründung ablehnen' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung abgelehnt' }).waitFor({ timeout: 5000 })
    const saved = await durable(page)
    assert.equal(saved.stage, 'feedback_rejected')
    assert.equal(strength(saved), '')
  } finally { await ui.close() }
})

async function openParent(sessions) {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true })
  const errors = []
  await context.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  await context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (entry, ...args) {
      if (window.__wp6FailWrite && entry?.key?.startsWith('g1.1::session::')) {
        window.__wp6FailWrite = false
        window.__wp6FailedCandidate = structuredClone(entry.value)
        throw new DOMException('Synthetic persistence failure', 'QuotaExceededError')
      }
      return put.call(this, entry, ...args)
    }
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  await page.goto(`${origin}/tests/wp6_ui/README.md`)
  await page.evaluate(async items => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('prebi-local-sessions', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('sessions', { keyPath: 'key' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('sessions', 'readwrite')
      const store = transaction.objectStore('sessions')
      store.put({ key: 'g1.1::workspace', value: {
        lecturer_id: items[0].lecturer_id, selected_session_id: items[0].session_id,
        last_exported_at: null, last_exported_revisions: {}, last_exported_schema_version: null,
      } })
      for (const session of items) store.put({ key: `g1.1::session::${session.session_id}`, value: session })
      transaction.oncomplete = resolve
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
  }, sessions)
  await page.goto(`${origin}/?workflow=g1.1`)
  await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
  await page.getByText('Ich stimme der Verwendung der ausgewählten Reflexion und Rückmeldungen', { exact: false }).click()
  await page.getByLabel('Stärken 1').waitFor()
  return {
    page,
    async close() {
      await context.close()
      assert.deepEqual(errors, [])
    },
  }
}

async function parentDurable(page, sessionId) {
  return page.evaluate(async id => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('prebi-local-sessions', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const value = await new Promise((resolve, reject) => {
      const transaction = database.transaction('sessions', 'readonly')
      const request = transaction.objectStore('sessions').get(`g1.1::session::${id}`)
      request.onsuccess = () => resolve(request.result?.value)
      request.onerror = () => reject(request.error)
    })
    database.close()
    return value
  }, sessionId)
}

test('parent session switch checkpoints an autosaved review draft', async () => {
  const first = selectedSession()
  const second = selectedSession()
  second.reflection_label = 'R002'
  const ui = await openParent([first, second])
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('Parent session switch edit')
    await page.waitForFunction(async id => {
      const database = await new Promise(resolve => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
      })
      const saved = await new Promise(resolve => {
        const request = database.transaction('sessions').objectStore('sessions').get(`g1.1::session::${id}`)
        request.onsuccess = () => resolve(request.result.value)
      })
      database.close()
      return saved.feedback.review.selected_review.draft.feedback.strengths[0].message === 'Parent session switch edit'
    }, first.session_id)
    assert.equal((await parentDurable(page, first.session_id)).feedback.review.selected_review.revisions.length, 0)
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    await page.locator('.g11-selected-reflection').getByRole('heading', { name: 'R002' }).waitFor()
    const saved = await parentDurable(page, first.session_id)
    assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message, 'Parent session switch edit')
  } finally { await ui.close() }
})

test('parent initiates an emergency download containing the exact failed candidate', async () => {
  const first = selectedSession()
  const ui = await openParent([first])
  const { page } = ui
  try {
    await page.evaluate(() => { window.__wp6FailWrite = true })
    await page.getByLabel('Stärken 1').fill('Parent emergency export candidate')
    const button = page.getByRole('button', { name: 'Notexport herunterladen' })
    await button.waitFor({ timeout: 5000 })
    const failed = await page.evaluate(() => window.__wp6FailedCandidate)
    assert.notDeepEqual(await parentDurable(page, first.session_id), failed)
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const exported = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    assert.deepEqual(exported.sessions.find(item => item.session_id === first.session_id), failed)
  } finally { await ui.close() }
})

test('parent normal export checkpoints review input and initiates a download', async () => {
  const first = selectedSession()
  const ui = await openParent([first])
  const { page } = ui
  try {
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.getByLabel('Stärken 1').fill('Parent normal export edit')
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const saved = JSON.parse(Buffer.concat(chunks).toString('utf8')).sessions.find(item => item.session_id === first.session_id)
    assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message, 'Parent normal export edit')
  } finally { await ui.close() }
})

test('parent task switch checkpoints the active review', async () => {
  const first = selectedSession()
  const ui = await openParent([first])
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('Parent task switch edit')
    await page.getByRole('button', { name: 'Analytik', exact: true }).click()
    await page.getByRole('heading', { name: 'Analyse starten' }).waitFor()
    const saved = await parentDurable(page, first.session_id)
    assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message, 'Parent task switch edit')
  } finally { await ui.close() }
})

for (const name of ['Reflexionspaket importieren', 'Arbeitsstand wiederherstellen']) {
  test(`parent ${name} opens file chooser only after checkpointing`, async () => {
    const first = selectedSession()
    const ui = await openParent([first])
    const { page } = ui
    try {
      await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
      await page.getByLabel('Stärken 1').fill('Parent file navigation edit')
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 5000 }),
        page.getByRole('button', { name }).click(),
      ])
      const saved = await parentDurable(page, first.session_id)
      assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message, 'Parent file navigation edit')
      await chooser.setFiles([])
    } finally { await ui.close() }
  })
}

test('parent route change checkpoints the review before leaving', async () => {
  const first = selectedSession()
  const ui = await openParent([first])
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('Parent route navigation edit')
    await page.getByRole('link', { name: 'Vorbereitung', exact: true }).click()
    await page.waitForURL('**/?workflow=preparation', { timeout: 5000 })
    const saved = await parentDurable(page, first.session_id)
    assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message, 'Parent route navigation edit')
  } finally { await ui.close() }
})

test('parent permits switching away after durable approval', async () => {
  const first = selectedSession()
  const second = selectedSession()
  second.reflection_label = 'R002'
  const ui = await openParent([first, second])
  const { page } = ui
  try {
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.waitForFunction(() => document.querySelector('input[name="outcome-assessment"]')?.checked, null, { timeout: 5000 })
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.waitForFunction(() => document.querySelector('input[name="outcome-feedback"]')?.checked, null, { timeout: 5000 })
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor({ timeout: 5000 })
    assert.equal((await parentDurable(page, first.session_id)).stage, 'approved')
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    await page.locator('.g11-selected-reflection').getByRole('heading', { name: 'R002' }).waitFor({ timeout: 5000 })
    assert.equal((await parentDurable(page, first.session_id)).stage, 'approved')
  } finally { await ui.close() }
})

const durable = page => page.evaluate(() => window.wp6Harness.durable())
const arm = (page, mode) => page.evaluate(value => window.wp6Harness.arm(value), mode)
const reached = page => page.waitForFunction(() => window.wp6Harness.reached)
const release = page => page.evaluate(() => window.wp6Harness.release())
const strength = session => session.feedback.review.selected_review.draft.feedback.strengths[0].message

async function waitForStrength(page, expected, minimumRevision = 0) {
  const deadline = Date.now() + 5000
  while (Date.now() < deadline) {
    const saved = await durable(page)
    if (saved?.revision >= minimumRevision && strength(saved) === expected) return
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.fail(`Timed out waiting for durable edit: ${expected}`)
}

test('rapid edits and concurrent blur persistence retain the latest durable input', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await arm(page, 'delay')
    const input = page.getByLabel('Stärken 1')
    await input.fill('First synthetic edit')
    await reached(page)
    assert.equal(strength(await page.evaluate(() => window.wp6Harness.failedCandidate)), 'First synthetic edit')
    await input.fill('Newer synthetic edit')
    await input.blur()
    assert.equal(await input.inputValue(), 'Newer synthetic edit')
    assert.notEqual(strength(await durable(page)), 'First synthetic edit')
    await release(page)
    await waitForStrength(page, 'Newer synthetic edit')
    await page.getByText('Änderung wird dauerhaft gespeichert …').waitFor({ state: 'hidden' })
    assert.equal(await input.inputValue(), 'Newer synthetic edit')
    assert.equal(strength(await durable(page)), 'Newer synthetic edit')
  } finally { await ui.close() }
})

test('reset completion cannot erase a newer edit made while reset is pending', async () => {
  const ui = await open(withChangedFeedback(selectedSession(), 'Prior synthetic edit'))
  const { page } = ui
  try {
    await arm(page, 'delay')
    await page.getByRole('button', { name: 'Qualitative Rückmeldung auf Original zurücksetzen' }).click()
    await reached(page)
    const resetCandidate = await page.evaluate(() => window.wp6Harness.failedCandidate)
    assert.equal(resetCandidate.feedback.review.selected_review.revisions.at(-1).trigger, 'component_reset')
    const input = page.getByLabel('Stärken 1')
    await input.fill('Newer edit during reset')
    assert.equal(await input.inputValue(), 'Newer edit during reset')
    await release(page)
    await waitForStrength(page, 'Newer edit during reset', resetCandidate.revision + 1)
    assert.equal(await input.inputValue(), 'Newer edit during reset')
    assert.equal(strength(await durable(page)), 'Newer edit during reset')
  } finally { await ui.close() }
})

test('assessment reset preserves a newer edit to feedback while resetting the assessment', async () => {
  const seed = withChangedAssessment(selectedSession(), 'Prior assessment edit')
  const original = seed.feedback.conditions[seed.feedback.review.selection.condition].original.output.assessment
  const ui = await open(seed)
  const { page } = ui
  try {
    await arm(page, 'delay')
    await page.getByRole('button', { name: 'Bewertung auf Original zurücksetzen' }).click({ timeout: 5000 })
    await reached(page)
    const resetCandidate = await page.evaluate(() => window.wp6Harness.failedCandidate)
    assert.equal(resetCandidate.feedback.review.selected_review.revisions.at(-1).trigger, 'component_reset')
    assert.deepEqual(resetCandidate.feedback.review.selected_review.draft.assessment, original)
    await page.getByLabel('Stärken 1').fill('Feedback edited during assessment reset')
    await page.getByLabel('Stärken 1').blur()
    await release(page)
    await waitForStrength(page, 'Feedback edited during assessment reset', resetCandidate.revision + 1)
    await page.getByText('Änderung wird dauerhaft gespeichert …').waitFor({ state: 'hidden' })
    const saved = await durable(page)
    assert.deepEqual(saved.feedback.review.selected_review.draft.assessment, original)
    assert.equal(strength(saved), 'Feedback edited during assessment reset')
    assert.equal(await page.getByLabel('Stärken 1').inputValue(), 'Feedback edited during assessment reset')
  } finally { await ui.close() }
})

for (const status of ['submitted', 'skipped']) {
  test(`historical ${status} final questionnaire does not carry into a new revision`, async () => {
    let session = selectedSession()
    const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
    session = domain.recordEvaluation(session, {
      questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status, artifact, timestamp: now,
      ...(status === 'submitted' ? { responses: { overall_quality: 3, satisfaction: 2, comment: 'Historical response' } } : {}),
    }, now, status)
    const ui = await open(session)
    const { page } = ui
    try {
      await page.getByLabel('Stärken 1').fill(`New revision after ${status}`)
      await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
      await waitForStrength(page, `New revision after ${status}`)
      await page.getByText('Änderung wird dauerhaft gespeichert …').waitFor({ state: 'hidden' })
      const comment = page.locator('.feedback-review-editor textarea[maxlength="5000"]').first()
      await comment.waitFor()
      assert.equal(await comment.inputValue(), '')
      assert.equal(await comment.isEnabled(), true)
      const saved = await durable(page)
      assert.ok(saved.feedback.review.selected_review.revisions.length > artifact.revision)
      const historical = saved.evaluations.find(value => value.questionnaire_id === 'feedback_final')
      assert.deepEqual(historical.artifact, artifact)
      assert.equal(historical.status, status)
    } finally { await ui.close() }
  })
}

test('tab navigation completes when its blur checkpoint is delayed', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('Edit before delayed tab navigation')
    await arm(page, 'delay')
    const tab = page.getByRole('tab', { name: 'Vorschau und Abschluss' })
    await tab.click()
    await reached(page)
    await release(page)
    await waitForStrength(page, 'Edit before delayed tab navigation')
    await page.getByText('Änderung wird dauerhaft gespeichert …').waitFor({ state: 'hidden' })
    await page.locator('[role="tab"][aria-selected="true"]').filter({ hasText: 'Vorschau und Abschluss' }).waitFor({ timeout: 5000 })
    assert.equal((await durable(page)).feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message,
      'Edit before delayed tab navigation')
    assert.equal(await tab.getAttribute('aria-selected'), 'true',
      'The first tab click must complete after its blur checkpoint is saved.')
  } finally { await ui.close() }
})

test('tab click is not suppressed between pointerdown and pointerup by blur persistence', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('Pointer navigation edit')
    await arm(page, 'delay')
    const tab = page.getByRole('tab', { name: 'Vorschau und Abschluss' })
    const box = await tab.boundingBox()
    assert.ok(box)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await reached(page)
    assert.equal(await tab.isDisabled(), false, 'Blur persistence must not disable the pending click target.')
    assert.deepEqual(await tab.boundingBox(), box, 'The saving status must not move the click target.')
    await page.mouse.up()
    await release(page)
    try {
      await page.getByText('Abschließende Frage und Freigabe').waitFor({ timeout: 5000 })
    } catch (error) {
      throw new Error(`Tab did not open: ${await page.getByRole('alert').allTextContents()}; tab=${await tab.getAttribute('aria-selected')}`, { cause: error })
    }
    assert.equal((await durable(page)).feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message,
      'Pointer navigation edit')
  } finally { await ui.close() }
})

test('keyboard tab activation waits for an in-flight blur checkpoint', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await page.getByLabel('Stärken 1').fill('Keyboard navigation edit')
    await arm(page, 'delay')
    const tab = page.getByRole('tab', { name: 'Vorschau und Abschluss' })
    await tab.focus()
    await reached(page)
    await page.keyboard.press('Enter')
    assert.equal(await tab.getAttribute('aria-selected'), 'false')
    assert.equal(await page.getByRole('tab', { name: 'Bewertung' }).isDisabled(), true)
    await release(page)
    await page.getByText('Abschließende Frage und Freigabe').waitFor({ timeout: 5000 })
    assert.equal((await durable(page)).feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message,
      'Keyboard navigation edit')
  } finally { await ui.close() }
})

test('navigation keeps input disabled through the asynchronous destination and checkpoints the draft', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    const input = page.getByLabel('Stärken 1')
    await input.fill('Autosaved but uncheckpointed edit')
    await waitForStrength(page, 'Autosaved but uncheckpointed edit')
    assert.equal((await durable(page)).feedback.review.selected_review.revisions.length, 0)
    await arm(page, 'delay')
    await page.getByRole('button', { name: 'Synthetic navigation' }).click()
    await reached(page)
    assert.equal(await page.evaluate(() => window.wp6Harness.destinationReached), false)
    assert.equal(await input.isDisabled(), true)
    await release(page)
    await page.waitForFunction(() => window.wp6Harness.destinationReached)
    assert.equal(await input.isDisabled(), true)
    const saved = await durable(page)
    assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message,
      'Autosaved but uncheckpointed edit')
    await page.evaluate(() => window.wp6Harness.releaseDestination())
    await page.getByText('Destination completed').waitFor()
    assert.equal(await input.isEnabled(), true)
  } finally { await ui.close() }
})

test('failed pending tab navigation resumes only after exact retry and checkpoint', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    const input = page.getByLabel('Stärken 1')
    await input.fill('Navigation recovery edit')
    await arm(page, 'delay-fail')
    const tab = page.getByRole('tab', { name: 'Vorschau und Abschluss' })
    await tab.click()
    await reached(page)
    const failed = await page.evaluate(() => window.wp6Harness.failedCandidate)
    assert.notDeepEqual(await durable(page), failed)
    await release(page)
    const retry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await retry.waitFor()
    assert.equal(await tab.getAttribute('aria-selected'), 'false')
    assert.notDeepEqual(await durable(page), failed)
    await arm(page, 'fail')
    await retry.click()
    await reached(page)
    await page.getByText('Synthetic persistence failure', { exact: true }).waitFor({ timeout: 5000 })
    assert.deepEqual(await page.evaluate(() => window.wp6Harness.failedCandidate), failed)
    assert.equal(await tab.getAttribute('aria-selected'), 'false')
    assert.notDeepEqual(await durable(page), failed)
    await retry.click()
    await page.getByText('Abschließende Frage und Freigabe').waitFor({ timeout: 5000 })
    assert.equal(await tab.getAttribute('aria-selected'), 'true')
    const saved = await durable(page)
    assert.equal(strength(saved), 'Navigation recovery edit')
    assert.equal(saved.feedback.review.selected_review.revisions.at(-1).feedback.feedback.strengths[0].message,
      'Navigation recovery edit')
  } finally { await ui.close() }
})

test('emergency export and retry preserve the exact failed candidate', async () => {
  const ui = await open(selectedSession())
  const { page } = ui
  try {
    await arm(page, 'fail')
    await page.getByLabel('Stärken 1').fill('Synthetic failed candidate')
    await reached(page)
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).waitFor({ timeout: 5000 })
    const failed = await page.evaluate(() => window.wp6Harness.failedCandidate)
    assert.notDeepEqual(await durable(page), failed)
    await page.getByRole('button', { name: 'Notexport herunterladen' }).click()
    await page.getByText('Emergency export complete').waitFor()
    const exported = await page.evaluate(() => window.wp6Harness.exported)
    assert.deepEqual(exported.sessions.find(item => item.session_id === failed.session_id), failed)
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).click()
    await waitForStrength(page, 'Synthetic failed candidate', failed.revision)
    assert.deepEqual(await durable(page), failed)
  } finally { await ui.close() }
})
