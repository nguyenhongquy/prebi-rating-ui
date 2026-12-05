import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const review = require(process.env.PREBI_ANALYTICS_REVIEW_DRAFT_MODULE)

const actor = 'synthetic-wp5-reviewer'
const timestamp = '2026-12-01T10:00:00.000Z'

function classification(overrides = {}) {
  return {
    scope: 'in_scope',
    scope_confidence: 'confirmed',
    scope_explanation: null,
    boundary_uncertainty: null,
    process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
    ...overrides,
  }
}

function artifact(text = 'Alpha 😀e\u0301 family 👩‍👩‍👧‍👦!\r\n  ') {
  return {
    document_id: 'synthetic-wp5-reference',
    original_text: text,
    document_text: text,
    segments: [{
      ...classification(),
      segment_id: 's1',
      text,
      char_offset_start: 0,
      char_offset_end: Array.from(text).length,
      order: 0,
      edit_history: [],
    }],
    state: 'original',
    metadata: {
      schema_version: '1.0.0',
      codebook_version: '0.2.0',
      prompt_version: '1.1.0',
      model_identifier: 'synthetic-wp5-reference',
      analysis_timestamp: timestamp,
    },
    next_segment_number: 2,
  }
}

function sessionWith(source = artifact()) {
  const session = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session.json', import.meta.url), 'utf8'))
  source.document_id = session.reflection_id
  session.prepared_text = source.original_text
  session.feedback = null
  session.evaluations = []
  session.revision = 8
  session.updated_at = timestamp
  session.stage = 'analytics_review'
  session.analytics = {
    original: source,
    reviewed: null,
    confirmed_at: null,
    locked_at: null,
    source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
    source_schema_version: '1.0.0',
    source_model_version: '0.2.0',
  }
  session.analytics_request = {
    state: 'succeeded',
    attempt_id: 'wp5-test-attempt',
    started_at: timestamp,
    finished_at: timestamp,
    safe_error_category: null,
  }
  session.events = [
    { sequence: 1, timestamp, type: 'reflection_prepared', details: { preparation_method: 'manual' } },
    { sequence: 2, timestamp, type: 'analytics_requested', details: { attempt_id: 'wp5-test-attempt' } },
    { sequence: 3, timestamp, type: 'analytics_succeeded', details: { attempt_id: 'wp5-test-attempt' } },
  ]
  return session
}

test('WP5 classification draft applies through guarded production transition and preserves attribution', () => {
  const session = sessionWith()
  const original = structuredClone(session.analytics.original)
  const draft = review.createClassificationDraft(session, 's1')
  assert.equal(Object.hasOwn(draft, 'rationale'), false)
  draft.classification.scope = 'out_of_scope'
  draft.classification.process_labels.push({ label: 'UA', source: 'lecturer', confidence: 'confirmed', explanation: null })

  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)

  assert.equal(updated.revision, session.revision + 1)
  assert.equal(updated.analytics.reviewed.state, 'working')
  assert.equal(updated.analytics.reviewed.segments[0].scope, 'out_of_scope')
  assert.deepEqual(updated.analytics.reviewed.segments[0].process_labels.map(item => item.source), ['llm', 'lecturer'])
  assert.equal(updated.analytics.reviewed.segments[0].edit_history[0].actor, actor)
  assert.equal(updated.analytics.reviewed.segments[0].edit_history[0].rationale, null)
  assert.deepEqual(session.analytics.original, original)
  assert.equal(Object.hasOwn(updated, 'correctionDraft'), false)
})

test('WP5 rejects stale and cross-session drafts without applying them', () => {
  const session = sessionWith()
  const draft = review.createClassificationDraft(session, 's1')
  const stale = { ...session, revision: session.revision + 1 }
  assert.throws(() => review.applyAnalyticsReviewDraft(stale, draft, actor), /changed since|seit Beginn/i)
  assert.throws(() => review.applyAnalyticsReviewDraft({ ...session, session_id: 'another-session' }, draft, actor), /different session|anderen Sitzung/i)
})

