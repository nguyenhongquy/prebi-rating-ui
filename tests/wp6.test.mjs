import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const contracts = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { createFeedbackReviewWorkflow } = require(process.env.PREBI_FEEDBACK_REVIEW_WORKFLOW_MODULE)
const disclosure = require(process.env.PREBI_FEEDBACK_REVIEW_DISCLOSURE_MODULE)

function selectedSession(lecturerId = 'synthetic-lecturer', reflectionLabel = 'R001') {
  const pair = confirmPair(createConfirmedSession({ text: 'Reflection with two evidence labels.', lecturerId }))
  pair.reflection_label = reflectionLabel
  const assigned = contracts.initializeFeedbackReview(pair, now, () => 0)
  const skipped = contracts.skipPairedFeedbackEvaluation(assigned, now)
  const selected = contracts.selectFeedbackCandidate(skipped, 'A', now)
  const selection = selected.feedback.review.selection
  return contracts.recordEvaluation(selected, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: {
      type: 'feedback',
      condition: selection.condition,
      generation_run_id: selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
  }, now, 'skipped')
}

test('WP6-T01: blinded projection keeps every annotation while excluding internal candidate identity', () => {
  const session = confirmPair(createConfirmedSession({ text: 'A two-label reflection segment.' }))
  const segment = session.analytics.reviewed.segments[0]
  segment.scope = 'uncertain'
  segment.scope_confidence = 'uncertain'
  segment.scope_explanation = 'Synthetic uncertain scope.'
  segment.boundary_uncertainty = 'Synthetic uncertain boundary.'
  segment.process_labels = [
    { label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null },
    { label: 'UA', source: 'llm', confidence: 'uncertain', explanation: 'Synthetic uncertainty.' },
  ]
  const assigned = contracts.initializeFeedbackReview(session, now, () => 0)
  const view = disclosure.selectComparisonDisclosure(assigned)
  assert.deepEqual(view.reflection_segments, [{
    display_id: 'S1',
    text: 'A two-label reflection segment.',
    scope: 'uncertain',
    scope_confidence: 'uncertain',
    boundary_uncertain: true,
    process_labels: [
      { label: 'SW', confidence: 'confirmed' },
      { label: 'UA', confidence: 'uncertain' },
    ],
  }])
  const serialized = JSON.stringify(view)
  assert.equal(serialized.includes('provenance'), false)
  assert.equal(serialized.includes('display_order'), false)
  assert.equal(serialized.includes(session.feedback.conditions.G1.original.provenance.run_id), false)
  assert.equal(serialized.includes(session.feedback.conditions['G1.1'].original.provenance.run_id), false)
  assert.equal(serialized.includes('"segment_id"'), false)
})

test('WP6-CR-R06: unselected original is disclosed only after baseline resolution', () => {
  const pair = confirmPair(createConfirmedSession({ text: 'Synthetic reflection.' }))
  const assigned = contracts.initializeFeedbackReview(pair, now, () => 0)
  const selected = contracts.selectFeedbackCandidate(contracts.skipPairedFeedbackEvaluation(assigned, now), 'A', now)
  assert.throws(() => disclosure.selectInformedReviewDisclosure(selected), /exactly resolved/)
  const selection = selected.feedback.review.selection
  const resolved = contracts.recordEvaluation(selected, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: {
      type: 'feedback',
      condition: selection.condition,
      generation_run_id: selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
  }, now, 'skipped')
  const unselected = disclosure.selectInformedReviewDisclosure(resolved).unselected_original
  assert.deepEqual(unselected, disclosure.selectComparisonDisclosure(resolved).candidates[1])
  assert.equal(unselected.label, 'B')
  const serialized = JSON.stringify(unselected)
  assert.equal(serialized.includes('provenance'), false)
  assert.equal(serialized.includes('display_order'), false)
  assert.equal(serialized.includes(resolved.feedback.conditions['G1.1'].original.provenance.run_id), false)
})

test('WP6-T02: component reset is durable, scoped, and creates a meaningful checkpoint', async () => {
  const session = selectedSession()
  const content = contracts.currentSelectedFeedbackDraft(session)
  content.assessment.component_assessments[0].justification = 'Assessment deliberately retained.'
  content.feedback.strengths[0].message = 'Feedback deliberately changed.'
  const edited = contracts.updateSelectedFeedbackDraft(session, content, now)
  const checkpoint = contracts.checkpointSelectedFeedback(edited, 'field_blur', now)

  const values = new Map()
  const storage = {
    async readSession(key) { return structuredClone(values.get(key)) },
    async writeSession(key, value) { values.set(key, structuredClone(value)) },
    async writeSessionsAtomically(entries) {
      for (const entry of entries) values.set(entry.key, structuredClone(entry.value))
    },
    async listSessions(prefix) {
      return [...values].filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, value: structuredClone(value) }))
    },
    async replaceSessions(prefix, entries) {
      for (const key of [...values.keys()]) if (key.startsWith(prefix)) values.delete(key)
      for (const entry of entries) values.set(entry.key, structuredClone(entry.value))
    },
  }
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks: { async request(_name, _options, callback) { return callback({}) } } },
  })

  const workspace = new G11Workspace(storage)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(session.lecturer_id)
  await workspace.save(checkpoint)
  await workspace.select(session.session_id)
  const workflow = createFeedbackReviewWorkflow(workspace, {
    currentSessionId: () => session.session_id,
    currentLecturerId: () => session.lecturer_id,
    hasResearchConsent: () => true,
    flushPendingAutosave: async () => {},
  })
  const reset = await workflow.resetSelectedComponent(session.session_id, checkpoint.revision, 'feedback')
  const original = session.feedback.conditions[session.feedback.review.selection.condition].original
  assert.deepEqual(reset.feedback.review.selected_review.draft.feedback, original.output.feedback)
  assert.equal(reset.feedback.review.selected_review.draft.assessment.component_assessments[0].justification,
    'Assessment deliberately retained.')
  assert.equal(reset.feedback.review.selected_review.revisions.at(-1).trigger, 'component_reset')
  assert.deepEqual(await workspace.readDurableSession(session.session_id), reset)
  await workspace.releaseEditing()
})
