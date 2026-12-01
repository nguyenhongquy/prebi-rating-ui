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
  draft.classification.scope = 'out_of_scope'
  draft.classification.process_labels.push({ label: 'UA', source: 'lecturer', confidence: 'confirmed', explanation: null })

  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)

  assert.equal(updated.revision, session.revision + 1)
  assert.equal(updated.analytics.reviewed.state, 'working')
  assert.equal(updated.analytics.reviewed.segments[0].scope, 'out_of_scope')
  assert.deepEqual(updated.analytics.reviewed.segments[0].process_labels.map(item => item.source), ['llm', 'lecturer'])
  assert.equal(updated.analytics.reviewed.segments[0].edit_history[0].actor, actor)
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
  assert.equal(draft.position, 2)
  draft.position = 1
  assert.throws(() => review.applyAnalyticsReviewDraft(session, draft, actor, timestamp), /grapheme-safe|grapheme-sichere/i)
  draft.position = 2

  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  assert.deepEqual(updated.analytics.reviewed.segments.map(item => item.text), ['e\u0301', 'x'])
  assert.equal(updated.analytics.reviewed.segments.map(item => item.text).join(''), session.prepared_text)
  assert.equal(updated.analytics.reviewed.segments[1].process_labels[0].source, 'lecturer')
})

test('WP5 merge draft rejects nonadjacent pairs and resolves history across retired identities once', () => {
  let session = sessionWith(artifact('Alpha beta'))
  let draft = review.createClassificationDraft(session, 's1')
  draft.classification.scope = 'out_of_scope'
  session = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)

  draft = review.createSplitDraft(session, 's1')
  draft.position = 6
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
  draft.classification.scope = 'uncertain'
  draft.classification.scope_confidence = 'uncertain'
  draft.classification.scope_explanation = 'synthetic merge conflict resolution'
  assert.throws(() => review.applyAnalyticsReviewDraft(session, draft, actor), /Prüfen und bestätigen/)
  draft.conflictReviewed = true
  session = review.applyAnalyticsReviewDraft(session, draft, actor, '2026-12-01T10:03:00.000Z')
  assert.deepEqual(session.analytics.reviewed.segments.map(item => item.segment_id), ['s1'])
  assert.equal(session.analytics.reviewed.segments[0].scope_explanation, 'synthetic merge conflict resolution')
  assert.deepEqual(
    review.resolveSegmentHistory(session.analytics.reviewed, 's1').map(item => item.operation),
    ['reclassified', 'split', 'reclassified', 'merged'],
  )
})

test('WP5 semantic no-op does not increment the session revision', () => {
  const session = sessionWith()
  const draft = review.createClassificationDraft(session, 's1')
  const updated = review.applyAnalyticsReviewDraft(session, draft, actor, timestamp)
  assert.strictEqual(updated, session)
})
