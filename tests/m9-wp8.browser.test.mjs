import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createConfirmedSession, confirmPair, now } from './feedbackTestUtils.mjs'
import { buildWp7WorkspaceExport } from './wp7/fixtures.mjs'
import { readWorkspaceState, startWp7BrowserHarness } from './wp7/browserHelpers.mjs'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const JSZip = require('jszip')
const { createCanvas } = require('@napi-rs/canvas')
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const { deriveStudentPdfFilenames } = require(process.env.PREBI_STUDENT_PDF_BATCH_SNAPSHOT_MODULE)
const { createStudentLetterPresentation } = require(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE)
const { defaultFeedbackLetterConfiguration } = require(join(dirname(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE), 'feedbackLetterConfiguration.js'))
const evidenceDir = process.env.M9_WP8_EVIDENCE

async function save(name, value) {
  if (!evidenceDir) return
  await mkdir(evidenceDir, { recursive: true })
  await writeFile(join(evidenceDir, name), value)
}

function cloneApproval(source, index) {
  const replacements = new Map([[source.session_id, randomUUID()], [source.reflection_id, randomUUID()]])
  const replace = value => {
    if (Array.isArray(value)) return value.map(replace)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]))
    return replacements.get(value) ?? value
  }
  const result = replace(source)
  result.reflection_label = `R${String(index + 1).padStart(3, '0')}`
  result.bundle_position = index
  return domain.parseResearchSession(result)
}

function longApproval(base, index) {
  const text = Array.from({ length: 720 }, (_, word) => `Testwort${word}`).join(' ')
  let session = createConfirmedSession({
    text, sessionId: randomUUID(), reflectionId: randomUUID(),
    bundleId: base.bundle_id, lecturerId: base.lecturer_id,
  })
  session.reflection_label = `R${String(index + 1).padStart(3, '0')}`
  session.bundle_position = index
  session = domain.initializeFeedbackReview(confirmPair(session), now, () => 0)
  session = domain.skipPairedFeedbackEvaluation(session, now)
  session = domain.selectFeedbackCandidate(session, 'A', now)
  let artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  session = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_baseline', questionnaire_version: '1.0.0', status: 'skipped', artifact, timestamp: now,
  }, now, 'skipped')
  session = domain.recordSelectedFeedbackOutcome(session, 'assessment', 'agree', undefined, now)
  session = domain.recordSelectedFeedbackOutcome(session, 'feedback', 'agree', undefined, now)
  artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  session = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status: 'skipped', artifact, timestamp: now,
  }, now, 'skipped')
  return domain.commitSelectedFeedbackDecision(session, artifact, { status: 'approved' }, now)
}

async function downloadBytes(download) {
  const chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}

function sessionRecords(state) {
  return Object.fromEntries(Object.entries(state).filter(([key]) => key.startsWith('g1.1::session::')))
}

async function inspectArchive(bytes, sessions) {
  const zip = await JSZip.loadAsync(bytes)
  const names = deriveStudentPdfFilenames(sessions.map(session => ({
    sessionId: session.session_id, reflectionId: session.reflection_id, reflectionLabel: session.reflection_label,
  })))
  const expected = sessions.filter(session => session.stage === 'approved')
  assert.deepEqual(Object.keys(zip.files).sort(), expected.map(session => names.get(session.reflection_id)).sort())
  const pageCounts = []
  for (const session of expected) {
    const data = await zip.file(names.get(session.reflection_id)).async('uint8array')
    assert.equal(Buffer.from(data.subarray(0, 5)).toString(), '%PDF-')
    const task = pdfjs.getDocument({ data: data.slice(), useSystemFonts: true })
    const pdf = await task.promise
    pageCounts.push(pdf.numPages)
    let text = ''
    for (let number = 1; number <= pdf.numPages; number++) {
      const items = (await (await pdf.getPage(number)).getTextContent()).items
      assert.ok(items.some(item => item.str.includes(`Seite ${number} / ${pdf.numPages}`)))
      text += items.map(item => item.str).join(' ') + '\n'
    }
    assert.ok(text.includes(session.reflection_label))
    const presentation = createStudentLetterPresentation(session, defaultFeedbackLetterConfiguration())
    if (session.prepared_text.startsWith('Testwort0 ')) {
      assert.ok(pdf.numPages > 1, 'representative expanded approval must span pages')
      assert.deepEqual(text.match(/Testwort\d+/g), Array.from({ length: 720 }, (_, index) => `Testwort${index}`))
    } else if (presentation.content.scope === 'feedback_only') {
      assert.ok(!text.includes(session.prepared_text), 'historical scope must not disclose reflection')
    }
    assert.ok(!text.includes(session.session_id))
    assert.ok(!text.includes(session.lecturer_id))
    await task.destroy()
  }
  return pageCounts
}

