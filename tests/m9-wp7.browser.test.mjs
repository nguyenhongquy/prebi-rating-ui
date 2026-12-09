import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildWp7WorkspaceExport } from './wp7/fixtures.mjs'
import { createConfirmedSession, now } from './feedbackTestUtils.mjs'
import { clickReviews, enterReviewWorkbench, readDurableSession, readWorkspaceState, startWp7BrowserHarness } from './wp7/browserHelpers.mjs'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const JSZip = require('jszip')
const { createCanvas } = require('@napi-rs/canvas')
const { createStudentLetterPresentation } = require(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const { canReviewResearch, canProcessExternally, canDiscloseToStudents } = require(join(dirname(process.env.PREBI_G11_WORKSPACE_MODULE), 'workspaceAuthorizations.js'))
let browser
let harness
let workspace

before(async () => {
  browser = await chromium.launch({ headless: true })
  harness = await startWp7BrowserHarness(browser)
  workspace = buildWp7WorkspaceExport()
})
after(async () => { await browser?.close(); await harness?.close() })

async function authorizeResearch(page, label = 'R010') {
  await page.getByRole('button', { name: `Reflexion ${label} öffnen` }).click()
  await page.locator('.g11-research-consent input').check()
}

async function openExport({ researchConsent = true } = {}) {
  const fixture = await harness.openWorkspace(workspace)
  if (researchConsent) await authorizeResearch(fixture.page)
  await fixture.page.getByRole('link', { name: 'Export', exact: true }).click()
  await fixture.page.getByRole('heading', { name: 'Rückmeldungen für Studierende' }).waitFor()
  return fixture
}

async function bytes(download) {
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function textOfPdf(data) {
  const task = pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true })
  const pdf = await task.promise
  let text = ''
  for (let page = 1; page <= pdf.numPages; page++) {
    text += (await (await pdf.getPage(page)).getTextContent()).items.map(item => item.str).join(' ') + '\n'
  }
  await task.destroy()
  return text
}

async function evidence(name, data) {
  if (!process.env.M9_WP7_EVIDENCE) return
  await mkdir(process.env.M9_WP7_EVIDENCE, { recursive: true })
  await writeFile(join(process.env.M9_WP7_EVIDENCE, name), data)
}

async function savePdfPage(data) {
  if (!process.env.M9_WP7_EVIDENCE) return
  const task = pdfjs.getDocument({ data: new Uint8Array(data), useSystemFonts: true })
  const pdf = await task.promise
  const page = await pdf.getPage(1)
  const viewport = page.getViewport({ scale: 1.5 })
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
  await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
  await evidence('individual-page-1.png', canvas.toBuffer('image/png'))
  await task.destroy()
}

