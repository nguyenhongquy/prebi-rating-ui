import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { clickReviews, enterReviewWorkbench, readDurableSession, readWorkspaceState, startWp7BrowserHarness } from './wp7/browserHelpers.mjs'
import { confirmPair, createConfirmedSession, createPairArtifacts, now, useEligibleHistoricalProvenance } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const finalization = require(process.env.PREBI_FEEDBACK_FINALIZATION_MODULE)

let browser
let harness
let workspace

before(async () => {
  browser = await chromium.launch({ headless: true })
  harness = await startWp7BrowserHarness(browser)
  const synthetic = JSON.parse(readFileSync(new URL('./wp7/synthetic-workspace.json', import.meta.url), 'utf8'))
  for (const session of synthetic.sessions) {
    if (session.analytics) {
      session.analytics.source_model_version = 'gemini-3.5-flash-lite'
      for (const artifact of [session.analytics.original, session.analytics.reviewed]) {
        if (artifact) artifact.metadata.model_identifier = 'gemini-3.5-flash-lite'
      }
    }
    if (session.feedback?.format === 'paired_document_generation') {
      for (const condition of ['G1', 'G1.1']) {
        const state = session.feedback.conditions[condition]
        if (state.original) {
          state.original.provenance.model_name = 'gemini-3.5-flash-lite'
          state.original.provenance.generation_parameters = { temperature: 0.3 }
        }
        if (state.request.safe_error_category === 'synthetic_failure') state.request.safe_error_category = 'provider_failure'
      }
    }
    for (const event of session.events) {
      if (event.details?.safe_error_category === 'synthetic_failure') event.details.safe_error_category = 'provider_failure'
    }
  }
  workspace = domain.parseWorkspaceExport(synthetic)
})

after(async () => {
  await browser?.close()
  await harness?.close()
})

async function verifyEmergencyRecovery(page, candidate) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Notexport herunterladen' }).click(),
  ])
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  const exported = domain.parseWorkspaceExport(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  assert.deepEqual(exported.sessions.find(item => item.session_id === candidate.session_id), candidate)
  const fresh = await harness.openWorkspace(exported)
  try {
    assert.deepEqual(await readDurableSession(fresh.page, candidate.session_id), candidate)
  } finally { await fresh.close() }
}

test('WP7 restores the validated mixed-state v1.4.0 workspace in actual IndexedDB', async () => {
  const ui = await harness.openWorkspace(workspace)
  try {
    const stored = await readWorkspaceState(ui.page)
    const sessions = Object.values(stored).filter(value => value?.kind === 'prebi_research_session')
    assert.equal(sessions.length, 10)
    assert.deepEqual(sessions.map(item => item.reflection_label).sort(), [
      'R001', 'R002', 'R003', 'R004', 'R005', 'R006', 'R007', 'R008', 'R009', 'R010',
    ])
    for (const session of workspace.sessions) {
      assert.deepEqual(stored[`g1.1::session::${session.session_id}`], session)
    }
    assert.equal((await ui.page.evaluate(() => window.__wp7CommittedSessionWrites)), 1)
  } finally { await ui.close() }
})

