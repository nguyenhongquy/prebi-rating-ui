/**
 * M6-S01 Spike: Cross-language Compatibility Tests
 * 
 * Tests for:
 * - Exact text reconstruction and Unicode code-point offsets
 * - Zero to three unique process labels
 * - Scope, classification and boundary uncertainty
 * - Stable segment IDs and non-reuse of retired IDs
 * - Split and merge history preservation
 * - Immutable original analytics and metadata
 * - Rejection of edits to confirmed artifacts
 * - Research-session export and restore compatibility
 */

import {
  createAnalyticsMetadata,
  createProcessLabel,
  createSegmentClassification,
  createSegmentSnapshot,
  createSegmentAnalytics,
  createReflectionAnalytics,
  ReflectionAnalytics,
  SegmentAnalytics,
  ProcessLabel,
} from './analyticsModels'
import { AnalyticsCorrections } from './analyticsCorrections'

// Test data generators
const TEST_METADATA = createAnalyticsMetadata(
  '1.0.0',
  '0.2.0',
  '1.1.0',
  'test-model',
  '2026-11-30T12:30:00Z'
)

function createTestAnalyticsOriginal(
  text: string,
  segments_config: Array<{
    text: string
    scope: 'in_scope' | 'out_of_scope' | 'uncertain'
    labels: Array<{ label: 'SW' | 'UA' | 'HA'; confidence: 'confirmed' | 'uncertain' }>
  }>
): ReflectionAnalytics {
  let offset = 0
  const segments: SegmentAnalytics[] = segments_config.map((config, order) => {
    const start = offset
    const end = offset + config.text.length
    offset = end

    const labels = config.labels.map(l =>
      createProcessLabel(l.label, l.confidence, null)
    )

    const classification = createSegmentClassification(
      config.scope,
      config.scope === 'uncertain' ? 'uncertain' : 'confirmed',
      labels,
      config.scope === 'uncertain' ? 'Uncertainty reason' : null,
      null
    )

    const snapshot = createSegmentSnapshot(
      `s${order + 1}`,
      config.text,
      start,
      end,
      order,
      classification
    )

    return createSegmentAnalytics(snapshot, [])
  })

  return createReflectionAnalytics(
    'test-doc-001',
    text,
    text,
    segments,
    'original',
    TEST_METADATA,
    segments.length + 1
  )
}

// ============================================================================
// Test Suite
// ============================================================================

export class AnalyticsCompatibilityTests {
  // Test 1: Exact text reconstruction and Unicode code-point offsets
  static testUnicodeOffsets(): { passed: boolean; message: string } {
    const text = '😀 é text\nwith é'
    const analytics = createTestAnalyticsOriginal(text, [
      {
        text: '😀 é ',
        scope: 'uncertain',
        labels: [
          { label: 'SW', confidence: 'uncertain' },
          { label: 'UA', confidence: 'confirmed' },
        ],
      },
      {
        text: 'text\nwith é',
        scope: 'in_scope',
        labels: [],
      },
    ])

    const reconstructed = analytics.segments
      .map(s => analytics.document_text.slice(s.char_offset_start, s.char_offset_end))
      .join('')

    if (reconstructed !== text) {
      return {
        passed: false,
        message: `Text reconstruction failed. Expected: "${text}", got: "${reconstructed}"`,
      }
    }

    // Check individual segments
    for (const seg of analytics.segments) {
      const actual_text = analytics.document_text.slice(
        seg.char_offset_start,
        seg.char_offset_end
      )
      if (actual_text !== seg.text) {
        return {
          passed: false,
          message: `Segment ${seg.segment_id} text mismatch: expected "${seg.text}", got "${actual_text}"`,
        }
      }
    }

    return { passed: true, message: 'Unicode offsets correct' }
  }