test('WP7 shared navigation, research export, persisted template and approved previews', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    assert.match(await page.locator('.g11-export').innerText(), /10 Reflexionen · 2 freigegeben · 2 inhaltlich geeignet · 0 aktuell exportierbar/)
    assert.equal(await page.getByRole('button', { name: 'PDF erstellen R008' }).count(), 0)
    await page.locator('.g11-export-consent input').check()
    assert.match(await page.locator('.g11-export').innerText(), /2 aktuell exportierbar/)
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    const preview = page.getByRole('article', { name: 'Vorschau des Briefinhalts' })
    await preview.waitFor()
    assert.match(await preview.innerText(), /Ihre annotierte Reflexion/)
    assert.match(await preview.innerText(), /S1/)
    await page.getByRole('button', { name: 'Vorschau R009' }).click()
    await page.getByRole('heading', { name: 'Vorschau R009' }).waitFor()
    assert.doesNotMatch(await preview.innerText(), /Ihre annotierte Reflexion/)
    assert.match(await preview.innerText(), /Die Reflexion enthält einen konkreten Beleg/)

    const editor = page.locator('.g11-export .g11-letter-editor')
    await editor.locator('summary').click()
    assert.equal(await editor.locator('textarea, input').count(), 9)
    await editor.getByLabel('Titel').fill('Nicht gespeichert')
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor()
    assert.doesNotMatch(await preview.innerText(), /Nicht gespeichert/)
    await editor.getByLabel('Titel').fill('')
    await editor.getByRole('button', { name: 'Briefvorlage speichern' }).click()
    assert.match(await editor.getByRole('alert').innerText(), /Ungültige Briefkonfiguration/)
    await editor.getByLabel('Titel').fill('Synthetischer Brief')
    await editor.getByLabel('Einleitung').fill('Erste Zeile\n\nZweite Zeile')
    await editor.getByRole('button', { name: 'Briefvorlage speichern' }).click()
    await page.getByText('Die Briefvorlage wurde lokal gespeichert.').waitFor()
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    await page.getByRole('heading', { name: 'Synthetischer Brief' }).waitFor()
    const introduction = preview.getByText('Erste Zeile Zweite Zeile')
    assert.equal(await introduction.textContent(), 'Erste Zeile\n\nZweite Zeile')
    assert.equal(await introduction.evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap')
    await evidence('preview.png', await page.screenshot({ fullPage: true }))
    await page.getByRole('button', { name: 'PDF erstellen R007' }).click()
    await page.getByRole('button', { name: 'PDF herunterladen' }).waitFor({ timeout: 30000 })
    const [letter] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'PDF herunterladen' }).click(),
    ])
    assert.match(await textOfPdf(await bytes(letter)), /Erste Zeile[\s\S]*Zweite Zeile/)

    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Arbeitsstand exportieren', exact: true }).click(),
    ])
    const exported = domain.parseWorkspaceExport(JSON.parse((await bytes(download)).toString()))
    assert.equal(exported.sessions.length, 10)
    assert.equal(exported.letter_configuration.title, 'Synthetischer Brief')
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.getByRole('heading', { name: 'Reflexionsanalyse' }).waitFor()
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const settings = page.locator('.g11-letter-editor').first()
    await settings.locator('summary').click()
    assert.equal(await settings.getByLabel('Titel').inputValue(), 'Synthetischer Brief')
  } finally { await fixture.close() }
})

test('WP7 generates actual individual and ZIP downloads and revokes disclosure on consent loss', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.locator('.g11-export-consent input').check()
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor()
    await page.getByRole('button', { name: 'PDF erstellen R007' }).click()
    await page.getByRole('button', { name: 'PDF herunterladen' }).waitFor({ timeout: 30000 })
    const [single] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'PDF herunterladen' }).click(),
    ])
    const pdf = await bytes(single)
    assert.match(single.suggestedFilename(), /^R007_[0-9a-f]{8,}_Rueckmeldung\.pdf$/)
    assert.match(await textOfPdf(pdf), /PReBi · R007/)
    await evidence('individual.pdf', pdf)
    await savePdfPage(pdf)

    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByRole('button', { name: 'ZIP herunterladen' }).waitFor({ timeout: 30000 })
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
    ])
    const zipBytes = await bytes(download)
    const zip = await JSZip.loadAsync(zipBytes)
    const names = Object.keys(zip.files).sort()
    assert.equal(names.length, 2)
    assert.match(names[0], /^R007_[0-9a-f]{8,}_Rueckmeldung\.pdf$/)
    assert.match(names[1], /^R009_[0-9a-f]{8,}_Rueckmeldung\.pdf$/)
    for (const name of names) {
      const contents = await zip.file(name).async('nodebuffer')
      assert.match(await textOfPdf(contents), new RegExp(name.slice(0, 4)))
      await evidence(name, contents)
    }
    await evidence('approved.zip', zipBytes)
    await evidence('export.png', await page.screenshot({ fullPage: true }))
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: 'ZIP herunterladen' }).waitFor()
    await page.locator('.g11-export-consent input').uncheck()
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).count(), 0)
    await page.locator('.g11-export-consent input').check()
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).count(), 0)
    assert.match(await page.locator('.g11-export').innerText(), /Ergebnisse verworfen/)
  } finally { await fixture.close() }
})

