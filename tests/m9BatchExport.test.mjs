import assert from 'node:assert/strict'
import test from 'node:test'
import JSZip from 'jszip'

const { deriveBatchFilenames } = await import(process.env.PREBI_M9_FILENAME_MODULE)
const { createExportSnapshot } = await import(process.env.PREBI_M9_BATCH_SNAPSHOT_MODULE)
const { BatchExportController } = await import(process.env.PREBI_M9_BATCH_EXPORT_MODULE)
const { buildPdfArchive } = await import(process.env.PREBI_M9_ZIP_EXPORT_MODULE)
const { createSyntheticBatchWorkspace } = await import(process.env.PREBI_M9_BATCH_FIXTURES_MODULE)

const identities = [
  { reflection_id: 'a83f2b91-1111-4111-8111-111111111111', reflection_label: 'R007' },
  { reflection_id: 'a83f2b91-2222-4222-8222-222222222222', reflection_label: 'R007' },
  { reflection_id: 'b83f2b91-3333-4333-8333-333333333333', reflection_label: 'R003' },
]

function makeCandidates() {
  return identities.map((identity, index) => ({
    identity: { ...identity },
    approved: index !== 2,
    letter: {
      title: 'Synthetic',
      salutation: 'Hello',
      introduction: 'Intro',
      sections: [{ heading: 'Feedback', paragraphs: [`Item ${index} original. `] }],
      closing: 'Bye',
      signature: 'Team',
    },
  }))
}

function pdfBlob(text = 'synthetic PDF') {
  return new Blob([`%PDF-1.7\n${text}`], { type: 'application/pdf' })
}

async function archiveEntries(blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const entries = {}
  for (const [filename, file] of Object.entries(zip.files)) {
    if (!file.dir) entries[filename] = await file.async('uint8array')
  }
  return entries
}

test('individual, selected-approved, and all-approved modes share full-workspace filenames', () => {
  const candidates = makeCandidates()
  const fullNames = deriveBatchFilenames(candidates.map(candidate => candidate.identity))
  const individual = createExportSnapshot(candidates, 'individual', [identities[0].reflection_id])
  const selected = createExportSnapshot(candidates, 'selected-approved', [identities[1].reflection_id, identities[0].reflection_id])
  const allApproved = createExportSnapshot(candidates, 'all-approved')

  assert.equal(individual.items[0].filename, fullNames.get(identities[0].reflection_id))
  assert.deepEqual(selected.items.map(item => item.identity.reflection_id), [identities[1].reflection_id, identities[0].reflection_id])
  assert.deepEqual(allApproved.items.map(item => item.identity.reflection_id), [identities[0].reflection_id, identities[1].reflection_id])
  assert.deepEqual(selected.items.map(item => item.filename), [
    fullNames.get(identities[1].reflection_id),
    fullNames.get(identities[0].reflection_id),
  ])
  assert.throws(() => createExportSnapshot(candidates, 'selected-approved', []), /at least one/)
  assert.throws(() => createExportSnapshot(candidates, 'individual', [identities[2].reflection_id]), /not approved/)
  assert.throws(() => createExportSnapshot(candidates, 'all-approved', [identities[0].reflection_id]), /does not accept/)
})

test('individual export returns a validated PDF under the snapshot filename without creating a ZIP', async () => {
  const snapshot = createExportSnapshot(makeCandidates(), 'individual', [identities[0].reflection_id])
  const controller = new BatchExportController()
  const output = await controller.exportIndividual(snapshot.items[0], async () => pdfBlob('individual output'))

  assert.equal(output.filename, snapshot.items[0].filename)
  assert.equal(output.blob.type, 'application/pdf')
  assert.equal(controller.getArchive(), undefined)
  assert.equal(controller.isBusy, false)
})

test('snapshot deep-copies and freezes nested feedback before the batch starts', () => {
  const candidates = makeCandidates()
  const snapshot = createExportSnapshot(candidates, 'selected-approved', [identities[0].reflection_id])
  candidates[0].letter.sections[0].paragraphs[0] = 'Changed after start'
  candidates[0].letter.sections.push({ heading: 'Later', paragraphs: ['Added later'] })
  assert.equal(snapshot.items[0].letter.sections[0].paragraphs[0], 'Item 0 original. ')
  assert.equal(snapshot.items[0].letter.sections.length, 1)
  assert.equal(Object.isFrozen(snapshot.items[0].letter.sections[0].paragraphs), true)
})

test('synthetic M5 mapping rows retain bundle and reflection matching without entering export identity', () => {
  const { candidates, mappingRows } = createSyntheticBatchWorkspace(10)
  assert.deepEqual(Object.keys(mappingRows[0]).sort(), [
    'bundle_id', 'original_filename', 'reflection_id', 'reflection_label',
  ])
  assert.equal(mappingRows[0].reflection_id, candidates[0].identity.reflection_id)
  assert.equal(mappingRows[0].reflection_label, candidates[0].identity.reflection_label)
  assert.notEqual(mappingRows[0].bundle_id, mappingRows[1].bundle_id)
  assert.equal(mappingRows[0].reflection_label, mappingRows[1].reflection_label)
  const names = deriveBatchFilenames(candidates.map(candidate => candidate.identity))
  assert.equal(names.get(mappingRows[0].reflection_id), names.get(candidates[0].identity.reflection_id))
  assert.equal([...names.values()].some(name => name.includes(mappingRows[0].original_filename)), false)
  const restored = JSON.parse(JSON.stringify(candidates.map(candidate => candidate.identity)))
  assert.deepEqual([...deriveBatchFilenames(restored)], [...names])
})

