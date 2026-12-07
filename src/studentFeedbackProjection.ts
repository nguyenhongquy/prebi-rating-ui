import type { EditableFeedbackContent } from './feedbackContracts'

export type StudentFeedbackCategory = 'strengths' | 'weaknesses' | 'suggestions'

export interface StudentFeedbackSection {
  category: StudentFeedbackCategory
  messages: string[]
}

export type StudentFeedbackContent = StudentFeedbackSection[]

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
