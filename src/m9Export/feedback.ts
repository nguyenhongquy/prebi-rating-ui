export const reflectionCategories = ['SW', 'UA', 'HA'] as const

export type ReflectionCategory = (typeof reflectionCategories)[number]
export type AnnotationConfidence = 'confirmed' | 'uncertain' | 'mixed'
export type AnnotationScope = 'in-scope' | 'out-of-scope' | 'uncertain'

export type ReflectionAnnotation = {
  category: ReflectionCategory
  confidence: AnnotationConfidence
}

export type ReflectionSegment = {
  text: string
  annotations: ReflectionAnnotation[]
  scope: AnnotationScope
}

export type ReflectionParagraph = {
  segments: ReflectionSegment[]
}

export type AnnotatedReflection = {
  paragraphs: ReflectionParagraph[]
}

export type FeedbackItem = string | {
  text: string
  references?: number[]
}

export type FeedbackSection = {
  heading: string
  paragraphs: FeedbackItem[]
}

export type FeedbackLetter = {
  title: string
  salutation: string
  introduction: string
  sections: FeedbackSection[]
  closing: string
  signature: string
  reflection?: AnnotatedReflection
}

export function getFeedbackItemText(item: FeedbackItem): string {
  return typeof item === 'string' ? item : item.text
}

export function getFeedbackItemReferences(item: FeedbackItem): number[] {
  return typeof item === 'string' ? [] : item.references ?? []
}

export function getReflectionSegments(reflection: AnnotatedReflection | undefined): ReflectionSegment[] {
  return reflection?.paragraphs.flatMap(paragraph => paragraph.segments) ?? []
}

export function getReflectionParagraphDisplayIds(reflection: AnnotatedReflection | undefined): number[] {
  let nextDisplayId = 0
  return reflection?.paragraphs.flatMap(paragraph => {
    const paragraphDisplayId = nextDisplayId + 1
    nextDisplayId += paragraph.segments.length
    return paragraph.segments.map(() => paragraphDisplayId)
  }) ?? []
}

export function getRenderableSections(sections: FeedbackSection[]): FeedbackSection[] {
  return sections.filter(section => section.paragraphs.some(paragraph => getFeedbackItemText(paragraph).trim().length > 0))
}

export function validateFeedbackReferences(letter: FeedbackLetter): void {
  const segmentCount = getReflectionSegments(letter.reflection).length
  letter.sections.forEach(section => {
    section.paragraphs.forEach(item => {
      getFeedbackItemReferences(item).forEach(reference => {
        if (!Number.isInteger(reference) || reference < 1 || reference > segmentCount) {
          throw new RangeError(`Reflection reference ${reference} is outside the available display IDs.`)
        }
      })
    })
  })
}