test('WP5 split drafts use grapheme boundaries and reject an interior combining-mark position', () => {
  const session = sessionWith(artifact('e\u0301x'))
  const draft = review.createSplitDraft(session, 's1')
  assert.equal(draft.position, null)
  assert.equal(draft.firstClassificationReviewed, false)
  assert.equal(draft.secondClassificationReviewed, false)
  draft.firstClassificationReviewed = true
  draft.secondClassificationReviewed = true
  assert.throws(() => {
    draft.position = 0
    review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  }, /Teilungsstelle/)
  assert.throws(() => {
    draft.position = 3
    review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  }, /Teilungsstelle/)
  draft.position = 1
  assert.throws(() => review.applyAnalyticsReviewDraft(session, draft, actor, timestamp), /grapheme-safe|grapheme-sichere/i)
  draft.position = 2

  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  assert.deepEqual(updated.analytics.reviewed.segments.map(item => item.text), ['e\u0301', 'x'])
  assert.equal(updated.analytics.reviewed.segments.map(item => item.text).join(''), session.prepared_text)
  assert.equal(updated.analytics.reviewed.segments[1].process_labels[0].source, 'lecturer')
})

test('WP5 split review acknowledgements reset only when their boundary or classification changes', () => {
  const text = 'e\u0301x 👩‍👩‍👧‍👦 stays exact.\nSecond line.'
  const session = sessionWith(artifact(text))
  const boundaries = review.splitBoundaryData(text).boundaries.filter(position => position > 0 && position < Array.from(text).length)
  let draft = review.createSplitDraft(session, 's1')

  assert.equal(review.updateSplitClassificationReview(draft, 'first', true, boundaries), draft)
  draft = review.updateSplitPositionDraft(draft, boundaries[0], boundaries)
  draft = review.updateSplitClassificationReview(draft, 'first', true, boundaries)
  draft = review.updateSplitClassificationReview(draft, 'second', true, boundaries)
  assert.equal(draft.firstClassificationReviewed, true)
  assert.equal(draft.secondClassificationReviewed, true)

  const sameBoundary = review.updateSplitPositionDraft(draft, boundaries[0], boundaries)
  assert.equal(sameBoundary, draft)

  draft = review.updateSplitPositionDraft(draft, boundaries[1], boundaries)
  assert.equal(draft.firstClassificationReviewed, false)
  assert.equal(draft.secondClassificationReviewed, false)

  draft = review.updateSplitClassificationReview(draft, 'first', true, boundaries)
  draft = review.updateSplitClassificationReview(draft, 'second', true, boundaries)
  const changedClassification = { ...draft.firstClassification, scope: 'out_of_scope' }
  draft = review.updateSplitClassificationDraft(draft, 'first', changedClassification)
  assert.equal(draft.firstClassificationReviewed, false)
  assert.equal(draft.secondClassificationReviewed, true)

  draft = review.updateSplitClassificationReview(draft, 'first', true, boundaries)
  const semanticNoOp = {
    ...draft.firstClassification,
    process_labels: [...draft.firstClassification.process_labels].reverse().map(label => ({ ...label, source: 'llm' })),
  }
  draft = review.updateSplitClassificationDraft(draft, 'first', semanticNoOp)
  assert.equal(draft.firstClassificationReviewed, true)

  draft = review.updateSplitPositionDraft(draft, Number.MAX_SAFE_INTEGER, boundaries)
  assert.equal(draft.position, null)
  assert.equal(draft.firstClassificationReviewed, false)
  assert.equal(draft.secondClassificationReviewed, false)
  const cannotReviewWithoutBoundary = review.updateSplitClassificationReview(draft, 'first', true, boundaries)
  assert.equal(cannotReviewWithoutBoundary.firstClassificationReviewed, false)
})

test('WP5 split boundaries preserve combining marks, emoji sequences, whitespace, and multiline text exactly', () => {
  const text = 'e\u0301 👩‍👩‍👧‍👦\t first line.\n second  line.'
  const session = sessionWith(artifact(text))
  const data = review.splitBoundaryData(text)
  const codePoints = Array.from(text)
  const emojiStart = codePoints.indexOf('👩')
  const emojiEnd = emojiStart + Array.from('👩‍👩‍👧‍👦').length

  assert.equal(data.available, true)
  assert.ok(data.boundaries.includes(2), 'the combining sequence has a boundary only after the combined grapheme')
  assert.ok(data.boundaries.includes(emojiStart))
  assert.ok(data.boundaries.includes(emojiEnd))
  assert.ok(!data.boundaries.some(position => position > emojiStart && position < emojiEnd))

  for (const position of [2, emojiEnd, codePoints.indexOf('\n') + 1]) {
    const draft = review.createSplitDraft(session, 's1')
    draft.position = position
    draft.firstClassificationReviewed = true
    draft.secondClassificationReviewed = true
    const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
    assert.equal(updated.analytics.reviewed.segments.map(item => item.text).join(''), text)
  }

  const invalidBoundary = review.createSplitDraft(session, 's1')
  invalidBoundary.position = 1
  invalidBoundary.firstClassificationReviewed = true
  invalidBoundary.secondClassificationReviewed = true
  assert.throws(() => review.applyAnalyticsReviewDraft(session, invalidBoundary, actor, timestamp), /grapheme-sichere Teilungsstelle/)
})

