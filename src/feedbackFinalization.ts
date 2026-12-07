import {
  hasUncheckpointedSelectedFeedback,
  latestSelectedFeedbackCheckpoint,
  parseResearchSession,
  projectSelectedAnnotatedStudentContent,
  type ResearchSession,
} from './researchContracts'
import { projectStudentFeedback } from './studentFeedbackProjection'

export function previewSelectedStudentContent(sessionValue: ResearchSession) {
  const session = parseResearchSession(sessionValue)
  if (session.stage !== 'feedback_review'
    || session.feedback?.format !== 'paired_document_generation'
    || !session.feedback.review?.selected_review?.baseline_reference
    || hasUncheckpointedSelectedFeedback(session)) {
    throw new Error('Preview requires a resolved baseline and an exact current checkpoint.')
  }
  const checkpoint = latestSelectedFeedbackCheckpoint(session)
  return {
    sessionRevision: session.revision,
    artifact: checkpoint.artifact,
    content: projectSelectedAnnotatedStudentContent(session),
  }
}

export function resolveApprovedStudentContent(sessionValue: ResearchSession) {
  const session = parseResearchSession(sessionValue)
  if (session.stage !== 'approved'
    || session.feedback?.format !== 'paired_document_generation'
    || session.feedback.review?.selected_review?.decision?.status !== 'approved') {
    throw new Error('Student content requires a valid modern approved decision.')
  }
  const decision = session.feedback.review.selected_review.decision
  if (decision.student_content_scope === 'feedback_only') {
    return { scope: 'feedback_only' as const, sections: projectStudentFeedback(latestSelectedFeedbackCheckpoint(session).feedback.feedback) }
  }
  if (decision.student_content_scope === 'annotated_reflection_and_feedback') {
    return projectSelectedAnnotatedStudentContent(session)
  }
  throw new Error('Student content requires a recognized approval scope.')
}