async function runSeries(harness, value, kind, repetitions) {
  const fixture = await harness.openWorkspace(value)
  const { page } = fixture
  const requests = []
  const outcomes = []
  page.on('request', request => requests.push(request.url()))
  await fixture.context.tracing.start({ screenshots: true, snapshots: true })
  let completed = false
  try {
    await page.locator('.g11-research-consent input').check()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    const before = sessionRecords(await readWorkspaceState(page))
    for (let index = 1; index <= repetitions; index++) {
      await page.evaluate(() => {
        window.__wp8Samples = []
        window.__wp8Transitions = []
        const status = document.querySelector('.g11-export [aria-live="polite"]')
        window.__wp8Observer = new MutationObserver(() => window.__wp8Transitions.push(status.textContent))
        window.__wp8Observer.observe(status, { subtree: true, childList: true, characterData: true })
        window.__wp8Timer = setInterval(() => window.__wp8Samples.push({
          time: performance.now(), heap: performance.memory?.usedJSHeapSize ?? null,
        }), 20)
      })
      const start = Date.now()
      await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
      await page.waitForFunction(() => {
        const status = document.querySelector('.g11-export [aria-live="polite"]')?.textContent ?? ''
        return /Exportstatus: (Vollständig|Teilweise erfolgreich|Fehlgeschlagen|ZIP-Erstellung fehlgeschlagen|Arbeitsbereich geändert)/.test(status)
      }, null, { timeout: 60000 })
      const elapsedMs = Date.now() - start
      const status = await page.locator('.g11-export [aria-live="polite"]').innerText()
      const measurements = await page.evaluate(() => {
        clearInterval(window.__wp8Timer)
        window.__wp8Observer.disconnect()
        return {
          transitions: window.__wp8Transitions, samples: window.__wp8Samples,
          heapLimit: performance.memory?.jsHeapSizeLimit ?? null,
        }
      })
      outcomes.push({ iteration: index, elapsedMs, status, measurements })
      await save(`${kind}-metrics.json`, JSON.stringify(outcomes, null, 2))
      assert.ok(measurements.transitions.some(value => /PDF-Export wird vorbereitet oder ausgeführt/.test(value)),
        `${kind} iteration ${index}: no new export transition observed`)
      assert.match(status, /Exportstatus: Vollständig/, `${kind} iteration ${index}: ${status}`)
      const downloadButton = page.getByRole('button', { name: 'ZIP herunterladen' })
      assert.equal(await downloadButton.count(), 1, `${kind} iteration ${index}: complete without downloadable archive`)
      const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()])
      assert.equal(download.suggestedFilename(), 'PReBi_Rueckmeldungen.zip')
      const bytes = await downloadBytes(download)
      const pageCounts = await inspectArchive(bytes, value.sessions)
      outcomes.at(-1).zipBytes = bytes.length
      outcomes.at(-1).pageCounts = pageCounts
      await save(`${kind}-${index}.zip`, bytes)
      await save(`${kind}-metrics.json`, JSON.stringify(outcomes, null, 2))
      assert.deepEqual(sessionRecords(await readWorkspaceState(page)), before, 'export changed research sessions')
      console.log(JSON.stringify({ kind, iteration: index, elapsedMs, zipBytes: bytes.length, pageCounts }))
    }
    assert.deepEqual(requests.filter(url => {
      const parsed = new URL(url)
      return parsed.origin !== harness.origin || parsed.pathname.startsWith('/api/')
    }), [], 'unexpected external or API request')
    await save(`${kind}-workspace.json`, JSON.stringify(value, null, 2))
    await save(`${kind}-complete.png`, await page.screenshot({ fullPage: true }))
    completed = true
  } finally {
    if (!completed) {
      await save(`${kind}-failure.png`, await page.screenshot({ fullPage: true }))
      await save(`${kind}-failure.txt`, await page.locator('body').innerText())
      await save(`${kind}-requests.json`, JSON.stringify(requests, null, 2))
    }
    if (evidenceDir && !completed) await fixture.context.tracing.stop({ path: join(evidenceDir, `${kind}-failure-trace.zip`) })
    else await fixture.context.tracing.stop()
    await fixture.close()
  }
}

