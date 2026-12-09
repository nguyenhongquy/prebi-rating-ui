import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, resolve, sep } from 'node:path'
import { after, before, test } from 'node:test'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const JSZip = require('jszip')
const root = process.env.DEMO_BUILD_DIR && resolve(process.env.DEMO_BUILD_DIR)
if (!root) throw new Error('DEMO_BUILD_DIR must point to a production demo build.')
let server, browser, origin

before(async () => {
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png' }
  server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    if (!url.pathname.startsWith('/demo/')) { response.writeHead(404).end(); return }
    const name = decodeURIComponent(url.pathname.slice('/demo/'.length)) || 'index.html'
    const path = resolve(root, name)
    if (!path.startsWith(root + sep)) { response.writeHead(403).end(); return }
    try {
      const body = await readFile(path)
      response.writeHead(200, { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream' }).end(body)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      response.writeHead(404).end()
    }
  })
  await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
  origin = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()))
})

test('production demo includes third-party notices and font licensing', async () => {
  const notices = await readFile(resolve(root, 'THIRD_PARTY_NOTICES.txt'), 'utf8')
  for (const component of ['react@', '@react-pdf/renderer@', 'ajv@', 'jszip@', 'Brotli decoder', 'Figtree fonts']) {
    assert.ok(notices.includes(component), `Missing notice for ${component}`)
  }
  assert.ok((await readFile(resolve(root, 'fonts/Figtree/OFL.txt'), 'utf8')).includes('SIL OPEN FONT LICENSE'))
})