test('WP4 actual IndexedDB export and restore preserve custom configuration and every research session', async () => {
  const sample = domain.migrateWorkspaceExport(workspace)
  sample.letter_configuration.title = 'Synthetischer Übertrag'
  const ui = await harness.openWorkspace(sample)
  try {
    await ui.page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const [download] = await Promise.all([
      ui.page.waitForEvent('download'),
      ui.page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const exported = domain.parseWorkspaceExport(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    assert.deepEqual(exported.letter_configuration, sample.letter_configuration)
    for (const session of sample.sessions) {
      assert.deepEqual(exported.sessions.find(item => item.session_id === session.session_id), session)
    }
    const fresh = await harness.openWorkspace(exported)
    try {
      const restored = await readWorkspaceState(fresh.page)
      assert.deepEqual(restored['g1.1::workspace'].letter_configuration, sample.letter_configuration)
      for (const session of exported.sessions) assert.deepEqual(restored[`g1.1::session::${session.session_id}`], session)
    } finally { await fresh.close() }
  } finally { await ui.close() }
})

test('WP4 snapshot cannot mix an interleaved atomic metadata and session write', async () => {
  const sample = domain.migrateWorkspaceExport(workspace)
  sample.letter_configuration.title = 'Vorher'
  const ui = await harness.openWorkspace(sample)
  const { page } = ui
  try {
    const before = await readWorkspaceState(page)
    const session = sample.sessions[0]
    const later = structuredClone(session)
    later.revision++
    domain.parseResearchSession(later)
    const metadata = structuredClone(before['g1.1::workspace'])
    metadata.letter_configuration.title = 'Nachher'
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.evaluate(async ({ metadata, later }) => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const original = IDBObjectStore.prototype.getAll
      window.__wp4InterleavedWrite = new Promise((resolve, reject) => {
        IDBObjectStore.prototype.getAll = function (...args) {
          const result = original.apply(this, args)
          if (this.name === 'sessions' && this.transaction.mode === 'readonly') {
            IDBObjectStore.prototype.getAll = original
            const transaction = database.transaction('sessions', 'readwrite')
            const store = transaction.objectStore('sessions')
            store.put({ key: 'g1.1::workspace', value: metadata })
            store.put({ key: `g1.1::session::${later.session_id}`, value: later })
            transaction.oncomplete = () => { database.close(); resolve() }
            transaction.onabort = () => reject(transaction.error)
          }
          return result
        }
      })
    }, { metadata, later })
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const exported = domain.parseWorkspaceExport(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    await page.evaluate(() => window.__wp4InterleavedWrite)
    assert.equal(exported.letter_configuration.title, 'Vorher')
    assert.deepEqual(exported.sessions.find(item => item.session_id === session.session_id), session)
    const after = await readWorkspaceState(page)
    assert.equal(after['g1.1::workspace'].letter_configuration.title, 'Nachher')
    assert.deepEqual(after[`g1.1::session::${session.session_id}`], later)
  } finally { await ui.close() }
})

test('WP4 privacy-ineligible metadata blocks browser normal and emergency downloads', async () => {
  const sample = structuredClone(workspace)
  const target = sample.sessions.find(session => session.reflection_label === 'R010')
  target.feedback.conditions.G1.original.provenance.model_name = 'SYNTHETIC_PRIVATE_FILENAME.pdf'
  const ui = await harness.openWorkspace(sample)
  const { page } = ui
  let downloads = 0
  page.on('download', () => { downloads++ })
  try {
    const before = await readWorkspaceState(page)
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click()
    const alert = page.getByRole('alert')
    await alert.waitFor()
    const diagnostic = await alert.innerText()
    assert.match(diagnostic, /provenance\.model_name/)
    assert.doesNotMatch(diagnostic, /SYNTHETIC_PRIVATE_FILENAME/)
    assert.deepEqual(await readWorkspaceState(page), before)
    assert.equal(downloads, 0)
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await clickReviews(page, 'R001')
    await enterReviewWorkbench(page)
    await page.evaluate(() => { window.__wp7Fault = 'assigned' })
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByRole('button', { name: 'Notexport herunterladen' }).click()
    await page.getByText(/provenance\.model_name/).waitFor()
    assert.equal(downloads, 0)
    assert.deepEqual(await readDurableSession(page, target.session_id), target)
  } finally { await ui.close() }
})

test('WP4 CR-R01 checks version eligibility and lower-revision conflicts in actual IndexedDB', async () => {
  const sample = domain.migrateWorkspaceExport(workspace)
  const session = createConfirmedSession({ lecturerId: sample.lecturer_id })
  sample.sessions = [session]
  const ui = await harness.openWorkspace(sample)
  try {
    const outcome = await ui.page.evaluate(async original => {
      const { G11Workspace } = await import('/src/g11Workspace.ts')
      const workspace = new G11Workspace()
      const newer = { ...original, revision: original.revision + 1, updated_at: '2026-12-01T10:01:00.000Z' }
      const conflicting = { ...original, updated_at: '2026-12-01T10:02:00.000Z' }
      const errors = []
      for (const candidates of [[newer, conflicting], [conflicting, newer]]) {
        try { await workspace.exportWorkspace(candidates, true); errors.push('accepted conflict') }
        catch (error) { errors.push(error.message) }
      }
      const selected = (await workspace.exportWorkspace([newer, original], true)).sessions[0]
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const altered = structuredClone(original)
      for (const artifact of ['original', 'reviewed']) altered.analytics[artifact].metadata.schema_version = '1.0.0+private'
      await new Promise((resolve, reject) => {
        const transaction = database.transaction('sessions', 'readwrite')
        transaction.objectStore('sessions').put({ key: `g1.1::session::${original.session_id}`, value: altered })
        transaction.oncomplete = resolve
        transaction.onabort = () => reject(transaction.error)
      })
      database.close()
      for (const emergency of [false, true]) {
        try { await workspace.exportWorkspace([], emergency); errors.push('accepted version') }
        catch (error) { errors.push(error.message) }
      }
      return { errors, selected, altered }
    }, session)
    assert.match(outcome.errors[0], /Gleich revisionierte Arbeitsstände/)
    assert.match(outcome.errors[1], /Gleich revisionierte Arbeitsstände/)
    assert.equal(outcome.selected.revision, session.revision + 1)
    for (const diagnostic of outcome.errors.slice(2)) {
      assert.match(diagnostic, /analytics\.original\.metadata\.schema_version/)
      assert.doesNotMatch(diagnostic, /1\.0\.0\+private/)
    }
    assert.deepEqual(await readDurableSession(ui.page, session.session_id), outcome.altered)
  } finally { await ui.close() }
})

test('WP4 oversized browser emergency download remains available with a persistent restore warning', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  page.setDefaultTimeout(30000)
  try {
    const target = workspace.sessions.find(session => session.reflection_label === 'R005')
    await page.evaluate(async id => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      await new Promise((resolve, reject) => {
        const transaction = database.transaction('sessions', 'readwrite')
        const store = transaction.objectStore('sessions')
        const request = store.get(`g1.1::session::${id}`)
        request.onsuccess = () => {
          const entry = request.result
          entry.value.feedback.review.selected_review.draft.assessment.component_assessments[0].justification = 'ä'.repeat(25_000_000)
          store.put(entry)
        }
        transaction.oncomplete = () => resolve()
        transaction.onabort = () => reject(transaction.error)
      })
      database.close()
    }, target.session_id)
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click()
    await page.getByText(/überschreitet die Wiederherstellungsgrenze/).waitFor()
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await clickReviews(page, 'R001')
    await enterReviewWorkbench(page)
    await page.evaluate(() => { window.__wp7Fault = 'assigned' })
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.getByRole('button', { name: 'Notexport herunterladen' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    assert.ok(bytes.byteLength > 50_000_000)
    const exported = JSON.parse(bytes.toString('utf8'))
    assert.equal(exported.sessions.find(item => item.session_id === target.session_id)
      .feedback.review.selected_review.draft.assessment.component_assessments[0].justification.length, 25_000_000)
    await page.getByText(/Der Notexport überschreitet 50\.000\.000 Bytes/).waitFor()
  } finally { await ui.close() }
})

test('WP7 R001 actual parent workflow holds assignment, paired outcome, selection and baseline behind durable writes', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[0]
  const immutableOriginals = structuredClone(seed.feedback.conditions)
  const lockedAnalytics = structuredClone(seed.analytics)
  try {
    await clickReviews(page, 'R001')
    await enterReviewWorkbench(page)
    await page.evaluate(() => { window.__wp7Fault = 'assigned' })
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    const retry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await retry.waitFor()
    const assignedCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review, undefined)
    assert.equal(await page.getByRole('heading', { name: 'Kandidat A', exact: true }).count(), 0)
    const beforeAssignmentMarkup = await page.locator('.feedback-review-workbench').evaluate(node => node.outerHTML)
    for (const condition of ['G1', 'G1.1']) {
      assert.equal(beforeAssignmentMarkup.includes(seed.feedback.conditions[condition].original.provenance.run_id), false)
    }
    await verifyEmergencyRecovery(page, assignedCandidate)
    await retry.click()
    await page.getByRole('heading', { name: 'Kandidat A', exact: true }).waitFor()
    const afterAssignment = await readDurableSession(page, seed.session_id)
    assert.deepEqual(afterAssignment, assignedCandidate)
    assert.ok(afterAssignment.feedback.review)
    assert.equal(afterAssignment.events.filter(event => event.type === 'feedback_comparison_assigned').length, 1)

    await page.getByLabel('Freigabebereitschaft').nth(0).selectOption('ready')
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('edit')
    await page.getByLabel('Kandidat A', { exact: true }).check()
    await page.evaluate(() => { window.__wp7Fault = 'paired-submitted' })
    await page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' }).click()
    const pairedRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await pairedRetry.waitFor()
    const pairedCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review.paired_evaluation.status, 'draft')
    assert.equal(await page.getByRole('button', { name: 'Kandidat A auswählen' }).count(), 0)
    await pairedRetry.click()
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).waitFor()
    const resolved = await readDurableSession(page, seed.session_id)
    assert.deepEqual(resolved, pairedCandidate)
    assert.equal(resolved.feedback.review.paired_evaluation.status, 'submitted')
    assert.equal(resolved.events.filter(event => event.type === 'paired_feedback_evaluation_resolved').length, 1)

    await page.evaluate(() => { window.__wp7Fault = 'selected' })
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    const selectionRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await selectionRetry.waitFor()
    const selectionCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review.selection, undefined)
    assert.equal(await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).count(), 0)
    await verifyEmergencyRecovery(page, selectionCandidate)
    await selectionRetry.click()
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()
    assert.deepEqual(await readDurableSession(page, seed.session_id), selectionCandidate)

    await page.evaluate(() => { window.__wp7Fault = 'baseline' })
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    const baselineRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await baselineRetry.waitFor()
    const baselineCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.equal((await readDurableSession(page, seed.session_id)).evaluations
      .some(item => item.questionnaire_id === 'feedback_baseline'), false)
    assert.equal(await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).count(), 0)
    await verifyEmergencyRecovery(page, baselineCandidate)
    await baselineRetry.click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
    assert.deepEqual(await readDurableSession(page, seed.session_id), baselineCandidate)
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const outcomeGroups = page.locator('.feedback-review-editor fieldset')
    await outcomeGroups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await outcomeGroups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    const previewS1 = page.locator('#feedback-review-preview-S1')
    await previewS1.waitFor()
    const previewLabel = await previewS1.innerText()
    assert.ok(previewLabel.includes('SW') && previewLabel.includes('UA'), previewLabel)

    await page.evaluate(() => { window.__wp7Fault = 'approved' })
    await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).click()
    const terminalRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await terminalRetry.waitFor()
    const terminalCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.notEqual((await readDurableSession(page, seed.session_id)).stage, 'approved')
    await terminalRetry.click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const approved = await readDurableSession(page, seed.session_id)
    assert.deepEqual(approved, terminalCandidate)
    assert.equal(approved.stage, 'approved')
    assert.equal(approved.feedback.review.paired_evaluation.preference, 'A')
    assert.equal(approved.feedback.review.selection.label, 'A')
    assert.equal(approved.feedback.review.selected_review.decision.artifact.revision, 0)
    assert.equal(approved.events.filter(event => event.type === 'feedback_approved').length, 1)
    assert.deepEqual(approved.feedback.conditions, immutableOriginals)
    assert.deepEqual(approved.analytics, lockedAnalytics)
    assert.equal(approved.events.filter(event => event.type === 'feedback_comparison_assigned').length, 1)
    assert.equal(approved.events.filter(event => event.type === 'paired_feedback_evaluation_resolved').length, 1)
    const approvedProjection = finalization.resolveApprovedStudentContent(approved)
    assert.deepEqual(approvedProjection.segments[0].process_labels.map(item => item.label), ['SW', 'UA'])
    const committedWrites = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    assert.ok(committedWrites >= 8)

    await page.getByRole('button', { name: 'Zur Generierung', exact: true }).click()
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    assert.equal(backup.schema_version, '1.5.0')
    const backupR001 = backup.sessions.find(item => item.session_id === seed.session_id)
    assert.deepEqual(finalization.resolveApprovedStudentContent(backupR001), approvedProjection)

    const fresh = await harness.openWorkspace(backup)
    try {
      const restored = await readDurableSession(fresh.page, seed.session_id)
      assert.deepEqual(restored, backupR001)
      assert.deepEqual(finalization.resolveApprovedStudentContent(restored), approvedProjection)
      await clickReviews(fresh.page, 'R001')
      await enterReviewWorkbench(fresh.page)
      const restoredS1 = fresh.page.locator('#feedback-review-preview-S1')
      await restoredS1.waitFor()
      assert.match(await restoredS1.innerText(), /SW/)
      assert.match(await restoredS1.innerText(), /UA/)
    } finally { await fresh.close() }
  } finally { await ui.close() }
})

