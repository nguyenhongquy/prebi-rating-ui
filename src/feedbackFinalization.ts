import {
  hasUncheckpointedSelectedFeedback,
  latestSelectedFeedbackCheckpoint,
  parseResearchSession,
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
    content: projectStudentFeedback(checkpoint.feedback.feedback),
  }
}

export function resolveApprovedStudentContent(sessionValue: ResearchSession) {
  const session = parseResearchSession(sessionValue)
  if (session.stage !== 'approved'
    || session.feedback?.format !== 'paired_document_generation'
    || session.feedback.review?.selected_review?.decision?.status !== 'approved') {
    throw new Error('Student content requires a valid modern approved decision.')
  }
  return projectStudentFeedback(latestSelectedFeedbackCheckpoint(session).feedback.feedback)
}
