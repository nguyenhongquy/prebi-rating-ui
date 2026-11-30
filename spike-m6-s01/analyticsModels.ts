/**
 * M6-S01 Spike: TypeScript Analytics Corrections Models
 * 
 * This isolated prototype implements the analytics correction data structures
 * matching the Python backend models for local browser-based corrections.
 * 
 * Key constraints:
 * - Frozen/immutable data structures (no mutations)
 * - Exact text reconstruction with Unicode code-point offsets
 * - Stable segment IDs with automatic generation
 * - Edit history tracking for all corrections
 */

export type ReflectionProcessLabel = 'SW' | 'UA' | 'HA'
export type SegmentScope = 'in_scope' | 'out_of_scope' | 'uncertain'
export type ConfidenceLevel = 'confirmed' | 'uncertain'
export type AnalysisState = 'original' | 'working' | 'confirmed'
export type AnalysisSource = 'llm' | 'lecturer'
export type SegmentEditOperation = 
  | 'corrected_text'
  | 'split'
  | 'merged'
  | 'relabeled'
  | 'rescoped'
  | 'reclassified'

export function codePointLength(text: string): number {
  return Array.from(text).length
}

export function codePointSlice(text: string, start: number, end?: number): string {
  return Array.from(text).slice(start, end).join('')
}

// Validation helpers
export function validateExplanation(uncertain: boolean, explanation: string | null): void {
  if (uncertain) {
    if (!explanation || !explanation.trim()) {
      throw new Error('An uncertain decision requires a nonblank explanation.')
    }
  } else if (explanation !== null) {
    throw new Error('A confirmed decision must not have an explanation.')
  }
}

export function validateOptionalExplanation(explanation: string | null): void {
  if (explanation !== null && !explanation.trim()) {
    throw new Error('An uncertainty explanation must not be blank.')
  }
}

export interface ProcessLabel {
  label: ReflectionProcessLabel
  source: AnalysisSource
  confidence: ConfidenceLevel
  explanation: string | null
}

export function createProcessLabel(
  label: ReflectionProcessLabel,
  confidence: ConfidenceLevel,
  explanation: string | null = null,
  source: AnalysisSource = 'llm'
): ProcessLabel {
  validateExplanation(confidence === 'uncertain', explanation)
  return Object.freeze({ label, source, confidence, explanation })
}

export interface SegmentClassification {
  scope: SegmentScope
  scope_confidence: ConfidenceLevel
  scope_explanation: string | null
  boundary_uncertainty: string | null
  process_labels: readonly ProcessLabel[]
}

export function createSegmentClassification(
  scope: SegmentScope,
  scope_confidence: ConfidenceLevel,
  process_labels: readonly ProcessLabel[],
  scope_explanation: string | null = null,
  boundary_uncertainty: string | null = null
): SegmentClassification {
  if (scope === 'uncertain' && scope_confidence !== 'uncertain') {
    throw new Error('Uncertain scope requires uncertain confidence.')
  }
  validateExplanation(scope_confidence === 'uncertain', scope_explanation)
  validateOptionalExplanation(boundary_uncertainty)
  
  const labels = new Set(process_labels.map(l => l.label))
  if (process_labels.length > 3) {
    throw new Error('A segment may have at most three process labels.')
  }
  if (labels.size !== process_labels.length) {
    throw new Error('Process labels must be unique.')
  }
  
  return Object.freeze({
    scope,
    scope_confidence,
    scope_explanation,
    boundary_uncertainty,
    process_labels: Object.freeze([...process_labels])
  })
}

export interface SegmentSnapshot extends SegmentClassification {
  segment_id: string
  text: string
  char_offset_start: number
  char_offset_end: number
  order: number
}

export function createSegmentSnapshot(
  segment_id: string,
  text: string,
  char_offset_start: number,
  char_offset_end: number,
  order: number,
  classification: SegmentClassification
): SegmentSnapshot {
  if (!/^s[1-9]\d*$/.test(segment_id)) {
    throw new Error(`Invalid segment_id format: ${segment_id}`)
  }
  if (codePointLength(text) === 0) {
    throw new Error('Segment text must not be empty.')
  }
  if (char_offset_end <= char_offset_start) {
    throw new Error('Segment end must be greater than its start.')
  }
  if (order < 0) {
    throw new Error('Order must be non-negative.')
  }
  
  return Object.freeze({
    ...classification,
    segment_id,
    text,
    char_offset_start,
    char_offset_end,
    order
  })
}

export interface SegmentEdit {
  timestamp: string // ISO 8601 UTC
  actor: string
  operation: SegmentEditOperation
  before: readonly SegmentSnapshot[]
  after: readonly SegmentSnapshot[]
  rationale: string | null
}

export function createSegmentEdit(
  timestamp: string,
  actor: string,
  operation: SegmentEditOperation,
  before: readonly SegmentSnapshot[],
  after: readonly SegmentSnapshot[],
  rationale: string | null = null
): SegmentEdit {
  if (!actor || !actor.trim()) {
    throw new Error('Edit actor must not be blank.')
  }
  if (before.length === 0) {
    throw new Error('Edit must have at least one before segment.')
  }
  if (after.length === 0) {
    throw new Error('Edit must have at least one after segment.')
  }
  
  return Object.freeze({
    timestamp,
    actor: actor.trim(),
    operation,
    before: Object.freeze([...before]),
    after: Object.freeze([...after]),
    rationale
  })
}