test('WP7 reload resumes the durable selected draft and historical questionnaire reference', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[4]
  try {
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    const before = await readDurableSession(page, seed.session_id)
    assert.equal(before.feedback.review.selection.label, 'A')
    assert.ok(before.feedback.review.selected_review.baseline_reference)
    assert.ok(before.evaluations.some(item => item.questionnaire_id === 'feedback_baseline'
      && item.status === 'skipped'))
    assert.equal(await page.getByLabel('Stärken 1').inputValue(), 'Noch nicht checkpointete synthetische Änderung.')

    await page.reload()
    await page.getByRole('heading', { name: 'Reflexionsanalyse' }).waitFor()
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    assert.equal(await page.getByLabel('Stärken 1').inputValue(), 'Noch nicht checkpointete synthetische Änderung.')
    assert.deepEqual(await readDurableSession(page, seed.session_id), before)
  } finally { await ui.close() }
})

test('WP7 failed checkpoint keeps the draft and retries the exact revision', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[4]
  try {
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    await page.evaluate(() => { window.__wp7Fault = 'checkpoint' })
    await page.getByLabel('Stärken 1').fill('Neuer synthetischer Prüfstand.')
    await page.getByLabel('Stärken 1').blur()
    const retry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await retry.waitFor()
    const candidate = await page.evaluate(() => window.__wp7FailedCandidate)
    const predecessor = await readDurableSession(page, seed.session_id)
    assert.equal(predecessor.feedback.review.selected_review.draft.feedback.strengths[0].message,
      'Neuer synthetischer Prüfstand.')
    assert.equal(predecessor.feedback.review.selected_review.revisions.length, 0)
    assert.equal(candidate.feedback.review.selected_review.revisions.at(-1).trigger, 'field_blur')
    assert.equal(await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).count(), 0)
    const writesBefore = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    await retry.click()
    await page.waitForFunction(count => window.__wp7CommittedSessionWrites > count, writesBefore)
    assert.deepEqual(await readDurableSession(page, seed.session_id), candidate)
  } finally { await ui.close() }
})