test('WP7 prevents overlapping export actions before the UI rerenders', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.locator('.g11-export-consent input').check()
    await page.getByRole('button', { name: 'PDF erstellen R007' }).evaluate(button => {
      button.click()
      button.click()
    })
    await page.getByRole('button', { name: 'PDF herunterladen' }).waitFor({ timeout: 30000 })
    assert.match(await page.getByRole('alert').innerText(), /Ein PDF-Vorgang läuft bereits/)
  } finally { await fixture.close() }
})

test('WP7 navigation, consent and preview controls support keyboard activation', async () => {
  const fixture = await harness.openWorkspace(workspace)
  const { page } = fixture
  try {
    await authorizeResearch(page)
    const exportLink = page.getByRole('link', { name: 'Export', exact: true })
    await exportLink.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Rückmeldungen für Studierende' }).waitFor()
    const consent = page.locator('.g11-export-consent input')
    await consent.focus()
    await page.keyboard.press('Space')
    assert.equal(await consent.isChecked(), true)
    const previewButton = page.getByRole('button', { name: 'Vorschau R007' })
    await previewButton.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor()
    const reference = page.getByRole('article', { name: 'Vorschau des Briefinhalts' }).getByRole('link', { name: 'S1' }).first()
    await reference.focus()
    await page.keyboard.press('Enter')
    assert.equal(new URL(page.url()).hash, '#preview-S1')
  } finally { await fixture.close() }
})

test('WP7 switches away from an active review only after its draft is durable and returns to it', async () => {
  const fixture = await harness.openWorkspace(workspace)
  const { page } = fixture
  try {
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    await page.getByLabel('Stärken 1').fill('Synthetische Änderung vor dem Export.')
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByRole('heading', { name: 'Rückmeldungen für Studierende' }).waitFor()
    const saved = await readDurableSession(page, workspace.sessions[4].session_id)
    assert.equal(saved.feedback.review.selected_review.draft.feedback.strengths[0].message, 'Synthetische Änderung vor dem Export.')
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    assert.equal(await page.getByLabel('Stärken 1').inputValue(), 'Synthetische Änderung vor dem Export.')
    await page.getByLabel('Stärken 1').fill('Weitere synthetische Prüfung.')
    await page.getByLabel('Stärken 1').blur()
    await page.waitForFunction(async id => {
      const request = indexedDB.open('prebi-local-sessions', 1)
      const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
      const entry = await new Promise(resolve => {
        const get = db.transaction('sessions', 'readonly').objectStore('sessions').get(`g1.1::session::${id}`)
        get.onsuccess = () => resolve(get.result)
      })
      db.close()
      return entry?.value?.feedback?.review?.selected_review?.draft?.feedback?.strengths?.[0]?.message === 'Weitere synthetische Prüfung.'
    }, workspace.sessions[4].session_id)
  } finally { await fixture.close() }
})

test('WP7 respects the correction draft exit dialog before navigation', async () => {
  const confirmed = createConfirmedSession({ lecturerId: workspace.lecturer_id })
  const prepared = domain.createResearchSession(confirmed.lecturer_id, confirmed.bundle_id, {
    reflection_id: confirmed.reflection_id, reflection_label: 'R001', prepared_text: confirmed.prepared_text,
  }, confirmed.session_id, now, 0)
  const pending = domain.beginAnalyticsRequest(prepared, 'synthetic-draft')
  const session = domain.finishAnalyticsRequest(pending, 'synthetic-draft', 'succeeded', now, {
    ...confirmed.analytics, reviewed: null, confirmed_at: null, locked_at: null,
  })
  const fixture = await harness.openWorkspace(domain.parseWorkspaceExport({ ...workspace, sessions: [session] }))
  const { page } = fixture
  try {
    await page.getByRole('button', { name: 'Reflexion R001 öffnen' }).click()
    await page.getByRole('button', { name: 'Analyse bearbeiten' }).click()
    await page.getByRole('button', { name: 'Zuordnung bearbeiten' }).click()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.getByRole('button', { name: 'Hier bleiben' }).click()
    assert.equal(await page.getByRole('heading', { name: 'Reflexionsanalyse' }).isVisible(), true)
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await dialog.getByRole('button', { name: 'Verwerfen', exact: true }).click()
    await page.getByRole('heading', { name: 'Rückmeldungen für Studierende' }).waitFor()
  } finally { await fixture.close() }
})

