/**
 * M6-S01 Spike: Analytics Corrections Service
 * 
 * Browser-local correction operations:
 * - Text correction: Update segment text with new content
 * - Classification correction: Update scope/confidence/labels
 * - Segment splitting: Split one segment into multiple
 * - Segment merging: Merge adjacent segments
 * - Working-state initialization: Convert original to working state
 */

import {
  SegmentAnalytics,
  SegmentSnapshot,
  SegmentEdit,
  SegmentEditOperation,
  ReflectionAnalytics,
  createSegmentAnalytics,
  createSegmentSnapshot,
  createSegmentEdit,
  createReflectionAnalytics,
  createProcessLabel,
  createSegmentClassification,
  SegmentScope,
  ConfidenceLevel,
  ProcessLabel,
  ReflectionProcessLabel,
  validateReflectionAnalyticsStructure,
} from './analyticsModels'

interface CorrectionContext {
  document_id: string
  actor: string
  timestamp: string // ISO 8601 UTC
  rationale?: string
}

export class AnalyticsCorrections {
  /**
   * Initialize working state from original analytics.
   * Creates a copy with state='working' and empty edit history.
   */
  static initializeWorkingState(
    original: ReflectionAnalytics,
    actor: string,
    timestamp: string
  ): ReflectionAnalytics {
    if (original.state !== 'original') {
      throw new Error('Can only initialize working state from original artifact.')
    }

    // Create new segments without edit history
    const segments: SegmentAnalytics[] = original.segments.map(seg =>
      createSegmentAnalytics(
        createSegmentSnapshot(
          seg.segment_id,
          seg.text,
          seg.char_offset_start,
          seg.char_offset_end,
          seg.order,
          createSegmentClassification(
            seg.scope,
            seg.scope_confidence,
            [...seg.process_labels],
            seg.scope_explanation,
            seg.boundary_uncertainty
          )
        ),
        [] // empty edit history
      )
    )

    return createReflectionAnalytics(
      original.document_id,
      original.original_text,
      original.document_text,
      segments,
      'working',
      original.metadata,
      original.next_segment_number
    )
  }

  /**
   * Correct text in a segment.
   * Handles Unicode code-point offsets correctly and updates all affected segments.
   */
  static correctText(
    analytics: ReflectionAnalytics,
    segment_id: string,
    new_text: string,
    context: CorrectionContext
  ): ReflectionAnalytics {
    if (analytics.state === 'confirmed') {
      throw new Error('Cannot edit confirmed artifacts.')
    }

    const segment_index = analytics.segments.findIndex(s => s.segment_id === segment_id)
    if (segment_index === -1) {
      throw new Error(`Segment ${segment_id} not found.`)
    }

    if (new_text.length === 0) {
      throw new Error('New text must not be empty.')
    }

    const segment = analytics.segments[segment_index]
    const offset_delta = new_text.length - segment.text.length

    // Build new document text
    const before_text = analytics.document_text.slice(0, segment.char_offset_start)
    const after_text = analytics.document_text.slice(segment.char_offset_end)
    const new_document_text = before_text + new_text + after_text

    // Update affected segments
    const updated_segments = analytics.segments.map((seg, idx) => {
      if (idx === segment_index) {
        // This is the corrected segment
        const updated_snapshot = createSegmentSnapshot(
          seg.segment_id,
          new_text,
          seg.char_offset_start,
          seg.char_offset_end + offset_delta,
          seg.order,
          createSegmentClassification(
            seg.scope,
            seg.scope_confidence,
            [...seg.process_labels],
            seg.scope_explanation,
            seg.boundary_uncertainty
          )
        )

        const edit = createSegmentEdit(
          context.timestamp,
          context.actor,
          'corrected_text',
          [segment],
          [updated_snapshot],
          context.rationale || null
        )

        return createSegmentAnalytics(updated_snapshot, [
          ...seg.edit_history,
          edit
        ])
      } else if (idx > segment_index) {
        // Update offsets for segments after the corrected one
        const updated_snapshot = createSegmentSnapshot(
          seg.segment_id,
          seg.text,
          seg.char_offset_start + offset_delta,
          seg.char_offset_end + offset_delta,
          seg.order,
          createSegmentClassification(
            seg.scope,
            seg.scope_confidence,
            [...seg.process_labels],
            seg.scope_explanation,
            seg.boundary_uncertainty
          )
        )
        return createSegmentAnalytics(updated_snapshot, [...seg.edit_history])
      }

      return seg
    })

    return createReflectionAnalytics(
      analytics.document_id,
      analytics.original_text,
      new_document_text,
      updated_segments,
      analytics.state,
      analytics.metadata,
      analytics.next_segment_number
    )
  }

