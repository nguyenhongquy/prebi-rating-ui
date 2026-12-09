import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildWp7Sessions } from './wp7/fixtures.mjs'
import { createExpandedWp5Fixture, createStressWp5Fixture, WP5_STRESS_COUNTS } from './wp5PdfFixtures.mjs'

const require = createRequire(import.meta.url)
const { chromium } = createRequire(new URL('../docs/user-guide/package.json', import.meta.url))('playwright')
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { defaultFeedbackLetterConfiguration } = require(join(
  dirname(process.env.PREBI_STUDENT_PDF_BATCH_SNAPSHOT_MODULE),
  'feedbackLetterConfiguration.js',
))
const {
  createStudentPdfExportSnapshot,
  deriveStudentPdfFilenames,
  isStudentPdfSnapshotContextCurrent,
} = require(process.env.PREBI_STUDENT_PDF_BATCH_SNAPSHOT_MODULE)
const { StudentPdfBatchExportController } = require(process.env.PREBI_STUDENT_PDF_BATCH_EXPORT_MODULE)
const { buildStudentPdfArchive } = require(process.env.PREBI_STUDENT_PDF_ZIP_MODULE)
const JSZip = require('jszip')
const { createCanvas } = require('@napi-rs/canvas')

const approved = buildWp7Sessions()[6]
const historicalApproved = buildWp7Sessions()[8]
const rejected = buildWp7Sessions()[7]
const configuration = defaultFeedbackLetterConfiguration()

function installLocks() {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { locks: { request: (_name, _options, callback) => Promise.resolve(callback({})) } },
  })
}

function createStorage() {
  const values = new Map()
  return {
    values,
    async readSession(key) { return structuredClone(values.get(key)) },
    async writeSession(key, value) { values.set(key, structuredClone(value)) },
    async writeSessionsAtomically(entries) {
      for (const entry of entries) values.set(entry.key, structuredClone(entry.value))
    },
    async listSessions(prefix) {
      return [...values].filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, value: structuredClone(value) }))
    },
    async replaceSessions(prefix, entries) {
      for (const key of [...values.keys()]) if (key.startsWith(prefix)) values.delete(key)
      for (const entry of entries) values.set(entry.key, structuredClone(entry.value))
    },
  }
}

async function createWorkspace(sessions = [approved, historicalApproved, rejected]) {
  installLocks()
  const storage = createStorage()
  const workspace = new G11Workspace(storage)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(approved.lecturer_id)
  await workspace.saveLetterConfiguration(configuration)
  for (const session of sessions) {
    storage.values.set(`g1.1::session::${session.session_id}`, structuredClone(session))
  }
  const context = {
    currentLecturerId: () => approved.lecturer_id,
    hasResearchConsent: () => true,
    hasPendingRecovery: () => false,
    flushPendingAutosave: async () => {},
  }
  return {
    workspace,
    storage,
    context,
    close: () => workspace.releaseEditing(),
  }
}

function fakeSnapshot(mode = 'selected-approved', count = 3) {
  return {
    mode,
    lecturerId: 'synthetic-lecturer',
    context: { ownership: 1, epoch: 0 },
    configuration,
    items: Array.from({ length: count }, (_, index) => {
      const sessionId = `00000000-0000-4000-8000-${String(index + 1001).padStart(12, '0')}`
      const reflectionId = `00000000-0000-4000-8000-${String(index + 2001).padStart(12, '0')}`
      const reflectionLabel = `R${String(index + 1).padStart(3, '0')}`
      return {
        identity: { sessionId, reflectionId, reflectionLabel },
        revision: 1,
        filename: `${reflectionLabel}_${reflectionId.replaceAll('-', '').slice(0, 8)}_Rueckmeldung.pdf`,
        presentation: { reflectionLabel, content: { scope: 'feedback_only', sections: [] }, configuration },
      }
    }),
  }
}

function pdfBlob(text = 'synthetic pdf') {
  return new Blob([`%PDF-1.7\n${text}`], { type: 'application/pdf' })
}

function duplicateApprovedSessions(count, reflectionIds = []) {
  return Array.from({ length: count }, (_, index) => {
    const session = structuredClone(approved)
    const sessionId = randomUUID()
    const reflectionId = reflectionIds[index] ?? randomUUID()
    const replacements = new Map([[session.session_id, sessionId], [session.reflection_id, reflectionId]])
    const replace = value => {
      if (Array.isArray(value)) return value.map(replace)
      if (value && typeof value === 'object') {
        for (const key of Object.keys(value)) value[key] = replace(value[key])
        return value
      }
      return replacements.get(value) ?? value
    }
    const copy = replace(session)
    copy.session_id = sessionId
    copy.reflection_id = reflectionId
    copy.reflection_label = `R${String(index + 1).padStart(3, '0')}`
    copy.bundle_position = index
    return domain.parseResearchSession(copy)
  })
}

