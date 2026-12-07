import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const { projectStudentFeedback, projectAnnotatedStudentFeedback } = require(process.env.PREBI_STUDENT_FEEDBACK_PROJECTION_MODULE)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const corrections = require(process.env.PREBI_ANALYTICS_CORRECTION_DOMAIN_MODULE)

test('CR01 projects complete Unicode segments, uncertainty and ordered evidence without internal metadata', () => {
  const texts = ['  A🌱\r\n', 'e\u0301\n\n', 'Ende  ']
  let offset = 0
  const analytics = {
    document_text: texts.join(''),
    provenance: 'PRIVATE',
    segments: texts.map((text, index) => {
      const start = offset
      offset += Array.from(text).length
      return {
        segment_id: ['s9', 's3', 's15'][index], order: index,
        text, char_offset_start: start, char_offset_end: offset,
        scope: ['in_scope', 'out_of_scope', 'uncertain'][index],
        scope_confidence: index === 2 ? 'uncertain' : 'confirmed',
        boundary_uncertainty: index === 1 ? 'PRIVATE boundary reason' : null,
        process_labels: index === 0 ? [] : index === 1
          ? [{ label: 'SW', confidence: 'confirmed', source: 'PRIVATE', explanation: null }]
          : ['SW', 'UA', 'HA'].map(label => ({ label, confidence: 'uncertain', explanation: 'PRIVATE' })),
        edit_history: ['PRIVATE'],
      }
    }),
  }
  const feedback = {
    strengths: [{ message: '  Feedback 🌱\r\n', evidence_segment_ids: ['s15', 's9'] }],
    weaknesses: [{ message: 'No references' }, { message: 'Empty', evidence_segment_ids: [] }],
  }
  const before = structuredClone({ analytics, feedback })
  const content = projectAnnotatedStudentFeedback(feedback, analytics)
  assert.equal(content.segments.map(item => item.text).join(''), analytics.document_text)
  assert.deepEqual(content.segments.map(item => item.display_id), ['S1', 'S2', 'S3'])
  assert.deepEqual(content.segments.map(item => item.process_labels.length), [0, 1, 3])
  assert.deepEqual(content.segments.map(item => item.scope), ['in_scope', 'out_of_scope', 'uncertain'])
  assert.equal(content.segments[1].boundary_uncertain, true)
  assert.equal(content.segments[2].scope_confidence, 'uncertain')
  assert.equal(content.segments[2].process_labels[0].confidence, 'uncertain')
  assert.deepEqual(content.sections[0].items[0], { message: '  Feedback 🌱\r\n', references: ['S3', 'S1'] })
  assert.deepEqual(content.sections[1].items.map(item => item.references), [[], []])
  for (const excluded of ['PRIVATE', 's9', 's3', 's15', 'segment_id', 'evidence_segment_ids', 'edit_history']) {
    assert.equal(JSON.stringify(content).includes(excluded), false)
  }
  assert.deepEqual({ analytics, feedback }, before)
  assert.deepEqual(projectAnnotatedStudentFeedback(feedback, analytics), content)
})

test('CR01 projection rejects dangling, duplicate and cross-reflection evidence and broken boundaries', () => {
  const analytics = {
    document_text: '🌱x', segments: [{
      segment_id: 's7', order: 0, text: '🌱x', char_offset_start: 0, char_offset_end: 2,
      scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertainty: null, process_labels: [],
    }],
  }
  for (const ids of [['s8'], ['s7', 's7'], ['other-reflection-id']]) {
    assert.throws(() => projectAnnotatedStudentFeedback({ strengths: [{ message: 'Text', evidence_segment_ids: ids }] }, analytics), /evidence/)
  }
  const broken = structuredClone(analytics)
  broken.segments[0].char_offset_end = 3
  assert.throws(() => projectAnnotatedStudentFeedback({}, broken), /complete reflection|segments/)
  const duplicate = structuredClone(analytics)
  duplicate.segments.push({ ...duplicate.segments[0], order: 1, char_offset_start: 2, char_offset_end: 3, text: 'x' })
  duplicate.document_text += 'x'
  assert.throws(() => projectAnnotatedStudentFeedback({}, duplicate), /unique/)
})

test('CR01 display IDs follow validated order after real segment splits and merges', () => {
  const source = createConfirmedSession({ text: 'A🌱B C' }).analytics.original
  source.next_segment_number = 9
  const classification = {
    scope: 'in_scope', scope_confidence: 'confirmed', scope_explanation: null,
    boundary_uncertainty: null, process_labels: [],
  }
  const working = corrections.transitionToWorking(source)
  const split = corrections.splitSegment(working, 's1', 2, classification, classification, { actor: 'synthetic', timestamp: now })
  const splitAgain = corrections.splitSegment(split, 's9', 1, classification, classification, { actor: 'synthetic', timestamp: now })
  const merged = corrections.mergeSegments(splitAgain, 's1', 's9', classification, { actor: 'synthetic', timestamp: now })
  assert.deepEqual(merged.segments.map(item => item.segment_id), ['s1', 's10'])
  const result = projectAnnotatedStudentFeedback({
    strengths: [{ message: 'Mapped', evidence_segment_ids: ['s10', 's1'] }],
  }, merged)
  assert.deepEqual(result.segments.map(item => item.display_id), ['S1', 'S2'])
  assert.equal(result.segments.map(item => item.text).join(''), source.document_text)
  assert.deepEqual(result.sections[0].items[0].references, ['S2', 'S1'])
  assert.throws(() => projectAnnotatedStudentFeedback({
    strengths: [{ message: 'Retired', evidence_segment_ids: ['s9'] }],
  }, merged), /evidence/)
})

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
