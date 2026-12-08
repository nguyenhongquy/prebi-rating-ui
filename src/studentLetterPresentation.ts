import { resolveApprovedStudentContent } from './feedbackFinalization'
import { parseFeedbackLetterConfiguration, type FeedbackLetterConfiguration } from './feedbackLetterConfiguration'
import type { ResearchSession } from './researchContracts'
import type { ScopedStudentContent } from './studentFeedbackProjection'

export type StudentLetterPresentation = {
  reflectionLabel: string
  content: ScopedStudentContent
  configuration: FeedbackLetterConfiguration
}

// The caller must obtain the session through the durable disclosure guard; WP6 owns that boundary.
export function createStudentLetterPresentation(
  session: ResearchSession,
  configuration: FeedbackLetterConfiguration,
): StudentLetterPresentation {
  if (!/^R\d{3,}(?![\s\S])/.test(session.reflection_label)) {
    throw new Error('Das Reflexionskürzel ist ungültig.')
  }
  return {
    reflectionLabel: session.reflection_label,
    content: resolveApprovedStudentContent(session),
    configuration: parseFeedbackLetterConfiguration(configuration),
  }
}