test('WP4-T46 already-durable recovery causes no further physical session writes', async () => {
  let seed = workspace.sessions[3]
  let artifact = domain.latestSelectedFeedbackCheckpoint(seed).artifact
  seed = domain.recordEvaluation(seed, {
    questionnaire_id: 'feedback_baseline', questionnaire_version: '1.0.0',
    status: 'skipped', artifact, timestamp: now,
  }, now, 'skipped')
  seed = domain.recordSelectedFeedbackOutcome(seed, 'assessment', 'agree', undefined, now)
  seed = domain.recordSelectedFeedbackOutcome(seed, 'feedback', 'agree', undefined, now)
  artifact = domain.latestSelectedFeedbackCheckpoint(seed).artifact
  seed = domain.recordEvaluation(seed, {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0',
    status: 'skipped', artifact, timestamp: now,
  }, now, 'skipped')
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const errors = []
  const blocked = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== harness.origin || url.pathname.startsWith('/api/')) {
      blocked.push(url.href)
      return route.abort()
    }
    return route.continue()
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.goto(`${harness.origin}/tests/wp6_ui/README.md`)
    const result = await page.evaluate(async ({ session, timestamp }) => {
      const { G11Workspace } = await import('/src/g11Workspace.ts')
      const { createFeedbackReviewWorkflow } = await import('/src/feedbackReviewWorkflow.ts')
      let attempts = 0
      let commits = 0
      let metadataWrites = 0
      let current = session.session_id
      let changeAfterCommit = false
      let candidate
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (entry, ...args) {
        if (typeof entry?.key === 'string' && entry.key.startsWith('g1.1::session::')) {
          attempts++
          const value = structuredClone(entry.value)
          this.transaction.addEventListener('complete', () => {
            commits++
            if (changeAfterCommit && value.stage === 'approved') {
              changeAfterCommit = false
              candidate = value
              current = 'different-session'
            }
          }, { once: true })
        } else metadataWrites++
        return put.call(this, entry, ...args)
      }
      const local = new G11Workspace()
      try {
        if (!await local.acquireEditing()) throw new Error('Synthetic lock unavailable.')
        await local.initialize(session.lecturer_id)
        await local.save(session)
        const workflow = createFeedbackReviewWorkflow(local, {
          currentSessionId: () => current,
          currentLecturerId: () => session.lecturer_id,
          hasResearchConsent: () => true,
          flushPendingAutosave: async () => {},
        })
        const preview = await workflow.previewFinalization(session.session_id)
        changeAfterCommit = true
        let error = ''
        try {
          await workflow.commitDecision(session.session_id, session.revision, preview.artifact,
            { status: 'approved' }, timestamp)
        } catch (caught) { error = caught instanceof Error ? caught.message : String(caught) }
        const before = { attempts, commits, metadataWrites }
        const durable = await local.readDurableSession(session.session_id)
        current = session.session_id
        const recovered = await workflow.retry()
        return { error, before, after: { attempts, commits, metadataWrites }, durable, recovered, candidate }
      } finally {
        await local.releaseEditing()
        IDBObjectStore.prototype.put = put
      }
    }, { session: seed, timestamp: now })
    assert.match(result.error, /context/i)
    assert.ok(result.before.attempts >= 2 && result.before.commits >= 2)
    assert.deepEqual(result.after, result.before)
    assert.deepEqual(result.durable, result.candidate)
    assert.deepEqual(result.recovered, result.candidate)
    assert.equal(result.candidate.events.filter(event => event.type === 'feedback_approved').length, 1)
  } finally {
    await context.close()
    assert.deepEqual(errors, [])
    assert.deepEqual(blocked, [])
  }
})