async function bytes(download) {
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function standardData(page, write = false) {
  return page.evaluate(async writeValue => {
    const db = await new Promise((resolveDb, reject) => {
      const request = indexedDB.open('prebi-local-sessions', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('sessions', { keyPath: 'key' })
      request.onsuccess = () => resolveDb(request.result)
      request.onerror = () => reject(request.error)
    })
    const result = await new Promise((resolveResult, reject) => {
      const transaction = db.transaction('sessions', writeValue ? 'readwrite' : 'readonly')
      const store = transaction.objectStore('sessions')
      if (writeValue) {
        store.put({ key: 'independent-test', value: 'preserve' })
        store.put({ key: 'g1.1::workspace', value: { marker: 'standard-workspace' } })
        store.put({ key: 'g1.1::session::standard-test', value: { marker: 'standard-session' } })
        store.put({ key: 'g1.1-preparation::draft', value: { marker: 'standard-preparation' } })
        for (const key of ['prebi-rating-workbench-v1', 'prebi-rating-evaluator', 'prebi-rating-panel', 'prebi-lecturer-review-v1', 'prebi-lecturer-reviewer-v1']) {
          localStorage.setItem(key, `standard-${key}`)
        }
      }
      const get = store.get('independent-test')
      transaction.oncomplete = () => resolveResult(get.result)
      transaction.onabort = () => reject(transaction.error)
    })
    db.close()
    return result
  }, write)
}

async function databaseEntries(page, name) {
  return page.evaluate(async databaseName => {
    const db = await new Promise((resolveDb, reject) => {
      const request = indexedDB.open(databaseName)
      request.onsuccess = () => resolveDb(request.result)
      request.onerror = () => reject(request.error)
    })
    const entries = await new Promise((resolveEntries, reject) => {
      const transaction = db.transaction('sessions')
      const request = transaction.objectStore('sessions').getAll()
      transaction.oncomplete = () => resolveEntries(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
    db.close()
    return entries.sort((a, b) => a.key.localeCompare(b.key))
  }, name)
}

for (const [size, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['mobile', { width: 375, height: 812 }],
]) test(`production demo completes local workflow, exports and isolated recovery on ${size}`, async () => {
  const context = await browser.newContext({ viewport, acceptDownloads: true, serviceWorkers: 'block' })
  const requests = [], errors = [], failures = [], cspViolations = []
  await context.exposeBinding('recordDemoCspViolation', (_source, violation) => cspViolations.push(violation))
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', event => {
      window.recordDemoCspViolation(`${event.violatedDirective}: ${event.blockedURI} (${event.sourceFile}:${event.lineNumber}:${event.columnNumber})`)
    })
  })
  context.on('page', page => {
    page.on('dialog', dialog => dialog.accept())
    page.on('pageerror', error => errors.push(error.message))
    page.on('requestfailed', request => failures.push(request.url()))
  })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    requests.push(`${route.request().method()} ${url.href}`)
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    return route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(`${origin}/demo/?workflow=lecturer&source=api`)
    assert.equal(await page.title(), 'PReBi Demo v0.1')
    await standardData(page, true)
    const standardBefore = await databaseEntries(page, 'prebi-local-sessions')
    const localStorageBefore = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
    assert.deepEqual(await databaseEntries(page, 'prebi-local-sessions'), standardBefore)
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))), localStorageBefore)
    const stages = await page.evaluate(async () => {
      const db = await new Promise((resolveDb, reject) => {
        const request = indexedDB.open('prebi-demo-v0.1-local-sessions')
        request.onsuccess = () => resolveDb(request.result)
        request.onerror = () => reject(request.error)
      })
      const entries = await new Promise((resolveEntries, reject) => {
        const request = db.transaction('sessions').objectStore('sessions').getAll()
        request.onsuccess = () => resolveEntries(request.result)
        request.onerror = () => reject(request.error)
      })
      db.close()
      return entries.filter(entry => entry.value?.kind === 'prebi_research_session')
        .map(entry => [entry.value.reflection_label, entry.value.stage]).sort()
    })
    assert.deepEqual(stages, [['R001', 'prepared'], ['R002', 'analytics_confirmed'], ['R003', 'analytics_review']])
    const second = await context.newPage()
    await second.goto(`${origin}/demo/?workflow=g1&source=api`)
    await second.getByText('Der Arbeitsbereich ist schreibgeschützt.', { exact: false }).first().waitFor()
    await second.close()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
    await page.getByRole('button', { name: 'Analyse für diese Reflexion starten' }).click()
    await page.getByRole('heading', { name: 'Analytikprüfung und Korrektur' }).waitFor()
    await page.getByRole('button', { name: '2. Bewertung und Abschluss' }).click()
    await page.getByRole('button', { name: 'Analytik bestätigen', exact: true }).click()
    await page.getByRole('button', { name: 'Bestätigen und Abschluss speichern' }).click()
    await page.getByRole('heading', { name: 'Analytikprüfung bestätigt' }).waitFor()
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
    await page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' }).click()
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByLabel('Freigabebereitschaft').nth(0).selectOption('ready')
    await page.getByLabel('Freigabebereitschaft').nth(1).selectOption('edit')
    await page.getByLabel('Kandidat A', { exact: true }).check()
    await page.getByRole('button', { name: 'Vergleichsbewertung dauerhaft einreichen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByLabel('Stärken 1').fill('Synthetisch überarbeitete Stärke.')
    await page.getByLabel('Stärken 1').blur()
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.demo-workflow-navigation button:nth-child(2)')?.getAttribute('aria-current') === 'page')
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('.demo-workflow-navigation button:nth-child(3)')?.getAttribute('aria-current') === 'page')
    await page.getByLabel('Stärken 1').waitFor()
    assert.equal(await page.getByLabel('Stärken 1').inputValue(), 'Synthetisch überarbeitete Stärke.')
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.getByRole('button', { name: 'Annotierte Rückmeldung freigeben' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    await page.getByRole('button', { name: 'Zur Generierung' }).click()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    await page.getByRole('button', { name: 'PDF erstellen R001' }).click()
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'PDF herunterladen' }).click(),
    ])
    assert.match(pdfDownload.suggestedFilename(), /^DEMO_/)
    const pdfBytes = await bytes(pdfDownload)
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(pdfBytes), useSystemFonts: true }).promise
    const text = (await (await pdf.getPage(1)).getTextContent()).items.map(item => item.str).join(' ')
    assert.match(text, /DEMO/)
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
    ])
    assert.match(zipDownload.suggestedFilename(), /^DEMO_/)
    const zip = await JSZip.loadAsync(await bytes(zipDownload))
    assert.equal(Object.keys(zip.files).length, 1)
    const innerPdf = await zip.file(Object.keys(zip.files)[0]).async('uint8array')
    const innerDocument = await pdfjs.getDocument({ data: innerPdf, useSystemFonts: true }).promise
    assert.match((await (await innerDocument.getPage(1)).getTextContent()).items.map(item => item.str).join(' '), /DEMO/)
    const [backupDownload] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Arbeitsstand exportieren', exact: true }).last().click(),
    ])
    const backup = JSON.parse((await bytes(backupDownload)).toString())
    assert.equal(backup.kind, 'prebi_demo_backup')
    assert.equal(backup.workspace.sessions[0].stage, 'approved')
    assert.equal(backup.workspace.sessions[0].analytics.generation_backend_commit, '0'.repeat(40))
    for (const condition of ['G1', 'G1.1']) {
      const provenance = backup.workspace.sessions[0].feedback.conditions[condition].original.provenance
      assert.equal(provenance.backend_commit, '0'.repeat(40))
      assert.equal(provenance.model_name, 'synthetic-fixture-model-no-provider')
      assert.equal(provenance.generation_parameters.fixture_mode, 'synthetic-no-provider')
    }
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.getByRole('button', { name: 'Demo zurücksetzen' }).click()
    await page.getByRole('button', { name: 'Demo starten' }).waitFor()
    assert.deepEqual(await standardData(page), { key: 'independent-test', value: 'preserve' })
    assert.deepEqual(await databaseEntries(page, 'prebi-local-sessions'), standardBefore)
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))), localStorageBefore)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const beforeInvalidRestore = await databaseEntries(page, 'prebi-demo-v0.1-local-sessions')
    await page.locator('input[type=file]').setInputFiles({ name: 'research.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup.workspace)) })
    await page.getByText('Nur kompatible Demo-Sicherungen können wiederhergestellt werden.', { exact: true }).waitFor()
    assert.deepEqual(await databaseEntries(page, 'prebi-demo-v0.1-local-sessions'), beforeInvalidRestore)
    const tampered = structuredClone(backup)
    tampered.workspace.sessions[0].feedback.conditions.G1.original.provenance.model_name = 'unapproved-model'
    await page.locator('input[type=file]').setInputFiles({ name: 'invalid-demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tampered)) })
    await page.getByText('Synthetic backend commit sentinel is not valid generation evidence.', { exact: true }).waitFor()
    assert.deepEqual(await databaseEntries(page, 'prebi-demo-v0.1-local-sessions'), beforeInvalidRestore)
    const unsupported = structuredClone(backup)
    unsupported.workspace.sessions[0].prepared_text += ' not bundled'
    await page.locator('input[type=file]').setInputFiles({ name: 'unsupported-demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(unsupported)) })
    await page.waitForFunction(() => [...document.querySelectorAll('[role="alert"]')]
      .some(element => element.textContent && !element.textContent.includes('Synthetic backend commit sentinel')))
    assert.deepEqual(await databaseEntries(page, 'prebi-demo-v0.1-local-sessions'), beforeInvalidRestore)
    await page.locator('input[type=file]').setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) })
    await page.getByText('Arbeitsbereich wiederhergestellt.', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
    assert.deepEqual(await standardData(page), { key: 'independent-test', value: 'preserve' })
    assert.deepEqual(await databaseEntries(page, 'prebi-local-sessions'), standardBefore)
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))), localStorageBefore)
    assert.deepEqual(failures, [])
    assert.deepEqual(errors, [])
    assert.deepEqual(cspViolations, [])
    assert.ok(requests.every(value => value.startsWith(`GET ${origin}/demo/`)), requests.join('\n'))
  } finally { await context.close() }
})

