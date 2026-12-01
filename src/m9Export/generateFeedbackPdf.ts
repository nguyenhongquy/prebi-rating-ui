import { createElement } from 'react'
import type { FeedbackLetter } from './feedback'

export async function generateFeedbackPdf(letter: FeedbackLetter): Promise<Blob> {
  const [{ Document, pdf }, { FeedbackPage }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./FeedbackDocument'),
  ])
  const document = createElement(
    Document,
    { title: letter.title, author: 'PReBi' },
    createElement(FeedbackPage, { letter }),
  )
  return pdf(document).toBlob()
}
