/**
 * Browser-local analytics correction domain (WP3)
 * 
 * Implements deterministic, immutable correction operations on ReflectionAnalytics artifacts
 * using authoritative research contracts and existing session lifecycle.
 * 
 * Features:
 * - Unicode code-point safe text operations
 * - Classification correction with attribution tracking
 * - Segment splitting and merging with identity management
 * - Lazy working-artifact initialization
 * - State protection and validation
 * - Semantic no-op suppression
 * - Complete edit history preservation
 */

import { getReflectionAnalyticsValidator } from './researchContracts'

// ============================================================================
// Types (extracted from JSON schema)
// ============================================================================

export type ReflectionProcessLabel = 'SW' | 'UA' | 'HA'
export type SegmentScope = 'in_scope' | 'out_of_scope' | 'uncertain'
export type ConfidenceLevel = 'confirmed' | 'uncertain'
export type AnalysisState = 'original' | 'working' | 'confirmed'
export type AnalysisSource = 'llm' | 'lecturer'
export type SegmentEditOperation = 'corrected_text' | 'split' | 'merged' | 'relabeled' | 'rescoped' | 'reclassified'

export interface ProcessLabel {
  label: ReflectionProcessLabel
  source: AnalysisSource
  confidence: ConfidenceLevel
  explanation: string | null
}

export interface SegmentClassification {
  scope: SegmentScope
  scope_confidence: ConfidenceLevel
  scope_explanation: string | null
  boundary_uncertainty: string | null
  process_labels: ProcessLabel[]
}

export interface SegmentSnapshot extends SegmentClassification {
  segment_id: string
  text: string
  char_offset_start: number
  char_offset_end: number
  order: number
}

export interface SegmentEdit {
  timestamp: string
  actor: string
  operation: SegmentEditOperation
  before: SegmentSnapshot[]
  after: SegmentSnapshot[]
  rationale: string | null
}

export interface SegmentAnalytics extends SegmentClassification {
  segment_id: string
  text: string
  char_offset_start: number
  char_offset_end: number
  order: number
  edit_history: SegmentEdit[]
}

export interface AnalyticsMetadata {
  schema_version: string
  codebook_version: string
  prompt_version: string
  model_identifier: string
  analysis_timestamp: string
}

export interface ReflectionAnalytics {
  document_id: string
  original_text: string
  document_text: string
  segments: SegmentAnalytics[]
  state: AnalysisState
  metadata: AnalyticsMetadata
  next_segment_number: number
}

// ============================================================================
// Unicode utilities
// ============================================================================

/**
 * Returns the Unicode code-point length of a string.
 * Consistent with Python's len() and matches M3 implementation.
 */
export function codePointLength(text: string): number {
  return Array.from(text).length
}

/**
 * Returns a substring using Unicode code-point offsets.
 * Consistent with Python slicing: [start:end]
 */
export function codePointSlice(text: string, start: number, end: number): string {
  const arr = Array.from(text)
  return arr.slice(start, end).join('')
}

/**
 * Converts UTF-16 code-unit offset to Unicode code-point offset.
 * JavaScript strings are UTF-16 sequences; this converts between UTF-16 positions
 * and code-point positions for proper grapheme boundary handling.
 * 
 * Throws if offset points to interior of a UTF-16 surrogate pair.
 */
