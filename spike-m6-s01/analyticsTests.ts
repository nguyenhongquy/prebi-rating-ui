import {
  codePointLength,
  codePointSlice,
  createAnalyticsMetadata,
  createProcessLabel,
  createReflectionAnalytics,
  createSegmentAnalytics,
  createSegmentClassification,
  createSegmentSnapshot,
  type ConfidenceLevel,
  type ProcessLabel,
  type ReflectionAnalytics,
  type SegmentAnalytics,
  type SegmentClassification,
  type SegmentScope,
} from './analyticsModels'
import { AnalyticsCorrections } from './analyticsCorrections'

const TEST_METADATA = createAnalyticsMetadata(
  '1.0.0',
  '0.2.0',
  '1.1.0',
  'synthetic-test-model',
  '2026-11-30T12:30:00Z'
)

const CONTEXT = {
  actor: 'lecturer',
  timestamp: '2026-11-30T12:30:01Z',
}

function classification(
  scope: SegmentScope = 'in_scope',
  scope_confidence: ConfidenceLevel = 'confirmed',
  process_labels: readonly ProcessLabel[] = [],
  scope_explanation: string | null = null,
  boundary_uncertainty: string | null = null
): SegmentClassification {
  return createSegmentClassification(
    scope,
    scope_confidence,
    process_labels,
    scope_explanation,
    boundary_uncertainty
  )
}

function originalAnalytics(
  text: string,
  chunks: Array<{ text: string; classification: SegmentClassification }>
): ReflectionAnalytics {
  let cursor = 0
  const segments: SegmentAnalytics[] = chunks.map((chunk, order) => {
    const end = cursor + codePointLength(chunk.text)
    const segment = createSegmentAnalytics(
      createSegmentSnapshot(`s${order + 1}`, chunk.text, cursor, end, order, chunk.classification)
    )
    cursor = end
    return segment
  })
  if (cursor !== codePointLength(text)) throw new Error('Test segments must reconstruct source text.')
  return createReflectionAnalytics(
    '550e8400-e29b-41d4-a716-446655440001',
    text,
    text,
    segments,
    'original',
    TEST_METADATA,
    segments.length + 1
  )
}

function standardOriginal(): ReflectionAnalytics {
  return originalAnalytics('😀 e\u0301 text', [
    {
      text: '😀 e\u0301',
      classification: classification(
        'uncertain',
        'uncertain',
        [
          createProcessLabel('SW', 'uncertain', 'Limited evidence.'),
          createProcessLabel('UA', 'confirmed'),
        ],
        'Relevance is unclear.',
        'The boundary is unclear.'
      ),
    },
    { text: ' text', classification: classification() },
  ])
}

export class AnalyticsCompatibilityTests {
  static testUnicodeOffsets() {
    const original = standardOriginal()
    const first = original.segments[0]
    const second = original.segments[1]
    const reconstructed = original.segments
      .map(segment => codePointSlice(original.document_text, segment.char_offset_start, segment.char_offset_end))
      .join('')
    if (reconstructed !== original.document_text) {
      return { passed: false, message: 'Segments did not reconstruct Unicode source text exactly.' }
    }
    if (first.char_offset_end !== 4 || second.char_offset_start !== 4 || second.char_offset_end !== 9) {
      return { passed: false, message: 'Offsets do not use Python-compatible Unicode code points.' }
    }
    return { passed: true, message: 'Exact reconstruction and Python-compatible code-point offsets verified.' }
  }

  static testTextCorrection() {
    try {
      const original = standardOriginal()
      const working = AnalyticsCorrections.initializeWorkingState(original)
      const corrected = AnalyticsCorrections.correctText(working, 's1', 'Corrected 😀', CONTEXT)
      if (corrected.document_text !== 'Corrected 😀 text' || corrected.segments[1].char_offset_start !== 11) {
        return { passed: false, message: 'Correction text or following code-point offsets are incorrect.' }
      }
      if (original.document_text !== '😀 e\u0301 text' || original.state !== 'original') {
        return { passed: false, message: 'Text correction mutated the original artifact.' }
      }
      if (corrected.segments[0].edit_history[0].operation !== 'corrected_text') {
        return { passed: false, message: 'Text correction did not record its edit.' }
      }
      return { passed: true, message: 'Text correction and downstream offsets verified.' }
    } catch (error) {
      return { passed: false, message: String(error) }
    }
  }