test('WP7 workspace replacement discards previously generated archive and preview', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.locator('.g11-export-consent input').check()
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.locator('.g11-generation .g11-consent input').check()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor()
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByRole('button', { name: 'ZIP herunterladen' }).waitFor({ timeout: 30000 })
    await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    const replacement = { ...workspace, sessions: workspace.sessions.filter(session => session.reflection_label !== 'R007') }
    await page.locator('input[type=file]').nth(1).setInputFiles({
      name: 'synthetic-replacement.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replacement)),
    })
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).count(), 0)
    assert.match(await page.locator('.g11-export').innerText(), /Ergebnisse verworfen/)
    assert.equal(await page.locator('.g11-research-consent input').isChecked(), false)
    assert.equal(await page.locator('.g11-export-consent input').isChecked(), false)
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
    await page.locator('.g11-research-consent input').check()
    await page.locator('.g11-generation .g11-consent input').check()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    const newLecturer = 'wp7-synthetic-replacement'
    const changedLecturer = {
      ...replacement, lecturer_id: newLecturer,
      sessions: replacement.sessions.map(item => ({ ...item, lecturer_id: newLecturer })),
    }
    await page.locator('input[type=file]').nth(1).setInputFiles({
      name: 'synthetic-new-lecturer.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(changedLecturer)),
    })
    await page.getByText(newLecturer, { exact: true }).waitFor()
    assert.equal(await page.locator('.g11-research-consent input').isChecked(), false)
    assert.equal(await page.locator('.g11-export-consent input').isChecked(), false)
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
  } finally { await fixture.close() }
})

test('WP7 selection stays scoped to approved sessions and snapshots preserve research records', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    const before = await readWorkspaceState(page)
    await page.locator('.g11-export-consent input').check()
    const selection = page.locator('.g11-export-list input[type=checkbox]')
    assert.equal(await selection.count(), 2)
    await selection.first().check()
    await page.getByRole('button', { name: 'Auswahl als ZIP erstellen' }).click()
    await page.getByRole('button', { name: 'ZIP herunterladen' }).waitFor({ timeout: 30000 })
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
    ])
    const zip = await JSZip.loadAsync(await bytes(download))
    assert.equal(Object.keys(zip.files).length, 1)
    assert.match(Object.keys(zip.files)[0], /^R007_/)
    const after = await readWorkspaceState(page)
    for (const [key, value] of Object.entries(before)) {
      if (key.startsWith('g1.1::session::')) assert.deepEqual(after[key], value)
    }
    const config = after['g1.1::workspace'].letter_configuration
    const presentation = createStudentLetterPresentation(workspace.sessions[6], config)
    assert.equal(presentation.content.scope, 'annotated_reflection_and_feedback')
  } finally { await fixture.close() }
})

test('WP7 partial and ZIP-only failures expose safe retry without stale archive', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.locator('.g11-export-consent input').check()
    await page.evaluate(() => {
      const original = Blob.prototype.slice
      window.__pdfChecks = 0
      window.__pdfFailAt = 1
      Blob.prototype.slice = function (start, end, type) {
        if (this.type === 'application/pdf' && start === 0 && end === 5) {
          window.__pdfChecks++
          if (window.__pdfChecks === window.__pdfFailAt) throw new Error('synthetic sensitive failure detail')
        }
        return original.call(this, start, end, type)
      }
    })
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByText('Exportstatus: Teilweise erfolgreich', { exact: true }).waitFor({ timeout: 30000 })
    assert.doesNotMatch(await page.locator('.g11-export').innerText(), /synthetic sensitive failure detail/)
    assert.match(await page.locator('.g11-export').innerText(), /Das PDF konnte nicht erzeugt werden/)
    await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).click()
    await page.getByText('Exportstatus: Vollständig', { exact: true }).waitFor({ timeout: 30000 })
    assert.equal(await page.evaluate(() => window.__pdfChecks), 6)
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
    ])
    assert.equal(Object.keys((await JSZip.loadAsync(await bytes(download))).files).length, 2)

    await page.evaluate(() => { window.__pdfChecks = 0; window.__pdfFailAt = 2 })
    await page.locator('.g11-export-list input').first().check()
    await page.getByRole('button', { name: 'Auswahl als ZIP erstellen' }).click()
    await page.getByText('Exportstatus: ZIP-Erstellung fehlgeschlagen', { exact: true }).waitFor({ timeout: 30000 })
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).click()
    await page.getByText('Exportstatus: Vollständig', { exact: true }).waitFor({ timeout: 30000 })
    assert.equal(await page.evaluate(() => window.__pdfChecks), 3)
  } finally { await fixture.close() }
})

