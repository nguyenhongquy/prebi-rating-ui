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
const defaultArchive = resolve(bookDirectory, 'dist/prebi-user-guide-0.3.0-draft.zip')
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
  'arbeitsablauf/index.html',
  'bewertungsraster/index.html',
  'ki-ergebnisse-verstehen/index.html',
  'glossar/index.html',
  'lecturer-demo/index.html',
  'myst.search.json',
]
const chapterLinks = [
  ['C01 – Anwendung starten', 'c01-anwendung-starten', 'Anwendung starten'],
  ['C02 – Reflexionen vorbereiten', 'c02-reflexionen-vorbereiten', 'Reflexionen vorbereiten'],
  ['C03 – Reflexionsanalysen erstellen', 'c03-reflexionsanalysen-erstellen', 'Reflexionsanalysen erstellen'],
  ['C04 – Analysen prüfen und bestätigen', 'c04-analysen-pruefen', 'Analysen prüfen und bestätigen'],
  ['C05 – Rückmeldungen generieren', 'c05-rueckmeldungen-generieren', 'Rückmeldungen generieren'],
  ['C06 – Rückmeldungen vergleichen', 'c06-rueckmeldungen-vergleichen', 'Rückmeldungen vergleichen'],
  ['C07 – Rückmeldungen prüfen und überarbeiten', 'c07-rueckmeldungen-ueberarbeiten', 'Rückmeldungen prüfen und überarbeiten'],
  ['C08 – Rückmeldungen freigeben oder ablehnen', 'c08-rueckmeldungen-freigeben', 'Rückmeldungen freigeben oder ablehnen'],
  ['C09 – Rückmeldungen exportieren', 'c09-rueckmeldungen-exportieren', 'Rückmeldungen exportieren'],
  ['C10 – Forschungsdaten sichern und wiederherstellen', 'c10-forschungsdaten-sichern', 'Forschungsdaten sichern und wiederherstellen'],
  ['C11 – Arbeit unterbrechen und fortsetzen', 'c11-arbeit-fortsetzen', 'Arbeit unterbrechen und fortsetzen'],
  ['C12 – Datenschutz und häufige Fragen', 'c12-datenschutz', 'Datenschutz und häufige Fragen'],
]
const foundationLinks = [
  ['Arbeitsablauf im Überblick', 'arbeitsablauf', 'Arbeitsablauf im Überblick'],
  ['Bewertungsraster', 'bewertungsraster', 'Bewertungsraster'],
  ['KI-Ergebnisse verstehen', 'ki-ergebnisse-verstehen', 'KI-Ergebnisse verstehen'],
  ['Glossar', 'glossar', 'Glossar'],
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
    assert.equal(manifest.guide_version, '0.3.0-draft')
    assert.equal(manifest.release_status, 'draft')
    assert.deepEqual(manifest.previous_release, {
      guide_version: '0.2.0-draft',
      documentation_source_commit: 'e74d94d514e67cb384e564e0ee6e8e5632103e2f',
      archive_sha256: '0f32d1c0cae4619ea603cdc7eb535ba6dc066f9e8da1e563a4495d5ca5bdecfb',
    })
    assert.deepEqual(manifest.documentation_reference, {
      frontend_commit: '0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84',
      status: 'provisional',
      historical_backend_commit: '52b9a55704a9f9219ab262f99f92012093c9d80f',
    })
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
    await page.getByRole('heading', {
      name: 'PReBi-Benutzerhandbuch 0.3.0 (Entwurf)',
      exact: true,
    }).waitFor()

    const internalTargets = new Map()
    for (const [label, slug, heading] of chapterLinks) {
      await page.goto(`${localServer.origin}/`, { waitUntil: 'networkidle' })
      await page.getByRole('link', { name: label, exact: true }).first().click()
      await page.waitForURL(new RegExp(`/${slug}/?$`))
      await page.getByRole('heading', { name: heading, exact: true }).first().waitFor()
      const desktopDimensions = await page.evaluate(() => ({
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }))
      assert.ok(
        desktopDimensions.scrollWidth <= desktopDimensions.clientWidth + 1,
        `Unexpected desktop horizontal overflow at ${slug}: ${desktopDimensions.scrollWidth}px > ${desktopDimensions.clientWidth}px`,
      )
    }

    for (const [label, slug, heading] of foundationLinks) {
      await page.goto(`${localServer.origin}/`, { waitUntil: 'networkidle' })
      await page.getByRole('link', { name: label, exact: true }).first().click()
      await page.waitForURL(new RegExp(`/${slug}/?$`))
      await page.getByRole('heading', { name: heading, exact: true }).first().waitFor()
    }

    for (const pageFile of pageFiles.filter(file => file.endsWith('/index.html') || file === 'index.html')) {
      const pathname = pageFile === 'index.html' ? '/' : `/${pageFile.replace(/\/index\.html$/, '/')}`
      await page.goto(`${localServer.origin}${pathname}`, { waitUntil: 'networkidle' })
      const hrefs = await page.locator('a[href]').evaluateAll(links => links.map(link => link.href))
      for (const href of hrefs) {
        const target = new URL(href)
        if (target.origin !== localServer.origin) continue
        assert.ok(await staticFileExists(archiveRoot, target.pathname), `Missing internal link target: ${href}`)
        if (target.hash) {
          const targets = internalTargets.get(target.pathname) || new Set()
          targets.add(decodeURIComponent(target.hash.slice(1)))
          internalTargets.set(target.pathname, targets)
        }
      }
    }
    for (const [pathname, hashes] of internalTargets) {
      await page.goto(`${localServer.origin}${pathname}`, { waitUntil: 'networkidle' })
      const ids = await page.locator('[id]').evaluateAll(elements => elements.map(element => element.id))
      for (const hash of hashes) assert.ok(ids.includes(hash), `Missing internal anchor #${hash} in ${pathname}`)
    }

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

    await page.keyboard.press('Meta+k')
    await searchInput.fill('Arbeitsstand exportieren')
    const backupResult = page.locator('[role="dialog"] a[href*="c10-forschungsdaten-sichern"]').first()
    await backupResult.waitFor({ state: 'visible', timeout: 10000 })
    await backupResult.click()
    await page.waitForURL(/\/c10-forschungsdaten-sichern(?:\/|#|$)/)
    await page.getByRole('heading', { name: /Forschungsdaten sichern/ }).waitFor()

    await page.keyboard.press('Meta+k')
    await searchInput.fill('Hauptanker')
    const rubricResult = page.locator(
      '[role="dialog"] a[href*="bewertungsraster"]',
    ).first()
    await rubricResult.waitFor({ state: 'visible', timeout: 10000 })
    await rubricResult.click()
    await page.waitForURL(/\/bewertungsraster(?:\/|#|$)/)
    await page.getByRole('heading', { name: /Bewertungsraster/ }).waitFor()

    await page.keyboard.press('Meta+k')
    await searchInput.fill('Häufige Fragen')
    const faqResult = page.locator(
      '[role="dialog"] a[href*="c12-datenschutz"]',
    ).first()
    await faqResult.waitFor({ state: 'visible', timeout: 10000 })
    await faqResult.click()
    await page.waitForURL(/\/c12-datenschutz(?:\/|#|$)/)
    await page.getByRole('heading', { name: /Datenschutz und häufige Fragen/ }).waitFor()

    for (const pathname of [
      '/',
      '/c02-reflexionen-vorbereiten/',
      '/bewertungsraster/',
      '/c09-rueckmeldungen-exportieren/',
      '/c10-forschungsdaten-sichern/',
      '/c12-datenschutz/',
    ]) {
      await page.setViewportSize({ width: 375, height: 812 })
      await page.goto(`${localServer.origin}${pathname}`, { waitUntil: 'networkidle' })
      const dimensions = await page.evaluate(() => ({
        viewportWidth: window.innerWidth,
        contentClientWidth: document.querySelector('.myst-fm-block')?.clientWidth,
        contentScrollWidth: document.querySelector('.myst-fm-block')?.scrollWidth,
        documentScrollWidth: document.documentElement.scrollWidth,
        outsideElements: [...document.querySelectorAll('body *')]
          .filter(element => element.getBoundingClientRect().right > window.innerWidth + 1)
          .map(element => ({
            isNextChapterLink: Boolean(element.closest('.myst-footer-link-next')),
            right: element.getBoundingClientRect().right,
          })),
      }))
      assert.ok(
        dimensions.contentClientWidth !== undefined
          && dimensions.contentScrollWidth <= dimensions.contentClientWidth + 1,
        `Main article overflows at ${pathname}: ${dimensions.contentScrollWidth}px > ${dimensions.contentClientWidth}px`,
      )
      assert.ok(
        dimensions.documentScrollWidth <= dimensions.viewportWidth + 16
          && dimensions.outsideElements.every(element => element.isNextChapterLink),
        `Unexpected narrow-screen overflow at ${pathname}: ${JSON.stringify(dimensions)}`,
      )
    }

    const rubricDimensions = [
      ['sw-situationswahrnehmung', 'SW — Situationswahrnehmung'],
      ['ua-ursachenanalyse', 'UA — Ursachenanalyse'],
      ['ha-handlungsalternativen', 'HA — Handlungsalternativen'],
    ]
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${localServer.origin}/bewertungsraster/`, { waitUntil: 'networkidle' })
      assert.equal(await page.locator('h1').count(), 1)
      assert.equal(await page.locator('h2#zw-lf-bewertungsanker').count(), 1)
      assert.equal(await page.locator('h2#zw-lf-bewertungsanker ~ h3').count(), 3)
      for (const [id, title] of rubricDimensions) {
        const heading = page.locator(`h3#${id}`)
        assert.equal(await heading.locator('.heading-text').innerText(), title)
        const anchors = page.locator(`h3#${id} + ul > li`)
        assert.equal(await anchors.count(), 4, `${title} must have four anchors at ${width}px`)
        for (let level = 0; level < 4; level += 1) {
          const anchor = anchors.nth(level)
          assert.equal(await anchor.locator('strong').innerText(), `Stufe ${level}:`)
          assert.ok(await anchor.isVisible(), `${title} Stufe ${level} is not visible at ${width}px`)
          const layout = await anchor.evaluate(element => {
            const rect = element.getBoundingClientRect()
            const style = getComputedStyle(element)
            return {
              left: rect.left,
              right: rect.right,
              clientWidth: element.clientWidth,
              scrollWidth: element.scrollWidth,
              fontSize: parseFloat(style.fontSize),
              inDisclosure: Boolean(element.closest('details, [hidden], [aria-hidden="true"]')),
            }
          })
          assert.ok(
            !layout.inDisclosure && layout.fontSize >= 14
              && layout.left >= -1 && layout.right <= width + 1
              && layout.scrollWidth <= layout.clientWidth + 1,
            `Unreadable or overflowing ${title} Stufe ${level} at ${width}px: ${JSON.stringify(layout)}`,
          )
        }
      }
      const articleWidth = await page.locator('.myst-fm-block').evaluate(element => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }))
      assert.ok(
        articleWidth.scrollWidth <= articleWidth.clientWidth + 1,
        `Rubric article overflows at ${width}px: ${JSON.stringify(articleWidth)}`,
      )
      await page.locator('h2#zw-lf-bewertungsanker > a[aria-label="Link to this Section"]').focus()
      await page.keyboard.press('Tab')
      assert.equal(
        await page.locator('.myst-fm-block a[href*="ki-ergebnisse-verstehen"][href$="#segmentb-nder-und-dokumentwerte"]')
          .evaluate(element => element === document.activeElement),
        true,
        `Keyboard navigation must reach the terminology link at ${width}px`,
      )
      for (const [id] of rubricDimensions) {
        await page.keyboard.press('Tab')
        assert.equal(
          await page.locator(`h3#${id} > a`).evaluate(element => element === document.activeElement),
          true,
          `Keyboard navigation must reach ${id} at ${width}px`,
        )
      }
    }
    console.log('Rubric: 12 visible anchors, semantic headings, keyboard navigation and no article/anchor overflow at 320, 375, 768 and 1280px passed.')
    await page.setViewportSize({ width: 1280, height: 900 })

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
    console.log(`Verified extracted archive via ${localServer.origin}: 12 chapter routes, 4 foundation pages, internal links, search, desktop/narrow-screen layout, and ${await images.count()} images passed.`)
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
