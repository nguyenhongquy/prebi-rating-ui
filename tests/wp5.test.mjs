import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { createServer } from 'vite'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildWp7Sessions } from './wp7/fixtures.mjs'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const { createStudentLetterPresentation } = require(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE)
const { defaultFeedbackLetterConfiguration, FIXED_FEEDBACK_DISCLOSURE } = require(join(dirname(process.env.PREBI_STUDENT_LETTER_PRESENTATION_MODULE), 'feedbackLetterConfiguration.js'))
const { createCanvas } = require('@napi-rs/canvas')
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

async function assertSegmentContext(doc, markers) {
  const firstHeaders = new Map()
  const allWords = new Map(markers.map(({ id }) => [id, []]))
  const summaries = []
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber)
    const items = (await page.getTextContent()).items.filter(item => typeof item.str === 'string')
    const headers = items.filter(item => /^S\d+ ·/.test(item.str))
    const body = markers.map(({ id, pattern }) => ({
      id,
      items: items.filter(item => pattern.test(item.str)),
    })).filter(entry => entry.items.length)
    const expected = body.map(entry => entry.id)
    const actual = headers.map(item => item.str.match(/^(S\d+) ·/)[1])
    assert.deepEqual(actual, expected, `page ${pageNumber}: each visible segment must have exactly one matching context header`)
    for (const [index, entry] of body.entries()) {
      const header = headers[index]
      assert.ok(header.transform[5] > entry.items[0].transform[5], `${entry.id} header must precede its body on page ${pageNumber}`)
      if (!firstHeaders.has(entry.id)) firstHeaders.set(entry.id, { pageNumber, header })
      allWords.get(entry.id).push(...entry.items.flatMap(item => item.str.match(markers.find(marker => marker.id === entry.id).words) ?? []))
    }
    assert.ok(items.some(item => item.str.includes(`Seite ${pageNumber} / ${doc.numPages}`)), `page ${pageNumber} numbering`)
    for (const item of items) {
      assert.ok(item.transform[4] >= 0 && item.transform[4] + item.width <= 595.3
        && item.transform[5] >= 0 && item.transform[5] <= 841.9, `page ${pageNumber} text bounds: ${item.str}`)
    }
    summaries.push({ page: pageNumber, headers: actual })
  }
  for (const { id, expectedWords } of markers) {
    const first = firstHeaders.get(id)
    assert.ok(first, `missing segment ${id}`)
    const dest = await doc.getDestination(id)
    assert.ok(dest, `missing destination ${id}`)
    assert.equal((await doc.getPageIndex(dest[0])) + 1, first.pageNumber, `${id} destination page`)
    assert.ok(dest[3] >= first.header.transform[5] && dest[3] - first.header.transform[5] < 30, `${id} destination detached`)
    if (expectedWords) assert.deepEqual(allWords.get(id), expectedWords, `${id} content completeness and ordering`)
  }
  return summaries
}

test('WP5 snapshot uses the selected approved revision, not the comparison preference', () => {
  for (const revised of [false, true]) {
    let session = domain.initializeFeedbackReview(confirmPair(createConfirmedSession()), now, () => 0)
    session = domain.updatePairedFeedbackEvaluationDraft(session, {
      release_readiness: { A: 'ready', B: 'reject' }, preference: 'A',
    }, now)
    session = domain.resolvePairedFeedbackEvaluation(session, now)
    session = domain.selectFeedbackCandidate(session, 'B', now)
    let artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
    session = domain.recordEvaluation(session, {
      questionnaire_id: 'feedback_baseline', questionnaire_version: '1.0.0', status: 'skipped', artifact, timestamp: now,
    }, now, 'skipped')
    if (revised) {
      const draft = domain.currentSelectedFeedbackDraft(session)
      draft.feedback.strengths[0].message = 'Freigegebene geänderte Fassung.'
      session = domain.updateSelectedFeedbackDraft(session, draft, now)
      session = domain.checkpointSelectedFeedback(session, 'field_blur', now)
    }
    session = domain.recordSelectedFeedbackOutcome(session, 'assessment', 'agree', undefined, now)
    session = domain.recordSelectedFeedbackOutcome(session, 'feedback', 'agree', undefined, now)
    artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
    session = domain.recordEvaluation(session, {
      questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status: 'skipped', artifact, timestamp: now,
    }, now, 'skipped')
    session = domain.commitSelectedFeedbackDecision(session, artifact, { status: 'approved' }, now)
    assert.equal(session.feedback.review.paired_evaluation.preference, 'A')
    assert.equal(session.feedback.review.selection.label, 'B')
    assert.equal(artifact.revision, revised ? 1 : 0)
    const snapshot = createStudentLetterPresentation(session, defaultFeedbackLetterConfiguration())
    assert.deepEqual(snapshot.content, require(process.env.PREBI_FEEDBACK_FINALIZATION_MODULE).resolveApprovedStudentContent(session))
    if (revised) assert.ok(JSON.stringify(snapshot.content).includes('Freigegebene geänderte Fassung.'))
  }
})