test('WP6 E02: filenames use complete, order-independent M5 identities and collision-safe UUID prefixes', () => {
  const ids = [
    { sessionId: 's3', reflectionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', reflectionLabel: 'R007' },
    { sessionId: 's2', reflectionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaabbbb', reflectionLabel: 'R007' },
    { sessionId: 's1', reflectionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', reflectionLabel: 'R002' },
  ]
  const first = deriveStudentPdfFilenames(ids)
  const reversed = deriveStudentPdfFilenames([...ids].reverse())
  assert.deepEqual([...first].sort(), [...reversed].sort())
  assert.notEqual(first.get(ids[0].reflectionId), first.get(ids[1].reflectionId))
  assert.ok(first.get(ids[0].reflectionId).split('_')[1].length > 8)
  assert.throws(() => deriveStudentPdfFilenames([
    ids[0],
    { ...ids[0], sessionId: 'other', reflectionId: ids[0].reflectionId.toUpperCase(), reflectionLabel: 'R008' },
  ]), /doppelte/)
  assert.throws(() => deriveStudentPdfFilenames([ids[0], { ...ids[0], sessionId: 'other', reflectionLabel: 'R008' }]), /doppelte/)
  assert.throws(() => deriveStudentPdfFilenames([{ ...ids[0], reflectionId: 'not-a-uuid' }]), /M5/)
  assert.throws(() => deriveStudentPdfFilenames([{ ...ids[0], reflectionLabel: 'R7' }]), /M5/)
  assert.throws(() => deriveStudentPdfFilenames([{ ...ids[0], reflectionLabel: 'R007\n' }]), /M5/)
})

test('WP6 E01/E02: snapshot freezes exact durable approvals, persisted configuration, and full workspace identities', async () => {
  const fixture = await createWorkspace()
  try {
    const sourceBefore = JSON.stringify([approved, historicalApproved, rejected])
    const snapshot = await createStudentPdfExportSnapshot(
      fixture.workspace, fixture.context, 'selected-approved', [approved.session_id, historicalApproved.session_id],
    )
    assert.equal(snapshot.items.length, 2)
    assert.deepEqual(snapshot.items.map(item => item.revision), [approved.revision, historicalApproved.revision])
    assert.deepEqual(snapshot.items.map(item => item.presentation.content.scope), [
      'annotated_reflection_and_feedback', 'feedback_only',
    ])
    assert.equal(snapshot.configuration.title, configuration.title)
    assert.ok(Object.isFrozen(snapshot) && Object.isFrozen(snapshot.items[0].presentation.content))
    assert.equal(snapshot.items[0].presentation.content.segments[0].text, approved.prepared_text)
    assert.equal(JSON.stringify(snapshot.items[0].presentation).includes(approved.session_id), false)
    assert.equal(JSON.stringify(snapshot.items[0].presentation).includes(approved.lecturer_id), false)
    assert.ok(snapshot.items[0].filename.includes('R007_'))
    assert.ok(isStudentPdfSnapshotContextCurrent(fixture.workspace, fixture.context, snapshot))

    await fixture.workspace.saveLetterConfiguration({ ...configuration, title: 'Spätere Änderung' })
    assert.equal(snapshot.items[0].presentation.configuration.title, configuration.title)
    assert.ok(isStudentPdfSnapshotContextCurrent(fixture.workspace, fixture.context, snapshot))

    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'selected-approved', [rejected.session_id]),
      /nicht freigegeben/,
    )
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'selected-approved', [approved.session_id, approved.session_id]),
      /doppelte/,
    )
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'selected-approved', []),
      /mindestens eine/,
    )
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'selected-approved', ['unknown']),
      /unbekannte/,
    )
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'individual', []),
      /genau eine/,
    )
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'all-approved', [approved.session_id]),
      /keine explizite/,
    )
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'invalid-mode', []),
      /modus.*ungültig/i,
    )

    const all = await createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'all-approved')
    assert.deepEqual(all.items.map(item => item.identity.sessionId), [approved.session_id, historicalApproved.session_id])
    assert.equal(JSON.stringify([approved, historicalApproved, rejected]), sourceBefore)
  } finally { await fixture.close() }
})