  static testSegmentSplitting() {
    try {
      const original = standardOriginal()
      const working = AnalyticsCorrections.initializeWorkingState(original)
      const left = classification('in_scope', 'confirmed', [createProcessLabel('HA', 'confirmed')])
      const right = classification('uncertain', 'uncertain', [], 'Unclear process evidence.', 'Boundary needs review.')
      const split = AnalyticsCorrections.splitSegment(working, 's1', 1, left, right, CONTEXT)
      if (split.segments.map(segment => segment.segment_id).join(',') !== 's1,s3,s2') {
        return { passed: false, message: 'Split did not allocate a stable, unused segment ID.' }
      }
      if (split.segments[0].text !== '😀' || split.segments[1].text !== ' e\u0301') {
        return { passed: false, message: 'Split did not use code-point positions.' }
      }
      if (split.segments[0].process_labels[0]?.label !== 'HA'
        || split.segments[1].scope !== 'uncertain'
        || split.segments[1].scope_explanation !== 'Unclear process evidence.') {
        return { passed: false, message: 'Explicit classification for each split result was not applied.' }
      }
      if (split.segments[0].edit_history[0].operation !== 'split'
        || split.segments[1].edit_history.length !== 0) {
        return { passed: false, message: 'Split history does not match the backend contract.' }
      }
      return { passed: true, message: 'Split uses code-point offsets and explicit classifications for both results.' }
    } catch (error) {
      return { passed: false, message: String(error) }
    }
  }

  static testSegmentMerging() {
    try {
      const original = standardOriginal()
      let working = AnalyticsCorrections.initializeWorkingState(original)
      working = AnalyticsCorrections.correctClassification(
        working,
        's1',
        classification('in_scope', 'confirmed', [createProcessLabel('SW', 'confirmed')]),
        CONTEXT
      )
      working = AnalyticsCorrections.correctClassification(
        working,
        's2',
        classification('out_of_scope', 'confirmed', [createProcessLabel('UA', 'confirmed')]),
        CONTEXT
      )
      const merged = AnalyticsCorrections.mergeSegments(
        working,
        's1',
        's2',
        classification('in_scope', 'confirmed'),
        CONTEXT
      )
      const history = merged.segments[0].edit_history.map(edit => edit.operation)
      if (history.join(',') !== 'reclassified,reclassified,merged') {
        return { passed: false, message: `Merged history dropped a segment's edits: ${history.join(',')}` }
      }
      if (merged.segments[0].edit_history[2].before.map(item => item.segment_id).join(',') !== 's1,s2') {
        return { passed: false, message: 'Merge snapshots do not preserve both input segments.' }
      }
      return { passed: true, message: 'Merge preserves both segments’ edit histories.' }
    } catch (error) {
      return { passed: false, message: String(error) }
    }
  }