test('WP8 mandatory integrated archive reliability checkpoint', { timeout: 360_000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  const harness = await startWp7BrowserHarness(browser)
  const short = buildWp7WorkspaceExport()
  const base = short.sessions[6]
  const mixed = {
    ...short,
    sessions: Array.from({ length: 10 }, (_, index) => index < 2
      ? longApproval(base, index)
      : cloneApproval(index === 2 ? short.sessions[8] : base, index)),
  }
  domain.parseWorkspaceExport(mixed)
  console.log(`WP8 browser: ${browser.version()}`)
  try {
    await runSeries(harness, short, 'short', 10)
    await runSeries(harness, mixed, 'mixed', 3)
  } finally {
    await browser.close()
    await harness.close()
  }
})

function normalized(value) {
  return value.replace(/\s+/g, ' ').trim()
}

async function verifyPresentation(pdfBytes, presentation, preview, forbidden, name) {
  const task = pdfjs.getDocument({ data: new Uint8Array(pdfBytes), useSystemFonts: true })
  const pdf = await task.promise
  const allItems = []
  const links = []
  for (let index = 1; index <= pdf.numPages; index++) {
    const page = await pdf.getPage(index)
    allItems.push(...(await page.getTextContent()).items.map(item => ({ ...item, page: index })))
    links.push(...(await page.getAnnotations()).filter(item => item.subtype === 'Link').map(item => item.dest))
    if (index === 1 && evidenceDir) {
      const viewport = page.getViewport({ scale: 1.5 })
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
      await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
      await save(`${name}-page-1.png`, canvas.toBuffer('image/png'))
    }
  }
  const pdfText = normalized(allItems.map(item => item.str).join(' '))
  const htmlText = normalized(preview)
  const content = presentation.content
  const messages = content.scope === 'feedback_only'
    ? content.sections.flatMap(section => section.messages)
    : content.sections.flatMap(section => section.items.map(item => item.message))
  for (const value of [presentation.configuration.title, presentation.configuration.introduction, ...messages]) {
    assert.ok(htmlText.includes(normalized(value)), `HTML missing ${value}`)
    assert.ok(pdfText.includes(normalized(value)), `PDF missing ${value}`)
  }
  for (const value of forbidden) {
    assert.ok(!htmlText.includes(normalized(value)), `HTML contains excluded research content`)
    assert.ok(!pdfText.includes(normalized(value)), `PDF contains excluded research content`)
  }
  if (content.scope === 'annotated_reflection_and_feedback') {
    for (const segment of content.segments) {
      assert.ok(htmlText.includes(normalized(segment.text)))
      assert.ok(pdfText.includes(normalized(segment.text)))
      const header = allItems.find(item => item.str.startsWith(`${segment.display_id} ·`))
      const destination = await pdf.getDestination(segment.display_id)
      assert.ok(header && destination)
      assert.equal((await pdf.getPageIndex(destination[0])) + 1, header.page)
      assert.ok(destination[3] >= header.transform[5] && destination[3] - header.transform[5] < 30)
    }
    assert.deepEqual(links, content.sections.flatMap(section => section.items.flatMap(item => item.references)))
  } else {
    assert.deepEqual(links, [])
    assert.ok(!htmlText.includes(normalized('Ihre annotierte Reflexion')))
    assert.ok(!pdfText.includes(normalized('Ihre annotierte Reflexion')))
  }
  await task.destroy()
}