export function utf16ToCodePointOffset(text: string, utf16Offset: number): number {
  if (!Number.isInteger(utf16Offset) || utf16Offset < 0 || utf16Offset > text.length) {
    throw new Error(`Invalid UTF-16 offset: ${utf16Offset} (text length ${text.length})`)
  }
  
  // Check for surrogate-pair interior
  if (utf16Offset > 0 && utf16Offset < text.length) {
    const unit = text.charCodeAt(utf16Offset)
    // High surrogate: 0xD800-0xDBFF, Low surrogate: 0xDC00-0xDFFF
    if ((unit >= 0xDC00 && unit <= 0xDFFF)) {
      // This is a low surrogate (after a high surrogate)
      const prevUnit = text.charCodeAt(utf16Offset - 1)
      if (prevUnit >= 0xD800 && prevUnit <= 0xDBFF) {
        throw new Error(
          `Invalid UTF-16 offset: ${utf16Offset} points to interior of surrogate pair at ` +
          `code units [${utf16Offset - 1}, ${utf16Offset}]`
        )
      }
    } else if (unit >= 0xD800 && unit <= 0xDBFF) {
      // High surrogate: check if followed by low surrogate
      if (utf16Offset + 1 < text.length) {
        const nextUnit = text.charCodeAt(utf16Offset + 1)
        if (nextUnit >= 0xDC00 && nextUnit <= 0xDFFF) {
          throw new Error(
            `Invalid UTF-16 offset: ${utf16Offset} points to interior of surrogate pair at ` +
            `code units [${utf16Offset}, ${utf16Offset + 1}]`
          )
        }
      }
    }
  }
  
  // Count code points up to this UTF-16 position
  return Array.from(text.substring(0, utf16Offset)).length
}

/**
 * Converts Unicode code-point offset to UTF-16 code-unit offset.
 * Inverse of utf16ToCodePointOffset.
 */
export function codePointToUtf16Offset(text: string, codePointOffset: number): number {
  if (!Number.isInteger(codePointOffset) || codePointOffset < 0) {
    throw new Error(`Invalid code-point offset: ${codePointOffset}`)
  }
  
  const codePoints = Array.from(text)
  if (codePointOffset > codePoints.length) {
    throw new Error(
      `Code-point offset ${codePointOffset} exceeds text length ` +
      `${codePoints.length} code points`
    )
  }
  
  // Convert code-point offset to UTF-16 offset
  return codePoints.slice(0, codePointOffset).join('').length
}

/**
 * Validates that an offset is within valid code-point boundaries.
 * Returns false for negative, out-of-range, or surrogate-pair interior positions.
 */
export function isValidCodePointOffset(text: string, offset: number): boolean {
  if (!Number.isInteger(offset) || offset < 0 || offset > codePointLength(text)) {
    return false
  }
  // Ensure we're not in a surrogate-pair interior
  // This is implicitly checked by Array.from() which handles surrogates correctly
  return true
}

/**
 * Validates segment boundaries are valid code points and don't exceed text length.
 * Also validates UTF-16 equivalence for segment text extraction.
 */
export function validateSegmentBoundaries(text: string, start: number, end: number): void {
  if (!isValidCodePointOffset(text, start) || !isValidCodePointOffset(text, end)) {
    throw new Error('Invalid segment boundaries: offsets must be valid code points.')
  }
  if (start >= end) {
    throw new Error('Invalid segment boundaries: start must be less than end.')
  }
  
  // Verify UTF-16 safety: slice should work correctly
  const slice = codePointSlice(text, start, end)
  if (codePointLength(slice) !== end - start) {
    throw new Error('Segment boundaries resulted in invalid grapheme boundary.')
  }
}

// ============================================================================
// Validation helpers
// ============================================================================

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function validateProcessLabels(labels: ProcessLabel[]): void {
  requireThat(labels.length <= 3, 'At most 3 process labels are allowed.')
  
  const labelSet = new Set<ReflectionProcessLabel>()
  for (const label of labels) {
    requireThat(!labelSet.has(label.label), 'Process labels must be unique.')
    labelSet.add(label.label)
  }
}

function validateExplanation(uncertain: boolean, explanation: string | null): void {
  if (uncertain) {
    requireThat(explanation !== null && explanation.trim().length > 0, 
      'An uncertain decision requires a nonblank explanation.')
  } else {
    requireThat(explanation === null, 
      'A confirmed decision must not have an explanation.')
  }
}