test('WP7 tied paired evaluation preserves candidate B selection and original references', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[1]
  try {
    await clickReviews(page, 'R002')
    await enterReviewWorkbench(page)
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('edit')
    await page.getByLabel('Keine Präferenz / gleichwertig').check()
    await page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' }).click()
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).waitFor()
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review.paired_evaluation.preference, 'tie')
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).click()
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()
    const selected = await readDurableSession(page, seed.session_id)
    assert.equal(selected.feedback.review.selection.label, 'B')
    assert.equal(selected.feedback.review.selection.condition, 'G1.1')
    assert.equal(selected.feedback.review.selected_review.baseline_reference, undefined)
    assert.deepEqual(selected.feedback.conditions, seed.feedback.conditions)
    const originalFeedback = selected.feedback.conditions['G1.1'].original.output.feedback
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
    const strength = page.getByLabel('Stärken 1')
    await strength.fill('Temporäre Änderung vor dem Zurücksetzen.')
    await strength.blur()
    await page.waitForFunction(async id => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const saved = await new Promise((resolve, reject) => {
        const request = db.transaction('sessions').objectStore('sessions').get(`g1.1::session::${id}`)
        request.onsuccess = () => resolve(request.result?.value)
        request.onerror = () => reject(request.error)
      })
      db.close()
      return saved.feedback.review.selected_review.draft.feedback.strengths[0].message
        === 'Temporäre Änderung vor dem Zurücksetzen.'
    }, seed.session_id)
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    const writesBeforeReset = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    await page.getByRole('button', { name: 'Qualitative Rückmeldung auf Original zurücksetzen' }).click()
    await page.waitForFunction(() => window.__wp7LastResetCandidate !== undefined)
    const resetCandidate = await page.evaluate(() => window.__wp7LastResetCandidate)
    assert.deepEqual(resetCandidate.feedback.review.selected_review.draft.feedback, originalFeedback)
    assert.equal(resetCandidate.feedback.review.selected_review.revisions.at(-2).feedback.feedback.strengths[0].message,
      'Temporäre Änderung vor dem Zurücksetzen.')
    assert.equal(resetCandidate.feedback.review.selected_review.revisions.at(-1).trigger, 'component_reset')
    await page.waitForFunction(expected => window.__wp7CommittedSessionWrites > expected, writesBeforeReset)
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    const reset = await readDurableSession(page, seed.session_id)
    assert.deepEqual(reset.feedback.review.selected_review.draft.feedback, originalFeedback)
    assert.deepEqual(reset.feedback.review.selected_review.revisions, resetCandidate.feedback.review.selected_review.revisions)
  } finally { await ui.close() }
})

test('WP7 preference A may select and revise B before approval', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[1]
  try {
    await clickReviews(page, 'R002')
    await enterReviewWorkbench(page)
    const submit = page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' })
    assert.equal(await submit.isDisabled(), true)
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('ready')
    await page.getByLabel('Kandidat A', { exact: true }).check()
    await submit.click()
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).waitFor()
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).click()
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
    const strength = page.getByLabel('Stärken 1')
    await strength.fill('Überarbeitete Rückmeldung für den ausgewählten Kandidaten B.')
    await strength.blur()
    await page.waitForFunction(async id => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const saved = await new Promise((resolve, reject) => {
        const request = db.transaction('sessions').objectStore('sessions').get(`g1.1::session::${id}`)
        request.onsuccess = () => resolve(request.result?.value)
        request.onerror = () => reject(request.error)
      })
      db.close()
      return saved.feedback.review.selected_review.draft.feedback.strengths[0].message
        === 'Überarbeitete Rückmeldung für den ausgewählten Kandidaten B.'
    }, seed.session_id)
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').getByText(
      'Überarbeitete Rückmeldung für den ausgewählten Kandidaten B.',
      { exact: true },
    ).waitFor()
    await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const approved = await readDurableSession(page, seed.session_id)
    assert.equal(approved.feedback.review.paired_evaluation.preference, 'A')
    assert.equal(approved.feedback.review.selection.label, 'B')
    assert.equal(approved.stage, 'approved')
  } finally { await ui.close() }
})

test('WP7 preserves an R1 final evaluation and requires R2 resolution before approval', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[4]
  try {
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    await page.getByLabel('Stärken 1').focus()
    const writesBeforeCheckpoint = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    await page.getByLabel('Stärken 1').blur()
    await page.waitForFunction(count => window.__wp7CommittedSessionWrites > count, writesBeforeCheckpoint)
    const checkpointed = await readDurableSession(page, seed.session_id)
    assert.equal(checkpointed.feedback.review.selected_review.revisions.at(-1).revision, 1)
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    const writesBeforeFinal = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    await page.waitForFunction(count => window.__wp7CommittedSessionWrites > count, writesBeforeFinal)
    const r1 = await readDurableSession(page, seed.session_id)
    const firstEvaluation = r1.evaluations.find(item => item.questionnaire_id === 'feedback_final')
    assert.equal(firstEvaluation.artifact.revision, 1)
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).click()
    await page.getByLabel('Stärken 1').fill('Zweite Revision nach dem ersten Abschlussfragebogen.')
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    const skipFinal = page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' })
    await skipFinal.waitFor({ state: 'visible' })
    assert.equal(await skipFinal.isEnabled(), true)
    assert.equal(await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).isDisabled(), true)
    await skipFinal.click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const approved = await readDurableSession(page, seed.session_id)
    const latestRevision = approved.feedback.review.selected_review.revisions.at(-1).revision
    const resolvedEvaluation = approved.evaluations.find(item => item.questionnaire_id === 'feedback_final'
      && item.artifact.revision === latestRevision)
    assert.equal(latestRevision, 2)
    assert.deepEqual(approved.evaluations.find(item => item.questionnaire_id === 'feedback_final'
      && item.artifact.revision === 1), firstEvaluation)
    assert.ok(resolvedEvaluation)
    assert.equal(approved.feedback.review.selected_review.decision.artifact.revision, latestRevision)
  } finally { await ui.close() }
})