export interface SegmentAnalytics extends SegmentSnapshot {
  edit_history: readonly SegmentEdit[]
}

export function createSegmentAnalytics(
  snapshot: SegmentSnapshot,
  edit_history: readonly SegmentEdit[] = []
): SegmentAnalytics {
  return Object.freeze({
    ...snapshot,
    edit_history: Object.freeze([...edit_history])
  })
}

export interface AnalyticsMetadata {
  schema_version: string
  codebook_version: string
  prompt_version: string
  model_identifier: string
  analysis_timestamp: string // ISO 8601 UTC
}

export function createAnalyticsMetadata(
  schema_version: string,
  codebook_version: string,
  prompt_version: string,
  model_identifier: string,
  analysis_timestamp: string
): AnalyticsMetadata {
  const validateVersion = (v: string, name: string): void => {
    if (!v || !v.trim()) {
      throw new Error(`${name} must not be blank.`)
    }
    if (!isSemVer(v)) {
      throw new Error(`${name} must use semantic versioning.`)
    }
  }
  
  if (!model_identifier || !model_identifier.trim()) {
    throw new Error('Model identifier must not be blank.')
  }
  
  validateVersion(schema_version, 'Schema version')
  validateVersion(codebook_version, 'Codebook version')
  validateVersion(prompt_version, 'Prompt version')
  
  // Validate ISO 8601 UTC timestamp
  const date = new Date(analysis_timestamp)
  if (isNaN(date.getTime()) || analysis_timestamp.slice(-1) !== 'Z') {
    throw new Error('Analysis timestamp must be ISO 8601 UTC.')
  }
  
  return Object.freeze({
    schema_version: schema_version.trim(),
    codebook_version: codebook_version.trim(),
    prompt_version: prompt_version.trim(),
    model_identifier: model_identifier.trim(),
    analysis_timestamp
  })
}

export interface ReflectionAnalytics {
  document_id: string
  original_text: string
  document_text: string
  segments: readonly SegmentAnalytics[]
  state: AnalysisState
  metadata: AnalyticsMetadata
  next_segment_number: number
}

export function validateReflectionAnalyticsStructure(
  document_id: string,
  original_text: string,
  document_text: string,
  segments: readonly SegmentAnalytics[],
  state: AnalysisState,
  metadata: AnalyticsMetadata,
  next_segment_number: number
): void {
  if (!document_id || !document_id.trim() || document_id.length > 128) {
    throw new Error('Document ID must be non-blank and ≤128 characters.')
  }
  
  if (state === 'original' && document_text !== original_text) {
    throw new Error('Original artifact text must match original_text.')
  }
  
  if (state === 'original' && segments.some(s => s.edit_history.length > 0)) {
    throw new Error('Original artifacts cannot contain lecturer edits.')
  }
  
  const seen_ids = new Set<string>()
  const all_numbers: number[] = []
  let cursor = 0
  
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i]
    
    if (seen_ids.has(segment.segment_id)) {
      throw new Error('Segment IDs must be unique.')
    }
    seen_ids.add(segment.segment_id)
    all_numbers.push(parseInt(segment.segment_id.slice(1), 10))
    
    if (segment.order !== i || segment.char_offset_start !== cursor) {
      throw new Error('Segments must be ordered and contiguous.')
    }
    
    const actual_text = codePointSlice(document_text, segment.char_offset_start, segment.char_offset_end)
    if (actual_text !== segment.text) {
      throw new Error(
        `Segment text mismatch at order ${i}: expected "${segment.text}", ` +
        `got "${actual_text}" from offsets [${segment.char_offset_start}, ${segment.char_offset_end})`
      )
    }
    
    cursor = segment.char_offset_end
    
    for (const edit of segment.edit_history) {
      for (const item of [...edit.before, ...edit.after]) {
        all_numbers.push(parseInt(item.segment_id.slice(1), 10))
      }
    }
  }
  
  if (cursor !== codePointLength(document_text)) {
    throw new Error('Segments must cover the entire document text.')
  }
  
  if (segments.length === 0) {
    throw new Error('Must have at least one segment.')
  }
  
  if (all_numbers.length > 0 && next_segment_number <= Math.max(...all_numbers)) {
    throw new Error(
      `next_segment_number (${next_segment_number}) must exceed all used segment IDs (max: ${Math.max(...all_numbers)})`
    )
  }
}

export function createReflectionAnalytics(
  document_id: string,
  original_text: string,
  document_text: string,
  segments: readonly SegmentAnalytics[],
  state: AnalysisState,
  metadata: AnalyticsMetadata,
  next_segment_number: number
): ReflectionAnalytics {
  validateReflectionAnalyticsStructure(
    document_id,
    original_text,
    document_text,
    segments,
    state,
    metadata,
    next_segment_number
  )
  
  return Object.freeze({
    document_id,
    original_text,
    document_text,
    segments: Object.freeze([...segments]),
    state,
    metadata,
    next_segment_number
  })
}

// Helper function to validate semantic versioning
function isSemVer(version: string): boolean {
  const semverRegex = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
  return semverRegex.test(version)
}
