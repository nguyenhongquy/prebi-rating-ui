import { createElement } from 'react'
import { validateFeedbackReferences, type FeedbackLetter } from './feedback'

export async function generateFeedbackPdf(letter: FeedbackLetter): Promise<Blob> {
  validateFeedbackReferences(letter)
  const [{ Document, pdf }, { FeedbackPage }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./FeedbackDocument'),
  ])
  const document = createElement(
    Document,
    { title: letter.title },
    createElement(FeedbackPage, { letter }),
  )
  return pdf(document).toBlob()
}
