import {
  currentSelectedFeedbackDraft,
  parseResearchSession,
  resolveSelectedFeedbackOriginal,
  type ResearchSession,
} from './researchContracts'
import { projectEditableFeedbackContent, type EditableFeedbackContent } from './feedbackContracts'
import { projectAnnotatedStudentFeedback } from './studentFeedbackProjection'
import { canonicalJson } from './ratingValidation'

function requireModernPairedSession(value: ResearchSession) {
  const session = parseResearchSession(value)
  if ((session.schema_version !== '1.3.0' && session.schema_version !== '1.4.0')
    || session.feedback?.format !== 'paired_document_generation'
    || !session.analytics?.reviewed) {
    throw new Error('A modern paired feedback session is required.')
  }
  return session
}

function reflectionSegments(session: ResearchSession) {
  const analytics = session.analytics?.reviewed
  if (!session.analytics?.locked_at || !analytics || typeof analytics !== 'object' || Array.isArray(analytics)) {
    throw new Error('Locked confirmed analytics are required for feedback review.')
  }
  return projectAnnotatedStudentFeedback({} as EditableFeedbackContent['feedback'], analytics as Record<string, unknown>).segments
}

function referenceOptions(session: ResearchSession) {
  const analytics = session.analytics?.reviewed
  if (!analytics || typeof analytics !== 'object' || Array.isArray(analytics)
    || !Array.isArray((analytics as Record<string, unknown>).segments)) {
    throw new Error('Locked confirmed analytics are required for evidence references.')
  }
  const record = analytics as Record<string, unknown>
  return projectAnnotatedStudentFeedback({} as EditableFeedbackContent['feedback'], record).segments.map((segment, index) => {
    const source = (record.segments as unknown[])[index]
    if (!source || typeof source !== 'object' || Array.isArray(source)
      || typeof (source as Record<string, unknown>).segment_id !== 'string') {
      throw new Error('Locked analytics evidence references are invalid.')
    }
    return {
      display_id: segment.display_id,
      reference_id: (source as Record<string, unknown>).segment_id as string,
    }
  })
}

function displaySynthesis(session: ResearchSession, source: Array<Record<string, unknown>>) {
  const options = referenceOptions(session)
  const displayIds = new Map(options.map(option => [option.reference_id, option.display_id]))
  return source.map(entry => {
    const result: Record<string, unknown> = {}
    for (const key of ['demonstrated_depth', 'development', 'integrative_coherence', 'limitations', 'uncertainty']) {
      const value = entry[key]
      if (!Array.isArray(value)) throw new Error('Evidence synthesis claims are invalid.')
      result[key] = value.map(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new Error('Evidence synthesis entries are invalid.')
        }
        const record = item as Record<string, unknown>
        const references = record.evidence_refs
        if (typeof record.interpretation !== 'string' || !record.interpretation
          || !Array.isArray(references)
          || references.some(reference => typeof reference !== 'string' || !displayIds.has(reference))) {
          throw new Error('Evidence synthesis references do not resolve to the locked reflection.')
        }
        return {
          interpretation: record.interpretation,
          evidence_refs: references.map(reference => displayIds.get(reference as string)!),
        }
      })
    }
    if (entry.dimension_id !== 'SW' && entry.dimension_id !== 'UA' && entry.dimension_id !== 'HA') {
      throw new Error('Evidence synthesis dimension is invalid.')
    }
    result.dimension_id = entry.dimension_id
    return result
  })
}

function studentFeedback(session: ResearchSession, condition: 'G1' | 'G1.1') {
  const original = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.conditions[condition].original
    : null
  if (!original || !session.analytics?.reviewed) {
    throw new Error('The exact paired original and locked analytics are required for feedback review.')
  }
  return projectAnnotatedStudentFeedback(original.output.feedback, session.analytics.reviewed as Record<string, unknown>).sections
}

export function selectComparisonDisclosure(value: ResearchSession) {
  const session = requireModernPairedSession(value)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  if (!review) throw new Error('Comparison disclosure requires a persisted candidate assignment.')
  return {
    reflection_segments: reflectionSegments(session),
    candidates: (['A', 'B'] as const).map(label => ({
      label,
      qualitative_feedback: studentFeedback(session, review.display_order[label]),
    })),
  }
}

export function selectBaselineDisclosure(value: ResearchSession) {
  const session = requireModernPairedSession(value)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  if (!review?.selection) throw new Error('Baseline disclosure requires a durably selected original.')
  return {
    display_label: review.selection.label,
    reflection_segments: reflectionSegments(session),
    qualitative_feedback: studentFeedback(session, review.selection.condition),
  }
}

function canonicalRef(value: unknown): string {
  return canonicalJson(value)
}

export function selectInformedReviewDisclosure(value: ResearchSession) {
  const session = requireModernPairedSession(value)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  if (!review?.selection || !review.selected_review?.baseline_reference
    || !session.evaluations.some(evaluation =>
      evaluation.questionnaire_id === 'feedback_baseline'
      && (evaluation.status === 'submitted' || evaluation.status === 'skipped')
      && canonicalRef(evaluation.artifact) === canonicalRef(review.selected_review?.baseline_reference))) {
    throw new Error('Informed-review disclosure requires an exactly resolved selected-original evaluation.')
  }
  const original = resolveSelectedFeedbackOriginal(session)
  const draft = currentSelectedFeedbackDraft(session)
  if (!session.analytics?.reviewed || !session.analytics.locked_at) {
    throw new Error('Informed review requires locked confirmed analytics.')
  }
  return {
    reflection_segments: reflectionSegments(session),
    original_content: projectEditableFeedbackContent(original),
    editable_content: structuredClone(draft),
    reference_options: referenceOptions(session),
    evidence_synthesis: displaySynthesis(session, original.output.evidence_synthesis),
    unselected_original: selectComparisonDisclosure(session).candidates.find(candidate => candidate.label !== review.selection!.label)!,
  }
}
