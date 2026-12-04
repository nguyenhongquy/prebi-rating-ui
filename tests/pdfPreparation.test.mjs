import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { GlobalWorkerOptions } from 'pdfjs-dist'
import { createServer } from 'vite'
import { columnsPdf, imageOnlyPdf, passwordPdf, pseudonymPdf, unicodePdf } from './pdfFixtures.mjs'

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
const pdf = await server.ssrLoadModule('/src/pdfPreparation.ts')
GlobalWorkerOptions.workerSrc = pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/build/pdf.worker.mjs')).href
after(async () => { await server.close() })

function fixture(bytes) {
  return new File([bytes], 'synthetic.pdf', { type: 'application/pdf' })
}

test('real PDF extraction rejects an incompatible selection before extracting and preserves reading order', async () => {
  const file = fixture(columnsPdf())
  await assert.rejects(pdf.extractPdfText(file, { mode: 'skip_first' }), error => error.code === 'range' && error.pageCount === 1)
  const extracted = await pdf.extractPdfText(file, { mode: 'all' })
  assert.deepEqual(extracted.pages, [1])
  assert.match(extracted.text, /LEFT TOP\s+LEFT BOTTOM\s+RIGHT TOP\s+RIGHT BOTTOM/)
  const pseudonym = await pdf.extractPdfText(fixture(pseudonymPdf()), { mode: 'all' })
  assert.match(pseudonym.text, /Student Example: pseudonym required\./)
  const unicode = await pdf.extractPdfText(fixture(unicodePdf()), { mode: 'all' })
  assert.equal(unicode.text.trim(), 'α😀')
})

test('real image-only, password-protected and malformed PDFs retain distinct failure categories', async () => {
  await assert.rejects(pdf.extractPdfText(fixture(imageOnlyPdf()), { mode: 'all' }), error => error.code === 'empty' && error.pageCount === 1)
  await assert.rejects(pdf.extractPdfText(fixture(passwordPdf()), { mode: 'all' }), error => error.code === 'password')
  await assert.rejects(pdf.extractPdfText(fixture(Buffer.from('not a PDF')), { mode: 'all' }), error => error.code === 'invalid')
})
