import type { EditableFeedbackContent } from './feedbackContracts'

export type StudentFeedbackCategory = 'strengths' | 'weaknesses' | 'suggestions'

export interface StudentFeedbackSection {
  category: StudentFeedbackCategory
  messages: string[]
}

export type StudentFeedbackContent = StudentFeedbackSection[]

export interface AnnotatedStudentSegment {
  display_id: string
  text: string
  scope: 'in_scope' | 'out_of_scope' | 'uncertain'
  scope_confidence: 'confirmed' | 'uncertain'
  boundary_uncertain: boolean
  process_labels: Array<{ label: 'SW' | 'UA' | 'HA'; confidence: 'confirmed' | 'uncertain' }>
}

export type ScopedStudentContent =
  | { scope: 'feedback_only'; sections: StudentFeedbackContent }
  | {
      scope: 'annotated_reflection_and_feedback'
      segments: AnnotatedStudentSegment[]
      sections: Array<{
        category: StudentFeedbackCategory
        items: Array<{ message: string; references: string[] }>
      }>
    }

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function projectAnnotatedStudentFeedback(
  feedback: EditableFeedbackContent['feedback'],
  analytics: Record<string, unknown>,
): Extract<ScopedStudentContent, { scope: 'annotated_reflection_and_feedback' }> {
  if (!isRecord(feedback) || typeof analytics.document_text !== 'string' || !Array.isArray(analytics.segments)) {
    throw new Error('Student projection requires valid feedback and reflection segments.')
  }
  const sourceText = Array.from(analytics.document_text)
  const numbers = new Map<string, string>()
  let cursor = 0
  const segments: AnnotatedStudentSegment[] = analytics.segments.map((value, index) => {
    if (!isRecord(value) || typeof value.segment_id !== 'string' || numbers.has(value.segment_id)
      || value.order !== index || value.char_offset_start !== cursor
      || typeof value.char_offset_end !== 'number' || !Number.isSafeInteger(value.char_offset_end)
      || value.char_offset_end <= cursor || typeof value.text !== 'string'
      || sourceText.slice(cursor, value.char_offset_end).join('') !== value.text
      || (value.scope !== 'in_scope' && value.scope !== 'out_of_scope' && value.scope !== 'uncertain')
      || (value.scope_confidence !== 'confirmed' && value.scope_confidence !== 'uncertain')
      || (value.boundary_uncertainty !== null && typeof value.boundary_uncertainty !== 'string')
      || !Array.isArray(value.process_labels) || value.process_labels.length > 3) {
      throw new Error('Student projection requires ordered, unique and valid reflection segments.')
    }
    const seenLabels = new Set<string>()
    const process_labels: AnnotatedStudentSegment['process_labels'] = value.process_labels.map(label => {
      if (!isRecord(label) || (label.label !== 'SW' && label.label !== 'UA' && label.label !== 'HA')
        || (label.confidence !== 'confirmed' && label.confidence !== 'uncertain')
        || seenLabels.has(label.label)) {
        throw new Error('Student projection requires valid unique process labels.')
      }
      seenLabels.add(label.label)
      return { label: label.label, confidence: label.confidence }
    })
    cursor = value.char_offset_end
    const display_id = `S${index + 1}`
    numbers.set(value.segment_id, display_id)
    return {
      display_id, text: value.text, scope: value.scope, scope_confidence: value.scope_confidence,
      boundary_uncertain: value.boundary_uncertainty !== null, process_labels,
    }
  })
  if (cursor !== sourceText.length) throw new Error('Student projection requires the complete reflection.')
  const sections: Extract<ScopedStudentContent, { scope: 'annotated_reflection_and_feedback' }>['sections'] = []
  for (const category of ['strengths', 'weaknesses', 'suggestions'] as const) {
    const points = feedback[category]
    if (points === undefined) continue
    if (!Array.isArray(points)) throw new Error('Student feedback category must be an array.')
    const items = points.map(point => {
      if (!isRecord(point) || typeof point.message !== 'string'
        || (point.evidence_segment_ids !== undefined && !Array.isArray(point.evidence_segment_ids))) {
        throw new Error('Student feedback item or references are invalid.')
      }
      const seen = new Set<string>()
      const references = (point.evidence_segment_ids ?? []).map((id: unknown) => {
        if (typeof id !== 'string' || seen.has(id) || !numbers.has(id)) {
          throw new Error('Student feedback evidence must reference unique reflection segments.')
        }
        seen.add(id)
        return numbers.get(id)!
      })
      return { message: point.message, references }
    })
    if (items.length) sections.push({ category, items })
  }
  return { scope: 'annotated_reflection_and_feedback', segments, sections }
}

export function projectStudentFeedback(feedback: EditableFeedbackContent['feedback']): StudentFeedbackContent {
  if (feedback === null || typeof feedback !== 'object' || Array.isArray(feedback)) {
    throw new Error('Student feedback must be a non-array object.')
  }

  const sections: StudentFeedbackContent = []
  for (const category of ['strengths', 'weaknesses', 'suggestions'] as const) {
    const items = feedback[category]
    if (items === undefined) continue
    if (!Array.isArray(items)) throw new Error('Student feedback category must be an array.')

    const messages: string[] = []
    for (const item of items) {
      if (item === null || typeof item !== 'object' || Array.isArray(item) || typeof item.message !== 'string') {
        throw new Error('Student feedback items must have a string message.')
      }
      messages.push(item.message)
    }
    if (messages.length) sections.push({ category, messages })
  }
  return sections
}
