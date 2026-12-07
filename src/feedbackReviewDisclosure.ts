import {
  currentSelectedFeedbackDraft,
  parseResearchSession,
  resolveSelectedFeedbackOriginal,
  type ResearchSession,
} from './researchContracts'
import type { EditableFeedbackContent } from './feedbackContracts'
import { projectStudentFeedback } from './studentFeedbackProjection'
import { canonicalJson } from './ratingValidation'

type QualitativeFeedback = EditableFeedbackContent['feedback']

function isQualitativeFeedback(value: unknown): value is QualitativeFeedback {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  for (const category of ['strengths', 'weaknesses', 'suggestions'] as const) {
    const items = (value as Record<string, unknown>)[category]
    if (items === undefined) continue
    if (!Array.isArray(items) || items.some(item =>
      !item || typeof item !== 'object' || Array.isArray(item)
      || typeof (item as Record<string, unknown>).message !== 'string')) return false
  }
  return true
}

function qualitativeFeedback(session: ResearchSession, condition: 'G1' | 'G1.1') {
  const feedback = session.feedback
  const original = feedback?.format === 'paired_document_generation'
    ? feedback.conditions[condition].original
    : null
  if (!original || !isQualitativeFeedback(original.output.feedback)) {
    throw new Error('The immutable original qualitative feedback is unavailable.')
  }
  return projectStudentFeedback(original.output.feedback)
}

function requireModernPairedSession(value: ResearchSession) {
  const session = parseResearchSession(value)
  if ((session.schema_version !== '1.3.0' && session.schema_version !== '1.4.0')
    || session.feedback?.format !== 'paired_document_generation'
    || !session.analytics?.reviewed) {
    throw new Error('A modern paired feedback session is required.')
  }
  return session
}

export function selectComparisonDisclosure(value: ResearchSession) {
  const session = requireModernPairedSession(value)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  if (!review) throw new Error('Comparison disclosure requires a persisted candidate assignment.')
  return {
    reflection: session.prepared_text,
    confirmed_analytics: structuredClone(session.analytics!.reviewed),
    candidates: (['A', 'B'] as const).map(label => ({
      label,
      qualitative_feedback: qualitativeFeedback(session, review.display_order[label]),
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
    qualitative_feedback: qualitativeFeedback(session, review.selection.condition),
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
  return {
    assessment: structuredClone(draft.assessment),
    qualitative_feedback: projectStudentFeedback(draft.feedback),
    evidence_synthesis: structuredClone(original.output.evidence_synthesis),
  }
}