test('WP5 splitting preserves CRLF, repeated whitespace, combining marks, emoji, and long segment text', () => {
  const text = 'A\r\n  e\u0301 😀 👨‍👩‍👧‍👦Z'
  const session = sessionWith(artifact(text))
  const draft = review.createSplitDraft(session, 's1')
  const boundaries = require(process.env.PREBI_ANALYTICS_CORRECTION_DOMAIN_MODULE).graphemeBoundaries(text)
  const codePoints = Array.from(text)
  assert.equal(draft.position, null)
  assert.ok(boundaries.every(position => position >= 0 && position <= codePoints.length))
  assert.equal(boundaries.includes(codePoints.indexOf('\n')), false)
  assert.equal(boundaries.includes(codePoints.indexOf('\u0301')), false)
  assert.equal(boundaries.includes(codePoints.indexOf('‍')), false)
  for (const boundary of boundaries.slice(1, -1)) {
    assert.equal(
      codePoints.slice(0, boundary).join('') + codePoints.slice(boundary).join(''),
      text,
    )
  }
  draft.position = boundaries[Math.floor(boundaries.length / 2)]
  draft.firstClassificationReviewed = true
  draft.secondClassificationReviewed = true
  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  assert.equal(updated.analytics.reviewed.segments.map(item => item.text).join(''), text)

  const longText = 'long segment with whitespace '.repeat(500)
  const longSession = sessionWith(artifact(longText))
  const longDraft = review.createSplitDraft(longSession, 's1')
  assert.equal(longDraft.position, null)
  assert.ok(require(process.env.PREBI_ANALYTICS_CORRECTION_DOMAIN_MODULE).graphemeBoundaries(longText).length > 2)
})

test('WP5 suggests sentence boundaries without trimming and accepts only explicit inherited-classification review', () => {
  const text = 'Erster Satz.  Zweiter Satz!\r\nDritter Satz? Ende.'
  const session = sessionWith(artifact(text))
  const draft = review.createSplitDraft(session, 's1')
  const suggestions = review.sentenceBoundarySuggestions(review.splitBoundaryData(text))
  assert.deepEqual(suggestions.map(position => Array.from(text).slice(0, position).join('')), [
    'Erster Satz.  ',
    'Erster Satz.  Zweiter Satz!\r\n',
    'Erster Satz.  Zweiter Satz!\r\nDritter Satz? ',
  ])
  assert.equal(draft.position, null)
  draft.position = suggestions[0]
  assert.throws(() => review.applyAnalyticsReviewDraft(session, draft, actor, timestamp), /beide Segmente/)
  draft.firstClassificationReviewed = true
  assert.throws(() => review.applyAnalyticsReviewDraft(session, draft, actor, timestamp), /beide Segmente/)
  draft.secondClassificationReviewed = true
  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  assert.equal(updated.analytics.reviewed.segments.map(item => item.text).join(''), text)
})

test('WP5 split availability explains missing boundaries and unavailable Intl.Segmenter', () => {
  assert.deepEqual(review.splitAvailability('😀'), {
    available: false,
    reason: 'Segmentieren ist nicht möglich, weil es keine interne grapheme-sichere Teilungsstelle gibt.',
  })
  const originalSegmenter = Intl.Segmenter
  Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined })
  try {
    const unavailable = review.splitAvailability('Multiple graphemes')
    assert.equal(unavailable.available, false)
    assert.match(unavailable.reason, /Intl\.Segmenter/)
    assert.throws(() => review.createSplitDraft(sessionWith(), 's1'), /Intl\.Segmenter/)
  } finally {
    Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: originalSegmenter })
  }
})

