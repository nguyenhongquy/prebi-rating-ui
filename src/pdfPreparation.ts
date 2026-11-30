import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { resolvePageSelection, type PageSelection } from './preparationDraft'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export type PdfPreparationErrorCode = 'password' | 'invalid' | 'empty' | 'range' | 'other'

export class PdfPreparationError extends Error {
  constructor(
    message: string,
    readonly code: PdfPreparationErrorCode,
    readonly pageCount: number | null = null,
  ) {
    super(message)
    this.name = 'PdfPreparationError'
  }
}

function friendlyError(error: unknown, pageCount: number | null): PdfPreparationError {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
  if (name === 'PasswordException') return new PdfPreparationError('Das PDF ist passwortgeschützt und kann hier nicht verarbeitet werden.', 'password')
  if (name === 'InvalidPDFException' || name === 'FormatError') return new PdfPreparationError('Die PDF-Datei ist beschädigt oder ungültig.', 'invalid')
  if (error instanceof Error && error.message.includes('Seitenbereich')) return new PdfPreparationError(error.message, 'range', pageCount)
  if (error instanceof PdfPreparationError) return error
  return new PdfPreparationError('Das PDF konnte nicht verarbeitet werden.', 'other', pageCount)
}

async function openPdf(file: File): Promise<{ document: PDFDocumentProxy; destroy: () => Promise<void> }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const loadingTask = getDocument({ data: bytes, useWorkerFetch: false })
  try {
    const document = await loadingTask.promise
    return { document, destroy: () => loadingTask.destroy() }
  } catch (error) {
    await loadingTask.destroy()
    throw friendlyError(error, null)
  }
}

function textFromItems(items: unknown[]): string {
  return items.filter((item): item is { str: string; hasEOL: boolean } =>
    Boolean(item && typeof item === 'object' && 'str' in item && typeof item.str === 'string' && 'hasEOL' in item && typeof item.hasEOL === 'boolean'))
    .map(item => `${item.str}${item.hasEOL ? '\n' : ' '}`)
    .join('')
}

export async function extractPdfText(file: File, selection: PageSelection): Promise<{
  pageCount: number
  pages: number[]
  text: string
}> {
  const opened = await openPdf(file)
  const { document } = opened
  try {
    const pages = resolvePageSelection(selection, document.numPages)
    const pageTexts: string[] = []
    for (const pageNumber of pages) {
      const page = await document.getPage(pageNumber)
      try {
        const content = await page.getTextContent()
        pageTexts.push(textFromItems(content.items))
      } finally {
        page.cleanup()
      }
    }
    const text = pageTexts.join('\n\n')
    if (!text.trim()) throw new PdfPreparationError('Auf den ausgewählten Seiten wurde kein Text gefunden. Bilddateien und Scans ohne Textebene werden nicht per OCR erkannt.', 'empty', document.numPages)
    return { pageCount: document.numPages, pages, text }
  } catch (error) {
    throw friendlyError(error, document.numPages)
  } finally {
    await opened.destroy()
  }
}

export async function renderPdfPage(file: File, pageNumber: number, maxWidth: number): Promise<HTMLCanvasElement> {
  const opened = await openPdf(file)
  try {
    if (!Number.isSafeInteger(pageNumber) || pageNumber < 1 || pageNumber > opened.document.numPages) {
      throw new PdfPreparationError(`Wählen Sie eine Seite zwischen 1 und ${opened.document.numPages}.`, 'range', opened.document.numPages)
    }
    const page = await opened.document.getPage(pageNumber)
    try {
      const viewport = page.getViewport({ scale: 1 })
      const boundedWidth = Math.max(320, Math.min(maxWidth, 900))
      const scale = Math.min(1, boundedWidth / viewport.width)
      const scaledViewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(scaledViewport.width)
      canvas.height = Math.ceil(scaledViewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new PdfPreparationError('Die PDF-Vorschau konnte nicht gestartet werden.', 'other')
      await page.render({ canvas, canvasContext: context, viewport: scaledViewport }).promise
      return canvas
    } finally {
      page.cleanup()
    }
  } catch (error) {
    throw friendlyError(error, opened.document.numPages)
  } finally {
    await opened.destroy()
  }
}

export async function sha256File(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Die sichere PDF-Prüfung wird in dieser Browserumgebung nicht unterstützt.')
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