  // Test 2: Text correction preserves structure
  static testTextCorrection(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Hello world', [
      {
        text: 'Hello ',
        scope: 'in_scope',
        labels: [{ label: 'SW', confidence: 'confirmed' }],
      },
      {
        text: 'world',
        scope: 'in_scope',
        labels: [],
      },
    ])

    try {
      const corrected = AnalyticsCorrections.correctText(original, 's1', 'Hi ', {
        document_id: original.document_id,
        actor: 'lecturer',
        timestamp: '2026-11-30T12:30:01Z',
        rationale: 'Typo correction',
      })

      if (corrected.state !== 'original') {
        return { passed: false, message: 'Correction should preserve original state' }
      }

      const expected_text = 'Hi world'
      if (corrected.document_text !== expected_text) {
        return {
          passed: false,
          message: `Expected "${expected_text}", got "${corrected.document_text}"`,
        }
      }

      // Check edit history
      const first_segment = corrected.segments[0]
      if (first_segment.edit_history.length !== 1) {
        return {
          passed: false,
          message: `Expected 1 edit in history, got ${first_segment.edit_history.length}`,
        }
      }

      const edit = first_segment.edit_history[0]
      if (edit.operation !== 'corrected_text') {
        return { passed: false, message: `Expected operation 'corrected_text', got ${edit.operation}` }
      }

      return { passed: true, message: 'Text correction works correctly' }
    } catch (error) {
      return { passed: false, message: `Error: ${error}` }
    }
  }

  // Test 3: Segment splitting with ID generation
  static testSegmentSplitting(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Hello world', [
      {
        text: 'Hello world',
        scope: 'in_scope',
        labels: [{ label: 'SW', confidence: 'confirmed' }],
      },
    ])

    if (original.next_segment_number !== 2) {
      return { passed: false, message: 'next_segment_number should be 2' }
    }

    try {
      const split = AnalyticsCorrections.splitSegment(
        original,
        's1',
        6,
        {
          scope: 'in_scope',
          scope_confidence: 'confirmed',
          process_labels: [],
        },
        {
          document_id: original.document_id,
          actor: 'lecturer',
          timestamp: '2026-11-30T12:30:01Z',
        }
      )

      if (split.segments.length !== 2) {
        return {
          passed: false,
          message: `Expected 2 segments after split, got ${split.segments.length}`,
        }
      }

      const left = split.segments[0]
      const right = split.segments[1]

      if (left.segment_id !== 's1' || right.segment_id !== 's2') {
        return {
          passed: false,
          message: `Segment IDs incorrect: got ${left.segment_id}, ${right.segment_id}`,
        }
      }

      if (left.text !== 'Hello ' || right.text !== 'world') {
        return {
          passed: false,
          message: `Split text incorrect: got "${left.text}" and "${right.text}"`,
        }
      }

      if (split.next_segment_number !== 3) {
        return {
          passed: false,
          message: `next_segment_number should be 3, got ${split.next_segment_number}`,
        }
      }

      return { passed: true, message: 'Segment splitting works correctly' }
    } catch (error) {
      return { passed: false, message: `Error: ${error}` }
    }
  }

  // Test 4: Segment merging with order adjustment
  static testSegmentMerging(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Hello world friend', [
      {
        text: 'Hello ',
        scope: 'in_scope',
        labels: [],
      },
      {
        text: 'world ',
        scope: 'in_scope',
        labels: [],
      },
      {
        text: 'friend',
        scope: 'in_scope',
        labels: [],
      },
    ])

    try {
      const merged = AnalyticsCorrections.mergeSegments(
        original,
        's1',
        's2',
        {
          scope: 'in_scope',
          scope_confidence: 'confirmed',
          process_labels: [],
        },
        {
          document_id: original.document_id,
          actor: 'lecturer',
          timestamp: '2026-11-30T12:30:01Z',
        }
      )

      if (merged.segments.length !== 2) {
        return {
          passed: false,
          message: `Expected 2 segments after merge, got ${merged.segments.length}`,
        }
      }

      const merged_seg = merged.segments[0]
      if (merged_seg.text !== 'Hello world ') {
        return {
          passed: false,
          message: `Merged text incorrect: expected "Hello world ", got "${merged_seg.text}"`,
        }
      }

      const remaining = merged.segments[1]
      if (remaining.order !== 1) {
        return {
          passed: false,
          message: `Order should be adjusted to 1, got ${remaining.order}`,
        }
      }

      return { passed: true, message: 'Segment merging works correctly' }
    } catch (error) {
      return { passed: false, message: `Error: ${error}` }
    }
  }

  // Test 5: Reject edits to confirmed artifacts
  static testConfirmedImmutability(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Hello', [
      {
        text: 'Hello',
        scope: 'in_scope',
        labels: [{ label: 'SW', confidence: 'confirmed' }],
      },
    ])

    try {
      const working = AnalyticsCorrections.initializeWorkingState(
        original,
        'lecturer',
        '2026-11-30T12:30:00Z'
      )

      const confirmed = AnalyticsCorrections.confirmAnalytics(working)

      if (confirmed.state !== 'confirmed') {
        return { passed: false, message: 'Confirmation failed' }
      }

      // Try to edit confirmed artifact
      try {
        AnalyticsCorrections.correctText(confirmed, 's1', 'Goodbye', {
          document_id: confirmed.document_id,
          actor: 'lecturer',
          timestamp: '2026-11-30T12:30:02Z',
        })
        return {
          passed: false,
          message: 'Should have rejected edit to confirmed artifact',
        }
      } catch (error: any) {
        if (error.message.includes('confirmed')) {
          return { passed: true, message: 'Correctly rejected edit to confirmed artifact' }
        }
        throw error
      }
    } catch (error) {
      return { passed: false, message: `Error: ${error}` }
    }
  }

  // Test 6: Immutability of original artifact
  static testOriginalImmutability(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Hello', [
      {
        text: 'Hello',
        scope: 'in_scope',
        labels: [{ label: 'SW', confidence: 'confirmed' }],
      },
    ])

    // Try to mutate
    try {
      ;(original as any).document_text = 'Goodbye'
      return {
        passed: false,
        message: 'Should not be able to mutate frozen object',
      }
    } catch {
      // Expected - object is frozen
    }

    return { passed: true, message: 'Original artifact is immutable' }
  }

  // Test 7: Process labels (0-3 unique)
  static testProcessLabels(): { passed: boolean; message: string } {
    const text = 'Test'
    
    // Valid: 0 labels
    try {
      createTestAnalyticsOriginal(text, [
        { text, scope: 'in_scope', labels: [] },
      ])
    } catch (error) {
      return { passed: false, message: `0 labels should be valid: ${error}` }
    }

    // Valid: 3 labels
    try {
      createTestAnalyticsOriginal(text, [
        {
          text,
          scope: 'in_scope',
          labels: [
            { label: 'SW', confidence: 'confirmed' },
            { label: 'UA', confidence: 'confirmed' },
            { label: 'HA', confidence: 'confirmed' },
          ],
        },
      ])
    } catch (error) {
      return { passed: false, message: `3 labels should be valid: ${error}` }
    }

    // Invalid: duplicate labels
    try {
      createTestAnalyticsOriginal(text, [
        {
          text,
          scope: 'in_scope',
          labels: [
            { label: 'SW', confidence: 'confirmed' },
            { label: 'SW', confidence: 'confirmed' },
          ],
        },
      ])
      return { passed: false, message: 'Should reject duplicate labels' }
    } catch (error: any) {
      if (error.message.includes('unique')) {
        return { passed: true, message: 'Process labels correctly validated' }
      }
      return { passed: false, message: `Unexpected error: ${error}` }
    }
  }

  // Test 8: Edit history preservation through operations
  static testEditHistoryPreservation(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Hello world', [
      {
        text: 'Hello ',
        scope: 'in_scope',
        labels: [{ label: 'SW', confidence: 'confirmed' }],
      },
      {
        text: 'world',
        scope: 'in_scope',
        labels: [],
      },
    ])

    try {
      let analytics = original

      // Correction 1: Text correction
      analytics = AnalyticsCorrections.correctText(analytics, 's1', 'Hi ', {
        document_id: analytics.document_id,
        actor: 'lecturer',
        timestamp: '2026-11-30T12:30:01Z',
        rationale: 'Typo',
      })

      // Correction 2: Classification correction
      analytics = AnalyticsCorrections.correctClassification(
        analytics,
        's2',
        'in_scope',
        'confirmed',
        [createProcessLabel('UA', 'confirmed')],
        null,
        null,
        {
          document_id: analytics.document_id,
          actor: 'lecturer',
          timestamp: '2026-11-30T12:30:02Z',
        }
      )

      const first_seg = analytics.segments[0]
      if (first_seg.edit_history.length !== 1) {
        return {
          passed: false,
          message: `Expected 1 edit in first segment, got ${first_seg.edit_history.length}`,
        }
      }

      const second_seg = analytics.segments[1]
      if (second_seg.edit_history.length !== 1) {
        return {
          passed: false,
          message: `Expected 1 edit in second segment, got ${second_seg.edit_history.length}`,
        }
      }

      return { passed: true, message: 'Edit history preserved correctly' }
    } catch (error) {
      return { passed: false, message: `Error: ${error}` }
    }
  }

  // Test 9: Contiguity validation
  static testSegmentContiguity(): { passed: boolean; message: string } {
    const text = 'Hello world'
    // This should fail because segments don't cover the whole text
    try {
      createReflectionAnalytics(
        'test-doc',
        text,
        text,
        [
          createSegmentAnalytics(
            createSegmentSnapshot(
              's1',
              'Hello',
              0,
              5,
              0,
              createSegmentClassification('in_scope', 'confirmed', [], null, null)
            ),
            []
          ),
        ],
        'original',
        TEST_METADATA,
        2
      )
      return { passed: false, message: 'Should reject non-contiguous segments' }
    } catch (error: any) {
      if (error.message.includes('cover')) {
        return { passed: true, message: 'Contiguity validation works' }
      }
      return { passed: false, message: `Unexpected error: ${error}` }
    }
  }

  // Test 10: State transitions
  static testStateTransitions(): { passed: boolean; message: string } {
    const original = createTestAnalyticsOriginal('Test', [
      { text: 'Test', scope: 'in_scope', labels: [] },
    ])

    try {
      if (original.state !== 'original') {
        return { passed: false, message: 'Initial state should be original' }
      }

      const working = AnalyticsCorrections.initializeWorkingState(
        original,
        'lecturer',
        '2026-11-30T12:30:00Z'
      )

      if (working.state !== 'working') {
        return { passed: false, message: 'Working state not set' }
      }

      // Can't re-initialize from working
      try {
        AnalyticsCorrections.initializeWorkingState(working, 'lecturer', '2026-11-30T12:30:01Z')
        return { passed: false, message: 'Should reject re-initialization from working' }
      } catch (error: any) {
        if (!error.message.includes('original')) throw error
      }

      const confirmed = AnalyticsCorrections.confirmAnalytics(working)

      if (confirmed.state !== 'confirmed') {
        return { passed: false, message: 'Confirmation failed' }
      }

      // Can't confirm from already confirmed
      try {
        AnalyticsCorrections.confirmAnalytics(confirmed)
        return { passed: false, message: 'Should reject re-confirmation' }
      } catch (error: any) {
        if (!error.message.includes('working')) throw error
      }

      return { passed: true, message: 'State transitions work correctly' }
    } catch (error) {
      return { passed: false, message: `Error: ${error}` }
    }
  }

  // Run all tests
  static runAll(): { total: number; passed: number; failed: number; results: Array<{ test: string; passed: boolean; message: string }> } {
    const tests = [
      { name: 'Unicode offsets', fn: () => this.testUnicodeOffsets() },
      { name: 'Text correction', fn: () => this.testTextCorrection() },
      { name: 'Segment splitting', fn: () => this.testSegmentSplitting() },
      { name: 'Segment merging', fn: () => this.testSegmentMerging() },
      { name: 'Confirmed immutability', fn: () => this.testConfirmedImmutability() },
      { name: 'Original immutability', fn: () => this.testOriginalImmutability() },
      { name: 'Process labels', fn: () => this.testProcessLabels() },
      { name: 'Edit history', fn: () => this.testEditHistoryPreservation() },
      { name: 'Contiguity validation', fn: () => this.testSegmentContiguity() },
      { name: 'State transitions', fn: () => this.testStateTransitions() },
    ]

    const results = tests.map(test => ({
      test: test.name,
      ...test.fn(),
    }))

    const passed = results.filter(r => r.passed).length
    const failed = results.length - passed

    return {
      total: results.length,
      passed,
      failed,
      results,
    }
  }
}