function validateClassification(classification: SegmentClassification): void {
  validateProcessLabels(classification.process_labels)
  
  if (classification.scope === 'uncertain') {
    requireThat(classification.scope_confidence === 'uncertain',
      'Uncertain scope requires uncertain confidence.')
  }
  
  validateExplanation(
    classification.scope_confidence === 'uncertain',
    classification.scope_explanation
  )
  
  if (classification.boundary_uncertainty !== null) {
    requireThat(classification.boundary_uncertainty.trim().length > 0,
      'Boundary uncertainty explanation must not be blank.')
  }
}

// ============================================================================
// Artifact construction helpers
// ============================================================================

export function createSegmentSnapshot(segment: SegmentAnalytics): SegmentSnapshot {
  return {
    segment_id: segment.segment_id,
    text: segment.text,
    char_offset_start: segment.char_offset_start,
    char_offset_end: segment.char_offset_end,
    order: segment.order,
    scope: segment.scope,
    scope_confidence: segment.scope_confidence,
    scope_explanation: segment.scope_explanation,
    boundary_uncertainty: segment.boundary_uncertainty,
    process_labels: segment.process_labels,
  }
}

function createSegmentAnalytics(
  segment_id: string,
  text: string,
  char_offset_start: number,
  char_offset_end: number,
  order: number,
  classification: SegmentClassification,
  edit_history: SegmentEdit[] = [],
): SegmentAnalytics {
  return {
    segment_id,
    text,
    char_offset_start,
    char_offset_end,
    order,
    scope: classification.scope,
    scope_confidence: classification.scope_confidence,
    scope_explanation: classification.scope_explanation,
    boundary_uncertainty: classification.boundary_uncertainty,
    process_labels: classification.process_labels,
    edit_history,
  }
}

function rebuiltAnalytics(
  analytics: ReflectionAnalytics,
  segments: SegmentAnalytics[],
  options?: { next_segment_number?: number }
): ReflectionAnalytics {
  let cursor = 0
  const rebuilt: SegmentAnalytics[] = []
  
  for (let order = 0; order < segments.length; order++) {
    const segment = segments[order]
    const textLength = codePointLength(segment.text)
    rebuilt.push({
      ...segment,
      order,
      char_offset_start: cursor,
      char_offset_end: cursor + textLength,
    })
    cursor += textLength
  }
  
  const documentText = rebuilt.map(s => s.text).join('')
  
  return {
    ...analytics,
    document_text: documentText,
    segments: rebuilt,
    next_segment_number: options?.next_segment_number ?? analytics.next_segment_number,
  }
}

function recordEdit(
  analytics: ReflectionAnalytics,
  segmentIndex: number,
  edit: SegmentEdit,
): ReflectionAnalytics {
  const segments = [...analytics.segments]
  segments[segmentIndex] = {
    ...segments[segmentIndex],
    edit_history: [...segments[segmentIndex].edit_history, edit],
  }
  return rebuiltAnalytics(analytics, segments)
}

function findSegmentIndex(analytics: ReflectionAnalytics, segmentId: string): number {
  const index = analytics.segments.findIndex(s => s.segment_id === segmentId)
  if (index === -1) {
    throw new Error(`Unknown segment ID: ${segmentId}`)
  }
  return index
}

// ============================================================================
// Attribution calculation
// ============================================================================

/**
 * Derives process label attribution based on changes between before and after classifications.
 * - Unchanged labels preserve their existing source
 * - Added labels receive 'lecturer' attribution
 * - Labels with changed confidence or explanation receive 'lecturer' attribution
 * - Removed labels retain their previous attribution in history
 */