test('long synthetic analytics correction and feedback rejection persist in demo', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const requests = []
  context.on('page', page => page.on('dialog', dialog => dialog.accept()))
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    requests.push(`${route.request().method()} ${url.href}`)
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    return route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.getByRole('button', { name: 'Zuordnung bearbeiten' }).click()
    await page.getByLabel('Geltungsbereich', { exact: true }).selectOption('out_of_scope')
    await page.getByRole('button', { name: 'Zuordnung speichern' }).click()
    await page.getByText('Korrektur angewendet.', { exact: false }).waitFor()
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).waitFor()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.locator('.analytics-segment > .analytics-classification-summary').getByText('Außerhalb des Geltungsbereichs', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
    await page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' }).click()
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByRole('button', { name: 'Gesamte Bewertung ausdrücklich überspringen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    await page.getByRole('tab', { name: 'Vorschau und Abschluss' }).click()
    await page.getByRole('button', { name: 'Fragebogen ausdrücklich überspringen' }).click()
    const groups = page.locator('.feedback-review-editor fieldset')
    await groups.filter({ has: page.locator('input[name="outcome-assessment"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await groups.filter({ has: page.locator('input[name="outcome-feedback"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.').click()
    await page.getByRole('button', { name: 'Exakte Vorschau laden' }).click()
    await page.getByRole('checkbox', { name: 'Zu allgemein oder wenig hilfreich' }).check()
    await page.getByRole('button', { name: 'Rückmeldung mit Begründung ablehnen' }).click()
    await page.getByRole('heading', { name: 'Rückmeldung abgelehnt' }).waitFor()
    assert.ok(requests.every(value => value.startsWith(`GET ${origin}/demo/`)), requests.join('\n'))
  } finally { await context.close() }
})

test('demo ignores legacy route parameters and remains usable with keyboard at mobile width', async () => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block' })
  const rejected = [], failures = [], errors = []
  context.on('page', page => {
    page.on('requestfailed', request => failures.push(request.url()))
    page.on('pageerror', error => errors.push(error.message))
  })
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || url.pathname.startsWith('/api/')) {
      rejected.push(url.href)
      return route.abort()
    }
    return route.continue()
  })
  const page = await context.newPage()
  try {
    for (const query of ['workflow=review', 'workflow=evaluation', 'workflow=preparation', 'workflow=lecturer&source=api', 'workflow=g1&source=api', 'view=export&workflow=g1.1&source=api']) {
      await page.goto(`${origin}/demo/?${query}`)
      assert.equal(await page.title(), 'PReBi Demo v0.1')
      await page.getByRole('button', { name: 'Demo starten' }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Demo starten' }).count(), 1)
      assert.equal(await page.getByRole('link', { name: 'Experten' }).count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Vorbereitung', exact: true }).getAttribute('aria-current'), 'page')
    }
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'BUTTON')
    const dimensions = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth }))
    assert.ok(dimensions.document <= dimensions.viewport, JSON.stringify(dimensions))
    assert.deepEqual(rejected, [])
    assert.deepEqual(failures, [])
    assert.deepEqual(errors, [])
  } finally { await context.close() }
})

