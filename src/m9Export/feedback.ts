export const reflectionCategories = ['SW', 'UA', 'HA'] as const

export type ReflectionCategory = (typeof reflectionCategories)[number]
export type AnnotationConfidence = 'confirmed' | 'uncertain'
export type AnnotationScope = 'in_scope' | 'out_of_scope' | 'uncertain'

export type ReflectionAnnotation = {
  label: ReflectionCategory
  confidence: AnnotationConfidence
}

export type ReflectionSegment = {
  display_id: string
  text: string
  scope: AnnotationScope
  scope_confidence: AnnotationConfidence
  boundary_uncertain: boolean
  process_labels: ReflectionAnnotation[]
}

export type ReflectionParagraph = {
  segments: ReflectionSegment[]
}

export type AnnotatedReflection = {
  paragraphs: ReflectionParagraph[]
}

export type FeedbackItem = string | {
  text: string
  references?: string[]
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

export function getFeedbackItemReferences(item: FeedbackItem): string[] {
  return typeof item === 'string' ? [] : item.references ?? []
}

export function getReflectionSegments(reflection: AnnotatedReflection | undefined): ReflectionSegment[] {
  return reflection?.paragraphs.flatMap(paragraph => paragraph.segments) ?? []
}

export function getReflectionParagraphDisplayIds(reflection: AnnotatedReflection | undefined): string[] {
  return reflection?.paragraphs.flatMap(paragraph => {
    const paragraphDisplayId = paragraph.segments[0]?.display_id
    return paragraph.segments.map(() => paragraphDisplayId)
  }) ?? []
}

export function getRenderableSections(sections: FeedbackSection[]): FeedbackSection[] {
  return sections.filter(section => section.paragraphs.some(paragraph => getFeedbackItemText(paragraph).trim().length > 0))
}

export function validateFeedbackReferences(letter: FeedbackLetter): void {
  const segments = getReflectionSegments(letter.reflection)
  segments.forEach((segment, index) => {
    if (segment.display_id !== `S${index + 1}` || typeof segment.text !== 'string'
      || !['in_scope', 'out_of_scope', 'uncertain'].includes(segment.scope)
      || !['confirmed', 'uncertain'].includes(segment.scope_confidence)
      || typeof segment.boundary_uncertain !== 'boolean'
      || !Array.isArray(segment.process_labels) || segment.process_labels.length > 3) {
      throw new Error('Invalid reflection segment.')
    }
    const labels = new Set<string>()
    segment.process_labels.forEach(annotation => {
      if (!reflectionCategories.includes(annotation.label)
        || !['confirmed', 'uncertain'].includes(annotation.confidence)
        || labels.has(annotation.label)) {
        throw new Error('Invalid or duplicate reflection process label.')
      }
      labels.add(annotation.label)
    })
  })
  const displayIds = new Set(segments.map(segment => segment.display_id))
  letter.sections.forEach(section => {
    section.paragraphs.forEach(item => {
      const seen = new Set<string>()
      getFeedbackItemReferences(item).forEach(reference => {
        if (!displayIds.has(reference) || seen.has(reference)) {
          throw new RangeError('Reflection references must be unique available display IDs.')
        }
        seen.add(reference)
      })
    })
  })
}
