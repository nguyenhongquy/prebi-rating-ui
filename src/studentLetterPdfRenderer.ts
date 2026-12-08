import type { StudentLetterPresentation } from './studentLetterPresentation'
import { letterText } from './studentLetterText'

let fontRegistered = false

function preflight(presentation: StudentLetterPresentation): void {
  if (!/^R\d{3,}(?![\s\S])/.test(presentation.reflectionLabel)) throw new Error('Das Reflexionskürzel ist ungültig.')
  const config = presentation.configuration
  for (const value of [
    config.title, config.salutation, config.introduction, config.reflection_heading,
    config.section_headings.strengths, config.section_headings.weaknesses, config.section_headings.suggestions,
    config.closing, config.signature,
  ]) letterText(value)
  const content = presentation.content
  if (content.scope === 'annotated_reflection_and_feedback') {
    for (const [index, segment] of content.segments.entries()) {
      if (segment.display_id !== `S${index + 1}`) throw new Error('Ungültige Segmentkennung.')
      letterText(segment.text)
    }
    for (const section of content.sections) for (const item of section.items) {
      letterText(item.message)
      for (const reference of item.references) {
        if (!content.segments.some(segment => segment.display_id === reference)) throw new Error('Ungültiger Segmentverweis.')
      }
    }
  } else if (content.scope === 'feedback_only') {
    for (const section of content.sections) for (const message of section.messages) letterText(message)
  } else {
    throw new Error('Ungültiger Freigabeumfang.')
  }
}

export async function renderStudentFeedbackPdf(presentation: StudentLetterPresentation): Promise<Blob> {
  const snapshot = structuredClone(presentation)
  preflight(snapshot)
  const [{ Font, pdf }, { default: StudentFeedbackLetterPdf }] = await Promise.all([
    import('@react-pdf/renderer'), import('./StudentFeedbackLetterPdf'),
  ])
  if (!fontRegistered) {
    Font.register({ family: 'PReBiFigtree', src: `${import.meta.env.BASE_URL}fonts/Figtree/Figtree-Regular.ttf` })
    fontRegistered = true
  }
  const blob = await pdf(StudentFeedbackLetterPdf({ presentation: snapshot })).toBlob()
  if (blob.type !== 'application/pdf' || blob.size === 0) throw new Error('Das PDF konnte nicht erzeugt werden.')
  return blob
}