test('ZIP archive contains only safe PDF entries and preserves every PDF byte', async () => {
  const candidates = makeCandidates().slice(0, 2)
  const snapshot = createExportSnapshot(candidates, 'all-approved')
  const blobs = snapshot.items.map((item, index) => pdfBlob(`binary-${index}-\u00ff`))
  const archive = await buildPdfArchive(snapshot.items.map((item, index) => ({ filename: item.filename, blob: blobs[index] })))
  const entries = await archiveEntries(archive)
  assert.deepEqual(Object.keys(entries).sort(), snapshot.items.map(item => item.filename).sort())
  for (let index = 0; index < blobs.length; index++) {
    assert.deepEqual(entries[snapshot.items[index].filename], new Uint8Array(await blobs[index].arrayBuffer()))
  }
  await assert.rejects(() => buildPdfArchive([]), /empty/)
  await assert.rejects(() => buildPdfArchive([
    { filename: 'R001_aaaaaaaa_Rueckmeldung.pdf', blob: pdfBlob() },
    { filename: 'R001_aaaaaaaa_Rueckmeldung.pdf', blob: pdfBlob() },
  ]), /duplicate/)
  await assert.rejects(() => buildPdfArchive([{ filename: '../R001_aaaaaaaa_Rueckmeldung.pdf', blob: pdfBlob() }]), /invalid student-facing/)
  await assert.rejects(() => buildPdfArchive([{ filename: 'R001_aaaaaaaa_Rueckmeldung.pdf', blob: new Blob(['not a PDF']) }]), /PDF bytes/)
})

test('batch PDF generation is sequential and partial failure retains only successes', async () => {
  const snapshot = createExportSnapshot(makeCandidates(), 'all-approved')
  const controller = new BatchExportController()
  let active = 0
  let maxActive = 0
  const generated = new Map()
  const progress = []
  const result = await controller.run(snapshot, async item => {
    active++
    maxActive = Math.max(maxActive, active)
    generated.set(item.identity.reflection_id, (generated.get(item.identity.reflection_id) ?? 0) + 1)
    await new Promise(resolve => setImmediate(resolve))
    active--
    if (item.identity.reflection_id === identities[0].reflection_id) throw new Error('injected')
    return pdfBlob(item.identity.reflection_id)
  }, state => progress.push(state.items.map(item => item.status)))

  assert.equal(maxActive, 1)
  assert.equal(result.phase, 'partial')
  assert.deepEqual(result.items.map(item => item.status), ['failed', 'succeeded'])
  assert.ok(progress.some(statuses => statuses.includes('processing')))
  assert.deepEqual(Object.keys(await archiveEntries(controller.getArchive())).sort(), [snapshot.items[1].filename])

  const retried = await controller.retryFailed(async item => {
    generated.set(item.identity.reflection_id, (generated.get(item.identity.reflection_id) ?? 0) + 1)
    return pdfBlob(item.identity.reflection_id)
  })
  assert.equal(retried.phase, 'complete')
  assert.deepEqual(generated.get(identities[0].reflection_id), 2)
  assert.deepEqual(generated.get(identities[1].reflection_id), 1)
  assert.equal(Object.keys(await archiveEntries(controller.getArchive())).length, 2)
})

test('ZIP assembly retry reuses PDFs and all-failed batches never become empty archives', async () => {
  let archiveAttempts = 0
  let pdfAttempts = 0
  const controller = new BatchExportController(async entries => {
    archiveAttempts++
    if (archiveAttempts === 1) throw new Error('zip fault')
    return buildPdfArchive(entries)
  })
  const snapshot = createExportSnapshot(makeCandidates().slice(0, 1), 'all-approved')
  const failedZip = await controller.run(snapshot, async () => {
    pdfAttempts++
    return pdfBlob()
  })
  assert.equal(failedZip.phase, 'zip-failed')
  assert.equal(failedZip.zipStatus, 'failed')
  assert.equal(controller.getArchive(), undefined)
  assert.equal((await controller.retryFailed(async () => {
    throw new Error('must not regenerate')
  })).phase, 'complete')
  assert.equal(pdfAttempts, 1)
  assert.equal(archiveAttempts, 2)
  assert.equal(Object.keys(await archiveEntries(controller.getArchive())).length, 1)

  const allFailed = new BatchExportController()
  const result = await allFailed.run(snapshot, async () => { throw new Error('pdf fault') })
  assert.equal(result.phase, 'failed')
  assert.equal(result.zipStatus, 'idle')
  assert.equal(allFailed.getArchive(), undefined)
})

test('one controller rejects overlapping batch operations and keeps the first frozen snapshot', async () => {
  const candidates = makeCandidates()
  const snapshot = createExportSnapshot(candidates, 'all-approved')
  const controller = new BatchExportController()
  let releaseFirst
  let firstStarted
  const started = new Promise(resolve => { firstStarted = resolve })
  const hold = new Promise(resolve => { releaseFirst = resolve })
  const firstRun = controller.run(snapshot, async item => {
    firstStarted()
    await hold
    return pdfBlob(item.letter.sections[0].paragraphs[0])
  })
  await started
  assert.equal(controller.isBusy, true)
  await assert.rejects(() => controller.run(snapshot, async () => pdfBlob()), /already in progress/)
  await assert.rejects(() => controller.exportIndividual(snapshot.items[0], async () => pdfBlob()), /already in progress/)
  candidates[0].letter.sections[0].paragraphs[0] = 'Changed after generation began'
  releaseFirst()
  assert.equal((await firstRun).phase, 'complete')
  assert.equal(controller.isBusy, false)
  const entries = await archiveEntries(controller.getArchive())
  assert.ok(entries[snapshot.items[0].filename])
})
