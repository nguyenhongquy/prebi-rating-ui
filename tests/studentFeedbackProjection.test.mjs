import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const { projectStudentFeedback } = require(process.env.PREBI_STUDENT_FEEDBACK_PROJECTION_MODULE)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

function selectedSession(condition) {
  const session = confirmPair(createConfirmedSession())
  const displayOrder = { A: 'G1', B: 'G1.1' }
  const label = condition === 'G1' ? 'A' : 'B'
  const original = session.feedback.conditions[condition].original
  const generationRunId = original.provenance.run_id
  const reference = { type: 'feedback', condition, generation_run_id: generationRunId, revision: 0 }
  const append = (type, details) => session.events.push({
    sequence: session.events.at(-1).sequence + 1,
    timestamp: now,
    type,
    details,
  })
  session.feedback.review = {
    protocol_id: 'm8_paired_feedback_review',
    protocol_version: '1.0.0',
    display_order: displayOrder,
    assigned_at: now,
    paired_evaluation: { status: 'skipped', skipped_at: now },
    selection: { label, condition, generation_run_id: generationRunId, selected_at: now },
    selected_review: {
      ...domain.initializeSelectedFeedbackReview(session, condition, generationRunId),
      baseline_reference: reference,
    },
  }
  append('feedback_comparison_assigned', { display_order: displayOrder })
  append('paired_feedback_evaluation_resolved', { status: 'skipped' })
  append('feedback_condition_selected', { label, condition, generation_run_id: generationRunId })
  session.evaluations.push({
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: reference,
    timestamp: now,
  })
  append('evaluation_skipped', {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    artifact: reference,
  })
  return domain.parseResearchSession(session)
}

test('WP5-T01–T03, T10: exact sections, fixed order and omission of absent or empty categories', () => {
  const source = {
    suggestions: [{ message: 'Third' }],
    weaknesses: [{ message: 'Second' }],
    strengths: [{ message: 'First' }],
  }
  assert.deepEqual(projectStudentFeedback(source), [
    { category: 'strengths', messages: ['First'] },
    { category: 'weaknesses', messages: ['Second'] },
    { category: 'suggestions', messages: ['Third'] },
  ])
  assert.deepEqual(projectStudentFeedback({ strengths: [], weaknesses: undefined, suggestions: [{ message: 'Kept' }] }), [
    { category: 'suggestions', messages: ['Kept'] },
  ])
  assert.deepEqual(projectStudentFeedback({}), [])
})

test('WP5-T04–T06, T09: preserve exact text, order, duplicates, blank drafts and markup-like strings', () => {
  const messages = ['  Grüße 🌱\r\n下一行  ', '', ' \t ', 'repeat', 'repeat', '<script>alert(1)</script>', '**bold** & [link](url)']
  const projected = projectStudentFeedback({ strengths: messages.map(message => ({ message })) })
  assert.deepEqual(projected, [{ category: 'strengths', messages }])
})

test('WP5-T07–T08: explicit allowlisting excludes evidence and synthetic internal metadata', () => {
  const sentinel = 'INTERNAL_SENTINEL_NOT_FOR_STUDENTS'
  const source = {
    assessment: sentinel,
    provenance: sentinel,
    condition: sentinel,
    generation_run_id: sentinel,
    display_order: sentinel,
    evaluations: sentinel,
    outcomes: sentinel,
    unknown_category: [{ message: sentinel }],
    strengths: [{ message: 'Safe text', evidence_segment_ids: [sentinel], internal: sentinel }],
    weaknesses: [{ message: 'Other text', synthesis: sentinel }],
  }
  const result = projectStudentFeedback(source)
  assert.deepEqual(result, [
    { category: 'strengths', messages: ['Safe text'] },
    { category: 'weaknesses', messages: ['Other text'] },
  ])
  for (const section of result) assert.deepEqual(Object.keys(section).sort(), ['category', 'messages'])
  assert.equal(JSON.stringify(result).includes(sentinel), false)
})

test('WP5-T11–T12: projection is deterministic, nonmutating and returns fresh objects and arrays', () => {
  const source = { strengths: [{ message: 'Original', evidence_segment_ids: ['s1'] }] }
  const before = structuredClone(source)
  const first = projectStudentFeedback(source)
  const second = projectStudentFeedback(source)
  assert.deepEqual(first, second)
  assert.notEqual(first, second)
  assert.notEqual(first[0], second[0])
  assert.notEqual(first[0].messages, second[0].messages)
  first[0].category = 'suggestions'
  first[0].messages.push('Changed')
  first.push({ category: 'weaknesses', messages: [] })
  assert.deepEqual(source, before)
  assert.deepEqual(second, [{ category: 'strengths', messages: ['Original'] }])
})

test('WP5-T13–T14: project selected originals and current drafts for both conditions', () => {
  for (const condition of ['G1', 'G1.1']) {
    const session = selectedSession(condition)
    const other = condition === 'G1' ? 'G1.1' : 'G1'
    const original = domain.selectedFeedbackOriginalProjection(session)
    assert.deepEqual(original.feedback, session.feedback.conditions[condition].original.output.feedback)
    assert.deepEqual(
      projectStudentFeedback(original.feedback),
      projectStudentFeedback(session.feedback.conditions[condition].original.output.feedback),
    )
    const draft = domain.currentSelectedFeedbackDraft(session)
    draft.feedback = { strengths: [{ message: `Selected draft ${condition}` }] }
    const edited = domain.updateSelectedFeedbackDraft(session, draft, now)
    assert.deepEqual(projectStudentFeedback(domain.currentSelectedFeedbackDraft(edited).feedback), [
      { category: 'strengths', messages: [`Selected draft ${condition}`] },
    ])
    assert.notDeepEqual(
      projectStudentFeedback(domain.currentSelectedFeedbackDraft(edited).feedback),
      projectStudentFeedback(edited.feedback.conditions[other].original.output.feedback),
    )
  }
  const unresolved = confirmPair(createConfirmedSession())
  assert.throws(() => domain.currentSelectedFeedbackDraft(unresolved), /initialized modern selected/)
  assert.throws(() => domain.selectedFeedbackOriginalProjection(unresolved), /initialized modern selected/)
  const mismatched = selectedSession('G1')
  mismatched.feedback.review.selection.generation_run_id = 'unsupported-run'
  assert.throws(() => domain.currentSelectedFeedbackDraft(mismatched))
  assert.throws(() => domain.selectedFeedbackOriginalProjection(mismatched))
})

test('WP5-T16–T17: malformed recognized content fails explicitly without leaking values', () => {
  const sentinel = 'PRIVATE_SYNTHETIC_SOURCE_SENTINEL'
  const invalid = [
    null, undefined, [], 'text', 1,
    { strengths: null },
    { strengths: 'not-an-array' },
    { weaknesses: {} },
    { suggestions: [null] },
    { suggestions: [[]] },
    { suggestions: ['message'] },
    { suggestions: [{}] },
    { suggestions: [{ message: null }] },
    { suggestions: [{ message: 42, evidence_segment_ids: [sentinel] }] },
    { strengths: [{ message: sentinel }], weaknesses: [{ message: { secret: sentinel } }] },
    { strengths: new Array(1) },
  ]
  for (const value of invalid) {
    assert.throws(() => projectStudentFeedback(value), error => {
      assert.ok(error instanceof Error)
      assert.equal(error.message.includes(sentinel), false)
      return true
    })
  }
})