test('WP7 rejects oversized selection without truncation and supports read-only mobile view', async () => {
  const base = workspace.sessions[6]
  const sessions = Array.from({ length: 11 }, (_, index) => {
    const ids = new Map([[base.session_id, randomUUID()], [base.reflection_id, randomUUID()]])
    const replace = value => {
      if (Array.isArray(value)) return value.map(replace)
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]))
      return ids.get(value) ?? value
    }
    const session = replace(base)
    session.reflection_label = `R${String(index + 1).padStart(3, '0')}`
    session.bundle_position = index
    return domain.parseResearchSession(session)
  })
  const largeWorkspace = domain.parseWorkspaceExport({ ...workspace, sessions })
  const fixture = await harness.openWorkspace(largeWorkspace)
  let readonly
  try {
    const { page } = fixture
    await authorizeResearch(page, 'R001')
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    assert.equal(await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).isDisabled(), true)
    const checkboxes = page.locator('.g11-export-list input[type=checkbox]')
    assert.equal(await checkboxes.count(), 11)
    for (let index = 0; index < 11; index++) await checkboxes.nth(index).check()
    assert.equal(await page.getByRole('button', { name: 'Auswahl als ZIP erstellen' }).isDisabled(), true)
    assert.match(await page.locator('.g11-export').innerText(), /Wählen Sie höchstens 10 Reflexionen aus/)
    await checkboxes.last().uncheck()
    assert.equal(await page.getByRole('button', { name: 'Auswahl als ZIP erstellen' }).isEnabled(), true)
    readonly = await harness.openWorkspace(largeWorkspace, { existingContext: fixture.context, restore: false })
    await readonly.page.setViewportSize({ width: 375, height: 812 })
    await readonly.page.getByRole('link', { name: 'Export', exact: true }).click()
    await readonly.page.locator('.g11-export').getByText(/Der Arbeitsbereich ist schreibgeschützt/).waitFor()
    assert.match(await readonly.page.locator('.g11-export').innerText(), /11 inhaltlich geeignet · 0 aktuell exportierbar/)
    assert.equal(await readonly.page.getByRole('button', { name: 'PDF erstellen R001' }).isDisabled(), true)
    assert.equal(await readonly.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
    await evidence('readonly-mobile.png', await readonly.page.screenshot({ fullPage: true }))
  } finally {
    if (readonly) await readonly.page.close()
    await fixture.close()
  }
})

test('RC01 local export consent does not grant research or external processing consent', async () => {
  const fixture = await openExport({ researchConsent: false })
  const { page } = fixture
  try {
    assert.match(await page.locator('.g11-export').innerText(), /2 inhaltlich geeignet/)
    assert.match(await page.locator('.g11-export').innerText(), /0 aktuell exportierbar/)
    await page.locator('.g11-export-consent input').check()
    assert.equal(await page.getByRole('button', { name: 'PDF erstellen R007' }).isDisabled(), true)
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R010 öffnen' }).click()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
    await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
    assert.equal(await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).count(), 0)
    await page.locator('.g11-research-consent input').check()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
    await page.locator('.g11-generation .g11-consent input').check()
    await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).waitFor()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'PDF erstellen R007' }).isEnabled(), true)
  } finally { await fixture.close() }
})