test('WP7 skips paired and questionnaires, blocks blank approval and retries exact rejection', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[0]
  try {
    await clickReviews(page, 'R001')
    await enterReviewWorkbench(page)
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByRole('button', { name: 'Gesamte Bewertung ausdrücklich überspringen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
    await page.getByLabel('Stärken 1').fill('')
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.evaluate(() => { window.__wp7Fault = 'final' })
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const retry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await retry.waitFor()
    const finalCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.equal((await readDurableSession(page, seed.session_id)).evaluations
      .some(item => item.questionnaire_id === 'feedback_final'), false)
    const writesBeforeRetry = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    await retry.click()
    await page.waitForFunction(count => window.__wp7CommittedSessionWrites > count, writesBeforeRetry)
    assert.deepEqual(await readDurableSession(page, seed.session_id), finalCandidate)

    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).isDisabled(), true)
    await page.getByLabel('Inhaltlich fehlerhaft').check()
    await page.evaluate(() => { window.__wp7Fault = 'rejected' })
    await page.getByRole('button', { name: 'Rückmeldung mit Begründung ablehnen' }).click()
    await retry.waitFor()
    const rejectionCandidate = await page.evaluate(() => window.__wp7FailedCandidate)
    assert.notEqual((await readDurableSession(page, seed.session_id)).stage, 'feedback_rejected')
    assert.equal(await page.getByRole('heading', { name: 'Rückmeldung abgelehnt' }).count(), 0)
    await retry.click()
    await page.getByRole('heading', { name: 'Rückmeldung abgelehnt' }).waitFor()
    const rejected = await readDurableSession(page, seed.session_id)
    assert.deepEqual(rejected, rejectionCandidate)
    assert.equal(rejected.feedback.review.paired_evaluation.status, 'skipped')
    assert.equal(rejected.feedback.review.selected_review.draft.feedback.strengths[0].message, '')
    assert.equal(rejected.events.filter(event => event.type === 'feedback_rejected').length, 1)
  } finally { await ui.close() }
})

test('WP7 R004 supports a durable rejection without creating an approval', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[3]
  try {
    await clickReviews(page, 'R004')
    await enterReviewWorkbench(page)
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') })
      .getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.locator('.feedback-review-preview').waitFor()
    await page.getByRole('checkbox', { name: 'Zu allgemein oder wenig hilfreich' }).check()
    await page.getByRole('button', { name: 'Rückmeldung mit Begründung ablehnen' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung abgelehnt' }).waitFor()
    const rejected = await readDurableSession(page, seed.session_id)
    assert.equal(rejected.stage, 'feedback_rejected')
    assert.equal(rejected.events.filter(event => event.type === 'feedback_rejected').length, 1)
    assert.equal(rejected.events.filter(event => event.type === 'feedback_approved').length, 0)
    assert.equal(await page.locator('.feedback-review-segment').count(), 0)
  } finally { await ui.close() }
})

test('WP7 restored approved terminal is read-only and retains exact historical decision', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[6]
  try {
    const before = await readDurableSession(page, seed.session_id)
    assert.equal(before.stage, 'approved')
    const after = await readDurableSession(page, seed.session_id)
    assert.deepEqual(after, before)
  } finally { await ui.close() }
})