test('WP5 approved snapshot and actual browser PDF suites', async () => {
  const sessions = buildWp7Sessions()
  const approved = sessions[6]
  const before = JSON.stringify(approved)
  const config = defaultFeedbackLetterConfiguration()
  const snapshot = createStudentLetterPresentation(approved, config)
  assert.equal(snapshot.content.scope, 'annotated_reflection_and_feedback')
  assert.equal(snapshot.reflectionLabel, 'R007')
  assert.equal(approved.feedback.review.selected_review.decision.artifact.revision, 0)
  assert.equal(JSON.stringify(approved), before)
  assert.ok(!JSON.stringify(snapshot).includes(approved.session_id))
  assert.ok(!JSON.stringify(snapshot).includes(approved.lecturer_id))
  assert.throws(() => createStudentLetterPresentation(sessions[7], config))
  assert.throws(() => createStudentLetterPresentation(sessions[0], config))
  const stale = structuredClone(approved)
  stale.feedback.review.selected_review.decision.artifact.revision++
  assert.throws(() => createStudentLetterPresentation(stale, config))
  const historical = createStudentLetterPresentation(sessions[8], config)
  assert.equal(historical.content.scope, 'feedback_only')
  assert.ok(!('segments' in historical.content))
  assert.throws(() => createStudentLetterPresentation({ ...approved, reflection_label: 'not-valid' }, config))
  assert.throws(() => createStudentLetterPresentation({ ...approved, reflection_label: 'R007\n' }, config))
  assert.throws(() => createStudentLetterPresentation(approved, { ...config, title: '' }))
  config.title = 'Verändert'
  assert.notEqual(snapshot.configuration.title, config.title)
  const longFraming = structuredClone(historical)
  longFraming.configuration.introduction = Array.from({ length: 100 }, (_, i) => `Einleitung${i}`).join('\n')
  longFraming.configuration.closing = Array.from({ length: 60 }, (_, i) => `Abschluss${i}`).join(' ')
  longFraming.configuration.signature = Array.from({ length: 20 }, (_, i) => `Unterschrift${i}`).join(' ')
  const mixedLines = structuredClone(historical)
  mixedLines.configuration.introduction = '  BeginnCR \t\r \tErsteCR\r\nZweiteCRLF\nDritteLF\r\r\nDoppelEnde\r\n\nGemischtEnde  '

  const fixture = structuredClone(snapshot)
  fixture.reflectionLabel = 'R123'
  fixture.configuration = {
    title: 'Synthetischer Titel', salutation: 'Liebe Studierende,', introduction: 'Einleitung',
    reflection_heading: 'Reflexion', section_headings: { strengths: 'Stärken', weaknesses: 'Hinweise', suggestions: 'Nächste Schritte' },
    closing: 'Mit freundlichen Grüßen', signature: 'Das Team',
  }
  const long = Array.from({ length: 720 }, (_, index) => `Testwort${index}`).join(' ')
  fixture.content = {
    scope: 'annotated_reflection_and_feedback',
    segments: [
      { display_id: 'S1', text: '  Grüße,\t Straße: „Prüfung“ – 12,50 €; äöü a\u0308o\u0308u\u0308 ß.\n\nZweite\u2003Zeile.  ', scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertain: false, process_labels: [] },
      { display_id: 'S2', text: 'Zweiter Abschnitt. Unterrichtsreflexionsentwicklung.\rErsteCR\r\nZweiteCRLF\nDritteLF', scope: 'out_of_scope', scope_confidence: 'uncertain', boundary_uncertain: true, process_labels: [{ label: 'UA', confidence: 'uncertain' }] },
      { display_id: 'S3', text: long, scope: 'uncertain', scope_confidence: 'confirmed', boundary_uncertain: false, process_labels: [{ label: 'SW', confidence: 'confirmed' }, { label: 'HA', confidence: 'uncertain' }] },
      { display_id: 'S4', text: 'Letzter Abschnitt.', scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertain: false, process_labels: [{ label: 'SW', confidence: 'confirmed' }, { label: 'UA', confidence: 'confirmed' }, { label: 'HA', confidence: 'confirmed' }] },
    ],
    sections: [
      { category: 'strengths', items: [{ message: 'Ein Beleg, <nicht interpretiert>. https://example.invalid', references: ['S2', 'S1', 'S3', 'S4'] }, { message: '', references: [] }, { message: 'Ein Beleg, <nicht interpretiert>.', references: [] }] },
      { category: 'weaknesses', items: [{ message: 'Weitere Hinweise.', references: [] }] },
      { category: 'suggestions', items: [{ message: 'Ein nächster Schritt.', references: [] }] },
    ],
  }
  fixture.researchOnly = 'SENTINEL_RESEARCH_ONLY'
  const fixtureBefore = JSON.stringify(fixture)
  const stress = structuredClone(fixture)
  const stressCounts = [330, 340, 350, 360]
  for (const [index, segment] of stress.content.segments.entries()) {
    segment.text = Array.from({ length: stressCounts[index] }, (_, word) => `Abschnitt${index + 1}wort${word}`).join(' ')
  }
  stress.content.sections = [{ category: 'strengths', items: [{ message: Array.from({ length: 950 }, (_, i) => `Rueckmeldung${i}`).join(' '), references: ['S1', 'S2', 'S3', 'S4'] }] }]
  const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const browser = await chromium.launch({ headless: true })
  const external = []
  try {
    const failing = await browser.newContext({ serviceWorkers: 'block' })
    await failing.route('**/fonts/Figtree/Figtree-Regular.ttf', route => route.abort())
    const failPage = await failing.newPage()
    await failPage.goto(`${origin}/tests/wp6_ui/README.md`)
    const failure = await failPage.evaluate(async fixture => {
      try {
        const { renderStudentFeedbackPdf } = await import('/src/studentLetterPdfRenderer.ts')
        await renderStudentFeedbackPdf(fixture)
        return false
      } catch { return true }
    }, historical)
    assert.equal(failure, true, 'failed font loading must reject')
    await failing.unroute('**/fonts/Figtree/Figtree-Regular.ttf')
    assert.equal(await failPage.evaluate(async fixture => {
      const { renderStudentFeedbackPdf } = await import('/src/studentLetterPdfRenderer.ts')
      return (await renderStudentFeedbackPdf(fixture)).size > 0
    }, historical), true, 'font loading must be retryable after failure')
    await failing.close()

    const context = await browser.newContext({ serviceWorkers: 'block' })
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin !== origin) {
        external.push(route.request().url())
        return route.abort()
      }
      return route.continue()
    })
    const page = await context.newPage()
    await page.goto(`${origin}/tests/wp6_ui/README.md`)
    const generated = await page.evaluate(async ({ fixture, historical, snapshot, longFraming, stress, mixedLines }) => {
      const { renderStudentFeedbackPdf } = await import('/src/studentLetterPdfRenderer.ts')
      const { letterText } = await import('/src/studentLetterText.ts')
      const mixedDisplay = letterText(mixedLines.configuration.introduction)
      const inputsBefore = JSON.stringify({ fixture, historical, snapshot, longFraming, stress, mixedLines })
      const storageBefore = JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, databases: await indexedDB.databases() })
      const ticks = []
      const timer = setInterval(() => ticks.push(performance.now()), 20)
      const start = performance.now()
      const a = await renderStudentFeedbackPdf(fixture)
      const elapsedLong = performance.now() - start
      const bStart = performance.now()
      const b = await renderStudentFeedbackPdf(historical)
      const elapsedShort = performance.now() - bStart
      const approved = await renderStudentFeedbackPdf(snapshot)
      const framing = await renderStudentFeedbackPdf(longFraming)
      const mixedLinesPdf = await renderStudentFeedbackPdf(mixedLines)
      const stressPdf = await renderStudentFeedbackPdf(stress)
      const boundaryFixtures = []
      for (let count = 180; count <= 400; count += 10) {
        const boundary = structuredClone(fixture)
        boundary.content.segments = boundary.content.segments.slice(0, 2)
        boundary.content.segments[0].text = 'Abschnitt '.repeat(count).trim()
        boundary.content.sections = [{ category: 'strengths', items: [{ message: 'Verweise', references: ['S1', 'S2'] }] }]
        const blob = await renderStudentFeedbackPdf(boundary)
        boundaryFixtures.push({ count, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())) })
      }
      clearInterval(timer)
      const rejected = []
      for (const text of ['👩‍🏫', '\u{10ffff}', 'q\u0308']) {
        const unsupported = structuredClone(fixture)
        unsupported.content.segments[0].text = `Nicht unterstützt: ${text}`
        try { await renderStudentFeedbackPdf(unsupported); rejected.push(false) } catch { rejected.push(true) }
      }
      const storageAfter = JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, databases: await indexedDB.databases() })
      return { expanded: Array.from(new Uint8Array(await a.arrayBuffer())), historical: Array.from(new Uint8Array(await b.arrayBuffer())), approved: Array.from(new Uint8Array(await approved.arrayBuffer())), framing: Array.from(new Uint8Array(await framing.arrayBuffer())), stress: Array.from(new Uint8Array(await stressPdf.arrayBuffer())), mixedLines: Array.from(new Uint8Array(await mixedLinesPdf.arrayBuffer())), mixedDisplay, boundaryFixtures, type: a.type, elapsedLong, elapsedShort, ticks: ticks.length, inputsUnchanged: inputsBefore === JSON.stringify({ fixture, historical, snapshot, longFraming, stress, mixedLines }), storageUnchanged: storageBefore === storageAfter, rejected }
    }, { fixture, historical, snapshot, longFraming, stress, mixedLines })
    assert.equal(generated.type, 'application/pdf')
    assert.deepEqual(generated.rejected, [true, true, true])
    assert.equal(generated.storageUnchanged, true)
    assert.equal(generated.inputsUnchanged, true)
    assert.equal(generated.mixedDisplay, 'BeginnCR\nErsteCR\nZweiteCRLF\nDritteLF\n\nDoppelEnde\n\nGemischtEnde')
    assert.equal(JSON.stringify(fixture), fixtureBefore)
    assert.equal(JSON.stringify(approved), before)
    assert.deepEqual(external, [])
    let boundaryCase
    for (const candidate of generated.boundaryFixtures) {
      const bytes = new Uint8Array(candidate.bytes)
      const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise
      const first = await doc.getDestination('S1')
      const target = await doc.getDestination('S2')
      const pageIndex = await doc.getPageIndex(target[0])
      if (await doc.getPageIndex(first[0]) === 0 && pageIndex === 1 && target[3] > 780) {
        const page = await doc.getPage(pageIndex + 1)
        const header = (await page.getTextContent()).items.find(item => item.str.startsWith('S2 ·'))
        assert.ok(header && target[3] >= header.transform[5] && target[3] - header.transform[5] < 30)
        const references = (await page.getAnnotations()).filter(item => item.subtype === 'Link').map(item => item.dest)
        assert.deepEqual(references, ['S1', 'S2'])
        const summary = await assertSegmentContext(doc, [
          { id: 'S1', pattern: /^Abschnitt(?: |$)/, words: /Abschnitt/g, expectedWords: Array(candidate.count).fill('Abschnitt') },
          { id: 'S2', pattern: /Zweiter Abschnitt|Unterrichtsreflexionsentwicklung|ErsteCR|ZweiteCRLF|DritteLF/, words: /(?!) /g },
        ])
        console.log(`WP5 boundary contexts: ${JSON.stringify(summary)}`)
        if (process.env.WP5_EVIDENCE_DIR) {
          await writeFile(join(process.env.WP5_EVIDENCE_DIR, 'boundary.pdf'), bytes)
          for (let n = 1; n <= doc.numPages; n++) {
            const pdfPage = await doc.getPage(n)
            const viewport = pdfPage.getViewport({ scale: 1.5 })
            const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
            await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
            await writeFile(join(process.env.WP5_EVIDENCE_DIR, `boundary-${n}.png`), canvas.toBuffer('image/png'))
          }
        }
        boundaryCase = { count: candidate.count, page: pageIndex + 1, x: target[2], y: target[3] }
        break
      }
    }
    assert.ok(boundaryCase, 'a page-boundary target must attach to its first visible segment header')
    console.log(`WP5 boundary: ${JSON.stringify(boundaryCase)}`)
    let crLineBreakPreserved = false
    for (const kind of ['expanded', 'historical', 'approved', 'framing', 'stress', 'mixedLines']) {
      const bytes = new Uint8Array(generated[kind])
      const byteLength = bytes.length
      if (process.env.WP5_EVIDENCE_DIR) await writeFile(join(process.env.WP5_EVIDENCE_DIR, `${kind}.pdf`), bytes)
      const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: false }).promise
      const pages = []
      const links = []
      for (let n = 1; n <= doc.numPages; n++) {
        const pdfPage = await doc.getPage(n)
        assert.ok(Math.abs(pdfPage.view[2] - 595.28) < 1 && Math.abs(pdfPage.view[3] - 841.89) < 1)
        pages.push((await pdfPage.getTextContent()).items.map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width })))
        for (const item of pages[n - 1]) {
          assert.ok(item.x >= 0 && item.x + item.width <= 595.3 && item.y >= 0 && item.y <= 841.9, `clipped text on page ${n}: ${item.text}`)
        }
        assert.ok(pages[n - 1].some(item => item.text.includes(`Seite ${n} / ${doc.numPages}`)), `page ${n} numbering`)
        links.push(...(await pdfPage.getAnnotations()).filter(item => item.subtype === 'Link').map(item => item.dest))
        if (process.env.WP5_EVIDENCE_DIR) {
          const viewport = pdfPage.getViewport({ scale: 1.5 })
          const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
          await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
          await writeFile(join(process.env.WP5_EVIDENCE_DIR, `${kind}-${n}.png`), canvas.toBuffer('image/png'))
          if (kind === 'expanded' && n === 1) {
            const ctx = canvas.getContext('2d')
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
            for (let i = 0; i < image.data.length; i += 4) {
              const gray = Math.round(0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2])
              image.data[i] = gray
              image.data[i + 1] = gray
              image.data[i + 2] = gray
            }
            ctx.putImageData(image, 0, 0)
            await writeFile(join(process.env.WP5_EVIDENCE_DIR, 'expanded-grayscale.png'), canvas.toBuffer('image/png'))
          }
        }
      }
      const text = pages.flat().map(item => item.text).join(' ')
      assert.ok(text.includes(FIXED_FEEDBACK_DISCLOSURE))
      assert.ok(!text.includes('SENTINEL_RESEARCH_ONLY') && !text.includes(approved.session_id) && !text.includes(approved.lecturer_id))
      const metadata = JSON.stringify(await doc.getMetadata())
      assert.ok(!metadata.includes('SENTINEL_RESEARCH_ONLY') && !metadata.includes(approved.session_id))
      if (kind === 'historical') {
        assert.ok(!text.includes('Situationswahrnehmung'))
        assert.deepEqual(links, [])
      } else if (kind === 'expanded') {
        const contexts = await assertSegmentContext(doc, [
          { id: 'S1', pattern: /Grüße,|Zweite Zeile/, words: /(?!) /g },
          { id: 'S2', pattern: /Zweiter Abschnitt|Unterrichtsreflexionsentwicklung|ErsteCR|ZweiteCRLF|DritteLF/, words: /(?!) /g },
          { id: 'S3', pattern: /Testwort\d+/, words: /Testwort\d+/g, expectedWords: Array.from({ length: 720 }, (_, i) => `Testwort${i}`) },
          { id: 'S4', pattern: /Letzter Abschnitt/, words: /(?!) /g },
        ])
        console.log(`WP5 expanded contexts: ${JSON.stringify(contexts)}`)
        for (const expected of ['Synthetischer Titel', 'Liebe Studierende', 'Einleitung', 'Reflexion', 'Stärken', 'Hinweise', 'Nächste Schritte', 'Mit freundlichen Grüßen', 'Das Team', 'Keine Prozesskategorie zugeordnet', 'Außerhalb des Fokus', 'Fokus-Zuordnung ungewiss', 'Segmentgrenze ungewiss', 'Fokus ungewiss', 'ungewiss', '„Prüfung“', '12,50 €', '<nicht interpretiert>']) assert.ok(text.includes(expected), expected)
        assert.deepEqual(text.match(/Testwort\d+/g), Array.from({ length: 720 }, (_, i) => `Testwort${i}`))
        assert.ok(text.normalize('NFC').includes('äöü äöü ß'))
        assert.ok(text.includes('Zweite Zeile.'))
        assert.ok(text.includes('Unterrichtsreflexionsentwicklung'))
        const lineItems = pages.flat()
        const positions = ['Unterrichtsreflexionsentwicklung', 'ErsteCR', 'ZweiteCRLF', 'DritteLF'].map(value => lineItems.find(item => item.text.includes(value)))
        crLineBreakPreserved = positions.every(Boolean) && positions[0].y > positions[1].y && positions[1].y > positions[2].y && positions[2].y > positions[3].y
        assert.equal((text.match(/Ein Beleg, <nicht interpretiert>/g) ?? []).length, 2)
        assert.deepEqual(links, ['S2', 'S1', 'S3', 'S4'])
        assert.deepEqual([...((await doc.getDestinations()).keys())].sort(), ['S1', 'S2', 'S3', 'S4'])
        assert.ok(text.includes('https://example.invalid'))
        for (const id of ['S1', 'S2', 'S3', 'S4']) {
          const dest = await doc.getDestination(id)
          assert.ok(dest, id)
          const pageIndex = await doc.getPageIndex(dest[0])
          const first = pages[pageIndex].find(item => item.text.startsWith(`${id} ·`))
          assert.ok(first && dest[3] >= first.y && dest[3] - first.y < 30, `detached ${id}`)
        }
        const s3 = await doc.getDestination('S3')
        const s4 = await doc.getDestination('S4')
        const firstPage = await doc.getPageIndex(s3[0])
        const lastPage = await doc.getPageIndex(s4[0])
        for (let index = firstPage + 1; index <= lastPage; index++) {
          assert.ok(pages[index].some(item => item.text.startsWith('S3 · Fokus ungewiss')), `continuation context page ${index + 1}`)
        }
        assert.ok(doc.numPages > 1)
      } else if (kind === 'approved') {
        assert.ok(text.includes('R007'))
        for (const segment of snapshot.content.segments) assert.ok(text.includes(segment.text))
      } else if (kind === 'framing') {
        for (const [prefix, count] of [['Einleitung', 100], ['Abschluss', 60], ['Unterschrift', 20]]) {
          assert.deepEqual(text.match(new RegExp(`${prefix}\\d+`, 'g')), Array.from({ length: count }, (_, i) => `${prefix}${i}`))
        }
        assert.ok(doc.numPages > 1)
      } else if (kind === 'stress') {
        const contexts = await assertSegmentContext(doc, stress.content.segments.map((segment, index) => ({
          id: segment.display_id,
          pattern: new RegExp(`Abschnitt${index + 1}wort\\d+`),
          words: new RegExp(`Abschnitt${index + 1}wort\\d+`, 'g'),
          expectedWords: Array.from({ length: stressCounts[index] }, (_, i) => `Abschnitt${index + 1}wort${i}`),
        })))
        assert.deepEqual(text.match(/Rueckmeldung\d+/g), Array.from({ length: 950 }, (_, i) => `Rueckmeldung${i}`))
        assert.ok(contexts.some(context => context.headers.length === 0), 'feedback-only pages must have no segment headers')
        assert.ok(contexts.some(context => context.headers.length > 1), 'fixture must include pages containing multiple segments')
        console.log(`WP5 stress contexts: ${JSON.stringify(contexts)}`)
      } else {
        const lineItems = pages.flat()
        const positions = ['BeginnCR', 'ErsteCR', 'ZweiteCRLF', 'DritteLF', 'DoppelEnde', 'GemischtEnde']
          .map(value => lineItems.find(item => item.text.includes(value)))
        assert.ok(positions.every(Boolean))
        const lineHeight = positions[0].y - positions[1].y
        assert.ok(lineHeight > 0)
        for (let index = 1; index < positions.length; index++) {
          const breaks = index < 4 ? 1 : 2
          assert.ok(Math.abs((positions[index - 1].y - positions[index].y) - breaks * lineHeight) < 0.2, `mixed line breaks before ${positions[index].text}`)
        }
      }
      console.log(`WP5 ${kind}: ${doc.numPages} pages, ${byteLength} bytes`)
    }
    assert.ok(crLineBreakPreserved, 'CR, CRLF and LF must remain visible line breaks')
    console.log(`WP5 browser ${browser.version()}; short ${generated.elapsedShort.toFixed(1)} ms; long ${generated.elapsedLong.toFixed(1)} ms; observed timer ticks ${generated.ticks}; external requests ${external.length}`)
    await context.close()
  } finally {
    await browser.close()
    await server.close()
  }
})