test('WP6 E01/E06: snapshot rejects lost consent, pending recovery, generation, and non-durable state', async () => {
  const fixture = await createWorkspace()
  try {
    const noConsent = { ...fixture.context, hasResearchConsent: () => false }
    await assert.rejects(createStudentPdfExportSnapshot(
      fixture.workspace, noConsent, 'individual', [approved.session_id],
    ), /nicht aktuell freigegeben/)

    const recovery = { ...fixture.context, hasPendingRecovery: () => true }
    await assert.rejects(createStudentPdfExportSnapshot(
      fixture.workspace, recovery, 'individual', [approved.session_id],
    ), /nicht aktuell freigegeben/)

    const lease = fixture.workspace.beginGenerationLease()
    try {
      await assert.rejects(createStudentPdfExportSnapshot(
        fixture.workspace, fixture.context, 'individual', [approved.session_id],
      ), /nicht aktuell freigegeben/)
    } finally { fixture.workspace.finishGenerationLease(lease) }

    const unflushed = { ...fixture.context, flushPendingAutosave: async () => { throw new Error('synthetic private storage detail') } }
    await assert.rejects(createStudentPdfExportSnapshot(
      fixture.workspace, unflushed, 'individual', [approved.session_id],
    ), /Arbeitsbereichsänderungen konnten nicht bestätigt gespeichert/)

    const originalList = fixture.workspace.listSnapshot.bind(fixture.workspace)
    fixture.workspace.listSnapshot = async () => {
      const snapshot = await originalList()
      return { applied: snapshot.applied, persisted: snapshot.persisted.slice(1) }
    }
    await assert.rejects(createStudentPdfExportSnapshot(
      fixture.workspace, fixture.context, 'individual', [approved.session_id],
    ), /nicht vollständig dauerhaft gespeichert/)

    const noEligible = await createWorkspace([rejected])
    try {
      await assert.rejects(
        createStudentPdfExportSnapshot(noEligible.workspace, noEligible.context, 'all-approved'),
        /keine freigegebenen Reflexionen/,
      )
    } finally { await noEligible.close() }
  } finally { await fixture.close() }
})

test('WP6 E01/E02/E06: unselected identities affect names and workspace replacement invalidates snapshots', async () => {
  const collisionSessions = duplicateApprovedSessions(2, [
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaabbbb',
  ])
  for (const session of collisionSessions) {
    session.reflection_label = 'R007'
    domain.parseResearchSession(session)
  }
  const collisionFixture = await createWorkspace(collisionSessions)
  try {
    const selected = await createStudentPdfExportSnapshot(
      collisionFixture.workspace,
      collisionFixture.context,
      'individual',
      [collisionSessions[0].session_id],
    )
    assert.ok(selected.items[0].filename.split('_')[1].length > 8)
  } finally { await collisionFixture.close() }

  const replacementFixture = await createWorkspace([approved])
  try {
    const snapshot = await createStudentPdfExportSnapshot(
      replacementFixture.workspace, replacementFixture.context, 'individual', [approved.session_id],
    )
    const bundle = domain.createReflectionBundle([{ reflection_label: 'R099', prepared_text: 'Neue synthetische Reflexion.' }])
    await replacementFixture.workspace.importBundle(bundle, randomUUID())
    assert.equal(isStudentPdfSnapshotContextCurrent(
      replacementFixture.workspace, replacementFixture.context, snapshot,
    ), false)
  } finally { await replacementFixture.close() }
})

test('WP6 E02/E05: all-approved snapshots reject batches above the measured operational cap', async () => {
  const sessions = duplicateApprovedSessions(11)
  const fixture = await createWorkspace(sessions)
  try {
    await assert.rejects(
      createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'all-approved'),
      /Grenze von 10 PDFs/,
    )
  } finally { await fixture.close() }
})

test('WP6 E03/E04: sequential export, exact ZIP entries, failed-only retry, and stale archive invalidation', async () => {
  const controller = new StudentPdfBatchExportController()
  const snapshot = fakeSnapshot('selected-approved', 3)
  const calls = new Map()
  let running = 0
  let maxRunning = 0
  const generator = async item => {
    const count = (calls.get(item.identity.sessionId) ?? 0) + 1
    calls.set(item.identity.sessionId, count)
    running++
    maxRunning = Math.max(maxRunning, running)
    await new Promise(resolve => setTimeout(resolve, 3))
    running--
    if (item.identity.sessionId === snapshot.items[1].identity.sessionId && count === 1) throw new Error('private renderer stack')
    return pdfBlob(item.identity.sessionId)
  }
  const first = await controller.run(snapshot, generator, () => true)
  assert.equal(first.progress.phase, 'partial')
  assert.ok(controller.getArchive() instanceof Blob)
  assert.equal(maxRunning, 1)
  assert.deepEqual([...calls.values()], [1, 1, 1])
  const initialZip = await JSZip.loadAsync(await controller.getArchive().arrayBuffer())
  assert.deepEqual(Object.keys(initialZip.files).sort(), snapshot.items.filter((_, index) => index !== 1).map(item => item.filename).sort())
  assert.ok(first.progress.items.find(item => item.sessionId === snapshot.items[1].identity.sessionId).error.includes('PDF konnte nicht erzeugt werden'))
  assert.ok(!JSON.stringify(first.progress).includes('private renderer stack'))

  const retryCalls = []
  const retried = await controller.retryFailed(async item => {
    retryCalls.push(item.identity.sessionId)
    assert.equal(controller.getArchive(), undefined, 'stale partial archive invalidated before retry')
    return pdfBlob(item.identity.sessionId)
  })
  assert.equal(retried.phase, 'complete')
  assert.deepEqual(retryCalls, [snapshot.items[1].identity.sessionId])
  assert.deepEqual([...calls.values()], [1, 1, 1])
  const completedZip = await JSZip.loadAsync(await controller.getArchive().arrayBuffer())
  assert.deepEqual(Object.keys(completedZip.files).sort(), snapshot.items.map(item => item.filename).sort())
  for (const item of snapshot.items) {
    assert.equal(await completedZip.files[item.filename].async('string'), `%PDF-1.7\n${item.identity.sessionId}`)
  }
})

