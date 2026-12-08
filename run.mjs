import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = resolve(process.env.WP5_BASELINE_REPO || '.')
const candidate = resolve(process.env.WP5_RENDERER_REPO || '.')
const playwrightRoot = resolve(process.env.WP5_PLAYWRIGHT_REPO || `${repo}/docs/user-guide`)
const out = dirname(fileURLToPath(import.meta.url))
const require = createRequire(`${repo}/package.json`)
const { createServer } = await import(pathToFileURL(`${repo}/node_modules/vite/dist/node/index.js`))
const pdfjs = await import(pathToFileURL(`${repo}/node_modules/pdfjs-dist/legacy/build/pdf.mjs`))
const { createCanvas } = require('@napi-rs/canvas')
const { chromium } = createRequire(`${playwrightRoot}/package.json`)('playwright')
const server = await createServer({
  configFile: false, root: repo, logLevel: 'error',
  resolve: { alias: [
    { find: /^react$/, replacement: `${candidate}/node_modules/react/index.js` },
    { find: '@react-pdf/renderer', replacement: `${candidate}/node_modules/@react-pdf/renderer/lib/react-pdf.browser.js` },
  ] },
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, candidate, out] } },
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
  async function generate(moduleName, exportName) {
    return page.evaluate(async ({ path, exportName }) => {
      const probe = await import(path)
      return probe[exportName]()
    }, { path: `/@fs${out}/${moduleName}`, exportName })
  }
  const nav = await generate('navigation.mjs', 'generate')
  const adaptedNav = await generate('navigation-adapted.mjs', 'generateAdapted')
  const whitespace = await generate('whitespace.mjs', 'generateWhitespaceA1')
  await writeFile(`${out}/navigation.pdf`, Buffer.from(nav))
  await writeFile(`${out}/navigation-adapted.pdf`, Buffer.from(adaptedNav))
  await writeFile(`${out}/whitespace.pdf`, Buffer.from(whitespace))
  async function checkNavigation(bytes, filename) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise
    const destinations = {}
    for (const id of ['S1', 'S2', 'S3', 'S4']) {
      const destination = await doc.getDestination(id)
      assert.ok(destination, `missing ${id}`)
      destinations[id] = { page: (await doc.getPageIndex(destination[0])) + 1, x: destination[2], y: destination[3] }
    }
    const pages = []
    const links = []
    for (let i = 1; i <= doc.numPages; i++) {
      const pdfPage = await doc.getPage(i)
      const items = (await pdfPage.getTextContent()).items
      pages.push(items.map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5] })))
      links.push(...(await pdfPage.getAnnotations()).map(item => item.dest))
      const viewport = pdfPage.getViewport({ scale: 1.5 })
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
      await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
      await writeFile(`${out}/${filename}-page-${i}.png`, canvas.toBuffer('image/png'))
    }
    const navText = pages.map(items => items.map(item => item.text).join(' '))
    assert.equal(destinations.S1.page, 1)
    assert.equal(destinations.S2.page, 1)
    assert.ok(destinations.S1.y > destinations.S2.y)
    assert.equal(destinations.S3.page, 2)
    assert.deepEqual(links, ['S1', 'S2', 'S3', 'S4'])
    assert.ok(navText[destinations.S3.page - 1].includes('S3 · Im Fokus · SW'))
    assert.ok(navText[destinations.S3.page - 1].includes('Testwort0'))
    for (let i = destinations.S3.page; i < destinations.S4.page; i++) assert.ok(navText[i].includes('S3 · Im Fokus · SW'))
    assert.deepEqual(navText.join(' ').match(/Testwort\d+/g), Array.from({ length: 720 }, (_, i) => `Testwort${i}`))
    for (const id of ['S1', 'S2', 'S3', 'S4']) {
      const target = destinations[id]
      const context = pages[target.page - 1].find(item => item.text.startsWith(`${id} ·`))
      assert.ok(context, `missing context at ${id}`)
      assert.ok(target.y >= context.y && target.y - context.y < 30, `detached anchor ${id}`)
    }
    return { bytes: bytes.length, pages: doc.numPages, destinations, links, words: 720, textItems: pages }
  }
  const navResults = await checkNavigation(nav, 'navigation')
  const adaptedNavResults = await checkNavigation(adaptedNav, 'navigation-adapted')

  const wsDoc = await pdfjs.getDocument({ data: new Uint8Array(whitespace), useSystemFonts: false }).promise
  const whitespacePages = []
  for (let i = 1; i <= wsDoc.numPages; i++) {
    const pdfPage = await wsDoc.getPage(i)
    const items = (await pdfPage.getTextContent({ disableNormalization: true })).items
      .map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, eol: item.hasEOL }))
    whitespacePages.push({ page: i, items })
    const viewport = pdfPage.getViewport({ scale: 1.5 })
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
    await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
    await writeFile(`${out}/whitespace-page-${i}.png`, canvas.toBuffer('image/png'))
  }
  assert.equal(wsDoc.numPages, 13)
  function section(pageNumber, label, nextLabel) {
    const items = whitespacePages[pageNumber - 1].items
    const start = items.findIndex(item => item.text === label)
    const end = nextLabel ? items.findIndex(item => item.text === nextLabel) : items.length
    assert.ok(start >= 0 && end > start, `${pageNumber}: ${label}`)
    return items.slice(start + 1, end)
  }
  function item(items, text) {
    const found = items.find(value => value.text === text)
    assert.ok(found, `missing ${text}`)
    return found
  }
  function near(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 0.02, `${actual} != ${expected}`)
  }
  const leading = section(1, 'Inline advance:', 'Grouped runs:')
  near(item(leading, 'Alpha').x, 59.856)
  near(item(leading, 'Beta').x, 48)
  near(item(leading, 'Gamma').x, 53.928)
  const tabs = section(3, 'Inline advance:', 'Grouped runs:')
  const tabBs = tabs.filter(value => value.text === 'B')
  assert.equal(tabBs.length, 3)
  near(tabBs[0].x, 67.98)
  near(tabBs[1].x, 92.22)
  near(tabBs[2].x, 79.84)
  const blankLines = section(4, 'Inline advance:', 'Grouped runs:')
  near(item(blankLines, 'Alpha').y - item(blankLines, 'Beta').y, 48.6)
  const boundary = section(5, 'Native:', 'Adapted:')
  near(item(boundary, 'Beta').x - item(boundary, 'Alpha').x - item(boundary, 'Alpha').width, 11.856)
  const mixed = section(8, 'Inline advance:', 'Grouped runs:')
  assert.ok(mixed.some(value => value.text === 'é, Grüße – „Prüfung“'))
  assert.ok(mixed.some(value => value.text === 'TAB'))
  const longSpaces = section(12, 'Inline advance:', 'Grouped runs:')
  const gap = item(longSpaces, 'After').x - item(longSpaces, 'Before').x - item(longSpaces, 'Before').width
  assert.ok(gap < 180 * 12 * 247 / 1000 - 1, 'expected space-run compression counterexample')
  const longTabs = section(13, 'Inline advance:', 'Grouped runs:')
  assert.ok(longTabs.some(value => value.text === 'Before'))
  assert.ok(!longTabs.some(value => value.text.includes('After')), 'expected missing word counterexample')
  const groupedTabs = section(13, 'Grouped runs:')
  assert.ok(groupedTabs.some(value => value.text.includes('\u0000')), 'expected missing-glyph counterexample')
  assert.deepEqual(external, [])
  const results = {
    browser: browser.version(), pdfjs: pdfjs.version,
    navigation: navResults, adaptedNavigation: adaptedNavResults,
    whitespace: {
      bytes: whitespace.length, pages: wsDoc.numPages, items: whitespacePages,
      observations: { longSpaceActualGap: gap, longSpaceExpectedGap: 180 * 12 * 247 / 1000,
        inlineLongTabsMissingAfter: true, groupedLongTabsMissingGlyphs: true },
    },
    externalRequests: external,
  }
  await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2) + '\n')
  console.log(JSON.stringify({ browser: results.browser, pdfjs: results.pdfjs,
    navigation: { ...navResults, textItems: undefined },
    adaptedNavigation: { ...adaptedNavResults, textItems: undefined },
    whitespace: { bytes: whitespace.length, pages: wsDoc.numPages }, externalRequests: external }, null, 2))
  await context.close()
} finally {
  await browser.close()
  await server.close()
}
