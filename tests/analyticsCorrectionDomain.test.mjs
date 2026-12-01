import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_ANALYTICS_CORRECTION_DOMAIN_MODULE)
const sessionDomain = require(process.env.PREBI_ANALYTICS_SESSION_CORRECTION_MODULE)
const contracts = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

const fixedTimestamp = '2026-12-01T10:00:00.000Z'
const actor = 'synthetic-wp3-test'

function classification(overrides = {}) {
  return {
    scope: 'in_scope',
    scope_confidence: 'confirmed',
    scope_explanation: null,
    boundary_uncertainty: null,
    process_labels: [],
    ...overrides,
  }
}

function artifact(text = 'Alpha 😀e\u0301 family 👩‍👩‍👧‍👦!\r\n  ') {
  return {
    document_id: 'synthetic-wp3-reference',
    original_text: text,
    document_text: text,
    segments: [{
      ...classification({
        process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
      }),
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
      model_identifier: 'synthetic-reference',
      analysis_timestamp: fixedTimestamp,
    },
    next_segment_number: 2,
  }
}

function sessionWith(original = artifact()) {
  const session = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session.json', import.meta.url), 'utf8'))
  const requestId = 'wp3-test-attempt'
  original.document_id = session.reflection_id
  session.prepared_text = original.original_text
  session.feedback = null
  session.evaluations = []
  session.revision = 8
  session.updated_at = fixedTimestamp
  session.stage = 'analytics_review'
  session.analytics = {
    original,
    reviewed: null,
    confirmed_at: null,
    locked_at: null,
    source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
    source_schema_version: '1.0.0',
    source_model_version: '0.2.0',
  }
  session.analytics_request = {
    state: 'succeeded',
    attempt_id: requestId,
    started_at: fixedTimestamp,
    finished_at: fixedTimestamp,
    safe_error_category: null,
  }
  session.events = [
    { sequence: 1, timestamp: fixedTimestamp, type: 'reflection_prepared', details: { preparation_method: 'manual' } },
    { sequence: 2, timestamp: fixedTimestamp, type: 'analytics_requested', details: { attempt_id: requestId } },
    { sequence: 3, timestamp: fixedTimestamp, type: 'analytics_succeeded', details: { attempt_id: requestId } },
  ]
  return session
}

function actorContext() {
  return { actor, rationale: 'synthetic test correction' }
}

test('WP3 transition creates an independent working artifact', () => {
  const original = artifact()
  const before = structuredClone(original)
  const working = domain.transitionToWorking(original)
  assert.equal(working.state, 'working')
  assert.deepEqual(original, before)
  assert.notStrictEqual(working, original)
  assert.notStrictEqual(working.metadata, original.metadata)
  assert.notStrictEqual(working.segments[0], original.segments[0])
})

test('WP3 transition rejects anything other than a valid original artifact', () => {
  const alreadyWorking = { ...artifact(), state: 'working' }
  assert.throws(() => domain.transitionToWorking(alreadyWorking), /Only original/)
  const invalid = artifact()
  invalid.segments[0].char_offset_end--
  assert.throws(() => domain.transitionToWorking(invalid), /Invalid analytics|offset/)
})

test('WP3 classification change records snapshots and preserves label attribution', () => {
  const working = domain.transitionToWorking(artifact())
  const result = domain.updateClassification(working, 's1', classification({
    scope: 'out_of_scope',
    process_labels: working.segments[0].process_labels,
  }), { actor, timestamp: fixedTimestamp })
  const edit = result.segments[0].edit_history.at(-1)
  assert.equal(result.segments[0].scope, 'out_of_scope')
  assert.equal(edit.operation, 'reclassified')
  assert.deepEqual(edit.before[0].process_labels, [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }])
  assert.deepEqual(edit.after[0].process_labels, edit.before[0].process_labels)
  assert.equal(edit.timestamp, fixedTimestamp)
})

test('WP3 classification semantic no-op returns the same artifact', () => {
  const working = domain.transitionToWorking(artifact())
  const result = domain.updateClassification(working, 's1', classification({
    process_labels: [{ label: 'SW', source: 'lecturer', confidence: 'confirmed', explanation: null }],
  }), { actor })
  assert.strictEqual(result, working)
  assert.equal(result.segments[0].edit_history.length, 0)
})

