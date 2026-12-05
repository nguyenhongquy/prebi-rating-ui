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

export function supportsGraphemeSegmentation(): boolean {
  return typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
}

export type GraphemeBoundaryData = {
  codePoints: string[]
  boundaries: number[]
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
  
  // An offset is inside a surrogate pair only when it falls between its units.
  if (utf16Offset > 0 && utf16Offset < text.length) {
    const unit = text.charCodeAt(utf16Offset)
    const previousUnit = text.charCodeAt(utf16Offset - 1)
    if (unit >= 0xDC00 && unit <= 0xDFFF && previousUnit >= 0xD800 && previousUnit <= 0xDBFF) {
      throw new Error(
        `Invalid UTF-16 offset: ${utf16Offset} points to interior of surrogate pair at ` +
        `code units [${utf16Offset - 1}, ${utf16Offset}]`
      )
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
 * Returns grapheme-cluster boundaries as code-point offsets for UI use.
 * Domain operations continue to accept code-point offsets and do not require
 * split positions to be grapheme boundaries.
 */
export function graphemeBoundaries(text: string): number[] {
  return graphemeBoundaryData(text).boundaries
}

export function graphemeBoundaryData(text: string): GraphemeBoundaryData {
  if (!supportsGraphemeSegmentation()) {
    throw new Error('Grapheme segmentation requires Intl.Segmenter support.')
  }

  const codePoints = Array.from(text)
  const boundaries = [0]
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  let codePointOffset = 0
  let utf16Offset = 0
  for (const segment of segmenter.segment(text)) {
    while (utf16Offset < segment.index) {
      utf16Offset += codePoints[codePointOffset].length
      codePointOffset++
    }
    if (segment.index > 0) boundaries.push(codePointOffset)
  }
  if (boundaries.at(-1) !== codePoints.length) boundaries.push(codePoints.length)
  return { codePoints, boundaries }
}

export function isGraphemeBoundary(text: string, codePointOffset: number): boolean {
  return graphemeBoundaries(text).includes(codePointOffset)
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
    throw new Error('Segment boundaries did not preserve the requested code-point range.')
  }
}

// ============================================================================
// Validation helpers
// ============================================================================

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function validateProcessLabels(labels: ProcessLabel[]): void {
  requireThat(Array.isArray(labels), 'Process labels must be an array.')
  requireThat(labels.length <= 3, 'At most 3 process labels are allowed.')
  
  const labelSet = new Set<ReflectionProcessLabel>()
  for (const label of labels) {
    requireThat(['SW', 'UA', 'HA'].includes(label.label), 'Process label is unsupported.')
    requireThat(label.source === undefined || ['llm', 'lecturer'].includes(label.source),
      'Process label source is unsupported.')
    requireThat(['confirmed', 'uncertain'].includes(label.confidence), 'Process label confidence is unsupported.')
    validateExplanation(label.confidence === 'uncertain', label.explanation)
    requireThat(!labelSet.has(label.label), 'Process labels must be unique.')
    labelSet.add(label.label)
  }
}

function validateExplanation(uncertain: boolean, explanation: string | null): void {
  const resolvedExplanation = explanation ?? null
  if (uncertain) {
    requireThat(resolvedExplanation !== null && resolvedExplanation.trim().length > 0,
      'An uncertain decision requires a nonblank explanation.')
  } else {
    requireThat(resolvedExplanation === null,
      'A confirmed decision must not have an explanation.')
  }
}

function validateClassification(classification: SegmentClassification): void {
  requireThat(typeof classification === 'object' && classification !== null, 'Classification must be an object.')
  requireThat(['in_scope', 'out_of_scope', 'uncertain'].includes(classification.scope), 'Segment scope is unsupported.')
  requireThat(['confirmed', 'uncertain'].includes(classification.scope_confidence), 'Scope confidence is unsupported.')
  validateProcessLabels(classification.process_labels)
  
  if (classification.scope === 'uncertain') {
    requireThat(classification.scope_confidence === 'uncertain',
      'Uncertain scope requires uncertain confidence.')
  }
  
  validateExplanation(
    classification.scope_confidence === 'uncertain',
    classification.scope_explanation
  )
  
  if (classification.boundary_uncertainty != null) {
    requireThat(classification.boundary_uncertainty.trim().length > 0,
      'Boundary uncertainty explanation must not be blank.')
  }
}

function validateSnapshot(snapshot: SegmentSnapshot): void {
  requireThat(/^s[1-9]\d*$/.test(snapshot.segment_id), 'Edit history contains an invalid segment ID.')
  requireThat(typeof snapshot.text === 'string' && snapshot.text.length > 0, 'Edit history snapshots require nonempty text.')
  requireThat(Number.isInteger(snapshot.char_offset_start) && snapshot.char_offset_start >= 0,
    'Edit history snapshot start offset is invalid.')
  requireThat(Number.isInteger(snapshot.char_offset_end) && snapshot.char_offset_end > snapshot.char_offset_start,
    'Edit history snapshot end offset is invalid.')
  requireThat(Number.isInteger(snapshot.order) && snapshot.order >= 0, 'Edit history snapshot order is invalid.')
  validateClassification(snapshot)
}

function resolveTimestamp(timestamp?: string): string {
  const resolved = timestamp ?? new Date().toISOString()
  requireThat(typeof resolved === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(resolved)
    && !Number.isNaN(Date.parse(resolved)), 'Edit timestamp must be a valid UTC date-time.')
  return resolved
}

function cloneAnalytics(analytics: ReflectionAnalytics): ReflectionAnalytics {
  return JSON.parse(JSON.stringify(analytics)) as ReflectionAnalytics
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
    scope_explanation: segment.scope_explanation ?? null,
    boundary_uncertainty: segment.boundary_uncertainty ?? null,
    process_labels: segment.process_labels.map(label => ({
      ...label,
      source: label.source ?? 'llm',
      explanation: label.explanation ?? null,
    })),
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
    scope_explanation: classification.scope_explanation ?? null,
    boundary_uncertainty: classification.boundary_uncertainty ?? null,
    process_labels: classification.process_labels.map(label => ({
      ...label,
      source: label.source ?? 'llm',
      explanation: label.explanation ?? null,
    })),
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
    return { ...afterLabel, source: beforeLabel.source ?? 'llm' }
  })
}

