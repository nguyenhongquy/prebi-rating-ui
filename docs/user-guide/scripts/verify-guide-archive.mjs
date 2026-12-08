import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { access, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const bookDirectory = resolve(scriptDirectory, '..')
const defaultArchive = resolve(bookDirectory, 'dist/prebi-user-guide-0.1.0-draft.zip')
const archivePath = resolve(process.argv[2] || defaultArchive)
const pageFiles = [
  'index.html',
  'c01-anwendung-starten/index.html',
  'c02-reflexionen-vorbereiten/index.html',
  'c03-reflexionsanalysen-erstellen/index.html',
  'c04-analysen-pruefen/index.html',
  'c05-rueckmeldungen-generieren/index.html',
  'c06-rueckmeldungen-vergleichen/index.html',
  'c07-rueckmeldungen-ueberarbeiten/index.html',
  'c08-rueckmeldungen-freigeben/index.html',
  'c09-rueckmeldungen-exportieren/index.html',
  'c10-forschungsdaten-sichern/index.html',
  'c11-arbeit-fortsetzen/index.html',
  'c12-datenschutz/index.html',
  'lecturer-demo/index.html',
  'myst.search.json',
]
const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ttf', 'font/ttf'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
])

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || result.stderr.trim() || `exit status ${result.status}`
    throw new Error(`${command} ${args.join(' ')} failed: ${detail}`, { cause: result.error })
  }
  return result.stdout
}

function isWithinRoot(root, candidate) {
  return candidate === root || candidate.startsWith(`${root}${sep}`)
}

function validateArchiveEntries(entries) {
  for (const entry of entries) {
    if (entry.startsWith('/') || entry.split('/').includes('..')) {
      throw new Error(`Unsafe path in guide archive: ${entry}`)
    }
    if (!(entry === 'html/' || entry.startsWith('html/')
        || entry === 'release-manifest.json' || entry === 'ANSEHEN.txt')) {
      throw new Error(`Unexpected path in guide archive: ${entry}`)
    }
  }
  for (const required of ['html/index.html', 'html/myst.search.json', 'release-manifest.json', 'ANSEHEN.txt']) {
    if (!entries.includes(required)) throw new Error(`Guide archive is missing ${required}.`)
  }
}

async function serveDirectory(directory) {
  const root = resolve(directory)
  const server = createServer(async (request, response) => {
    let filePath
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname)
      const candidate = resolve(root, `.${pathname}`)
      if (!isWithinRoot(root, candidate)) {
        response.writeHead(400).end()
        return
      }
      filePath = candidate
      if ((await stat(filePath)).isDirectory()) filePath = join(filePath, 'index.html')
      const body = await readFile(filePath)
      response.writeHead(200, {
        'content-length': body.length,
        'content-type': contentTypes.get(extname(filePath)) || 'application/octet-stream',
      })
      if (request.method === 'HEAD') response.end()
      else response.end(body)
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
        response.writeHead(404).end()
      } else {
        console.error(`Could not serve ${filePath || request.url}.`, error)
        response.writeHead(500).end()
      }
    }
  })
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  const { port } = server.address()
  return {
    server,
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolveClose, reject) => {
      server.close(error => error ? reject(error) : resolveClose())
    }),
  }
}