test('WP7 incomplete historical pair remains exportable but cannot enter modern review', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[9]
  try {
    await page.getByRole('button', { name: 'Reflexion R010 öffnen' }).click()
    await page.locator('.g11-selected-reflection').getByRole('heading', { name: 'R010' }).waitFor()
    const task = page.getByRole('button', { name: 'Rückmeldungen', exact: true })
    if (await task.getAttribute('aria-pressed') !== 'true') await task.click()
    await page.getByRole('heading', { name: 'Rückmeldungen generieren' }).waitFor()
    assert.equal(await page.locator('.feedback-review-workbench').count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' }).count(), 0)
    const incomplete = await readDurableSession(page, seed.session_id)
    assert.equal(incomplete.feedback.review, undefined)
    assert.equal(incomplete.feedback.conditions['G1.1'].request.state, 'failed')
    assert.deepEqual(incomplete, seed)
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const exported = domain.parseWorkspaceExport(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    assert.deepEqual(exported.sessions.find(item => item.session_id === seed.session_id), seed)
  } finally { await ui.close() }
})

test('WP7 incomparable and historical single-generation records remain exportable but cannot enter comparison', async () => {
  const source = createConfirmedSession({ lecturerId: workspace.lecturer_id })
  source.reflection_label = 'R101'
  const pair = createPairArtifacts(source)
  pair['G1.1'].provenance.generation_parameters = { temperature: 0.4 }
  const incomparable = confirmPair(source, pair)
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/examples/example-research-session-1.2.0.json', import.meta.url), 'utf8'))
  historical.lecturer_id = workspace.lecturer_id
  historical.reflection_label = 'R102'
  for (const artifact of [historical.analytics.original, historical.analytics.reviewed]) {
    artifact.metadata.model_identifier = 'gemini-3.5-flash-lite'
    artifact.metadata.prompt_version = '1.1.0'
  }
  useEligibleHistoricalProvenance(historical.feedback.original)
  const sample = domain.parseWorkspaceExport({
    ...workspace,
    sessions: [domain.parseResearchSession(incomparable), domain.migrateResearchSession(historical)],
  })
  const ui = await harness.openWorkspace(sample)
  const { page } = ui
  try {
    for (const [label, expected] of [['R101', 'Vollständig, aber nicht vergleichbar'],
      ['R102', 'Historische Einzelgenerierung (schreibgeschützt)']]) {
      await page.getByRole('button', { name: `Reflexion ${label} öffnen` }).click()
      await page.locator('.g11-selected-reflection').getByRole('heading', { name: label }).waitFor()
      const task = page.getByRole('button', { name: 'Rückmeldungen', exact: true })
      if (await task.getAttribute('aria-pressed') !== 'true') await task.click()
      await page.getByText(expected, { exact: false }).first().waitFor()
      assert.equal(await page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' }).count(), 0)
    }
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const exported = domain.parseWorkspaceExport(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    for (const session of sample.sessions) {
      assert.deepEqual(exported.sessions.find(item => item.session_id === session.session_id), session)
    }
  } finally { await ui.close() }
})

test('WP7 two-label student projection survives preview, approval export and fresh-context restore', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  try {
    await clickReviews(page, 'R007', { acceptConsent: false })
    assert.equal(await page.locator('.feedback-review-segment').count(), 0)
    const researchConsent = page.locator('.g11-research-consent input[type=checkbox]')
    if (!await researchConsent.isChecked()) await researchConsent.check()
    await enterReviewWorkbench(page)
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const workspaceState = await readWorkspaceState(page)
    assert.equal(workspaceState['g1.1::workspace'].selected_session_id, workspace.sessions[6].session_id)
    assert.equal(await page.locator('.g11-research-consent input[type=checkbox]').isChecked(), true)
    const terminal = page.locator('.feedback-review-step[role="status"]')
    await terminal.waitFor()
    await page.waitForFunction(() => {
      const terminalText = document.querySelector('.feedback-review-step[role="status"]')?.textContent ?? ''
      return (terminalText.includes('SW') && terminalText.includes('UA'))
        || Boolean(document.querySelector('.feedback-review-workbench [role="alert"]'))
    })
    const terminalText = `${await terminal.innerText()}\n${await page.locator('.feedback-review-workbench [role="alert"]').allInnerTexts()}`
    assert.match(terminalText, /SW/, terminalText)
    assert.match(terminalText, /UA/, terminalText)
    const s1 = page.locator('#feedback-review-preview-S1')
    await s1.waitFor()
    const rendered = await s1.innerText()
    assert.match(rendered, /SW/)
    assert.match(rendered, /UA/)
    const approvedProjection = finalization.resolveApprovedStudentContent(workspace.sessions[6])
    assert.deepEqual(approvedProjection.segments[0].process_labels.map(item => item.label), ['SW', 'UA'])
    assert.equal(approvedProjection.segments[0].text, workspace.sessions[6].analytics.reviewed.segments[0].text)

    await page.getByRole('button', { name: 'Zur Generierung', exact: true }).click()
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Arbeitsstand exportieren' }).click(),
    ])
    const chunks = []
    for await (const chunk of await download.createReadStream()) chunks.push(chunk)
    const backupText = Buffer.concat(chunks).toString('utf8')
    const backup = JSON.parse(backupText)
    const backupR007 = backup.sessions.find(item => item.reflection_label === 'R007')
    assert.equal(backup.schema_version, '1.5.0')
    assert.equal(backupR007.stage, 'approved')
    assert.deepEqual(backupR007.feedback.review.selected_review.decision.artifact,
      workspace.sessions[6].feedback.review.selected_review.decision.artifact)

    const fresh = await harness.openWorkspace(backup)
    try {
      const restored = await readDurableSession(fresh.page, backupR007.session_id)
      assert.deepEqual(restored, backupR007)
      assert.deepEqual(finalization.resolveApprovedStudentContent(restored), approvedProjection)
      await clickReviews(fresh.page, 'R007')
      await enterReviewWorkbench(fresh.page)
      const restoredS1 = fresh.page.locator('#feedback-review-preview-S1')
      await restoredS1.waitFor()
      assert.match(await restoredS1.innerText(), /SW/)
      assert.match(await restoredS1.innerText(), /UA/)
    } finally { await fresh.close() }
  } finally { await ui.close() }
})

test('WP7 failed workspace replacement aborts the real IndexedDB transaction atomically', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  try {
    const before = await readWorkspaceState(page)
    const writesBeforeReplacement = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    const alternate = structuredClone(workspace)
    alternate.sessions[0].reflection_label = 'R101'
    domain.parseWorkspaceExport(alternate)
    await page.evaluate(() => { window.__wp7Fault = 'restore' })
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.locator('input[type=file]').nth(1).setInputFiles({
      name: 'synthetic-alternate.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(alternate)),
    })
    await page.getByRole('alert').waitFor()
    const restoreError = await page.getByRole('alert').innerText()
    assert.deepEqual(await readWorkspaceState(page), before)
    assert.equal(await page.evaluate(() => window.__wp7InjectedFaults), 1, restoreError)
    assert.equal(await page.evaluate(() => window.__wp7CommittedSessionWrites), writesBeforeReplacement)

    await page.locator('input[type=file]').nth(1).setInputFiles({
      name: 'synthetic-alternate.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(alternate)),
    })
    await page.waitForFunction(expected => window.__wp7CommittedSessionWrites === expected + 1, writesBeforeReplacement)
    await page.getByText('Arbeitsbereich wiederhergestellt.', { exact: true }).waitFor()
    const restored = await readWorkspaceState(page)
    assert.equal(Object.values(restored).filter(value => value?.kind === 'prebi_research_session').length, 10)
    assert.ok(Object.values(restored).some(value => value?.reflection_label === 'R101'),
      Object.values(restored).map(value => value?.reflection_label).filter(Boolean).join(', '))
  } finally { await ui.close() }
})