test('WP3 classification equality is independent of label ordering and source', () => {
  const original = artifact()
  original.segments[0].process_labels.push({ label: 'UA', source: 'llm', confidence: 'confirmed', explanation: null })
  original.next_segment_number = 2
  const working = domain.transitionToWorking(original)
  const result = domain.updateClassification(working, 's1', classification({
    process_labels: [
      { label: 'UA', source: 'lecturer', confidence: 'confirmed', explanation: null },
      { label: 'SW', source: 'lecturer', confidence: 'confirmed', explanation: null },
    ],
  }), { actor })
  assert.strictEqual(result, working)
})

test('WP3 added labels receive lecturer attribution while unchanged labels keep their source', () => {
  const working = domain.transitionToWorking(artifact())
  const result = domain.updateClassification(working, 's1', classification({
    process_labels: [
      { label: 'SW', source: 'lecturer', confidence: 'confirmed', explanation: null },
      { label: 'HA', source: 'llm', confidence: 'confirmed', explanation: null },
    ],
  }), { actor, timestamp: fixedTimestamp })
  assert.deepEqual(result.segments[0].process_labels, [
    { label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null },
    { label: 'HA', source: 'lecturer', confidence: 'confirmed', explanation: null },
  ])
})

test('WP3 changed label confidence is attributed to the lecturer', () => {
  const working = domain.transitionToWorking(artifact())
  const result = domain.updateClassification(working, 's1', classification({
    process_labels: [{
      label: 'SW',
      source: 'llm',
      confidence: 'uncertain',
      explanation: 'Synthetic confidence change',
    }],
  }), { actor, timestamp: fixedTimestamp })
  assert.equal(result.segments[0].process_labels[0].source, 'lecturer')
})

test('WP3 classification rejects duplicate labels and invalid explanations', () => {
  const working = domain.transitionToWorking(artifact())
  assert.throws(() => domain.updateClassification(working, 's1', classification({
    process_labels: [
      { label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null },
      { label: 'SW', source: 'lecturer', confidence: 'confirmed', explanation: null },
    ],
  }), { actor }), /unique/)
  assert.throws(() => domain.updateClassification(working, 's1', classification({
    scope: 'uncertain',
    scope_confidence: 'uncertain',
    scope_explanation: '   ',
  }), { actor }), /nonblank/)
})

test('WP3 classification preserves schema-defaulted fields from historical artifacts', () => {
  const legacy = artifact()
  delete legacy.segments[0].process_labels[0].source
  delete legacy.segments[0].process_labels[0].explanation
  domain.validateAnalytics(legacy)
  const working = domain.transitionToWorking(legacy)
  const result = domain.updateClassification(working, 's1', classification({
    scope: 'out_of_scope',
    process_labels: working.segments[0].process_labels,
  }), { actor, timestamp: fixedTimestamp })
  assert.equal(result.segments[0].process_labels[0].source, 'llm')
  assert.equal(result.segments[0].process_labels[0].explanation, null)
})

test('WP3 session semantic no-op does not initialize, revise, or retimestamp the session', () => {
  const session = sessionWith()
  const result = sessionDomain.applyClassificationCorrection(
    session,
    's1',
    classification({ process_labels: session.analytics.original.segments[0].process_labels }),
    actorContext(),
    { timestamp: fixedTimestamp },
  )
  assert.strictEqual(result, session)
  assert.equal(result.revision, 8)
  assert.equal(result.analytics.reviewed, null)
})

test('WP3 session substantive correction uses one explicit timestamp in history and session', () => {
  const session = sessionWith()
  const result = sessionDomain.applyClassificationCorrection(
    session,
    's1',
    classification({ scope: 'out_of_scope', process_labels: session.analytics.original.segments[0].process_labels }),
    actorContext(),
    { timestamp: fixedTimestamp },
  )
  assert.equal(result.revision, session.revision + 1)
  assert.equal(result.updated_at, fixedTimestamp)
  assert.equal(result.stage, session.stage)
  assert.deepEqual(result.analytics_request, session.analytics_request)
  assert.equal(result.analytics.reviewed.state, 'working')
  assert.equal(result.analytics.reviewed.segments[0].edit_history.at(-1).timestamp, fixedTimestamp)
  assert.equal(session.analytics.reviewed, null)
})

test('WP3 eligibility validates the authoritative source session before a no-op', () => {
  const invalid = sessionWith()
  invalid.analytics.original.document_text = 'tampered'
  assert.throws(() => sessionDomain.applyClassificationCorrection(
    invalid,
    's1',
    classification({ process_labels: invalid.analytics.original.segments[0].process_labels }),
    actorContext(),
  ), /Invalid research session|document_text|Segments/)
})