for (const [size, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['mobile', { width: 375, height: 812 }],
]) {
  test(`demo navigation and welcome work with keyboard at ${size} size`, async () => {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' })
    const requests = [], errors = [], failures = []
    context.on('page', page => {
      page.on('pageerror', error => errors.push(error.message))
      page.on('requestfailed', request => failures.push(request.url()))
    })
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      requests.push(`${route.request().method()} ${url.href}`)
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
      return route.continue()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    const nav = page.getByRole('navigation', { name: 'Dozierenden-Arbeitsbereich' })
    const screenshot = async name => {
      if (process.env.DEMO_SCREENSHOT_DIR) {
        await page.screenshot({ path: resolve(process.env.DEMO_SCREENSHOT_DIR, `u01-${size}-${name}.png`), fullPage: true })
      }
    }
    const activate = async name => {
      await nav.getByRole('button', { name, exact: true }).focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(label => {
        const nav = document.querySelector('.demo-workflow-navigation')
        return [...nav.querySelectorAll('button')].some(button => button.textContent === label && button.getAttribute('aria-current') === 'page')
      }, name)
      assert.equal(await nav.locator('[aria-current="page"]').count(), 1)
      assert.equal(await page.getByText('Demo v0.1', { exact: true }).count(), 1)
      const dimensions = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: innerWidth }))
      assert.ok(dimensions.document <= dimensions.viewport, `${name}: ${JSON.stringify(dimensions)}`)
    }
    try {
      await page.goto(`${origin}/demo/`)
      assert.deepEqual(await nav.locator('button').allTextContents(), ['Vorbereitung', 'Analyse', 'Feedback', 'Export'])
      assert.equal(await nav.getByText('in Entwicklung').count(), 0)
      await page.getByRole('heading', { name: 'Reflexionsanalyse und Feedback', level: 1 }).waitFor()
      await page.getByText('Sie arbeiten mit synthetischen Beispielen. Analyse und Feedback werden lokal simuliert.', { exact: true }).waitFor()
      await page.getByText('Keine echten Reflexionen, personenbezogenen Daten oder Forschungsdaten eingeben.', { exact: true }).waitFor()
      for (const label of ['Vorbereitung', 'Analyse', 'Feedback', 'Export']) {
        await page.keyboard.press('Tab')
        assert.equal(await page.evaluate(() => document.activeElement?.textContent), label)
      }
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelector('.demo-workflow-navigation button:last-child')?.getAttribute('aria-current') === 'page')
      await activate('Vorbereitung')
      await page.getByText('R001', { exact: true }).click()
      await page.getByText('Kurzanleitung', { exact: true }).focus()
      await page.keyboard.press('Enter')
      await page.getByText('Diese Version ist nicht zur Veröffentlichung freigegeben.', { exact: false }).waitFor()
      await screenshot('welcome')
      await page.getByRole('button', { name: 'Demo starten' }).click()
      await page.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
      await activate('Analyse')
      await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
      await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
      await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
      await activate('Feedback')
      await page.getByRole('heading', { name: 'Rückmeldungen generieren' }).waitFor()
      assert.equal(await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').isChecked(), true)
      await screenshot('feedback')
      await activate('Export')
      await page.getByRole('button', { name: 'Arbeitsstand exportieren', exact: true }).last().waitFor()
      await activate('Vorbereitung')
      await page.getByRole('heading', { name: 'Vorbereitung', level: 2 }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Demo starten' }).count(), 0)
      await activate('Feedback')
      await page.getByRole('heading', { name: 'Rückmeldungen generieren' }).waitFor()
      await page.waitForFunction(() => document.querySelector('button[aria-label="Reflexion R002 öffnen"]')?.getAttribute('aria-current') === 'true')
      assert.equal(await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).getAttribute('aria-current'), 'true')
      assert.deepEqual(failures, [])
      assert.deepEqual(errors, [])
      assert.ok(requests.every(value => value.startsWith(`GET ${origin}/demo/`)), requests.join('\n'))
    } finally { await context.close() }
  })
}