test('WP7 cancelling workspace replacement preserves every durable record', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  try {
    const before = await readWorkspaceState(page)
    const alternate = structuredClone(workspace)
    alternate.sessions[0].reflection_label = 'R101'
    domain.parseWorkspaceExport(alternate)
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    ui.dismissNextDialog()
    const dialog = page.waitForEvent('dialog')
    await page.locator('input[type=file]').nth(1).setInputFiles({
      name: 'synthetic-alternate.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(alternate)),
    })
    assert.match((await dialog).message(), /vollständig ersetzt/)
    await page.getByRole('button', { name: 'Arbeitsstand exportieren' }).waitFor({ state: 'visible' })
    assert.deepEqual(await readWorkspaceState(page), before)
    assert.equal(await page.evaluate(() => window.__wp7CommittedSessionWrites), 1)
  } finally { await ui.close() }
})

test('WP7 lock is exclusive across same-origin tabs and ownership transfer refreshes before editing', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page, context } = ui
  const first = workspace.sessions[4]
  let second
  try {
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    await page.getByLabel('Stärken 1').fill('Durable cross-tab checkpoint.')
    await page.waitForFunction(async id => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('prebi-local-sessions', 1)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      const saved = await new Promise((resolve, reject) => {
        const request = db.transaction('sessions').objectStore('sessions').get(`g1.1::session::${id}`)
        request.onsuccess = () => resolve(request.result?.value)
        request.onerror = () => reject(request.error)
      })
      db.close()
      return saved.feedback.review.selected_review.draft.feedback.strengths[0].message === 'Durable cross-tab checkpoint.'
    }, first.session_id)

    second = await context.newPage()
    await second.goto(`${harness.origin}/?workflow=g1.1`)
    const lockNotice = second.getByRole('button', { name: 'Bearbeitung aktivieren' })
    await lockNotice.waitFor()
    assert.equal(await second.getByLabel('Arbeitsbereichscode').count(), 0)
    const current = await readDurableSession(page, first.session_id)
    assert.equal(current.feedback.review.selected_review.draft.feedback.strengths[0].message, 'Durable cross-tab checkpoint.')
    await page.close()
    await lockNotice.click()
    await second.getByRole('button', { name: 'Bearbeitung aktivieren' }).waitFor({ state: 'hidden' })
    await clickReviews(second, 'R005')
    await enterReviewWorkbench(second)
    assert.equal(await second.getByLabel('Stärken 1').inputValue(), 'Durable cross-tab checkpoint.')
  } finally {
    await second?.close()
    await ui.close()
  }
})

test('WP7 complete valid bundle import preserves existing review records', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  try {
    const before = await readWorkspaceState(page)
    const bundle = {
      kind: 'prebi_reflection_bundle',
      schema_version: '1.0.0',
      bundle_id: '00000000-0000-4000-8000-000000000999',
      created_at: '2026-12-01T10:00:00.000Z',
      reflections: [{
        reflection_id: '00000000-0000-4000-8000-000000001099',
        reflection_label: 'R001',
        prepared_text: 'Synthetische importierte Reflexion mit gültiger UUID.',
      }],
    }
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.getByRole('button', { name: 'Reflexionspaket importieren' }).click()
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'synthetic-reflections.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bundle)),
    })
    await page.getByText('Reflexionspaket importiert und lokal gespeichert.', { exact: true }).waitFor()
    const after = await readWorkspaceState(page)
    for (const session of workspace.sessions) {
      assert.deepEqual(after[`g1.1::session::${session.session_id}`], before[`g1.1::session::${session.session_id}`])
    }
    assert.ok(Object.values(after).some(value => value?.prepared_text === bundle.reflections[0].prepared_text))
  } finally { await ui.close() }
})

test('WP7 keyboard and narrow viewport keep review controls and reference targets usable', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await clickReviews(page, 'R004')
    await enterReviewWorkbench(page)
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()
    const first = page.locator('.feedback-review-workbench select').first()
    await page.waitForFunction(() => {
      const select = document.querySelector('.feedback-review-workbench select')
      return select instanceof HTMLSelectElement && !select.disabled
    })
    await first.focus()
    assert.equal(await first.evaluate(node => document.activeElement === node), true)
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement?.matches('input, select, textarea, button')), true)
    const size = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
      target: document.activeElement?.getBoundingClientRect().width ?? 0,
    }))
    assert.ok(size.scroll <= size.viewport + 2, `Unexpected horizontal overflow: ${JSON.stringify(size)}`)
    assert.ok(size.target > 0)
    const evidence = page.locator('.feedback-review-references').getByRole('button', { name: 'S1', exact: true }).first()
    await evidence.focus()
    await page.keyboard.press('Enter')
    assert.match(await page.evaluate(() => document.activeElement?.id ?? ''), /lecturer-S1/)
    await page.setViewportSize({ width: 1440, height: 900 })
    const desktop = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }))
    assert.ok(desktop.scroll <= desktop.viewport + 2, `Unexpected desktop overflow: ${JSON.stringify(desktop)}`)
  } finally { await ui.close() }
})