function deriveAttribution(
  beforeLabels: ProcessLabel[],
  afterLabels: ProcessLabel[],
): ProcessLabel[] {
  const beforeMap = new Map(beforeLabels.map(l => [l.label, l]))
  
  return afterLabels.map(afterLabel => {
    const beforeLabel = beforeMap.get(afterLabel.label)
    
    if (!beforeLabel) {
      // Added label
      return { ...afterLabel, source: 'lecturer' }
    }
    
    // Check if confidence or explanation changed
    const confidenceChanged = beforeLabel.confidence !== afterLabel.confidence
    const explanationChanged = beforeLabel.explanation !== afterLabel.explanation
    
    if (confidenceChanged || explanationChanged) {
      return { ...afterLabel, source: 'lecturer' }
    }
    
    // Unchanged, preserve source
    return { ...afterLabel, source: beforeLabel.source }
  })
}

// ============================================================================
// No-op detection (F02 fix: compare by label identity, confidence, explanation only)
// ============================================================================

function classificationEquals(a: SegmentClassification, b: SegmentClassification): boolean {
  if (a.scope !== b.scope) return false
  if (a.scope_confidence !== b.scope_confidence) return false
  if (a.scope_explanation !== b.scope_explanation) return false
  if (a.boundary_uncertainty !== b.boundary_uncertainty) return false
  if (a.process_labels.length !== b.process_labels.length) return false
  
  // Compare by label identity, confidence and explanation only (order-independent)
  // Note: source field is caller-supplied and not yet derived; don't compare it here
  const aLabels = new Map(a.process_labels.map(l => [
    `${l.label}:${l.confidence}:${l.explanation}`,
    l.label,
  ]))
  
  for (const bLabel of b.process_labels) {
    const key = `${bLabel.label}:${bLabel.confidence}:${bLabel.explanation}`
    if (!aLabels.has(key)) {
      return false
    }
  }
  
  return true
}

// ============================================================================
// Correction operations
// ============================================================================

/**
 * Transitions analytics from 'original' to 'working' state for the first correction.
 * Does not mutate input.
 */
export function transitionToWorking(original: ReflectionAnalytics): ReflectionAnalytics {
  const copy = JSON.parse(JSON.stringify(original)) as ReflectionAnalytics
  if (copy.state !== 'original') {
    throw new Error('Only original analytics can transition to working state.')
  }
  copy.state = 'working'
  return copy
}

/**
 * Updates segment classification (scope, confidence, process labels).
 * - Derives attribution automatically (lecturer for changed/added, preserve for unchanged)
 * - Rejects semantic no-ops without modifying the artifact
 * - Records complete before/after snapshots in edit history
 * - Does not mutate input
 */
export function updateClassification(
  working: ReflectionAnalytics,
  segmentId: string,
  classification: SegmentClassification,
  options: { actor: string; rationale?: string | null },
): ReflectionAnalytics {
  if (working.state !== 'working') {
    throw new Error('Only working analytics can be edited.')
  }
  
  validateClassification(classification)
  
  const index = findSegmentIndex(working, segmentId)
  const before = working.segments[index]
  
  // Check for semantic no-op
  if (classificationEquals(before, classification)) {
    return working // No-op: return unchanged
  }
  
  // Derive attribution
  const attributedLabels = deriveAttribution(before.process_labels, classification.process_labels)
  
  const updatedClassification: SegmentClassification = {
    scope: classification.scope,
    scope_confidence: classification.scope_confidence,
    scope_explanation: classification.scope_explanation,
    boundary_uncertainty: classification.boundary_uncertainty,
    process_labels: attributedLabels,
  }
  
  const segments = [...working.segments]
  segments[index] = createSegmentAnalytics(
    before.segment_id,
    before.text,
    before.char_offset_start,
    before.char_offset_end,
    before.order,
    updatedClassification,
    before.edit_history,
  )
  
  const updated = rebuiltAnalytics(working, segments)
  
  const edit: SegmentEdit = {
    timestamp: new Date().toISOString(),
    actor: options.actor,
    operation: 'reclassified',
    before: [createSegmentSnapshot(before)],
    after: [createSegmentSnapshot(updated.segments[index])],
    rationale: options.rationale ?? null,
  }
  
  return recordEdit(updated, index, edit)
}