test('demo navigation protects correction drafts and retains an existing workspace after reload', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.getByRole('button', { name: 'Zuordnung bearbeiten' }).click()
    await page.getByLabel('Geltungsbereich', { exact: true }).selectOption('out_of_scope')
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.getByRole('dialog', { name: 'Nicht gespeicherten Korrekturentwurf verlassen?' }).waitFor()
    await page.getByRole('button', { name: 'Hier bleiben', exact: true }).click()
    assert.equal(await page.getByLabel('Geltungsbereich', { exact: true }).inputValue(), 'out_of_scope')
    assert.equal(await page.getByRole('button', { name: 'Analyse', exact: true }).getAttribute('aria-current'), 'page')
    await page.getByRole('button', { name: 'Zuordnung speichern' }).click()
    await page.getByText('Korrektur angewendet.', { exact: false }).waitFor()
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('heading', { name: 'Vorbereitung', level: 2 }).waitFor()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Demo starten' }).count(), 0)
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).waitFor()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.locator('.analytics-segment > .analytics-classification-summary').getByText('Außerhalb des Geltungsbereichs', { exact: true }).waitFor()
  } finally { await context.close() }
})

test('interrupted local generation recovers without automatic retry', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const requests = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    requests.push(`${route.request().method()} ${url.href}`)
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    return route.continue()
  })
  await context.addInitScript(() => {
    const read = Response.prototype.text
    Response.prototype.text = function () {
      if (window.__stallDemoResponse) {
        window.__demoResponseStalled = true
        return new Promise(() => {})
      }
      return read.call(this)
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
    await page.evaluate(() => { window.__stallDemoResponse = true })
    await page.getByRole('button', { name: 'Analyse für diese Reflexion starten' }).click()
    await page.waitForFunction(() => window.__demoResponseStalled === true)
    await page.waitForFunction(async () => {
      const db = await new Promise((resolveDb, reject) => {
        const request = indexedDB.open('prebi-demo-v0.1-local-sessions')
        request.onsuccess = () => resolveDb(request.result)
        request.onerror = () => reject(request.error)
      })
      const values = await new Promise((resolveValues, reject) => {
        const request = db.transaction('sessions').objectStore('sessions').getAll()
        request.onsuccess = () => resolveValues(request.result)
        request.onerror = () => reject(request.error)
      })
      db.close()
      return values.some(item => item.value?.reflection_label === 'R001' && item.value.analytics_request?.state === 'pending')
    })
    await page.close()
    const recovered = await context.newPage()
    recovered.setDefaultTimeout(15000)
    await recovered.goto(`${origin}/demo/`)
    await recovered.getByRole('button', { name: 'Analyse', exact: true }).click()
    if (await recovered.getByRole('button', { name: 'Bearbeitung aktivieren' }).isVisible()) {
      await recovered.getByRole('button', { name: 'Bearbeitung aktivieren' }).click()
    }
    await recovered.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
    const notices = await recovered.locator('[role="status"], [role="alert"]').allTextContents()
    await recovered.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
    const state = await recovered.evaluate(async () => {
      const db = await new Promise((resolveDb, reject) => {
        const request = indexedDB.open('prebi-demo-v0.1-local-sessions')
        request.onsuccess = () => resolveDb(request.result)
        request.onerror = () => reject(request.error)
      })
      const values = await new Promise((resolveValues, reject) => {
        const request = db.transaction('sessions').objectStore('sessions').getAll()
        request.onsuccess = () => resolveValues(request.result)
        request.onerror = () => reject(request.error)
      })
      db.close()
      const session = values.find(item => item.value?.reflection_label === 'R001').value
      return { request: session.analytics_request, analytics: session.analytics }
    })
    assert.equal(state.request.state, 'interrupted', JSON.stringify(state))
    assert.equal(state.analytics, null)
    assert.ok(notices.some(notice => notice.includes('unterbrochene Anfrage')), notices.join('\n'))
    assert.ok(requests.every(value => value.startsWith(`GET ${origin}/demo/`)), requests.join('\n'))
  } finally { await context.close() }
})

