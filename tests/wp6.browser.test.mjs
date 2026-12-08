import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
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

function selectedSession() {
  const pair = confirmPair(createConfirmedSession({ text: 'Synthetic reflection for interaction tests.' }))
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

async function open(session) {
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
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  await page.goto(`${origin}/tests/wp6_ui/harness.html`)
  await page.getByLabel('Stärken 1').waitFor()
  return {
    page,
    async close() {
      await context.close()
      assert.deepEqual(errors, [], 'Unexpected browser errors')
      assert.deepEqual(blockedRequests, [], 'Unexpected external network requests')
    },
  }
}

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
