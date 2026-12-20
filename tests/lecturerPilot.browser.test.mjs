import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve, sep } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const buildRoot = resolve(fileURLToPath(new URL('../dist-lecturer-pilot/', import.meta.url)))
const contentTypes = new Map([
  ['.css', 'text/css'],
  ['.html', 'text/html'],
  ['.js', 'text/javascript'],
  ['.mjs', 'text/javascript'],
  ['.png', 'image/png'],
  ['.ttf', 'font/ttf'],
])

let server
let browser
let origin
const apiRequests = []
const loadedResources = []

before(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname.startsWith('/api/')) {
      apiRequests.push(url.pathname)
      response.writeHead(503, { 'Content-Type': 'application/json' }).end('{"code":"synthetic_block"}')
      return
    }

    const pathname = url.pathname === '/' ? '/lecturer.html' : decodeURIComponent(url.pathname)
    const file = resolve(buildRoot, `.${pathname}`)
    if (file !== buildRoot && !file.startsWith(`${buildRoot}${sep}`)) {
      response.writeHead(404).end()
      return
    }
    try {
      const body = await readFile(file)
      const extension = file.slice(file.lastIndexOf('.'))
      response.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': contentTypes.get(extension) ?? 'application/octet-stream',
      }).end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  origin = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
  await new Promise(resolveClose => server?.close(resolveClose))
})

test('built lecturer app starts in preparation, fails closed on excluded routes, and navigates its workflow', async () => {
  const page = await browser.newPage()
  page.on('request', request => loadedResources.push(new URL(request.url()).pathname))
  try {
    await page.goto(`${origin}/lecturer.html`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Experten', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'Expertenevaluation', exact: true }).count(), 0)

    await page.goto(`${origin}/lecturer.html?workflow=pairwise`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=preparation')

    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.getByRole('heading', { name: 'Reflexionsanalyse' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=analysis')
    await page.getByLabel('Arbeitsbereichscode').fill('wp1-synthetic')
    await page.getByRole('button', { name: 'Arbeitsbereich initialisieren' }).click()
    await page.getByRole('region', { name: 'Forschungsvoraussetzungen' }).waitFor()
    assert.equal(await page.getByRole('link', { name: 'Experten', exact: true }).count(), 0)
    assert.equal(await page.getByRole('link', { name: 'Expertenevaluation', exact: true }).count(), 0)

    await page.getByRole('link', { name: 'Feedback', exact: true }).click()
    await page.getByRole('heading', { name: 'Rückmeldungen', exact: true }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=feedback')
    assert.equal(await page.getByRole('link', { name: 'Feedback', exact: true }).getAttribute('aria-current'), 'page')

    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByRole('heading', { name: 'Export', exact: true }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=g1.1&view=export')

    await page.goto(`${origin}/lecturer.html?workflow=review`)
    await page.getByRole('heading', { name: 'Reflexionen vorbereiten' }).waitFor()
    assert.equal(new URL(page.url()).search, '?workflow=preparation')

    assert.deepEqual(apiRequests, [], 'navigation must not call generation endpoints')
    assert.equal(loadedResources.some(path => /PairwiseEvaluationWorkbench|RatingWorkbench|ReviewWorkbench|G1Workbench|LecturerWorkbench/.test(path)), false)
  } finally {
    await page.close()
  }
})