test('WP8 integrated research round trip and approved preview/PDF/ZIP correspondence', { timeout: 120_000 }, async () => {
  const browser = await chromium.launch({ headless: true })
  const harness = await startWp7BrowserHarness(browser)
  const fixture = await harness.openWorkspace(buildWp7WorkspaceExport())
  let restored
  let historicalFixture
  try {
    const { page } = fixture
    await page.locator('.g11-research-consent input').check()
    await page.getByRole('link', { name: 'Export', exact: true }).click()
    await page.locator('.g11-export-consent input').check()
    const editor = page.locator('.g11-export .g11-letter-editor')
    await editor.locator('summary').click()
    await editor.getByLabel('Titel').fill('Synthetischer WP8-Brief')
    await editor.getByRole('button', { name: 'Briefvorlage speichern' }).click()
    await page.getByText('Die Briefvorlage wurde lokal gespeichert.').waitFor()
    const before = sessionRecords(await readWorkspaceState(page))
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Arbeitsstand exportieren', exact: true }).click(),
    ])
    const jsonBytes = await downloadBytes(jsonDownload)
    const exported = domain.parseWorkspaceExport(JSON.parse(jsonBytes.toString()))
    assert.equal(exported.letter_configuration.title, 'Synthetischer WP8-Brief')
    assert.deepEqual(Object.fromEntries(exported.sessions.map(session => [`g1.1::session::${session.session_id}`, session])), before)
    await save('research-roundtrip.json', jsonBytes)

    const names = deriveStudentPdfFilenames(exported.sessions.map(session => ({
      sessionId: session.session_id, reflectionId: session.reflection_id, reflectionLabel: session.reflection_label,
    })))
    const individualNames = []
    for (const label of ['R007', 'R009']) {
      const session = exported.sessions.find(item => item.reflection_label === label)
      const presentation = createStudentLetterPresentation(before[`g1.1::session::${session.session_id}`], exported.letter_configuration)
      await page.getByRole('button', { name: `Vorschau ${label}` }).click()
      await page.getByRole('heading', { name: `Vorschau ${label}` }).waitFor()
      const preview = await page.getByRole('article', { name: 'Vorschau des Briefinhalts' }).innerText()
      await save(`${label}-preview.png`, await page.screenshot({ fullPage: true }))
      await page.getByRole('button', { name: `PDF erstellen ${label}` }).click()
      await page.getByRole('button', { name: 'PDF herunterladen' }).waitFor({ timeout: 30000 })
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PDF herunterladen' }).click()])
      assert.equal(download.suggestedFilename(), names.get(session.reflection_id))
      individualNames.push(download.suggestedFilename())
      const bytes = await downloadBytes(download)
      const selected = session.feedback.review.selection.condition
      const other = selected === 'G1' ? 'G1.1' : 'G1'
      const forbidden = [
        session.session_id, session.lecturer_id, session.feedback.review.selection.generation_run_id,
        session.feedback.conditions[other].original.output.feedback.strengths[0].message,
        session.feedback.conditions[selected].original.output.assessment.component_assessments[0].justification,
      ]
      await verifyPresentation(bytes, presentation, preview, forbidden, label)
      await save(`${label}-individual.pdf`, bytes)
    }

    await page.evaluate(() => {
      window.__wp8PdfBlobs = []
      const slice = Blob.prototype.slice
      Blob.prototype.slice = function (...args) {
        if (this.type === 'application/pdf' && !window.__wp8PdfBlobs.includes(this)) window.__wp8PdfBlobs.push(this)
        return slice.apply(this, args)
      }
    })

    await test('WP8 explicit PDF and ZIP failures preserve research data and allow the intended retries', { timeout: 120_000 }, async () => {
      const browser = await chromium.launch({ headless: true })
      const harness = await startWp7BrowserHarness(browser)
      let fixture
      try {
        const workspace = buildWp7WorkspaceExport()
        fixture = await harness.openWorkspace(workspace)
        let { page } = fixture
        await page.locator('.g11-research-consent input').check()
        await page.getByRole('link', { name: 'Export', exact: true }).click()
        await page.locator('.g11-export-consent input').check()
        let before = sessionRecords(await readWorkspaceState(page))
        await page.route('**/fonts/Figtree/Figtree-Regular.ttf', route => route.abort())
        await page.getByRole('button', { name: 'PDF erstellen R007' }).click()
        await page.getByText('Exportstatus: Fehlgeschlagen', { exact: true }).waitFor({ timeout: 30000 })
        assert.match(await page.locator('.g11-export').innerText(), /Das PDF konnte nicht erzeugt werden/)
        assert.equal(await page.getByRole('button', { name: 'PDF herunterladen' }).count(), 0)
        assert.deepEqual(sessionRecords(await readWorkspaceState(page)), before)
        await save('pdf-font-failure.png', await page.screenshot({ fullPage: true }))
        await fixture.close()
        fixture = undefined

        fixture = await harness.openWorkspace(workspace)
        ;({ page } = fixture)
        await page.locator('.g11-research-consent input').check()
        await page.getByRole('link', { name: 'Export', exact: true }).click()
        await page.locator('.g11-export-consent input').check()
        before = sessionRecords(await readWorkspaceState(page))
        await page.evaluate(() => {
          const slice = Blob.prototype.slice
          window.__wp8Seen = []
          window.__wp8Checks = new WeakMap()
          window.__wp8Fail = 'pdf'
          Blob.prototype.slice = function (...args) {
            if (this.type === 'application/pdf' && args[0] === 0 && args[1] === 5) {
              if (!window.__wp8Seen.includes(this)) window.__wp8Seen.push(this)
              const count = (window.__wp8Checks.get(this) ?? 0) + 1
              window.__wp8Checks.set(this, count)
              if (window.__wp8Fail === 'pdf' || (window.__wp8Fail === 'zip' && count === 2)) {
                window.__wp8Fail = null
                throw new Error('Synthetic WP8 failure')
              }
            }
            return slice.apply(this, args)
          }
        })
        await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
        await page.getByText('Exportstatus: Teilweise erfolgreich', { exact: true }).waitFor({ timeout: 30000 })
        await save('partial-failure.png', await page.screenshot({ fullPage: true }))
        const [partial] = await Promise.all([
          page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
        ])
        const partialBytes = await downloadBytes(partial)
        assert.equal(Object.keys((await JSZip.loadAsync(partialBytes)).files).length, 1)
        await save('partial.zip', partialBytes)
        const partialCount = await page.evaluate(() => window.__wp8Seen.length)
        await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).click()
        await page.getByText('Exportstatus: Vollständig', { exact: true }).waitFor({ timeout: 30000 })
        assert.equal(await page.evaluate(() => window.__wp8Seen.length), partialCount + 1)
        const [retried] = await Promise.all([
          page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
        ])
        const retriedBytes = await downloadBytes(retried)
        assert.equal(Object.keys((await JSZip.loadAsync(retriedBytes)).files).length, 2)
        await save('partial-retried.zip', retriedBytes)
        await save('partial-retried.png', await page.screenshot({ fullPage: true }))

        await page.evaluate(() => { window.__wp8Fail = 'zip' })
        await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
        await page.getByText('Exportstatus: ZIP-Erstellung fehlgeschlagen', { exact: true }).waitFor({ timeout: 30000 })
        assert.equal(await page.getByRole('button', { name: 'ZIP herunterladen' }).count(), 0)
        await save('zip-failure.png', await page.screenshot({ fullPage: true }))
        const countBeforeZipRetry = await page.evaluate(() => window.__wp8Seen.length)
        await page.getByRole('button', { name: 'Fehlgeschlagene Dateien / ZIP wiederholen' }).click()
        await page.getByText('Exportstatus: Vollständig', { exact: true }).waitFor({ timeout: 30000 })
        assert.equal(await page.evaluate(() => window.__wp8Seen.length), countBeforeZipRetry)
        const [zipRetried] = await Promise.all([
          page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click(),
        ])
        const zipBytes = await downloadBytes(zipRetried)
        await inspectArchive(zipBytes, workspace.sessions)
        await save('zip-only-retried.zip', zipBytes)
        await save('zip-retried.png', await page.screenshot({ fullPage: true }))
        assert.deepEqual(sessionRecords(await readWorkspaceState(page)), before)
      } finally {
        if (fixture) await fixture.close()
        await browser.close()
        await harness.close()
      }
    })
    await page.getByRole('button', { name: 'Alle Freigaben als ZIP erstellen' }).click()
    await page.getByRole('button', { name: 'ZIP herunterladen' }).waitFor({ timeout: 30000 })
    const [zipDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ZIP herunterladen' }).click()])
    const zipBytes = await downloadBytes(zipDownload)
    const zip = await JSZip.loadAsync(zipBytes)
    assert.deepEqual(Object.keys(zip.files).sort(), individualNames.sort())
    const originals = await page.evaluate(async () => Promise.all(window.__wp8PdfBlobs.map(async blob => Array.from(new Uint8Array(await blob.arrayBuffer())))))
    assert.equal(originals.length, 2)
    for (const [index, session] of exported.sessions.filter(item => item.stage === 'approved').entries()) {
      assert.deepEqual(await zip.file(names.get(session.reflection_id)).async('nodebuffer'), Buffer.from(originals[index]))
    }
    await save('correspondence.zip', zipBytes)
    assert.deepEqual(sessionRecords(await readWorkspaceState(page)), before)
    restored = await harness.openWorkspace(exported)
    assert.deepEqual(sessionRecords(await readWorkspaceState(restored.page)), before)
    await restored.page.getByRole('link', { name: 'Export', exact: true }).click()
    const restoredEditor = restored.page.locator('.g11-export .g11-letter-editor')
    await restoredEditor.locator('summary').click()
    assert.equal(await restoredEditor.getByLabel('Titel').inputValue(), 'Synthetischer WP8-Brief')
    await save('restored-workspace.png', await restored.page.screenshot({ fullPage: true }))

    const historicalSession = structuredClone(exported.sessions.find(item => item.reflection_label === 'R009'))
    historicalSession.schema_version = '1.3.0'
    delete historicalSession.feedback.review.selected_review.decision.student_content_scope
    const historical = {
      kind: exported.kind, schema_version: '1.3.0', exported_at: exported.exported_at,
      lecturer_id: exported.lecturer_id, application_version: exported.application_version, sessions: [historicalSession],
    }
    const migrated = domain.migrateWorkspaceExport(historical)
    historicalFixture = await harness.openWorkspace(historical)
    assert.deepEqual(sessionRecords(await readWorkspaceState(historicalFixture.page)), Object.fromEntries(
      migrated.sessions.map(session => [`g1.1::session::${session.session_id}`, session]),
    ))
    assert.equal(migrated.sessions[0].feedback.review.selected_review.decision.student_content_scope, 'feedback_only')
    await historicalFixture.page.getByRole('link', { name: 'Export', exact: true }).click()
    await save('historical-v13.json', JSON.stringify(historical, null, 2))
    await save('historical-restored.png', await historicalFixture.page.screenshot({ fullPage: true }))
  } finally {
    if (historicalFixture) await historicalFixture.close()
    if (restored) await restored.close()
    await fixture.close()
    await browser.close()
    await harness.close()
  }
})
