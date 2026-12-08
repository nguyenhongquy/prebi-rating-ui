import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = resolve(process.env.WP5_BASELINE_REPO || '.')
const candidate = resolve(process.env.WP5_RENDERER_REPO || '.')
const tools = resolve(process.env.WP5_TOOLS_REPO || repo)
const playwrightRoot = resolve(process.env.WP5_PLAYWRIGHT_REPO || repo)
const out = dirname(fileURLToPath(import.meta.url))
const require = createRequire(`${tools}/package.json`)
const { createServer } = await import(pathToFileURL(`${tools}/node_modules/vite/dist/node/index.js`))
const pdfjs = await import(pathToFileURL(`${tools}/node_modules/pdfjs-dist/legacy/build/pdf.mjs`))
const { createCanvas } = require('@napi-rs/canvas')
const { chromium } = createRequire(`${playwrightRoot}/package.json`)('playwright')
const server = await createServer({
  configFile: false, root: repo, logLevel: 'error',
  resolve: { alias: [
    { find: /^react$/, replacement: `${candidate}/node_modules/react/index.js` },
    { find: '@react-pdf/renderer', replacement: `${candidate}/node_modules/@react-pdf/renderer/lib/react-pdf.browser.js` },
    { find: /^fontkit$/, replacement: `${candidate}/node_modules/fontkit/dist/browser/index.js` },
  ] },
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, candidate, tools, out] } },
})
await server.listen()
const origin = `http://127.0.0.1:${server.httpServer.address().port}`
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
  await page.goto(`${origin}/tests/wp6_ui/README.md`)
  const output = await page.evaluate(async ({ path, pdfjsPath, workerPath, validatorPath }) => {
    const probe = await import(path)
    const pdfjs = await import(pdfjsPath)
    const { releaseValidated } = await import(validatorPath)
    pdfjs.GlobalWorkerOptions.workerSrc = workerPath
    const start = performance.now()
    await probe.initializeFonts()
    const fontLoadMs = performance.now() - start
    const cacheStart = performance.now()
    await probe.initializeFonts()
    const cachedFontMs = performance.now() - cacheStart
    const before = JSON.stringify(probe.cases)
    const testStrings = [
      '  A\t B  \n\n C  ',
      'A\u00a0B C\u2003D',
      'A \r\n B\r C\n D ',
      'Before' + '\t'.repeat(50) + 'After',
      'Before' + ' '.repeat(180) + 'After',
    ]
    const normalizations = testStrings.map(source => ({ source, output: probe.presentation(source) }))
    const renderStart = performance.now()
    const whitespace = await probe.generateWhitespace()
    const navigation = await probe.generateNavigation()
    const renderMs = performance.now() - renderStart
    const specification = { pages: probe.cases.map(test => ({
      heading: `Case: ${test.name}`,
      content: test.parts ? test.parts.map(probe.presentation).join('\n') : probe.presentation(test.source),
    })) }
    const validateStart = performance.now()
    await releaseValidated(new Blob([new Uint8Array(whitespace)]), specification, pdfjs)
    await releaseValidated(new Blob([new Uint8Array(navigation)]), { navigation: true }, pdfjs)
    const validationMs = performance.now() - validateStart
    const guard = []
    for (const source of ['Unsupported \u{10ffff}', 'Unsupported 👩‍🏫', 'Unsupported q\u0308']) {
      try {
        const bytes = await probe.generateSingle(source)
        guard.push({ source, rejected: false, bytes: bytes.length })
      } catch (error) {
        guard.push({ source, rejected: true, error: String(error) })
      }
    }
    const negatives = []
    for (const test of [
      { kind: 'missing', actual: 'Alpha Gamma', expected: 'Alpha Beta Gamma' },
      { kind: 'duplicate', actual: 'Alpha Beta Beta Gamma', expected: 'Alpha Beta Gamma' },
      { kind: 'reordered', actual: 'Alpha Gamma Beta', expected: 'Alpha Beta Gamma' },
      { kind: 'overflow', actual: 'W'.repeat(60), expected: 'W'.repeat(60), disableBreak: true },
    ]) {
      const bytes = await probe.generateSingle(test.actual, test.disableBreak)
      try {
        await releaseValidated(new Blob([new Uint8Array(bytes)]), { pages: [{ content: test.expected }] }, pdfjs)
        negatives.push({ kind: test.kind, rejected: false })
      } catch (error) {
        negatives.push({ kind: test.kind, rejected: true, error: String(error) })
      }
    }
    return { whitespace, navigation, guard, negatives, normalizations,
      metrics: { fontLoadMs, cachedFontMs, renderMs, validationMs, sampledHeap: performance.memory?.usedJSHeapSize ?? null },
      sourceUnchanged: before === JSON.stringify(probe.cases) }
  }, {
    path: `/@fs${out}/probe.mjs`,
    validatorPath: `/@fs${out}/postflight.mjs`,
    pdfjsPath: `/@fs${tools}/node_modules/pdfjs-dist/build/pdf.mjs`,
    workerPath: `/@fs${tools}/node_modules/pdfjs-dist/build/pdf.worker.mjs`,
  })
  assert.equal(output.sourceUnchanged, true)
  assert.ok(output.negatives.every(test => test.rejected && test.error.includes('PDF postflight:')), 'negative PDF must be rejected')
  assert.ok(output.negatives.find(test => test.kind === 'overflow')?.error.includes('outside page margins'), 'overflow must fail geometry')
  assert.deepEqual(output.normalizations.map(item => item.output), [
    'A B\n\nC', 'A\u00a0B C D', 'A\r\nB\rC\nD', 'Before After', 'Before After',
  ])
  await writeFile(`${out}/whitespace.pdf`, Buffer.from(output.whitespace))
  await writeFile(`${out}/navigation.pdf`, Buffer.from(output.navigation))
  const wsDoc = await pdfjs.getDocument({ data: new Uint8Array(output.whitespace), useSystemFonts: false }).promise
  const whitespace = []
  for (let i = 1; i <= wsDoc.numPages; i++) {
    const pdfPage = await wsDoc.getPage(i)
    const items = (await pdfPage.getTextContent({ disableNormalization: true })).items
      .map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, eol: item.hasEOL }))
    const viewport = pdfPage.getViewport({ scale: 1.5 })
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
    await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
    await writeFile(`${out}/whitespace-page-${i}.png`, canvas.toBuffer('image/png'))
    whitespace.push({ page: i, items })
  }
  await writeFile(`${out}/whitespace-items.json`, JSON.stringify(whitespace, null, 2) + '\n')
  assert.equal(whitespace.length, 16)
  const text = n => whitespace[n - 1].items.map(item => item.text).join(' ')
  assert.match(text(1), /Before\s+After/)
  assert.match(text(2), /Before\s+After/)
  assert.ok(text(3).includes('VisibleAfterIndent'))
  assert.match(text(4), /Alpha\s+Beta\s+Gamma/)
  const paragraphItems = whitespace[4].items
  const alpha = paragraphItems.find(item => item.text === 'Alpha')
  const beta = paragraphItems.find(item => item.text === 'Beta')
  const gamma = paragraphItems.find(item => item.text === 'Gamma')
  assert.ok(alpha && beta && gamma)
  assert.ok(Math.abs((alpha.y - beta.y) - 48.6) < 0.1)
  assert.ok(Math.abs((beta.y - gamma.y) - 16.2) < 0.1)
  assert.ok(text(6).includes('é, Grüße – „Prüfung“'))
  assert.ok(text(6).includes('TAB') && text(6).includes('Ende'))
  assert.ok(text(7).includes('Alpha') && text(7).includes('Beta'))
  assert.equal((text(8).match(/word/g) || []).length, 40)
  assert.ok(text(8).includes('Start') && text(8).includes('End'))
  const emSpaceLine = whitespace[8].items.find(item => item.text.includes('A B C D'))
  assert.ok(emSpaceLine, 'C and D must be present in order with a separating space')
  const noSpaceLine = whitespace[10].items.find(item => item.text.includes('A B CD'))
  assert.ok(noSpaceLine && emSpaceLine.width > noSpaceLine.width + 0.1, 'expected positive visible EM SPACE substitution advance')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(output.navigation), useSystemFonts: false }).promise
  const destinations = {}
  for (const id of ['S1', 'S2', 'S3', 'S4']) {
    const dest = await doc.getDestination(id)
    assert.ok(dest, id)
    destinations[id] = { page: (await doc.getPageIndex(dest[0])) + 1, x: dest[2], y: dest[3] }
  }
  const navPages = []
  const links = []
  for (let i = 1; i <= doc.numPages; i++) {
    const pdfPage = await doc.getPage(i)
    navPages.push((await pdfPage.getTextContent()).items.map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5] })))
    links.push(...(await pdfPage.getAnnotations()).map(item => item.dest))
  }
  const navText = navPages.map(items => items.map(item => item.text).join(' '))
  assert.equal(destinations.S1.page, 1)
  assert.equal(destinations.S2.page, 1)
  assert.ok(destinations.S1.y > destinations.S2.y)
  assert.equal(destinations.S3.page, 2)
  assert.deepEqual(links, ['S1', 'S2', 'S3', 'S4'])
  assert.ok(navText[1].includes('S3 · Im Fokus · SW') && navText[1].includes('Testwort0'))
  for (let i = destinations.S3.page; i < destinations.S4.page; i++) assert.ok(navText[i].includes('S3 · Im Fokus · SW'))
  assert.deepEqual(navText.join(' ').match(/Testwort\d+/g), Array.from({ length: 720 }, (_, i) => `Testwort${i}`))
  for (const id of ['S1', 'S2', 'S3', 'S4']) {
    const target = destinations[id]
    const first = navPages[target.page - 1].find(item => item.text.startsWith(`${id} ·`))
    assert.ok(first && target.y >= first.y && target.y - first.y < 30, `detached ${id}`)
  }
  assert.deepEqual(external, [])
  const result = {
    browser: browser.version(), pdfjs: pdfjs.version, sourceUnchanged: output.sourceUnchanged,
    normalizations: output.normalizations, externalRequests: external, emSpaceLine, noSpaceLine, guard: output.guard,
    negatives: output.negatives, metrics: output.metrics,
    substantiveUnicodeText: text(10),
    mixedScriptText: text(13), longWordText: text(12),
    umlautsText: text(14), longerWordText: text(15), mixedFontWordText: text(16),
    navigation: { bytes: output.navigation.length, pages: doc.numPages, destinations, links, words: 720, textItems: navPages },
    whitespace: { bytes: output.whitespace.length, pages: wsDoc.numPages, items: whitespace },
  }
  await writeFile(`${out}/results.json`, JSON.stringify(result, null, 2) + '\n')
  const compact = n => whitespace[n - 1].items.map(item => item.text).join('').replace(/\s+/g, ' ')
  assert.ok(compact(10).includes('Grüße 漢字 😀 Ende'), 'substantive Unicode characters must be present')
  assert.ok(compact(13).includes('Grüße αβ Привет ∑ Ende'), 'mixed-script text must be present')
  assert.ok(compact(12).includes('W'.repeat(60)), 'long word must be complete')
  assert.ok(compact(14).normalize('NFC').includes('äöü ÄÖÜ äöü ÄÖÜ ß'), 'composed and decomposed umlauts must be complete')
  assert.ok(compact(15).includes('W'.repeat(100)), 'longer word must be complete')
  assert.ok(compact(16).includes('A漢字😀'.repeat(30)), 'mixed-font word must be complete')
  assert.ok(output.guard.every(item => item.rejected && item.error.includes('Unsupported grapheme')), 'unsupported inputs must fail before producing a PDF')
  console.log(JSON.stringify({ result: 'checkpoint assertions passed', browser: result.browser, pdfjs: result.pdfjs,
    navigation: { ...result.navigation, textItems: undefined }, whitespacePages: wsDoc.numPages,
    sourceUnchanged: result.sourceUnchanged, externalRequests: external }, null, 2))
  await context.close()
} finally {
  await browser.close()
  await server.close()
}
