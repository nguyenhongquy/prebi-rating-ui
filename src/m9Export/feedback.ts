export type FeedbackSection = {
  heading: string
  paragraphs: string[]
}

export type FeedbackLetter = {
  title: string
  salutation: string
  introduction: string
  sections: FeedbackSection[]
  closing: string
  signature: string
}

export function getRenderableSections(sections: FeedbackSection[]): FeedbackSection[] {
  return sections.filter(section => section.paragraphs.some(paragraph => paragraph.trim().length > 0))
}