test('WP5 merge draft rejects nonadjacent pairs and resolves history across retired identities once', () => {
  let session = sessionWith(artifact('Alpha beta'))
  let draft = review.createClassificationDraft(session, 's1')
  draft.classification.scope = 'out_of_scope'
  session = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)

  draft = review.createSplitDraft(session, 's1')
  draft.position = 6
  draft.firstClassificationReviewed = true
  draft.secondClassificationReviewed = true
  session = review.applyAnalyticsReviewDraft(session, draft, actor, '2026-12-01T10:01:00.000Z')
  assert.throws(() => review.createMergeDraft(session, 's2', 's1'), /adjacent|benachbarte/)

  draft = review.createClassificationDraft(session, 's2')
  draft.classification.scope = 'in_scope'
  session = review.applyAnalyticsReviewDraft(session, draft, actor, '2026-12-01T10:02:00.000Z')

  const analytics = session.analytics.reviewed
  analytics.segments[1].edit_history.push(analytics.segments[0].edit_history[0])
  assert.deepEqual(
    review.resolveSegmentHistory(analytics, 's2').map(item => item.operation),
    ['reclassified', 'split', 'reclassified'],
  )

  draft = review.createMergeDraft(session, 's1', 's2')
  assert.throws(() => review.applyAnalyticsReviewDraft(session, draft, actor), /Klassifikationskonflikte/)
  draft = review.resolveMergeConflict(draft, 'scope', 'second')
  session = review.applyAnalyticsReviewDraft(session, draft, actor, '2026-12-01T10:03:00.000Z')
  assert.deepEqual(session.analytics.reviewed.segments.map(item => item.segment_id), ['s1'])
  assert.equal(session.analytics.reviewed.segments[0].scope, 'in_scope')
  assert.deepEqual(
    review.resolveSegmentHistory(session.analytics.reviewed, 's1').map(item => item.operation),
    ['reclassified', 'split', 'reclassified', 'merged'],
  )
})

test('WP5 merge requires explicit field-by-field resolution and never silently unions labels', () => {
  const session = sessionWith(artifact('AB'))
  const first = session.analytics.original.segments[0]
  const second = structuredClone(first)
  first.text = 'A'
  first.char_offset_end = 1
  first.scope = 'in_scope'
  first.scope_confidence = 'confirmed'
  first.scope_explanation = null
  first.boundary_uncertainty = null
  first.process_labels = [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }]
  second.segment_id = 's2'
  second.text = 'B'
  second.char_offset_start = 1
  second.char_offset_end = 2
  second.order = 1
  second.scope = 'out_of_scope'
  second.scope_confidence = 'uncertain'
  second.scope_explanation = 'synthetic scope ambiguity'
  second.boundary_uncertainty = 'synthetic boundary uncertainty'
  second.process_labels = [
    { label: 'SW', source: 'llm', confidence: 'uncertain', explanation: 'synthetic label ambiguity' },
    { label: 'UA', source: 'llm', confidence: 'confirmed', explanation: null },
  ]
  session.analytics.original.segments.push(second)
  session.analytics.original.next_segment_number = 3

  let draft = review.createMergeDraft(session, 's1', 's2')
  assert.deepEqual(draft.conflicts.map(conflict => conflict.field).sort(), [
    'boundary_uncertainty',
    'label_SW_confidence',
    'label_SW_explanation',
    'label_UA_membership',
    'scope',
    'scope_confidence',
    'scope_explanation',
  ])
  assert.ok(draft.conflicts.every(conflict => conflict.choice === null))
  assert.deepEqual(draft.classification.process_labels.map(item => item.label), ['SW'])
  assert.throws(
    () => review.applyAnalyticsReviewDraft(session, draft, actor, timestamp),
    /Klassifikationskonflikte/,
  )

  for (const conflict of draft.conflicts) {
    draft = review.resolveMergeConflict(draft, conflict.field, 'second')
  }
  const merged = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  const result = merged.analytics.reviewed.segments[0]
  assert.equal(result.scope, 'out_of_scope')
  assert.equal(result.scope_confidence, 'uncertain')
  assert.equal(result.scope_explanation, 'synthetic scope ambiguity')
  assert.equal(result.boundary_uncertainty, 'synthetic boundary uncertainty')
  assert.deepEqual(result.process_labels.map(item => [item.label, item.confidence, item.explanation, item.source]), [
    ['SW', 'uncertain', 'synthetic label ambiguity', 'lecturer'],
    ['UA', 'confirmed', null, 'lecturer'],
  ])
  assert.equal(result.edit_history.at(-1).operation, 'merged')
  assert.deepEqual(result.edit_history.at(-1).before.map(item => item.segment_id), ['s1', 's2'])
})

test('WP5 semantic no-op does not increment the session revision', () => {
  const session = sessionWith()
  const draft = review.createClassificationDraft(session, 's1')
  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  assert.strictEqual(updated, session)
})