  /**
   * Correct classification (scope, confidence, process labels).
   */
  static correctClassification(
    analytics: ReflectionAnalytics,
    segment_id: string,
    scope: SegmentScope,
    scope_confidence: ConfidenceLevel,
    process_labels: readonly ProcessLabel[],
    scope_explanation: string | null,
    boundary_uncertainty: string | null,
    context: CorrectionContext
  ): ReflectionAnalytics {
    if (analytics.state === 'confirmed') {
      throw new Error('Cannot edit confirmed artifacts.')
    }

    const segment_index = analytics.segments.findIndex(s => s.segment_id === segment_id)
    if (segment_index === -1) {
      throw new Error(`Segment ${segment_id} not found.`)
    }

    const segment = analytics.segments[segment_index]
    const before_snapshot = segment as SegmentSnapshot

    const updated_snapshot = createSegmentSnapshot(
      segment.segment_id,
      segment.text,
      segment.char_offset_start,
      segment.char_offset_end,
      segment.order,
      createSegmentClassification(
        scope,
        scope_confidence,
        process_labels,
        scope_explanation,
        boundary_uncertainty
      )
    )

    const edit = createSegmentEdit(
      context.timestamp,
      context.actor,
      'reclassified',
      [before_snapshot],
      [updated_snapshot],
      context.rationale || null
    )

    const updated_segments = analytics.segments.map((seg, idx) => {
      if (idx === segment_index) {
        return createSegmentAnalytics(updated_snapshot, [...seg.edit_history, edit])
      }
      return seg
    })

    return createReflectionAnalytics(
      analytics.document_id,
      analytics.original_text,
      analytics.document_text,
      updated_segments,
      analytics.state,
      analytics.metadata,
      analytics.next_segment_number
    )
  }

  /**
   * Split a segment into two at the given position.
   */
  static splitSegment(
    analytics: ReflectionAnalytics,
    segment_id: string,
    split_position: number, // character offset within the segment
    new_segment_config: {
      scope: SegmentScope
      scope_confidence: ConfidenceLevel
      process_labels: readonly ProcessLabel[]
      scope_explanation?: string | null
      boundary_uncertainty?: string | null
    },
    context: CorrectionContext
  ): ReflectionAnalytics {
    if (analytics.state === 'confirmed') {
      throw new Error('Cannot edit confirmed artifacts.')
    }

    const segment_index = analytics.segments.findIndex(s => s.segment_id === segment_id)
    if (segment_index === -1) {
      throw new Error(`Segment ${segment_id} not found.`)
    }

    const segment = analytics.segments[segment_index]
    if (split_position <= 0 || split_position >= segment.text.length) {
      throw new Error('Split position must be within segment text.')
    }

    const next_number = analytics.next_segment_number
    const new_segment_id = `s${next_number}`

    const left_text = segment.text.slice(0, split_position)
    const right_text = segment.text.slice(split_position)

    const left_offset_end = segment.char_offset_start + split_position
    const right_offset_start = left_offset_end

    const left_snapshot = createSegmentSnapshot(
      segment.segment_id,
      left_text,
      segment.char_offset_start,
      left_offset_end,
      segment.order,
      createSegmentClassification(
        segment.scope,
        segment.scope_confidence,
        [...segment.process_labels],
        segment.scope_explanation,
        segment.boundary_uncertainty
      )
    )

    const right_snapshot = createSegmentSnapshot(
      new_segment_id,
      right_text,
      right_offset_start,
      segment.char_offset_end,
      segment.order + 1,
      createSegmentClassification(
        new_segment_config.scope,
        new_segment_config.scope_confidence,
        [...new_segment_config.process_labels],
        new_segment_config.scope_explanation || null,
        new_segment_config.boundary_uncertainty || null
      )
    )

    const edit = createSegmentEdit(
      context.timestamp,
      context.actor,
      'split',
      [segment],
      [left_snapshot, right_snapshot],
      context.rationale || null
    )

    // Create new segments array
    const updated_segments: SegmentAnalytics[] = []

    for (let i = 0; i < analytics.segments.length; i++) {
      const seg = analytics.segments[i]

      if (i === segment_index) {
        // Add the left part with edit history
        updated_segments.push(
          createSegmentAnalytics(left_snapshot, [...seg.edit_history, edit])
        )
        // Add the new right segment
        updated_segments.push(createSegmentAnalytics(right_snapshot, []))
      } else if (i > segment_index) {
        // Update order for segments after the split
        const updated_snapshot = createSegmentSnapshot(
          seg.segment_id,
          seg.text,
          seg.char_offset_start,
          seg.char_offset_end,
          seg.order + 1,
          createSegmentClassification(
            seg.scope,
            seg.scope_confidence,
            [...seg.process_labels],
            seg.scope_explanation,
            seg.boundary_uncertainty
          )
        )
        updated_segments.push(createSegmentAnalytics(updated_snapshot, [...seg.edit_history]))
      } else {
        updated_segments.push(seg)
      }
    }

    return createReflectionAnalytics(
      analytics.document_id,
      analytics.original_text,
      analytics.document_text,
      updated_segments,
      analytics.state,
      analytics.metadata,
      next_number + 1
    )
  }