async function staticFileExists(root, pathname) {
  if (pathname.startsWith('/api/')) return false
  let candidate = resolve(root, `.${pathname}`)
  if (!isWithinRoot(root, candidate)) return false
  try {
    let details = await stat(candidate)
    if (details.isDirectory()) {
      candidate = join(candidate, 'index.html')
      details = await stat(candidate)
    }
    return details.isFile()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}

async function verify() {
  await access(archivePath)
  run('unzip', ['-tq', archivePath])
  const entries = run('unzip', ['-Z1', archivePath]).trim().split('\n').filter(Boolean)
  validateArchiveEntries(entries)

  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'prebi-guide-verify-'))
  let localServer
  let browser
  let context
  try {
    run('unzip', ['-q', archivePath, '-d', temporaryDirectory])
    const archiveRoot = join(temporaryDirectory, 'html')
    const topLevel = (await readdir(temporaryDirectory)).sort()
    assert.deepEqual(topLevel, ['ANSEHEN.txt', 'html', 'release-manifest.json'])
    for (const pageFile of pageFiles) await access(join(archiveRoot, pageFile))

    const manifest = JSON.parse(await readFile(join(temporaryDirectory, 'release-manifest.json'), 'utf8'))
    assert.equal(manifest.guide_version, '0.1.0-draft')
    assert.equal(manifest.release_status, 'draft')
    assert.deepEqual(manifest.application_compatibility, {
      status: 'not_qualified',
      frontend_commit: null,
      backend_commit: null,
    })
    assert.equal(manifest.documentation_acceptance, 'pending')
    assert.match(manifest.build_metadata?.documentation_source_commit || '', /^[0-9a-f]{40}$/)
    assert.match(manifest.build_metadata?.runtime?.node || '', /^v\d+\./)
    assert.match(manifest.build_metadata?.runtime?.npm || '', /^\d+\./)
    assert.equal(manifest.build_metadata?.tools?.mystmd, '1.14.0')
    assert.equal(manifest.build_metadata?.tools?.playwright, '1.65.1')

    localServer = await serveDirectory(archiveRoot)
    const externalOrigins = new Set()
    const blockedLocalRequests = []
    const blockedWebSockets = []
    const pageErrors = []
    browser = await chromium.launch({ headless: true })
    context = await browser.newContext({ serviceWorkers: 'block' })
    await context.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== localServer.origin) {
        externalOrigins.add(url.origin)
        await route.abort()
      } else if (['GET', 'HEAD'].includes(request.method())
          && await staticFileExists(archiveRoot, url.pathname)) {
        await route.continue()
      } else {
        blockedLocalRequests.push(`${request.method()} ${request.url()}`)
        await route.abort()
      }
    })
    context.routeWebSocket('**/*', socket => {
      blockedWebSockets.push(socket.url())
      socket.close()
    })
    const page = await context.newPage()
    page.on('pageerror', error => pageErrors.push(error.message))
    const response = await page.goto(`${localServer.origin}/`, { waitUntil: 'networkidle' })
    assert.equal(response.status(), 200)
    await page.getByRole('heading', { name: 'PReBi-Benutzerhandbuch' }).waitFor()

    await page.getByRole('link', { name: 'Anwendung starten' }).first().click()
    await page.waitForURL(/\/c01-anwendung-starten\/?$/)
    await page.getByRole('heading', { name: /Anwendung starten/ }).waitFor()

    await page.keyboard.press('Meta+k')
    const searchInput = page.locator(
      'input[type="search"], input[placeholder*="Search"], input[aria-label*="Search"]',
    ).first()
    await searchInput.waitFor({ state: 'visible', timeout: 10000 })
    await searchInput.fill('Pseudonymisierung')
    const preparationResult = page.locator(
      '[role="dialog"] a[href*="c02-reflexionen-vorbereiten"]',
    ).first()
    await preparationResult.waitFor({ state: 'visible', timeout: 10000 })
    await preparationResult.click()
    await page.waitForURL(/\/c02-reflexionen-vorbereiten(?:\/|#|$)/)
    await page.getByRole('heading', { name: /Reflexionen vorbereiten/ }).waitFor()

    await page.goto(`${localServer.origin}/lecturer-demo`, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: /Synthetischen Dozierenden-Workflow durchlaufen/ }).waitFor()
    const images = page.locator('img')
    assert.ok(await images.count() >= 5, 'Legacy guide page should contain the five reviewed illustrations.')
    for (let index = 0; index < await images.count(); index += 1) {
      await images.nth(index).scrollIntoViewIfNeeded()
    }
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth > 0))

    assert.deepEqual(blockedLocalRequests, [])
    assert.deepEqual(blockedWebSockets, [])
    assert.deepEqual(pageErrors, [])
    console.log(`Verified extracted archive via ${localServer.origin}: navigation, search, and ${await images.count()} images passed.`)
    console.log(`Blocked external viewing-time origins: ${[...externalOrigins].sort().join(', ') || '(none)'}`)
  } finally {
    try {
      await context?.close()
    } finally {
      try {
        await browser?.close()
      } finally {
        try {
          await localServer?.close()
        } finally {
          await rm(temporaryDirectory, { recursive: true, force: true })
        }
      }
    }
  }
}

await verify()