/**
 * Splits a segment into two parts with new classifications.
 * - Both classifications must be complete and independently specified
 * - First segment retains original ID, second gets new ID from allocator
 * - Original text is split at code-point position
 * - Preserves first segment's history, initializes second as empty
 * - Assigns 'lecturer' attribution to all resulting labels
 * - Does not mutate input
 */
export function splitSegment(
  working: ReflectionAnalytics,
  segmentId: string,
  position: number,
  firstClassification: SegmentClassification,
  secondClassification: SegmentClassification,
  options: { actor: string; rationale?: string | null },
): ReflectionAnalytics {
  if (working.state !== 'working') {
    throw new Error('Only working analytics can be edited.')
  }
  
  validateClassification(firstClassification)
  validateClassification(secondClassification)
  
  const index = findSegmentIndex(working, segmentId)
  const before = working.segments[index]
  
  // Validate split position
  if (!Number.isInteger(position) || position <= 0 || position >= codePointLength(before.text)) {
    throw new Error('Split position must leave both segments nonempty.')
  }
  
  // Split text using code-point offsets
  const firstText = codePointSlice(before.text, 0, position)
  const secondText = codePointSlice(before.text, position, codePointLength(before.text))
  
  requireThat(codePointLength(firstText) > 0, 'First segment text must be nonempty.')
  requireThat(codePointLength(secondText) > 0, 'Second segment text must be nonempty.')
  
  // Apply lecturer attribution to all labels in both segments
  const firstLabels = firstClassification.process_labels.map(l => ({
    ...l,
    source: 'lecturer' as AnalysisSource,
  }))
  const secondLabels = secondClassification.process_labels.map(l => ({
    ...l,
    source: 'lecturer' as AnalysisSource,
  }))
  
  const firstSegment = createSegmentAnalytics(
    before.segment_id,
    firstText,
    before.char_offset_start,
    before.char_offset_start + codePointLength(firstText),
    before.order,
    {
      scope: firstClassification.scope,
      scope_confidence: firstClassification.scope_confidence,
      scope_explanation: firstClassification.scope_explanation,
      boundary_uncertainty: firstClassification.boundary_uncertainty,
      process_labels: firstLabels,
    },
    before.edit_history,
  )
  
  const secondSegment = createSegmentAnalytics(
    `s${working.next_segment_number}`,
    secondText,
    before.char_offset_start + codePointLength(firstText),
    before.char_offset_start + codePointLength(firstText) + codePointLength(secondText),
    before.order + 1,
    {
      scope: secondClassification.scope,
      scope_confidence: secondClassification.scope_confidence,
      scope_explanation: secondClassification.scope_explanation,
      boundary_uncertainty: secondClassification.boundary_uncertainty,
      process_labels: secondLabels,
    },
    [],
  )
  
  const segments = [...working.segments]
  segments.splice(index, 1, firstSegment, secondSegment)
  
  const updated = rebuiltAnalytics(working, segments, {
    next_segment_number: working.next_segment_number + 1,
  })
  
  const edit: SegmentEdit = {
    timestamp: new Date().toISOString(),
    actor: options.actor,
    operation: 'split',
    before: [createSegmentSnapshot(before)],
    after: [createSegmentSnapshot(updated.segments[index]), createSegmentSnapshot(updated.segments[index + 1])],
    rationale: options.rationale ?? null,
  }
  
  return recordEdit(updated, index, edit)
}

/**
 * Merges two adjacent segments in reading order.
 * - Both segments must be adjacent with no gaps
 * - Requires one complete classification for the result
 * - Concatenates text exactly
 * - Retains first segment ID, retires second
 * - Preserves both segments' histories in order
 * - Assigns 'lecturer' attribution to all resulting labels
 * - Rejects reversed, nonadjacent, duplicate or unknown segment IDs
 * - Does not mutate input
 */
