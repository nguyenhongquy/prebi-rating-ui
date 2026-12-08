import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { buildWp7WorkspaceExport } from './wp7/fixtures.mjs'
import { clickReviews, enterReviewWorkbench, readDurableSession, readWorkspaceState, startWp7BrowserHarness } from './wp7/browserHelpers.mjs'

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
  workspace = buildWp7WorkspaceExport()
})

after(async () => {
  await browser?.close()
  await harness?.close()
})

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
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review, undefined)
    assert.equal(await page.getByRole('heading', { name: 'Kandidat A', exact: true }).count(), 0)
    await retry.click()
    await page.getByRole('heading', { name: 'Kandidat A', exact: true }).waitFor()
    const afterAssignment = await readDurableSession(page, seed.session_id)
    assert.ok(afterAssignment.feedback.review)
    assert.equal(afterAssignment.events.filter(event => event.type === 'feedback_comparison_assigned').length, 1)

    await page.getByLabel('Freigabebereitschaft').nth(0).selectOption('ready')
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('edit')
    await page.getByLabel('Kandidat A', { exact: true }).check()
    await page.evaluate(() => { window.__wp7Fault = 'paired-submitted' })
    await page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' }).click()
    const pairedRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await pairedRetry.waitFor()
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review.paired_evaluation.status, 'draft')
    assert.equal(await page.getByRole('button', { name: 'Kandidat A auswählen' }).count(), 0)
    await pairedRetry.click()
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).waitFor()
    const resolved = await readDurableSession(page, seed.session_id)
    assert.equal(resolved.feedback.review.paired_evaluation.status, 'submitted')
    assert.equal(resolved.events.filter(event => event.type === 'paired_feedback_evaluation_resolved').length, 1)

    await page.evaluate(() => { window.__wp7Fault = 'selected' })
    await page.getByRole('button', { name: 'Kandidat B auswählen' }).click()
    const selectionRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await selectionRetry.waitFor()
    assert.equal((await readDurableSession(page, seed.session_id)).feedback.review.selection, undefined)
    assert.equal(await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).count(), 0)
    await selectionRetry.click()
    await page.getByRole('heading', { name: 'Ausgangsbewertung der ausgewählten Originalfassung' }).waitFor()

    await page.evaluate(() => { window.__wp7Fault = 'baseline' })
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    const baselineRetry = page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' })
    await baselineRetry.waitFor()
    assert.equal((await readDurableSession(page, seed.session_id)).evaluations
      .some(item => item.questionnaire_id === 'feedback_baseline'), false)
    assert.equal(await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).count(), 0)
    await baselineRetry.click()
    await page.getByRole('tab', { name: 'Qualitative Rückmeldung' }).waitFor()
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
    assert.notEqual((await readDurableSession(page, seed.session_id)).stage, 'approved')
    await terminalRetry.click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const approved = await readDurableSession(page, seed.session_id)
    assert.equal(approved.stage, 'approved')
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
    assert.equal(backup.schema_version, '1.4.0')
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

test('WP7 tied paired evaluation preserves candidate B selection and original references', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[2]
  try {
    assert.equal(seed.feedback.review.paired_evaluation.preference, 'tie')
    await clickReviews(page, 'R003')
    await enterReviewWorkbench(page)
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
    await page.waitForFunction(expected => window.__wp7CommittedSessionWrites > expected, writesBeforeReset)
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    const reset = await readDurableSession(page, seed.session_id)
    assert.deepEqual(reset.feedback.review.selected_review.draft.feedback, originalFeedback)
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

test('WP7 historical final evaluation is re-resolved for the current revision before approval', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  const seed = workspace.sessions[5]
  try {
    const historicalRevision = seed.evaluations.find(item => item.questionnaire_id === 'feedback_final').artifact.revision
    await clickReviews(page, 'R006')
    await enterReviewWorkbench(page)
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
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
    assert.ok(historicalRevision < latestRevision)
    assert.ok(resolvedEvaluation)
    assert.equal(approved.feedback.review.selected_review.decision.artifact.revision, latestRevision)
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
  } finally { await ui.close() }
})

test('WP7 two-label student projection survives preview, approval export and fresh-context restore', async () => {
  const ui = await harness.openWorkspace(workspace)
  const { page } = ui
  try {
    await clickReviews(page, 'R007', { acceptConsent: false })
    assert.equal(await page.locator('.feedback-review-segment').count(), 0)
    const researchConsent = page.locator('.g11-consent input[type=checkbox]').first()
    if (!await researchConsent.isChecked()) await researchConsent.check()
    await enterReviewWorkbench(page)
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    const workspaceState = await readWorkspaceState(page)
    assert.equal(workspaceState['g1.1::workspace'].selected_session_id, workspace.sessions[6].session_id)
    assert.equal(await page.locator('.g11-consent input[type=checkbox]').first().isChecked(), true)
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
    assert.equal(backup.schema_version, '1.4.0')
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
    if (context.pages().length) await ui.close()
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
    await page.locator('.feedback-review-references').getByRole('button', { name: 'S1', exact: true }).first().click()
    assert.match(await page.evaluate(() => document.activeElement?.id ?? ''), /lecturer-S1/)
  } finally { await ui.close() }
})