test('RC01 blocked navigation retains an emergency route with the exact failed candidate', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.locator('.g11-export-consent input').check()
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor()
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    await page.evaluate(() => { window.__wp7Fault = 'checkpoint' })
    await page.getByLabel('Stärken 1').fill('Synthetische Wiederherstellung RC01.')
    await page.getByLabel('Stärken 1').blur()
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).waitFor()
    const candidate = await page.evaluate(() => window.__wp7FailedCandidate)
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.getByText(/Eine exakte Änderung wartet auf Wiederherstellung/).first().waitFor()
    assert.equal(await page.getByRole('heading', { name: 'Rückmeldungen für Studierende' }).isVisible(), false)
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).isVisible(), false)
    await evidence('rc01-recovery.png', await page.screenshot({ fullPage: true }))
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Notexport zur Wiederherstellung' }).click(),
    ])
    const recoveryBytes = await bytes(download)
    await evidence('recovery.json', recoveryBytes)
    const exported = domain.parseWorkspaceExport(JSON.parse(recoveryBytes.toString()))
    assert.deepEqual(exported.sessions.find(item => item.session_id === candidate.session_id), candidate)
    assert.notDeepEqual(await readDurableSession(page, candidate.session_id), candidate)
    const writesBefore = await page.evaluate(() => window.__wp7CommittedSessionWrites)
    await page.getByRole('button', { name: 'Exakte nicht gespeicherte Änderung wiederherstellen' }).click()
    await page.waitForFunction(count => window.__wp7CommittedSessionWrites > count, writesBefore)
    assert.deepEqual(await readDurableSession(page, candidate.session_id), candidate)
  } finally { await fixture.close() }
})

test('AC-01 review authorization does not grant external processing', async () => {
  const fixture = await harness.openWorkspace(workspace)
  const { page } = fixture
  try {
    await clickReviews(page, 'R005')
    await enterReviewWorkbench(page)
    const reviewConsent = page.locator('.g11-research-consent input')
    await reviewConsent.uncheck()
    await reviewConsent.check()
    await page.getByLabel('Stärken 1').waitFor()
    await page.getByRole('button', { name: 'Zur Generierung', exact: true }).click()
    await page.locator('.g11-generation .g11-consent input').waitFor()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
    await page.getByRole('button', { name: 'Reflexion R010 öffnen' }).click()
    await page.locator('.g11-selected-reflection').getByRole('heading', { name: 'R010' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).count(), 0)
    await page.locator('.g11-generation .g11-consent input').check()
    await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).isEnabled(), true)
  } finally { await fixture.close() }
})

test('AC-01 predicates cover all authorization combinations', () => {
  for (const research of [false, true]) for (const external of [false, true]) for (const student of [false, true]) {
    const authorizations = { research, external, student }
    assert.equal(canReviewResearch(authorizations), research)
    assert.equal(canProcessExternally(authorizations), research && external)
    assert.equal(canDiscloseToStudents(authorizations), research && student)
  }
})

test('AC-01 external withdrawal preserves local artifacts; research withdrawal revokes them', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.locator('.g11-generation .g11-consent input').check()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    await page.getByRole('button', { name: 'Vorschau R007' }).click()
    await page.getByRole('heading', { name: 'Vorschau R007' }).waitFor()
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByRole('button', { name: 'ZIP herunterladen' }).waitFor({ timeout: 30000 })
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.locator('.g11-generation .g11-consent input').uncheck()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).isVisible(), true)
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).isVisible(), true)
    await evidence('ac01-independent-export.png', await page.screenshot({ fullPage: true }))
    await page.locator('.g11-research-consent input').uncheck()
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    await page.locator('.g11-research-consent input').check()
    assert.equal(await page.getByRole('heading', { name: 'Vorschau R007' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    assert.match(await page.locator('.g11-export').innerText(), /Ergebnisse verworfen/)
  } finally { await fixture.close() }
})