test('WP6 RC01 B01: retry cannot replace the original disclosure guard', async () => {
  for (const reason of ['ownership', 'consent', 'replacement']) {
    const sessions = duplicateApprovedSessions(2)
    const fixture = await createWorkspace(sessions)
    let consent = true
    fixture.context.hasResearchConsent = () => consent
    try {
      const snapshot = await createStudentPdfExportSnapshot(
        fixture.workspace, fixture.context, 'all-approved',
      )
      let generated = 0
      let assembled = 0
      const controller = new StudentPdfBatchExportController(async entries => {
        assembled++
        return buildStudentPdfArchive(entries)
      })
      const guard = () => isStudentPdfSnapshotContextCurrent(fixture.workspace, fixture.context, snapshot)
      const result = await controller.run(snapshot, async () => {
        generated++
        if (generated === 2) throw new Error('synthetic failure')
        return pdfBlob()
      }, guard)
      assert.equal(result.progress.phase, 'partial')
      assert.equal(assembled, 1)

      if (reason === 'ownership') await fixture.workspace.releaseEditing()
      if (reason === 'consent') consent = false
      if (reason === 'replacement') {
        const bundle = domain.createReflectionBundle([{ reflection_label: 'R099', prepared_text: 'Neue synthetische Reflexion.' }])
        await fixture.workspace.importBundle(bundle, randomUUID())
      }
      let replacementCalls = 0
      await assert.rejects(controller.retryFailed(async () => {
        generated++
        return pdfBlob()
      }, () => { replacementCalls++; return true }), /geändert/, reason)
      assert.equal(replacementCalls, 0, reason)
      assert.equal(generated, 2, reason)
      assert.equal(assembled, 1, reason)
      assert.equal(controller.getArchive(), undefined, reason)
      assert.equal(controller.getIndividualPdf(), undefined, reason)
      assert.equal(controller.generated.size, 0, reason)
      assert.equal(controller.snapshot, undefined, reason)
      assert.equal(controller.isBusy, false, reason)
      assert.equal((await new StudentPdfBatchExportController().run(
        fakeSnapshot('individual', 1), async () => pdfBlob(), () => true,
      )).progress.phase, 'complete', reason)
    } finally { await fixture.close() }
  }
})

test('WP6 RC01 B01: selection and configuration changes preserve frozen retry inputs', async () => {
  const sessions = duplicateApprovedSessions(2)
  const fixture = await createWorkspace(sessions)
  try {
    const snapshot = await createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'all-approved')
    const controller = new StudentPdfBatchExportController()
    let calls = 0
    await controller.run(snapshot, async () => {
      if (++calls === 2) throw new Error('synthetic failure')
      return pdfBlob()
    }, () => isStudentPdfSnapshotContextCurrent(fixture.workspace, fixture.context, snapshot))
    await fixture.workspace.select(sessions[1].session_id)
    await fixture.workspace.saveLetterConfiguration({ ...configuration, title: 'Spätere Änderung' })
    const retry = await controller.retryFailed(async item => {
      assert.equal(item.presentation.configuration.title, configuration.title)
      assert.equal(item.identity.sessionId, sessions[1].session_id)
      return pdfBlob()
    })
    assert.equal(retry.phase, 'complete')
  } finally { await fixture.close() }
})

test('WP6 RC01 B01: lost context suppresses an individual result and discards held inputs', async () => {
  let current = true
  const controller = new StudentPdfBatchExportController()
  await controller.run(fakeSnapshot('individual', 1), async () => pdfBlob(), () => current)
  current = false
  assert.equal(controller.getIndividualPdf(), undefined)
  assert.equal(controller.getArchive(), undefined)
  assert.equal(controller.generated.size, 0)
  assert.equal(controller.snapshot, undefined)
  assert.equal(controller.isBusy, false)
})