test('demo reports a failed correction save and retries the exact working state', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (entry, ...args) {
      if (window.__failDemoWrite && entry?.key?.startsWith('g1.1::session::')) {
        window.__failDemoWrite = false
        throw new DOMException('Synthetic persistence failure', 'QuotaExceededError')
      }
      return put.call(this, entry, ...args)
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.getByRole('button', { name: 'Zuordnung bearbeiten' }).click()
    await page.getByLabel('Geltungsbereich', { exact: true }).selectOption('out_of_scope')
    await page.evaluate(() => { window.__failDemoWrite = true })
    await page.getByRole('button', { name: 'Zuordnung speichern' }).click()
    await page.locator('.g11-save-status').getByText('Speichern fehlgeschlagen', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Exakten Stand erneut speichern' }).first().click()
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    await page.reload()
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.locator('.analytics-segment > .analytics-classification-summary').getByText('Außerhalb des Geltungsbereichs', { exact: true }).waitFor()
  } finally { await context.close() }
})

test('simultaneous tabs cannot both initialize or reset the owned workspace', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const pages = await Promise.all([context.newPage(), context.newPage()])
  for (const page of pages) page.setDefaultTimeout(15000)
  try {
    await Promise.all(pages.map(page => page.goto(`${origin}/demo/`)))
    await Promise.all(pages.map(page => page.getByRole('button', { name: 'Demo starten' }).waitFor()))
    const enabled = await Promise.all(pages.map(page => page.getByRole('button', { name: 'Demo starten' }).isEnabled()))
    assert.equal(enabled.filter(Boolean).length, 1)
    const owner = pages[enabled.indexOf(true)]
    const other = pages[enabled.indexOf(false)]
    await owner.getByRole('button', { name: 'Demo starten' }).click()
    await owner.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
    const initial = await databaseEntries(owner, 'prebi-demo-v0.1-local-sessions')
    assert.equal(initial.filter(entry => entry.value?.kind === 'prebi_research_session').length, 3)
    await other.reload()
    await other.getByText('Der Arbeitsbereich ist schreibgeschützt.', { exact: false }).first().waitFor()
    await other.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    assert.equal(await other.getByRole('button', { name: 'Demo zurücksetzen' }).isDisabled(), true)
    assert.equal(await other.getByRole('button', { name: 'Demo starten' }).count(), 0)
    assert.deepEqual(await databaseEntries(owner, 'prebi-demo-v0.1-local-sessions'), initial)
  } finally { await context.close() }
})

test('failed transactional restore preserves the complete previous workspace', async () => {
  const context = await browser.newContext({ acceptDownloads: true, serviceWorkers: 'block' })
  await context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (entry, ...args) {
      if (window.__failDemoRestore && entry?.key?.startsWith('g1.1::session::')) {
        window.__failDemoRestore = false
        throw new DOMException('Synthetic restore failure', 'QuotaExceededError')
      }
      return put.call(this, entry, ...args)
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('dialog', dialog => dialog.accept())
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByRole('button', { name: 'Reflexion R001 öffnen' }).waitFor()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Arbeitsstand exportieren', exact: true }).last().click(),
    ])
    const backup = await bytes(download)
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.getByRole('button', { name: 'Zuordnung bearbeiten' }).click()
    await page.getByLabel('Geltungsbereich', { exact: true }).selectOption('out_of_scope')
    await page.getByRole('button', { name: 'Zuordnung speichern' }).click()
    await page.getByText('Korrektur angewendet.', { exact: false }).waitFor()
    await page.locator('.g11-save-status').getByText('Lokal gespeichert', { exact: true }).waitFor()
    const before = await databaseEntries(page, 'prebi-demo-v0.1-local-sessions')
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    await page.evaluate(() => { window.__failDemoRestore = true })
    await page.locator('input[type=file]').setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: backup })
    await page.getByText('Synthetic restore failure', { exact: true }).waitFor()
    assert.deepEqual(await databaseEntries(page, 'prebi-demo-v0.1-local-sessions'), before)
    await page.reload()
    await page.getByRole('button', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.locator('.analytics-segment > .analytics-classification-summary').getByText('Außerhalb des Geltungsbereichs', { exact: true }).waitFor()
  } finally { await context.close() }
})

test('interrupted paired feedback is recovered without an automatic retry', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const requests = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    requests.push(`${route.request().method()} ${url.href}`)
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    return route.continue()
  })
  await context.addInitScript(() => {
    const read = Response.prototype.text
    Response.prototype.text = function () {
      if (window.__stallDemoResponse) {
        window.__demoResponseStalled = true
        return new Promise(() => {})
      }
      return read.call(this)
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.evaluate(() => { window.__stallDemoResponse = true })
    await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
    await page.waitForFunction(() => window.__demoResponseStalled === true)
    const before = await databaseEntries(page, 'prebi-demo-v0.1-local-sessions')
    const pending = before.find(entry => entry.value?.reflection_label === 'R002').value.feedback.conditions.G1
    assert.equal(pending.request.state, 'pending')
    await page.close()
    const recovered = await context.newPage()
    recovered.setDefaultTimeout(15000)
    await recovered.goto(`${origin}/demo/`)
    await recovered.getByText('unterbrochene Anfrage', { exact: false }).first().waitFor()
    const after = await databaseEntries(recovered, 'prebi-demo-v0.1-local-sessions')
    const feedback = after.find(entry => entry.value?.reflection_label === 'R002').value.feedback.conditions
    assert.equal(feedback.G1.request.state, 'interrupted')
    assert.equal(feedback.G1.request.attempt_id, pending.request.attempt_id)
    assert.equal(feedback.G1.original, null)
    assert.equal(feedback['G1.1'].original, null)
    assert.ok(requests.every(value => value.startsWith(`GET ${origin}/demo/`)), requests.join('\n'))
  } finally { await context.close() }
})