test('WP3 eligibility rejects prepared-text mismatch before correction', () => {
  const session = sessionWith()
  session.prepared_text += ' changed'
  assert.throws(() => sessionDomain.validateCorrectionEligibility(session), /prepared_text|immutable prepared baseline/)
})

test('WP3 eligibility enforces the read-only policy for reviewed text divergence', () => {
  const session = sessionWith()
  const reviewed = domain.transitionToWorking(session.analytics.original)
  reviewed.segments[0].text = `edited ${reviewed.segments[0].text}`
  reviewed.segments[0].char_offset_end = Array.from(reviewed.segments[0].text).length
  reviewed.document_text = reviewed.segments.map(segment => segment.text).join('')
  session.analytics.reviewed = reviewed
  assert.equal(contracts.isAnalyticsReviewReadOnly(session), true)
  assert.throws(() => sessionDomain.validateCorrectionEligibility(session), /read-only/)
})

test('WP3 eligibility rejects reviewed artifacts not in working state', () => {
  const session = sessionWith()
  session.analytics.reviewed = session.analytics.original
  assert.throws(() => sessionDomain.validateCorrectionEligibility(session), /working|original/)
})

test('WP3 eligibility rejects confirmed and locked analytics', () => {
  for (const field of ['confirmed_at', 'locked_at']) {
    const session = sessionWith()
    session.analytics[field] = fixedTimestamp
    assert.throws(() => sessionDomain.validateCorrectionEligibility(session), /confirmed|locked|appropriate stage/i)
  }
})

test('WP3 split allocates the high-water ID and preserves exact segment history', () => {
  const source = artifact('Alpha beta gamma')
  source.next_segment_number = 9
  const working = domain.transitionToWorking(source)
  working.segments[0].edit_history = [{
    timestamp: fixedTimestamp,
    actor,
    operation: 'reclassified',
    before: [{
      ...classification(),
      segment_id: 's1',
      text: source.original_text,
      char_offset_start: 0,
      char_offset_end: source.original_text.length,
      order: 0,
    }],
    after: [{
      ...classification({ scope: 'out_of_scope' }),
      segment_id: 's1',
      text: source.original_text,
      char_offset_start: 0,
      char_offset_end: source.original_text.length,
      order: 0,
    }],
    rationale: null,
  }]
  const split = domain.splitSegment(
    working,
    's1',
    5,
    classification(),
    classification({ scope: 'out_of_scope' }),
    { actor, timestamp: fixedTimestamp },
  )
  assert.deepEqual(split.segments.map(item => item.segment_id), ['s1', 's9'])
  assert.deepEqual(split.segments.map(item => item.text), ['Alpha', ' beta gamma'])
  assert.equal(split.next_segment_number, 10)
  assert.equal(split.segments[0].edit_history.at(-1).operation, 'split')
  assert.equal(split.segments[1].edit_history.length, 0)
  assert.equal(split.document_text, source.original_text)
  assert.equal(working.segments[0].edit_history.length, 1)
})

test('WP3 split requires an interior code-point position', () => {
  const working = domain.transitionToWorking(artifact('A😀B'))
  assert.throws(() => domain.splitSegment(working, 's1', 0, classification(), classification(), { actor }), /nonempty/)
  assert.throws(() => domain.splitSegment(working, 's1', 3, classification(), classification(), { actor }), /nonempty/)
})

test('WP3 split attributes labels and records the same timestamp as its session operation', () => {
  const source = artifact('Alpha beta')
  const session = sessionWith(source)
  const result = sessionDomain.applySplitCorrection(
    session,
    's1',
    5,
    classification({ process_labels: source.segments[0].process_labels }),
    classification({ process_labels: source.segments[0].process_labels }),
    actorContext(),
    { timestamp: fixedTimestamp },
  )
  const splitEdit = result.analytics.reviewed.segments[0].edit_history.at(-1)
  assert.equal(result.updated_at, fixedTimestamp)
  assert.equal(splitEdit.timestamp, fixedTimestamp)
  assert.equal(result.analytics.reviewed.segments[1].process_labels[0].source, 'lecturer')
})