test('WP6 E03/E04/F01/F06/F07/F08: individual, ZIP-only retry, sanitized errors, invalidation, and cleanup', async () => {
  await assert.rejects(buildStudentPdfArchive([]), /EMPTY_ARCHIVE/)
  await assert.rejects(buildStudentPdfArchive([
    { filename: '../R007_abcdef12_Rueckmeldung.pdf', blob: pdfBlob() },
  ]), /ARCHIVE_FILENAME_INVALID/)

  const one = new StudentPdfBatchExportController()
  const individual = await one.run(fakeSnapshot('individual', 1), async () => pdfBlob('individual'), () => true)
  assert.equal(individual.progress.phase, 'complete')
  assert.equal(individual.individual.blob.type, 'application/pdf')
  assert.equal(one.getArchive(), undefined)
  assert.equal(one.isBusy, false)

  const zipCalls = []
  let failZip = true
  const zipOnly = new StudentPdfBatchExportController(async entries => {
    zipCalls.push(entries.length)
    if (failZip) { failZip = false; throw new Error('private zip stack') }
    return buildStudentPdfArchive(entries)
  })
  let generated = 0
  const batch = fakeSnapshot('selected-approved', 2)
  const failedZip = await zipOnly.run(batch, async () => { generated++; return pdfBlob() }, () => true)
  assert.equal(failedZip.progress.phase, 'zip-failed')
  assert.equal(zipOnly.getArchive(), undefined)
  assert.equal(failedZip.progress.zipError, 'Das ZIP-Archiv konnte nicht erstellt werden.')
  const ready = await zipOnly.retryFailed(async () => { generated++; return pdfBlob() })
  assert.equal(ready.phase, 'complete')
  assert.equal(generated, 2, 'ZIP-only retry does not regenerate PDFs')
  assert.deepEqual(zipCalls, [2, 2])

  const invalid = new StudentPdfBatchExportController()
  const invalidResult = await invalid.run(fakeSnapshot('individual', 1),
    async () => new Blob(['not a PDF'], { type: 'application/pdf' }), () => true)
  assert.equal(invalidResult.progress.phase, 'failed')
  assert.equal(invalidResult.progress.items[0].error, 'Die erzeugte Datei ist kein gültiges PDF.')
  assert.equal(invalid.getIndividualPdf(), undefined)

  const allFailed = new StudentPdfBatchExportController()
  const failedResult = await allFailed.run(fakeSnapshot('selected-approved', 2),
    async () => { throw new Error('private renderer stack') }, () => true)
  assert.equal(failedResult.progress.phase, 'failed')
  assert.equal(failedResult.progress.zipStatus, 'idle')
  assert.equal(allFailed.getArchive(), undefined)

  const lost = new StudentPdfBatchExportController()
  let current = true
  let generatedCount = 0
  await assert.rejects(lost.run(fakeSnapshot('selected-approved', 3), async () => {
    generatedCount++
    current = false
    return pdfBlob()
  }, () => current), /geändert/)
  assert.equal(generatedCount, 1)
  assert.equal(lost.getArchive(), undefined)
  assert.deepEqual(lost.getProgress(), { phase: 'invalidated', items: [], zipStatus: 'idle' })
  assert.equal(lost.isBusy, false)

  const callbackFailure = new StudentPdfBatchExportController()
  await assert.rejects(callbackFailure.run(fakeSnapshot('individual', 1), async () => pdfBlob(), () => true,
    () => { throw new Error('private callback details') }), /Fortschrittsanzeige/)
  assert.equal(callbackFailure.isBusy, false)
  assert.ok(!JSON.stringify(callbackFailure.getProgress()).includes('private callback details'))
  const recovered = await callbackFailure.run(fakeSnapshot('individual', 1), async () => pdfBlob(), () => true)
  assert.equal(recovered.progress.phase, 'complete')
  callbackFailure.clear()
  assert.equal(callbackFailure.getProgress().phase, 'idle')

  const firstController = new StudentPdfBatchExportController()
  const secondController = new StudentPdfBatchExportController()
  let finishGeneration
  const waitingForPdf = new Promise(resolve => { finishGeneration = resolve })
  const firstRun = firstController.run(fakeSnapshot('individual', 1), async () => waitingForPdf, () => true)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(firstController.isBusy, true)
  await assert.rejects(
    secondController.run(fakeSnapshot('individual', 1), async () => pdfBlob(), () => true),
    /anderer PDF-Export/,
  )
  finishGeneration(pdfBlob())
  await firstRun
  assert.equal(firstController.isBusy, false)
  assert.equal((await secondController.run(fakeSnapshot('individual', 1), async () => pdfBlob(), () => true)).progress.phase, 'complete')
})