test('feedback editing retains and explicitly recovers a failed save', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  await context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (entry, ...args) {
      if (window.__failDemoWrite && entry?.key?.startsWith('g1.1::session::')) {
        window.__failDemoWrite = false
        throw new DOMException('Synthetic persistence failure', 'QuotaExceededError')
      }
      return put.call(this, entry, ...args)
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('dialog', dialog => dialog.accept())
  try {
    await page.goto(`${origin}/demo/`)
    await page.getByRole('button', { name: 'Demo starten' }).click()
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.').check()
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
    await page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' }).click()
    await page.getByRole('button', { name: 'Verblindeten Vergleich dauerhaft starten' }).click()
    await page.getByRole('button', { name: 'Gesamte Bewertung ausdrücklich überspringen' }).click()
    await page.getByRole('button', { name: 'Kandidat A auswählen' }).click()
    await page.getByRole('button', { name: 'Ausgangsbewertung ausdrücklich überspringen' }).click()
    const field = page.getByLabel('Stärken 1')
    await field.waitFor()
    await page.evaluate(() => { window.__failDemoWrite = true })
    await field.fill('Demo-Entwurf nach Speicherfehler.')
    await field.blur()
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).waitFor()
    assert.equal(await field.inputValue(), 'Demo-Entwurf nach Speicherfehler.')
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).click()
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).waitFor({ state: 'hidden' })
    await page.waitForFunction(() => [...document.querySelectorAll('[role="tab"]')]
      .some(element => element.textContent === 'Vorschau und Abschluss' && !element.disabled))
    await page.waitForFunction(async () => {
      const db = await new Promise((resolveDb, reject) => {
        const request = indexedDB.open('prebi-demo-v0.1-local-sessions')
        request.onsuccess = () => resolveDb(request.result)
        request.onerror = () => reject(request.error)
      })
      const values = await new Promise((resolveValues, reject) => {
        const transaction = db.transaction('sessions')
        const request = transaction.objectStore('sessions').getAll()
        transaction.oncomplete = () => resolveValues(request.result)
        transaction.onabort = () => reject(transaction.error)
      })
      db.close()
      return values.some(item => item.value?.reflection_label === 'R002'
        && item.value.feedback?.review?.selected_review?.draft?.feedback?.strengths?.[0]?.message === 'Demo-Entwurf nach Speicherfehler.')
    })
    await page.reload()
    const afterReload = await databaseEntries(page, 'prebi-demo-v0.1-local-sessions')
    assert.equal(afterReload.find(entry => entry.value?.reflection_label === 'R002').value.feedback.review.selected_review.draft.feedback.strengths[0].message, 'Demo-Entwurf nach Speicherfehler.', 'after reload')
    await page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.').check()
    await page.getByRole('button', { name: 'Feedback', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R002 öffnen' }).click()
    const stored = await databaseEntries(page, 'prebi-demo-v0.1-local-sessions')
    assert.equal(stored.find(entry => entry.value?.reflection_label === 'R002').value.feedback.review.selected_review.draft.feedback.strengths[0].message, 'Demo-Entwurf nach Speicherfehler.')
    await page.waitForFunction(() => [...document.querySelectorAll('textarea, input')]
      .some(element => element.value === 'Demo-Entwurf nach Speicherfehler.'))
    assert.equal(await page.getByLabel('Stärken 1').inputValue(), 'Demo-Entwurf nach Speicherfehler.')
  } finally { await context.close() }
})