test('WP3 merge retains the first ID, merges histories, and retires the second ID', () => {
  const source = artifact('left right')
  const firstText = 'left '
  const secondText = 'right'
  source.segments = [
    { ...source.segments[0], text: firstText, char_offset_start: 0, char_offset_end: 5, order: 0 },
    { ...source.segments[0], segment_id: 's4', text: secondText, char_offset_start: 5, char_offset_end: 10, order: 1 },
  ]
  source.document_text = source.original_text
  source.next_segment_number = 5
  const working = domain.transitionToWorking(source)
  const merged = domain.mergeSegments(
    working,
    's1',
    's4',
    classification({ process_labels: [{ label: 'HA', source: 'llm', confidence: 'confirmed', explanation: null }] }),
    { actor, timestamp: fixedTimestamp },
  )
  assert.deepEqual(merged.segments.map(item => item.segment_id), ['s1'])
  assert.equal(merged.segments[0].text, source.original_text)
  assert.equal(merged.next_segment_number, 5)
  assert.equal(merged.segments[0].process_labels[0].source, 'lecturer')
  assert.equal(merged.segments[0].edit_history.at(-1).operation, 'merged')
  assert.deepEqual(merged.segments[0].edit_history.at(-1).before.map(item => item.segment_id), ['s1', 's4'])
})

test('WP3 merge rejects reversed and nonadjacent IDs', () => {
  const source = artifact('one two three')
  source.segments = [
    { ...source.segments[0], segment_id: 's1', text: 'one ', char_offset_start: 0, char_offset_end: 4, order: 0 },
    { ...source.segments[0], segment_id: 's2', text: 'two ', char_offset_start: 4, char_offset_end: 8, order: 1 },
    { ...source.segments[0], segment_id: 's3', text: 'three', char_offset_start: 8, char_offset_end: 13, order: 2 },
  ]
  source.document_text = source.original_text
  source.next_segment_number = 4
  const working = domain.transitionToWorking(source)
  assert.throws(() => domain.mergeSegments(working, 's2', 's1', classification(), { actor }), /adjacent/)
  assert.throws(() => domain.mergeSegments(working, 's1', 's3', classification(), { actor }), /adjacent/)
})

test('WP3 session merge propagates its timestamp into edit history', () => {
  const source = artifact('left right')
  source.segments = [
    { ...source.segments[0], segment_id: 's1', text: 'left ', char_offset_start: 0, char_offset_end: 5, order: 0 },
    { ...source.segments[0], segment_id: 's2', text: 'right', char_offset_start: 5, char_offset_end: 10, order: 1 },
  ]
  source.document_text = source.original_text
  source.next_segment_number = 3
  const session = sessionWith(source)
  const result = sessionDomain.applyMergeCorrection(
    session,
    's1',
    's2',
    classification({ process_labels: [{ label: 'HA', source: 'lecturer', confidence: 'confirmed', explanation: null }] }),
    actorContext(),
    { timestamp: fixedTimestamp },
  )
  assert.equal(result.updated_at, fixedTimestamp)
  assert.equal(result.analytics.reviewed.segments[0].edit_history.at(-1).timestamp, fixedTimestamp)
})

test('WP3 UTF-16 conversion accepts code-point boundaries around supplementary characters', () => {
  const text = 'A😀B'
  assert.equal(domain.utf16ToCodePointOffset(text, 3), 2)
  assert.equal(domain.codePointToUtf16Offset(text, 2), 3)
})

test('WP3 UTF-16 conversion rejects the interior of a surrogate pair', () => {
  assert.throws(() => domain.utf16ToCodePointOffset('A😀B', 2), /surrogate pair/)
})

test('WP3 code-point slicing is separate from grapheme segmentation', () => {
  const text = 'e\u0301x'
  assert.equal(domain.codePointLength(text), 3)
  assert.equal(domain.codePointSlice(text, 0, 1), 'e')
  assert.equal(domain.isGraphemeBoundary(text, 1), false)
  assert.equal(domain.isGraphemeBoundary(text, 2), true)
})

test('WP3 grapheme boundaries keep combining sequences together', () => {
  assert.deepEqual(domain.graphemeBoundaries('e\u0301x'), [0, 2, 3])
})

test('WP3 supported runtime exposes Intl.Segmenter', () => {
  assert.equal(typeof Intl.Segmenter, 'function')
  assert.deepEqual(domain.graphemeBoundaries('a\u0301'), [0, 2])
})

test('WP3 grapheme boundaries keep supplementary characters together', () => {
  assert.deepEqual(domain.graphemeBoundaries('A😀B'), [0, 1, 2, 3])
})