test('WP6 E03/E05/E06: browser generates individual, selected, and ten-file all-approved exports', { timeout: 60_000 }, async () => {
  const sessions = duplicateApprovedSessions(10)
  const fixture = await createWorkspace(sessions)
  let server
  let browser
  try {
    const single = await createStudentPdfExportSnapshot(
      fixture.workspace, fixture.context, 'individual', [sessions[0].session_id],
    )
    const selected = await createStudentPdfExportSnapshot(
      fixture.workspace, fixture.context, 'selected-approved', sessions.slice(0, 2).map(session => session.session_id),
    )
    const many = await createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'all-approved')

    server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
    await server.listen()
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage()
    const external = []
    page.on('request', request => { if (!request.url().startsWith(origin)) external.push(request.url()) })
    await page.goto(`${origin}/tests/wp6.test.mjs`)
    const result = await page.evaluate(async ({ single, selected, many }) => {
      const [{ renderStudentFeedbackPdf }, { StudentPdfBatchExportController }, { buildStudentPdfArchive }] = await Promise.all([
        import('/src/studentLetterPdfRenderer.ts'),
        import('/src/studentPdfBatchExport.ts'),
        import('/src/studentPdfZip.ts'),
      ])
      const makePdf = item => renderStudentFeedbackPdf(item.presentation)
      const individualController = new StudentPdfBatchExportController()
      const individualStarted = performance.now()
      const individual = await individualController.run(single, makePdf, () => true)
      const individualMs = performance.now() - individualStarted
      const individualBytes = individual.individual
        ? Array.from(new Uint8Array(await individual.individual.blob.arrayBuffer()))
        : null

      const executeArchive = async snapshot => {
        const generated = []
        const errors = []
        const controller = new StudentPdfBatchExportController(async entries => {
          try { return await buildStudentPdfArchive(entries) }
          catch (error) {
            errors.push(String(error))
            throw error
          }
        })
        const started = performance.now()
        const batch = await controller.run(snapshot, async item => {
          try {
            const blob = await makePdf(item)
            generated.push({ filename: item.filename, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())), size: blob.size })
            return blob
          } catch (error) {
            errors.push(String(error))
            throw error
          }
        }, () => true)
        const archive = controller.getArchive()
        if (!archive) throw new Error(`Synthetic archive missing: ${JSON.stringify({ progress: batch.progress, errors })}`)
        return {
          progress: batch.progress,
          generated,
          archiveBytes: Array.from(new Uint8Array(await archive.arrayBuffer())),
          archiveSize: archive.size,
          elapsedMs: performance.now() - started,
        }
      }
      const storageBefore = JSON.stringify({
        local: { ...localStorage },
        session: { ...sessionStorage },
        databases: await indexedDB.databases(),
      })
      const selectedResult = await executeArchive(selected)
      const timerTicks = []
      const timer = setInterval(() => timerTicks.push(performance.now()), 20)
      const allResult = await executeArchive(many)
      clearInterval(timer)
      const storageAfter = JSON.stringify({
        local: { ...localStorage },
        session: { ...sessionStorage },
        databases: await indexedDB.databases(),
      })
      return {
        individualBytes,
        individualMs,
        hasIndividual: Boolean(individual.individual),
        individualArchiveAbsent: individualController.getArchive() === undefined,
        selected: selectedResult,
        all: allResult,
        timerTicks: timerTicks.length,
        storageUnchanged: storageBefore === storageAfter,
        memory: performance.memory ? {
          used: performance.memory.usedJSHeapSize,
          limit: performance.memory.jsHeapSizeLimit,
        } : null,
      }
    }, { single, selected, many })

    assert.equal(result.hasIndividual, true)
    assert.equal(result.individualArchiveAbsent, true)
    assert.equal(result.selected.progress.phase, 'complete')
    assert.equal(result.all.progress.phase, 'complete')
    assert.equal(result.selected.generated.length, 2)
    assert.equal(result.all.generated.length, 10)
    assert.equal(result.timerTicks > 0, true)
    assert.equal(result.storageUnchanged, true)
    assert.deepEqual(external, [])
    const selectedZip = await JSZip.loadAsync(Uint8Array.from(result.selected.archiveBytes))
    assert.deepEqual(Object.keys(selectedZip.files).sort(), selected.items.map(entry => entry.filename).sort())
    for (const generated of result.selected.generated) {
      assert.deepEqual(
        new Uint8Array(await selectedZip.files[generated.filename].async('uint8array')),
        Uint8Array.from(generated.bytes),
      )
    }
    const zip = await JSZip.loadAsync(Uint8Array.from(result.all.archiveBytes))
    const names = Object.keys(zip.files).sort()
    assert.deepEqual(names, many.items.map(entry => entry.filename).sort())
    for (const generated of result.all.generated) {
      assert.deepEqual(
        new Uint8Array(await zip.files[generated.filename].async('uint8array')),
        Uint8Array.from(generated.bytes),
        `ZIP bytes equal the generated PDF ${generated.filename}`,
      )
    }

    const individualPdf = Uint8Array.from(result.individualBytes)
    assert.ok(individualPdf.length > 5)
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(individualPdf) }).promise
    assert.equal(pdf.numPages, 1)
    const pageOne = await pdf.getPage(1)
    const text = (await pageOne.getTextContent()).items.map(entry => entry.str).join(' ')
    assert.ok(text.includes(sessions[0].reflection_label))
    assert.ok(text.includes('Stärken der Reflexion'))

    if (process.env.WP6_EVIDENCE_DIR) {
      await mkdir(process.env.WP6_EVIDENCE_DIR, { recursive: true })
      await writeFile(join(process.env.WP6_EVIDENCE_DIR, 'individual.pdf'), individualPdf)
      await writeFile(join(process.env.WP6_EVIDENCE_DIR, 'batch-10.zip'), Uint8Array.from(result.all.archiveBytes))
      await writeFile(join(process.env.WP6_EVIDENCE_DIR, 'selected-2.zip'), Uint8Array.from(result.selected.archiveBytes))
      await writeFile(join(process.env.WP6_EVIDENCE_DIR, 'batch-1.pdf'), await zip.files[names[0]].async('uint8array'))
      const viewport = pageOne.getViewport({ scale: 1.5 })
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
      await pageOne.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
      await writeFile(join(process.env.WP6_EVIDENCE_DIR, 'individual-1.png'), canvas.toBuffer('image/png'))
    }
    console.log(JSON.stringify({
      suite: 'WP6 E05 actual production renderer batch evidence',
      batchSizes: [1, 10],
      individualMs: result.individualMs,
      selectedTwoPdfRenderAndZipMs: result.selected.elapsedMs,
      tenPdfRenderAndZipMs: result.all.elapsedMs,
      pdfSizes: result.all.generated.map(item => item.size),
      selectedZipSize: result.selected.archiveBytes.length,
      zipSize: result.all.archiveSize,
      timerTicks: result.timerTicks,
      memory: result.memory,
      externalRequests: external.length,
      storageUnchanged: result.storageUnchanged,
      pages: pdf.numPages,
    }))
  } finally {
    await browser?.close()
    await server?.close()
    await fixture.close()
  }
})