test('keyboard-only desktop workflow reaches approval, export and workspace management', async () => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' })
  await context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (entry, ...args) {
      if (window.__failDemoWrite && entry?.key?.startsWith('g1.1::session::')) {
        window.__failDemoWrite = false
        throw new DOMException('Synthetic persistence failure', 'QuotaExceededError')
      }
      return put.call(this, entry, ...args)
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('dialog', dialog => dialog.message().includes('Alle gespeicherten Demo-Daten') ? dialog.dismiss() : dialog.accept())
  const focus = async locator => {
    await locator.waitFor({ state: 'visible' })
    await page.waitForFunction(element => !element.matches(':disabled'), await locator.elementHandle())
    for (let count = 0; count < 300; count++) {
      if (!await locator.isEnabled()) {
        await page.waitForFunction(element => !element.matches(':disabled'), await locator.elementHandle())
      }
      if (await locator.evaluate(element => element === document.activeElement)) {
        const indicator = await locator.evaluate(element => {
          const style = getComputedStyle(element)
          return element.matches(':focus-visible') && (style.outlineStyle !== 'none' || style.boxShadow !== 'none')
        })
        assert.ok(indicator, 'Keyboard focus must be visible')
        return
      }
      await page.keyboard.press('Tab')
    }
    throw new Error('Keyboard could not reach the requested control in 300 tabs')
  }
  const activate = async locator => { await focus(locator); await page.keyboard.press('Enter') }
  const button = name => page.getByRole('button', { name, exact: true })
  const toggle = async locator => { await focus(locator); await page.keyboard.press('Space') }
  try {
    await page.goto(`${origin}/demo/`)
    await activate(button('Demo starten'))
    await page.getByRole('button', { name: 'Reflexion R003 öffnen' }).waitFor()
    await toggle(page.getByLabel('Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.'))
    await activate(button('Vorbereitung'))
    await activate(button('Analyse'))
    await toggle(page.getByLabel('Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.'))
    await activate(button('Reflexion R003 öffnen'))
    await activate(button('Analyse bearbeiten'))
    await activate(button('Zuordnung bearbeiten'))
    const boundary = page.getByLabel('Grenzunsicherheit (optional)')
    await focus(boundary)
    await page.keyboard.insertText('Synthetische Korrektur.')
    await activate(button('Feedback'))
    const dialog = page.getByRole('dialog', { name: 'Nicht gespeicherten Korrekturentwurf verlassen?' })
    await dialog.waitFor()
    assert.equal(await dialog.getByRole('button', { name: 'Hier bleiben' }).evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('Tab')
    assert.equal(await dialog.getByRole('button', { name: 'Anwenden' }).evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await boundary.inputValue(), 'Synthetische Korrektur.')
    await activate(button('Zuordnung speichern'))
    await page.getByText('Korrektur angewendet.', { exact: false }).waitFor()
    await activate(button('2. Bewertung und Abschluss'))
    await activate(button('Analytik bestätigen'))
    await activate(button('Bestätigen und Abschluss speichern'))
    await page.getByRole('heading', { name: 'Analytikprüfung bestätigt' }).waitFor()
    await activate(button('Feedback'))
    await activate(button('Beide Rückmeldungen generieren'))
    await activate(button('Vergleich und Prüfung öffnen'))
    await activate(button('Verblindeten Vergleich dauerhaft starten'))
    await activate(button('Gesamte Bewertung ausdrücklich überspringen'))
    await activate(button('Kandidat A auswählen'))
    await activate(button('Ausgangsbewertung ausdrücklich überspringen'))
    const strength = page.getByLabel('Stärken 1')
    await focus(strength)
    await page.evaluate(() => { window.__failDemoWrite = true })
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.insertText('Synthetische Überarbeitung per Tastatur.')
    await page.keyboard.press('Tab')
    await button('Exakte nicht gespeicherte Änderung wiederherstellen').waitFor()
    assert.equal(await strength.inputValue(), 'Synthetische Überarbeitung per Tastatur.')
    await activate(button('Exakte nicht gespeicherte Änderung wiederherstellen'))
    await activate(page.getByRole('tab', { name: 'Vorschau und Abschluss' }))
    await activate(button('Fragebogen ausdrücklich überspringen'))
    const groups = page.locator('.feedback-review-editor fieldset')
    await toggle(groups.filter({ has: page.locator('input[name="outcome-assessment"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.'))
    await toggle(groups.filter({ has: page.locator('input[name="outcome-feedback"]') }).getByLabel('Ich stimme der aktuellen Fassung zu.'))
    await activate(button('Exakte Vorschau laden'))
    await activate(button('Annotierte Rückmeldung freigeben'))
    await page.getByRole('heading', { name: 'Rückmeldung freigegeben' }).waitFor()
    await activate(button('Zur Generierung'))
    await activate(button('Export'))
    const download = page.waitForEvent('download')
    await activate(page.getByRole('button', { name: 'Arbeitsstand exportieren', exact: true }).last())
    assert.match((await download).suggestedFilename(), /^DEMO-/)
    await activate(page.getByText('Arbeitsbereich verwalten', { exact: true }))
    await activate(button('Demo zurücksetzen'))
    assert.equal(await button('Demo starten').count(), 0)
  } finally { await context.close() }
})