test('WP3 grapheme boundaries keep multi-code-point emoji together', () => {
  const family = '👨‍👩‍👧‍👦'
  assert.deepEqual(domain.graphemeBoundaries(`${family}!`), [0, Array.from(family).length, Array.from(family).length + 1])
})

test('WP3 grapheme boundaries keep skin-tone emoji together', () => {
  assert.deepEqual(domain.graphemeBoundaries('👍🏽!'), [0, 2, 3])
})

test('WP5 computes reusable grapheme data for a 15,000-code-point segment', () => {
  const text = `${'a'.repeat(14997)}e\u0301😀`
  const data = domain.graphemeBoundaryData(text)
  assert.equal(data.codePoints.length, 15000)
  assert.equal(data.boundaries.at(-1), 15000)
  assert.ok(data.boundaries.includes(14999))
  assert.equal(data.boundaries.includes(14998), false)
  assert.equal(data.codePoints.join(''), text)
})

test('WP3 grapheme boundaries treat CRLF as one cluster and preserve exact whitespace', () => {
  const text = ' \t\r\n  '
  assert.deepEqual(domain.graphemeBoundaries(text), [0, 1, 2, 4, 5, 6])
  const working = domain.transitionToWorking(artifact(text))
  const split = domain.splitSegment(working, 's1', 4, classification(), classification(), { actor, timestamp: fixedTimestamp })
  assert.equal(split.document_text, text)
  assert.deepEqual(split.segments.map(item => item.text), [' \t\r\n', '  '])
})

test('WP3 validation rejects stale allocation high-water marks and duplicate active IDs', () => {
  const invalidHighWater = artifact()
  invalidHighWater.next_segment_number = 1
  assert.throws(() => domain.validateAnalytics(invalidHighWater), /next_segment_number/)
  const duplicate = artifact('ab')
  duplicate.segments[0].text = 'a'
  duplicate.segments[0].char_offset_end = 1
  duplicate.segments.push({ ...duplicate.segments[0], text: 'b', char_offset_start: 1, char_offset_end: 2, order: 1 })
  assert.throws(() => domain.validateAnalytics(duplicate), /unique/)
})

test('WP3 nested correction results do not share mutable references with inputs', () => {
  const working = domain.transitionToWorking(artifact())
  const result = domain.updateClassification(working, 's1', classification({ scope: 'out_of_scope' }), {
    actor,
    timestamp: fixedTimestamp,
  })
  assert.notStrictEqual(result.metadata, working.metadata)
  assert.notStrictEqual(result.segments[0].process_labels, working.segments[0].process_labels)
  assert.notStrictEqual(result.segments[0].edit_history, working.segments[0].edit_history)
  result.segments[0].edit_history[0].before[0].process_labels[0].source = 'lecturer'
  assert.equal(working.segments[0].process_labels[0].source, 'llm')
})

test('WP3 fixed timestamps make identical corrections deterministic', () => {
  const working = domain.transitionToWorking(artifact())
  const next = classification({ scope: 'out_of_scope' })
  const first = domain.updateClassification(working, 's1', next, { actor, timestamp: fixedTimestamp })
  const second = domain.updateClassification(working, 's1', next, { actor, timestamp: fixedTimestamp })
  assert.deepEqual(first, second)
})

test('WP3 correction timestamps use the session contract UTC format', () => {
  const working = domain.transitionToWorking(artifact())
  assert.throws(() => domain.updateClassification(
    working,
    's1',
    classification({ scope: 'out_of_scope' }),
    { actor, timestamp: '2026-12-01T10:00:00+01:00' },
  ), /valid UTC date-time/)
})

test('WP3 export and restore retain a corrected historical-compatible session', () => {
  const result = sessionDomain.applyClassificationCorrection(
    sessionWith(),
    's1',
    classification({ scope: 'out_of_scope' }),
    actorContext(),
    { timestamp: fixedTimestamp },
  )
  const workspace = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export.json', import.meta.url), 'utf8'))
  workspace.sessions = [result]
  workspace.exported_at = fixedTimestamp
  const restored = contracts.parseWorkspaceExport(workspace)
  const restoredSession = contracts.validateImportedSession(restored.sessions[0])
  assert.deepEqual(restoredSession, result)
  assert.equal(restoredSession.analytics.reviewed.segments[0].edit_history[0].timestamp, fixedTimestamp)
})