  static testConfirmedImmutability() {
    const original = standardOriginal()
    const confirmed = AnalyticsCorrections.confirmAnalytics(
      AnalyticsCorrections.initializeWorkingState(original)
    )
    const classificationUpdate = classification('in_scope', 'confirmed')
    const operations = [
      () => AnalyticsCorrections.correctText(confirmed, 's1', 'Changed', CONTEXT),
      () => AnalyticsCorrections.correctClassification(confirmed, 's1', classificationUpdate, CONTEXT),
      () => AnalyticsCorrections.splitSegment(confirmed, 's1', 1, classificationUpdate, classificationUpdate, CONTEXT),
      () => AnalyticsCorrections.mergeSegments(confirmed, 's1', 's2', classificationUpdate, CONTEXT),
    ]
    for (const operation of operations) {
      try {
        operation()
        return { passed: false, message: 'A correction was accepted on a confirmed artifact.' }
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('working')) {
          return { passed: false, message: `Unexpected rejection: ${String(error)}` }
        }
      }
    }
    return { passed: true, message: 'All correction operations reject confirmed artifacts.' }
  }

  static testOriginalImmutability() {
    const original = standardOriginal()
    const working = AnalyticsCorrections.initializeWorkingState(original)
    if (!Object.isFrozen(original)
      || !Object.isFrozen(original.segments)
      || !Object.isFrozen(original.metadata)
      || original.document_text !== '😀 e\u0301 text'
      || working.metadata !== original.metadata) {
      return { passed: false, message: 'Original analytics or metadata immutability was not preserved.' }
    }
    if (Reflect.set(original, 'document_text', 'mutated')) {
      return { passed: false, message: 'Original artifact accepted a mutation.' }
    }
    return { passed: true, message: 'Original analytics and metadata remain immutable.' }
  }

  static testProcessLabels() {
    const none = classification()
    const all = classification('in_scope', 'confirmed', [
      createProcessLabel('SW', 'confirmed'),
      createProcessLabel('UA', 'confirmed'),
      createProcessLabel('HA', 'confirmed'),
    ])
    if (none.process_labels.length !== 0 || all.process_labels.length !== 3) {
      return { passed: false, message: 'Zero or three labels were not accepted.' }
    }
    try {
      classification('in_scope', 'confirmed', [
        createProcessLabel('SW', 'confirmed'),
        createProcessLabel('SW', 'confirmed'),
      ])
      return { passed: false, message: 'Duplicate process labels were accepted.' }
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('unique')) {
        return { passed: false, message: `Unexpected duplicate-label validation result: ${String(error)}` }
      }
    }
    try {
      classification('in_scope', 'confirmed', [
        createProcessLabel('SW', 'confirmed'),
        createProcessLabel('UA', 'confirmed'),
        createProcessLabel('HA', 'confirmed'),
        createProcessLabel('SW', 'confirmed'),
      ])
      return { passed: false, message: 'More than three process labels were accepted.' }
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('three')) {
        return { passed: false, message: `Unexpected label-limit validation result: ${String(error)}` }
      }
    }
    return { passed: true, message: 'Zero to three unique labels and the upper bound are enforced.' }
  }

  static testEditHistoryPreservation() {
    try {
      let working = AnalyticsCorrections.initializeWorkingState(standardOriginal())
      working = AnalyticsCorrections.correctText(working, 's1', 'Corrected 😀', CONTEXT)
      working = AnalyticsCorrections.correctClassification(
        working,
        's2',
        classification('out_of_scope', 'confirmed'),
        CONTEXT
      )
      const history = working.segments.map(segment => segment.edit_history.map(edit => edit.operation))
      if (history[0].join(',') !== 'corrected_text' || history[1].join(',') !== 'reclassified') {
        return { passed: false, message: 'Per-segment correction histories were not retained.' }
      }
      if ('edit_history' in working.segments[0].edit_history[0].before[0]) {
        return { passed: false, message: 'Edit snapshots incorrectly contain nested edit histories.' }
      }
      return { passed: true, message: 'Text/classification histories and snapshot shape are preserved.' }
    } catch (error) {
      return { passed: false, message: String(error) }
    }
  }

  static testSegmentContiguity() {
    const original = standardOriginal()
    const first = original.segments[0]
    const gap = createSegmentAnalytics(
      createSegmentSnapshot(
        first.segment_id,
        first.text,
        first.char_offset_start,
        first.char_offset_end + 1,
        first.order,
        classification('uncertain', 'uncertain', first.process_labels, 'Relevance is unclear.', 'The boundary is unclear.')
      )
    )
    try {
      createReflectionAnalytics(
        original.document_id,
        original.original_text,
        original.document_text,
        [gap, original.segments[1]],
        'original',
        original.metadata,
        original.next_segment_number
      )
      return { passed: false, message: 'A code-point offset gap was accepted.' }
    } catch {
      return { passed: true, message: 'Invalid and non-contiguous code-point offsets are rejected.' }
    }
  }

  static testStateTransitions() {
    try {
      const original = standardOriginal()
      const working = AnalyticsCorrections.initializeWorkingState(original)
      const firstSplit = AnalyticsCorrections.splitSegment(
        working,
        's1',
        1,
        classification(),
        classification(),
        CONTEXT
      )
      const merged = AnalyticsCorrections.mergeSegments(
        firstSplit,
        's1',
        's3',
        classification(),
        CONTEXT
      )
      const secondSplit = AnalyticsCorrections.splitSegment(
        merged,
        's1',
        1,
        classification(),
        classification(),
        CONTEXT
      )
      if (secondSplit.segments[1].segment_id !== 's4') {
        return { passed: false, message: 'A retired segment ID was reused.' }
      }
      if (AnalyticsCorrections.confirmAnalytics(working).state !== 'confirmed') {
        return { passed: false, message: 'Working-to-confirmed transition failed.' }
      }
      try {
        AnalyticsCorrections.initializeWorkingState(working)
        return { passed: false, message: 'Working analytics were initialized a second time.' }
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('original')) throw error
      }
      return { passed: true, message: 'State transitions and non-reuse of retired IDs verified.' }
    } catch (error) {
      return { passed: false, message: String(error) }
    }
  }

  static runAll() {
    const tests = [
      { name: 'Unicode code-point offsets', fn: () => this.testUnicodeOffsets() },
      { name: 'Text correction', fn: () => this.testTextCorrection() },
      { name: 'Explicitly classified split', fn: () => this.testSegmentSplitting() },
      { name: 'Merge history preservation', fn: () => this.testSegmentMerging() },
      { name: 'Confirmed artifact rejection', fn: () => this.testConfirmedImmutability() },
      { name: 'Original and metadata immutability', fn: () => this.testOriginalImmutability() },
      { name: 'Process-label limits and uniqueness', fn: () => this.testProcessLabels() },
      { name: 'Edit-history snapshot preservation', fn: () => this.testEditHistoryPreservation() },
      { name: 'Contiguous partition validation', fn: () => this.testSegmentContiguity() },
      { name: 'State transitions and retired IDs', fn: () => this.testStateTransitions() },
    ]
    const results = tests.map(test => ({ test: test.name, ...test.fn() }))
    const passed = results.filter(result => result.passed).length
    return { total: results.length, passed, failed: results.length - passed, results }
  }
}