  /**
   * Merge two adjacent segments.
   */
  static mergeSegments(
    analytics: ReflectionAnalytics,
    first_segment_id: string,
    second_segment_id: string,
    merged_config: {
      scope: SegmentScope
      scope_confidence: ConfidenceLevel
      process_labels: readonly ProcessLabel[]
      scope_explanation?: string | null
      boundary_uncertainty?: string | null
    },
    context: CorrectionContext
  ): ReflectionAnalytics {
    if (analytics.state === 'confirmed') {
      throw new Error('Cannot edit confirmed artifacts.')
    }

    const idx1 = analytics.segments.findIndex(s => s.segment_id === first_segment_id)
    const idx2 = analytics.segments.findIndex(s => s.segment_id === second_segment_id)

    if (idx1 === -1 || idx2 === -1) {
      throw new Error('One or both segments not found.')
    }

    if (Math.abs(idx1 - idx2) !== 1) {
      throw new Error('Segments must be adjacent to merge.')
    }

    const [first_idx, second_idx] = idx1 < idx2 ? [idx1, idx2] : [idx2, idx1]
    const first_seg = analytics.segments[first_idx]
    const second_seg = analytics.segments[second_idx]

    const merged_text = first_seg.text + second_seg.text
    const merged_snapshot = createSegmentSnapshot(
      first_seg.segment_id,
      merged_text,
      first_seg.char_offset_start,
      second_seg.char_offset_end,
      first_seg.order,
      createSegmentClassification(
        merged_config.scope,
        merged_config.scope_confidence,
        [...merged_config.process_labels],
        merged_config.scope_explanation || null,
        merged_config.boundary_uncertainty || null
      )
    )

    const edit = createSegmentEdit(
      context.timestamp,
      context.actor,
      'merged',
      [first_seg, second_seg],
      [merged_snapshot],
      context.rationale || null
    )

    // Create new segments array
    const updated_segments: SegmentAnalytics[] = []
    for (let i = 0; i < analytics.segments.length; i++) {
      if (i === first_idx) {
        updated_segments.push(
          createSegmentAnalytics(merged_snapshot, [...first_seg.edit_history, edit])
        )
      } else if (i === second_idx) {
        // Skip the second segment
        continue
      } else if (i > second_idx) {
        // Adjust order for segments after the merged ones
        const seg = analytics.segments[i]
        const updated_snapshot = createSegmentSnapshot(
          seg.segment_id,
          seg.text,
          seg.char_offset_start,
          seg.char_offset_end,
          seg.order - 1,
          createSegmentClassification(
            seg.scope,
            seg.scope_confidence,
            [...seg.process_labels],
            seg.scope_explanation,
            seg.boundary_uncertainty
          )
        )
        updated_segments.push(createSegmentAnalytics(updated_snapshot, [...seg.edit_history]))
      } else {
        updated_segments.push(analytics.segments[i])
      }
    }

    return createReflectionAnalytics(
      analytics.document_id,
      analytics.original_text,
      analytics.document_text,
      updated_segments,
      analytics.state,
      analytics.metadata,
      analytics.next_segment_number
    )
  }

  /**
   * Confirm working analytics.
   * Validates state, then marks as confirmed.
   */
  static confirmAnalytics(
    analytics: ReflectionAnalytics
  ): ReflectionAnalytics {
    if (analytics.state !== 'working') {
      throw new Error('Can only confirm working analytics.')
    }

    // Validation happens in createReflectionAnalytics
    return createReflectionAnalytics(
      analytics.document_id,
      analytics.original_text,
      analytics.document_text,
      analytics.segments,
      'confirmed',
      analytics.metadata,
      analytics.next_segment_number
    )
  }
}