test('WP6 RC01 B02: mixed ten-document batch preserves multipage content and ZIP bytes', { timeout: 120_000 }, async () => {
  const sessions = duplicateApprovedSessions(10)
  const fixture = await createWorkspace(sessions)
  let server
  let browser
  try {
    const snapshot = structuredClone(await createStudentPdfExportSnapshot(fixture.workspace, fixture.context, 'all-approved'))
    const kinds = ['expanded', 'stress', 'short', 'expanded', 'short', 'stress', 'expanded', 'short', 'expanded', 'short']
    for (const [index, item] of snapshot.items.entries()) {
      if (kinds[index] === 'short') continue
      const expanded = createExpandedWp5Fixture(item.presentation)
      item.presentation = kinds[index] === 'stress' ? createStressWp5Fixture(expanded) : expanded
      item.presentation.reflectionLabel = item.identity.reflectionLabel
    }

    server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
    await server.listen()
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage()
    const external = []
    page.on('request', request => { if (!request.url().startsWith(origin)) external.push(request.url()) })
    await page.goto(`${origin}/tests/wp6.test.mjs`)
    const result = await page.evaluate(async snapshot => {
      const [{ renderStudentFeedbackPdf }, { StudentPdfBatchExportController }, { buildStudentPdfArchive }] = await Promise.all([
        import('/src/studentLetterPdfRenderer.ts'),
        import('/src/studentPdfBatchExport.ts'),
        import('/src/studentPdfZip.ts'),
      ])
      let renderMs = 0
      let assemblyMs = 0
      const generated = []
      const heap = []
      const readHeap = () => performance.memory?.usedJSHeapSize ?? null
      heap.push(readHeap())
      const controller = new StudentPdfBatchExportController(async entries => {
        const start = performance.now()
        const zip = await buildStudentPdfArchive(entries)
        assemblyMs += performance.now() - start
        return zip
      })
      const timer = setInterval(() => heap.push(readHeap()), 20)
      const start = performance.now()
      const outcome = await controller.run(snapshot, async item => {
        const renderStart = performance.now()
        const pdf = await renderStudentFeedbackPdf(item.presentation)
        renderMs += performance.now() - renderStart
        generated.push({ filename: item.filename, bytes: Array.from(new Uint8Array(await pdf.arrayBuffer())) })
        return pdf
      }, () => true)
      const totalMs = performance.now() - start
      clearInterval(timer)
      heap.push(readHeap())
      const archive = controller.getArchive()
      return {
        phase: outcome.progress.phase,
        generated,
        zip: Array.from(new Uint8Array(await archive.arrayBuffer())),
        renderMs, assemblyMs, totalMs, heap,
        memoryLimit: performance.memory?.jsHeapSizeLimit ?? null,
      }
    }, snapshot)
    assert.equal(result.phase, 'complete')
    assert.equal(result.generated.length, 10)
    assert.ok(result.heap.length > 2, 'timer callbacks must execute during the batch')
    assert.deepEqual(external, [])
    const zipBytes = Uint8Array.from(result.zip)
    const zip = await JSZip.loadAsync(zipBytes)
    assert.deepEqual(Object.keys(zip.files).sort(), snapshot.items.map(item => item.filename).sort())
    const pageCounts = []
    const evidenceDir = process.env.WP6_RC01_EVIDENCE_DIR
    if (evidenceDir) {
      await mkdir(evidenceDir, { recursive: true })
      await writeFile(join(evidenceDir, 'mixed-10.zip'), zipBytes)
    }
    for (const [index, generated] of result.generated.entries()) {
      const bytes = Uint8Array.from(generated.bytes)
      assert.deepEqual(await zip.files[generated.filename].async('uint8array'), bytes)
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise
      pageCounts.push(pdf.numPages)
      if (kinds[index] !== 'short') assert.ok(pdf.numPages > 1, `${kinds[index]} must span multiple pages`)
      const pages = []
      for (let n = 1; n <= pdf.numPages; n++) {
        const pdfPage = await pdf.getPage(n)
        const items = (await pdfPage.getTextContent()).items
        pages.push(items.map(item => item.str).join(' '))
        assert.ok(items.some(item => item.str.includes(`Seite ${n} / ${pdf.numPages}`)))
        for (const item of items) {
          assert.ok(item.transform[4] >= 0 && item.transform[4] + item.width <= 595.3
            && item.transform[5] >= 0 && item.transform[5] <= 841.9, `document ${index + 1}, page ${n} bounds`)
        }
        if (evidenceDir && (index === 0 || index === 1) && (n === 1 || n === Math.ceil(pdf.numPages / 2) || n === pdf.numPages)) {
          const viewport = pdfPage.getViewport({ scale: 1.5 })
          const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
          await pdfPage.render({ canvasContext: canvas.getContext('2d'), canvas, viewport }).promise
          await writeFile(join(evidenceDir, `${kinds[index]}-page-${n}.png`), canvas.toBuffer('image/png'))
        }
      }
      const text = pages.join(' ')
      assert.ok(text.includes(snapshot.items[index].identity.reflectionLabel))
      assert.ok(!text.includes('SENTINEL_RESEARCH_ONLY'))
      if (kinds[index] === 'expanded') {
        assert.deepEqual(text.match(/Testwort\d+/g), Array.from({ length: 720 }, (_, i) => `Testwort${i}`))
        const ordered = ['Grüße', 'Straße', '„Prüfung“', '12,50 €', 'Zweite Zeile.', 'Zweiter Abschnitt.',
          'Unterrichtsreflexionsentwicklung', 'ErsteCR', 'ZweiteCRLF', 'DritteLF', 'Testwort0', 'Testwort719',
          'Letzter Abschnitt.', 'Ein Beleg, <nicht interpretiert>.', 'https://example.invalid',
          'Weitere Hinweise.', 'Ein nächster Schritt.']
        let previous = -1
        for (const marker of ordered) {
          assert.ok(text.includes(marker), `${generated.filename}: ${marker}`)
          const position = text.indexOf(marker, previous + 1)
          assert.ok(position > previous, `${generated.filename}: ordering of ${marker}`)
          previous = position
        }
        assert.ok(text.normalize('NFC').includes('äöü äöü ß'))
        assert.equal((text.match(/Ein Beleg, <nicht interpretiert>/g) ?? []).length, 2)
      } else if (kinds[index] === 'stress') {
        const expected = WP5_STRESS_COUNTS.flatMap((count, segment) =>
          Array.from({ length: count }, (_, word) => `Abschnitt${segment + 1}wort${word}`))
        assert.deepEqual(text.match(/Abschnitt\d+wort\d+/g), expected)
        assert.deepEqual(text.match(/Rueckmeldung\d+/g), Array.from({ length: 950 }, (_, i) => `Rueckmeldung${i}`))
      } else {
        for (const segment of snapshot.items[index].presentation.content.segments) assert.ok(text.includes(segment.text))
      }
      if (evidenceDir) await writeFile(join(evidenceDir, generated.filename), bytes)
      await pdf.cleanup()
    }
    const metrics = {
      suite: 'WP6 RC01 B02 representative mixed batch',
      kinds, pageCounts, renderMs: result.renderMs, assemblyMs: result.assemblyMs, totalMs: result.totalMs,
      zipBytes: zipBytes.length, pdfBytes: result.generated.map(item => item.bytes.length),
      timerTicks: result.heap.length - 2, heapSamples: result.heap, memoryLimit: result.memoryLimit,
      externalRequests: external.length,
    }
    if (evidenceDir) await writeFile(join(evidenceDir, 'metrics.json'), JSON.stringify(metrics, null, 2))
    console.log(JSON.stringify(metrics))
  } finally {
    await browser?.close()
    await server?.close()
    await fixture.close()
  }
})