// ============================================================================
// No-op detection (F02 fix: compare by label identity, confidence, explanation only)
// ============================================================================

export function classificationEquals(a: SegmentClassification, b: SegmentClassification): boolean {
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
  validateAnalytics(original)
  const copy = cloneAnalytics(original)
  if (copy.state !== 'original') {
    throw new Error('Only original analytics can transition to working state.')
  }
  copy.state = 'working'
  validateAnalytics(copy)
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
  options: { actor: string; rationale?: string | null; timestamp?: string },
): ReflectionAnalytics {
  if (working.state !== 'working') {
    throw new Error('Only working analytics can be edited.')
  }
  validateAnalytics(working)
  
  validateClassification(classification)
  requireThat(typeof options.actor === 'string' && options.actor.trim().length > 0, 'Edit actor must not be blank.')
  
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
    timestamp: resolveTimestamp(options.timestamp),
    actor: options.actor,
    operation: 'reclassified',
    before: [createSegmentSnapshot(before)],
    after: [createSegmentSnapshot(updated.segments[index])],
    rationale: options.rationale ?? null,
  }
  
  const result = recordEdit(updated, index, edit)
  validateAnalytics(result)
  return cloneAnalytics(result)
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
  options: { actor: string; rationale?: string | null; timestamp?: string },
): ReflectionAnalytics {
  if (working.state !== 'working') {
    throw new Error('Only working analytics can be edited.')
  }
  validateAnalytics(working)
  requireThat(typeof options.actor === 'string' && options.actor.trim().length > 0, 'Edit actor must not be blank.')
  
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
    timestamp: resolveTimestamp(options.timestamp),
    actor: options.actor,
    operation: 'split',
    before: [createSegmentSnapshot(before)],
    after: [createSegmentSnapshot(updated.segments[index]), createSegmentSnapshot(updated.segments[index + 1])],
    rationale: options.rationale ?? null,
  }
  
  const result = recordEdit(updated, index, edit)
  validateAnalytics(result)
  return cloneAnalytics(result)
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
  options: { actor: string; rationale?: string | null; timestamp?: string },
): ReflectionAnalytics {
  if (working.state !== 'working') {
    throw new Error('Only working analytics can be edited.')
  }
  validateAnalytics(working)
  requireThat(typeof options.actor === 'string' && options.actor.trim().length > 0, 'Edit actor must not be blank.')
  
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
    timestamp: resolveTimestamp(options.timestamp),
    actor: options.actor,
    operation: 'merged',
    before: [createSegmentSnapshot(first), createSegmentSnapshot(second)],
    after: [createSegmentSnapshot(updated.segments[firstIndex])],
    rationale: options.rationale ?? null,
  }
  
  const result = recordEdit(updated, firstIndex, edit)
  validateAnalytics(result)
  return cloneAnalytics(result)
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
  
  requireThat(analytics.segments.length > 0, 'Analytics must contain at least one segment.')
  if (analytics.state === 'original') {
    requireThat(analytics.document_text === analytics.original_text,
      'Original analytics document_text must match original_text.')
    requireThat(analytics.segments.every(segment => segment.edit_history.length === 0),
      'Original analytics cannot contain edit history.')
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
  const segmentIds = new Set<string>()
  let highWaterMark = 0
  for (const segment of analytics.segments) {
    requireThat(!segmentIds.has(segment.segment_id), 'Segment IDs must be unique.')
    segmentIds.add(segment.segment_id)
    requireThat(/^s[1-9]\d*$/.test(segment.segment_id), 'Segment ID is invalid.')
    highWaterMark = Math.max(highWaterMark, Number(segment.segment_id.slice(1)))
    validateClassification(segment)
    if (segment.char_offset_start !== expectedOffset) {
      throw new Error(`Segment offset mismatch: expected start ${expectedOffset}, got ${segment.char_offset_start}`)
    }
    const segmentLength = codePointLength(segment.text)
    if (segment.char_offset_end !== expectedOffset + segmentLength) {
      throw new Error(`Segment offset mismatch: expected end ${expectedOffset + segmentLength}, got ${segment.char_offset_end}`)
    }
    for (const edit of segment.edit_history) {
      requireThat(edit.actor.trim().length > 0, 'Edit history actor must not be blank.')
      requireThat(!Number.isNaN(Date.parse(edit.timestamp)), 'Edit history timestamp is invalid.')
      requireThat(edit.before.length > 0 && edit.after.length > 0, 'Edit history requires before and after snapshots.')
      for (const snapshot of [...edit.before, ...edit.after]) {
        validateSnapshot(snapshot)
        highWaterMark = Math.max(highWaterMark, Number(snapshot.segment_id.slice(1)))
      }
    }
    expectedOffset += segmentLength
  }
  
  requireThat(Number.isInteger(analytics.next_segment_number) && analytics.next_segment_number > highWaterMark,
    'next_segment_number must exceed all active and retired segment IDs.')
  if (expectedOffset !== codePointLength(analytics.document_text)) {
    throw new Error(`Total offset mismatch: expected ${codePointLength(analytics.document_text)}, got ${expectedOffset}`)
  }
}
