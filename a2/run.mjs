import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cases } from './fixtures.mjs'

const repo = resolve(process.env.WP5_BASELINE_REPO || '.')
const candidate = resolve(process.env.WP5_CANDIDATE_REPO || '.')
const playwrightRoot = resolve(process.env.WP5_PLAYWRIGHT_REPO || repo)
const out = dirname(fileURLToPath(import.meta.url))
const require = createRequire(`${repo}/package.json`)
const pdfjs = await import(pathToFileURL(`${repo}/node_modules/pdfjs-dist/legacy/build/pdf.mjs`))
const { createCanvas } = require('@napi-rs/canvas')
const { chromium } = createRequire(`${playwrightRoot}/package.json`)('playwright')
const font = (await readFile(`${candidate}/public/fonts/Figtree/Figtree-Regular.ttf`)).toString('base64')
const server = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html' })
  response.end('<!doctype html><title>Synthetic pdfmake probe</title>')
})
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const external = []
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin !== origin) {
      external.push(route.request().url())
      return route.abort()
    }
    return route.continue()
  })
  const page = await context.newPage()
  await page.goto(origin)
  await page.addScriptTag({ path: `${candidate}/node_modules/pdfmake/build/pdfmake.js` })
  await page.evaluate(fontData => {
    window.pdfMake.addVirtualFileSystem({ 'Figtree-Regular.ttf': fontData })
    window.pdfMake.addFonts({ Figtree: {
      normal: 'Figtree-Regular.ttf', bold: 'Figtree-Regular.ttf',
      italics: 'Figtree-Regular.ttf', bolditalics: 'Figtree-Regular.ttf',
    } })
    window.printCalls = 0
    window.openCalls = 0
    window.print = () => { window.printCalls++ }
    window.open = () => { window.openCalls++ }
  }, font)
  const selected = process.argv.includes('--priority') ? cases.slice(0, 3) : cases
  const results = []
  for (const test of selected) {
    const generated = await page.evaluate(async fixture => {
      const sourceBefore = JSON.stringify(fixture)
      const variants = [
        { name: 'Native', options: {} },
        { name: 'Preserve leading', options: { preserveLeadingSpaces: true } },
        { name: 'Preserve leading and break-all', options: { preserveLeadingSpaces: true, wordBreak: 'break-all' } },
      ]
      const content = variants.flatMap((variant, index) => [
        { text: `${fixture.name}: ${variant.name}`, fontSize: 16, margin: [0, 0, 0, 20], ...(index ? { pageBreak: 'before' } : {}) },
        { text: fixture.parts || fixture.source, ...variant.options },
      ])
      const start = performance.now()
      const heapBefore = performance.memory?.usedJSHeapSize ?? null
      const blob = await window.pdfMake.createPdf({
        pageSize: 'A4', pageMargins: [48, 48, 48, 48],
        defaultStyle: { font: 'Figtree', fontSize: 12, lineHeight: 1.35 },
        content,
      }).getBlob()
      const elapsedMs = performance.now() - start
      const heapAfter = performance.memory?.usedJSHeapSize ?? null
      const data = await blob.arrayBuffer()
      return {
        bytes: Array.from(new Uint8Array(data)), blobType: blob.type,
        elapsedMs, heapBefore, heapAfter, sourceUnchanged: sourceBefore === JSON.stringify(fixture),
        printCalls: window.printCalls, openCalls: window.openCalls,
      }
    }, test)
    assert.equal(generated.blobType, 'application/pdf')
    assert.equal(generated.sourceUnchanged, true)
    assert.equal(generated.printCalls, 0)
    assert.equal(generated.openCalls, 0)
    await writeFile(`${out}/${test.name}.pdf`, Buffer.from(generated.bytes))
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(generated.bytes), useSystemFonts: false })
    const doc = await loadingTask.promise
    const pages = []
    for (let i = 1; i <= doc.numPages; i++) {
      const pdfPage = await doc.getPage(i)
      const items = (await pdfPage.getTextContent({ disableNormalization: true })).items
        .map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, eol: item.hasEOL }))
      const viewport = pdfPage.getViewport({ scale: 1.5 })
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
      await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
      await writeFile(`${out}/${test.name}-page-${i}.png`, canvas.toBuffer('image/png'))
      pages.push({ page: i, width: pdfPage.view[2], height: pdfPage.view[3], items })
    }
    results.push({
      name: test.name, bytes: generated.bytes.length, pages,
      blobType: generated.blobType, elapsedMs: generated.elapsedMs,
      sampledHeapBefore: generated.heapBefore, sampledHeapAfter: generated.heapAfter,
      sourceUnchanged: generated.sourceUnchanged, printCalls: generated.printCalls, openCalls: generated.openCalls,
    })
    await loadingTask.destroy()
    console.log(JSON.stringify({ case: test.name, pages: pages.length, bytes: generated.bytes.length, elapsedMs: generated.elapsedMs }))
  }
  assert.deepEqual(external, [])
  await writeFile(`${out}/results${process.argv.includes('--priority') ? '-priority' : ''}.json`,
    JSON.stringify({ browser: browser.version(), pdfjs: pdfjs.version, externalRequests: external, cases: results }, null, 2) + '\n')
  await context.close()
} finally {
  await browser.close()
  await new Promise(resolveClose => server.close(resolveClose))
}