test('AC-01 authorization withdrawal discards partial batch and retry', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.locator('.g11-export-consent input').check()
    await page.evaluate(() => {
      const original = Blob.prototype.slice
      window.__failNextPdf = true
      Blob.prototype.slice = function (start, end, type) {
        if (window.__failNextPdf && this.type === 'application/pdf' && start === 0 && end === 5) {
          window.__failNextPdf = false
          throw new Error('synthetic failure')
        }
        return original.call(this, start, end, type)
      }
    })
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByText('Exportstatus: Teilweise erfolgreich', { exact: true }).waitFor({ timeout: 30000 })
    assert.equal(await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).isVisible(), true)
    await page.locator('.g11-research-consent input').uncheck()
    assert.equal(await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    await page.locator('.g11-research-consent input').check()
    assert.equal(await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
    await page.evaluate(() => { window.__failNextPdf = true })
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByText('Exportstatus: Teilweise erfolgreich', { exact: true }).waitFor({ timeout: 30000 })
    await page.locator('.g11-export-consent input').uncheck()
    assert.equal(await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).count(), 0)
    await page.locator('.g11-export-consent input').check()
    assert.equal(await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
  } finally { await fixture.close() }
})

test('AC-01 application restart clears all authorizations', async () => {
  const fixture = await openExport()
  const { page } = fixture
  try {
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.locator('.g11-generation .g11-consent input').check()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    await page.reload()
    await page.locator('.g11-research-consent input').waitFor()
    assert.equal(await page.locator('.g11-research-consent input').isChecked(), false)
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    assert.equal(await page.locator('.g11-export-consent input').isChecked(), false)
    await page.getByRole('link', { name: 'Analyse', exact: true }).click()
    await page.getByRole('button', { name: 'Reflexion R010 öffnen' }).click()
    assert.equal(await page.locator('.g11-generation .g11-consent input').isChecked(), false)
  } finally { await fixture.close() }
})

test('AC-01 external analytics and feedback dispatch require both authorizations', async () => {
  const base = workspace.sessions[0]
  const prepared = domain.createResearchSession(
    domain.brandId(workspace.lecturer_id), domain.brandUUID(base.bundle_id),
    { reflection_id: domain.brandUUID(randomUUID()), reflection_label: 'R011', prepared_text: 'Synthetische Reflexion für die Analyse.' },
    randomUUID(), now, 10,
  )
  const fixture = await harness.openWorkspace({ ...workspace, sessions: [...workspace.sessions, prepared] })
  const { page } = fixture
  const requests = []
  try {
    await page.route('**/api/**', async route => {
      requests.push(new URL(route.request().url()).pathname)
      await route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_request' }) })
    })
    await page.getByRole('button', { name: 'Reflexion R011 öffnen' }).click()
    const external = page.locator('.g11-generation .g11-consent input')
    const research = page.locator('.g11-research-consent input')
    const analytics = page.getByRole('button', { name: 'Analyse für diese Reflexion starten' })
    assert.equal(await research.isChecked(), false)
    assert.equal(await external.isChecked(), false)
    await external.check()
    assert.equal(await analytics.isDisabled(), true)
    assert.deepEqual(requests, [])
    await research.check()
    await analytics.waitFor({ state: 'visible' })
    await page.waitForFunction(() => !document.querySelector('.g11-generation-actions button:nth-child(2)')?.disabled)
    await analytics.click()
    await page.waitForFunction(() => document.body.innerText.includes('Fehlgeschlagene Analyse ausdrücklich erneut versuchen'))
    assert.deepEqual(requests, ['/api/g1.1/analytics'])
    await external.uncheck()
    assert.equal(await page.getByRole('button', { name: 'Fehlgeschlagene Analyse ausdrücklich erneut versuchen' }).isDisabled(), true)
    await page.getByRole('button', { name: 'Reflexion R010 öffnen' }).click()
    await page.locator('.g11-selected-reflection').getByRole('heading', { name: 'R010' }).waitFor()
    await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).count(), 0)
    await external.check()
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/v2/feedback')),
      page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).click(),
    ])
    assert.deepEqual(requests, ['/api/g1.1/analytics', '/api/v2/feedback'])
    await external.uncheck()
    assert.deepEqual(requests, ['/api/g1.1/analytics', '/api/v2/feedback'])
  } finally { await fixture.close() }
})