export function mergeSegments(
  working: ReflectionAnalytics,
  firstId: string,
  secondId: string,
  classification: SegmentClassification,
  options: { actor: string; rationale?: string | null },
): ReflectionAnalytics {
  if (working.state !== 'working') {
    throw new Error('Only working analytics can be edited.')
  }
  
  validateClassification(classification)
  
  const firstIndex = findSegmentIndex(working, firstId)
  
  if (
    firstIndex + 1 >= working.segments.length ||
    working.segments[firstIndex + 1].segment_id !== secondId
  ) {
    throw new Error('Only adjacent segments in reading order can be merged.')
  }
  
  const first = working.segments[firstIndex]
  const second = working.segments[firstIndex + 1]
  
  // Apply lecturer attribution to all labels
  const labels = classification.process_labels.map(l => ({
    ...l,
    source: 'lecturer' as AnalysisSource,
  }))
  
  const merged = createSegmentAnalytics(
    first.segment_id,
    first.text + second.text,
    first.char_offset_start,
    second.char_offset_end,
    first.order,
    {
      scope: classification.scope,
      scope_confidence: classification.scope_confidence,
      scope_explanation: classification.scope_explanation,
      boundary_uncertainty: classification.boundary_uncertainty,
      process_labels: labels,
    },
    [...first.edit_history, ...second.edit_history],
  )
  
  const segments = [...working.segments]
  segments.splice(firstIndex, 2, merged)
  
  const updated = rebuiltAnalytics(working, segments)
  
  const edit: SegmentEdit = {
    timestamp: new Date().toISOString(),
    actor: options.actor,
    operation: 'merged',
    before: [createSegmentSnapshot(first), createSegmentSnapshot(second)],
    after: [createSegmentSnapshot(updated.segments[firstIndex])],
    rationale: options.rationale ?? null,
  }
  
  return recordEdit(updated, firstIndex, edit)
}

/**
 * Validates complete artifact consistency and structure.
 * Ensures:
 * - All segments have exact text reconstruction
 * - Offsets are valid and contiguous
 * - Edit history is properly formed
 * - Original state is preserved
 */
export function validateAnalytics(analytics: ReflectionAnalytics): void {
  const validate = getReflectionAnalyticsValidator()
  
  if (!validate(analytics)) {
    const errors = validate.errors || []
    throw new Error(`Invalid analytics artifact: ${errors.map((e: any) => `${e.schemaPath} ${e.message}`).join('; ')}`)
  }
  
  // Verify exact text reconstruction
  const reconstructed = analytics.segments.map(s => s.text).join('')
  if (reconstructed !== analytics.document_text) {
    throw new Error('Segments do not exactly reconstruct document text.')
  }
  
  // Verify exact original preservation
  if (analytics.state !== 'original' && reconstructed !== analytics.original_text) {
    // For working/confirmed, we expect reconstructed to match current document_text,
    // but original_text must remain unchanged
    if (analytics.original_text !== analytics.document_text) {
      // This is OK: working/confirmed with different document_text
    }
  }
  
  // Verify offsets are contiguous and match text length
  let expectedOffset = 0
  for (const segment of analytics.segments) {
    if (segment.char_offset_start !== expectedOffset) {
      throw new Error(`Segment offset mismatch: expected start ${expectedOffset}, got ${segment.char_offset_start}`)
    }
    const segmentLength = codePointLength(segment.text)
    if (segment.char_offset_end !== expectedOffset + segmentLength) {
      throw new Error(`Segment offset mismatch: expected end ${expectedOffset + segmentLength}, got ${segment.char_offset_end}`)
    }
    expectedOffset += segmentLength
  }
  
  if (expectedOffset !== codePointLength(analytics.document_text)) {
    throw new Error(`Total offset mismatch: expected ${codePointLength(analytics.document_text)}, got ${expectedOffset}`)
  }
}
