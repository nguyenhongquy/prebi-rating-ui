import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_PREPARATION_DRAFT_MODULE)
const finalization = require(process.env.PREBI_PREPARATION_FINALIZATION_MODULE)
const entries = new Map()
let writeFailure = null
let lockHeld = false
let sessionWriteCount = 0

const storage = {
  async readSession(key) { return structuredClone(entries.get(key)) },
  async writeSession(key, value) {
    sessionWriteCount += 1
    if (writeFailure) throw writeFailure
    entries.set(key, structuredClone(value))
  },
  async deleteSession(key) { entries.delete(key) },
  async listSessions(prefix) {
    return [...entries].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value: structuredClone(value) }))
  },
  async writeSessionsAtomically(replacements) {
    if (writeFailure) throw writeFailure
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
  async replaceSessions(prefix, replacements) {
    if (writeFailure) throw writeFailure
    for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key)
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
}

const compiledLocalModule = `${process.env.PREBI_PREPARATION_PERSISTENCE_MODULE.slice(0, process.env.PREBI_PREPARATION_PERSISTENCE_MODULE.lastIndexOf('/') + 1)}localSessions.js`
require.cache[compiledLocalModule] = {
  id: compiledLocalModule,
  filename: compiledLocalModule,
  loaded: true,
  exports: storage,
}

const { PREPARATION_PREFIX, PreparationStore } = require(process.env.PREBI_PREPARATION_PERSISTENCE_MODULE)
const { canAutoExtract, canConfirmReview, confirmReviewAndFindNext, extractionFailureKind, findNextReview, retryReviewSave, reviewProgress, reviewStatus, unresolvedReviewErrors } = require(`${process.env.PREBI_PREPARATION_PERSISTENCE_MODULE.slice(0, process.env.PREBI_PREPARATION_PERSISTENCE_MODULE.lastIndexOf('/') + 1)}preparationReview.js`)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const locks = {
  async request(_name, _options, callback) {
    if (lockHeld) return callback(null)
    lockHeld = true
    try { return await callback({}) }
    finally { lockHeld = false }
  },
}
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } })

function addDocument(draft, filename = 'sample.pdf', hash = 'a'.repeat(64)) {
  return domain.addPreparationDocument(draft, filename, hash)
}

function manuallyPrepare(draft, id, pages = [1, 2, 3]) {
  let next = domain.recordExtraction(draft, id, 3, pages, 'Extrahierter Text')
  next = domain.updatePreparedText(next, id, 'Manuell korrigierter Reflexionstext')
  return domain.setDocumentPseudonymized(next, id, true)
}

function memoryReceiptStorage(initial = undefined) {
  let value = structuredClone(initial)
  return {
    async read() { return structuredClone(value) },
    async write(receipt) { value = structuredClone(receipt) },
    async delete() { value = undefined },
    get value() { return structuredClone(value) },
  }
}

async function createPersistedFinalization(store, withDeferred = true) {
  let draft = await store.initialize()
  const added = addDocument(draft, 'transferred.pdf', '5'.repeat(64))
  draft = domain.recordExtraction(added.draft, added.document.reflection_id, 2, [1, 2], 'Transferred text')
  draft = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  let deferred
  if (withDeferred) {
    const later = addDocument(draft, 'deferred.pdf', '6'.repeat(64))
    deferred = later.document
    draft = domain.setDocumentDeferred(later.draft, deferred.reflection_id, true)
  }
  draft = domain.markMappingSaved(domain.createFinalizedPreparation(draft))
  await store.save(draft)
  return {
    draft,
    deferred: deferred ? draft.documents.find(document => document.reflection_id === deferred.reflection_id) : undefined,
  }
}

test('one review action saves acknowledgement and confirmation before finding the next eligible reflection', async () => {
  let draft = domain.createPreparationDraft()
  const first = addDocument(draft, 'first.pdf', '1'.repeat(64))
  const done = addDocument(first.draft, 'done.pdf', '2'.repeat(64))
  const deferred = addDocument(done.draft, 'deferred.pdf', '3'.repeat(64))
  const failed = addDocument(deferred.draft, 'failed.pdf', '4'.repeat(64))
  draft = domain.recordExtraction(failed.draft, first.document.reflection_id, 3, [1, 2, 3], 'Reviewed text')
  draft = manuallyPrepare(draft, done.document.reflection_id)
  draft = domain.confirmPreparedText(draft, done.document.reflection_id)
  draft = domain.setDocumentDeferred(draft, deferred.document.reflection_id, true)
  draft = domain.recordExtractionFailure(draft, failed.document.reflection_id, 'Extraction failed', 1)

  let persisted
  let finishSave
  const save = new Promise(resolve => { finishSave = resolve })
  let settled = false
  const confirmation = confirmReviewAndFindNext(draft, first.document.reflection_id, async value => {
    persisted = value
    await save
  }).then(value => { settled = true; return value })
  await Promise.resolve()
  assert.equal(settled, false)
  assert.equal(persisted.documents[0].pseudonymized, true)
  assert.equal(persisted.documents[0].confirmed, true)
  assert.deepEqual(persisted.documents[0].confirmed_pages, [1, 2, 3])
  finishSave()
  const next = await confirmation
  assert.equal(next.reflection_id, failed.document.reflection_id)
  assert.equal(next.extraction_error, 'Extraction failed')
  assert.equal(next.confirmed, false)
  assert.throws(() => domain.createFinalizedPreparation(persisted), /R004/)
})

test('review navigation wraps around and returns no next item when only confirmed or deferred documents remain', async () => {
  let draft = domain.createPreparationDraft()
  const first = addDocument(draft, 'first.pdf', '5'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', '6'.repeat(64))
  const last = addDocument(second.draft, 'last.pdf', '7'.repeat(64))
  draft = domain.recordExtraction(last.draft, last.document.reflection_id, 3, [1, 2, 3], 'Last')
  draft = domain.setDocumentDeferred(draft, second.document.reflection_id, true)
  let saved
  const next = await confirmReviewAndFindNext(draft, last.document.reflection_id, async value => { saved = value })
  assert.equal(next.reflection_id, first.document.reflection_id)
  saved = domain.recordExtraction(saved, first.document.reflection_id, 3, [1, 2, 3], 'First')
  assert.equal(await confirmReviewAndFindNext(saved, first.document.reflection_id, async value => { saved = value }), null)
  assert.equal(saved.documents[2].confirmed, true)
  assert.equal(domain.createFinalizedPreparation(saved).pending_finalization.bundle.reflections.length, 2)
})

test('invalid reviews and failed persistence cannot produce a navigation result', async () => {
  const added = addDocument(domain.createPreparationDraft())
  let saves = 0
  await assert.rejects(confirmReviewAndFindNext(added.draft, added.document.reflection_id, async () => { saves++ }), /Extrahieren/)
  assert.equal(saves, 0)
  const extracted = domain.recordExtraction(added.draft, added.document.reflection_id, 3, [1, 2, 3], 'Text')
  await assert.rejects(confirmReviewAndFindNext(extracted, added.document.reflection_id, async () => {
    throw new Error('Storage unavailable')
  }), /Storage unavailable/)
  const failed = domain.recordExtractionFailure(extracted, added.document.reflection_id, 'PDF failed')
  await assert.rejects(confirmReviewAndFindNext(failed, added.document.reflection_id, async () => { saves++ }), /Extraktionsfehler/)
  assert.equal(saves, 0)
})

test('a failed confirmation save resumes navigation only after a successful retry', async () => {
  entries.clear()
  writeFailure = null
  const store = new PreparationStore(storage)
  assert.equal(await store.acquireEditing(), true)
  const first = addDocument(await store.initialize(), 'first.pdf', 'a'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', 'b'.repeat(64))
  let draft = domain.recordExtraction(second.draft, first.document.reflection_id, 3, [1, 2, 3], 'Text')
  let intent
  writeFailure = new Error('Storage unavailable')
  await assert.rejects(confirmReviewAndFindNext(draft, first.document.reflection_id, async value => {
    draft = value
    intent = { draftId: value.draft_id, revision: value.revision, reflectionId: first.document.reflection_id }
    await store.save(value)
  }), /Storage unavailable/)
  await assert.rejects(retryReviewSave(() => store.retry(), () => draft, () => first.document.reflection_id, intent), /Storage unavailable/)
  writeFailure = null
  let release
  const gate = new Promise(resolve => { release = resolve })
  let settled = false
  const retrying = retryReviewSave(async () => { await gate; await store.retry() }, () => draft, () => first.document.reflection_id, intent)
    .then(value => { settled = true; return value })
  await Promise.resolve()
  assert.equal(settled, false)
  release()
  const continuation = await retrying
  assert.equal(continuation.confirmed.reflection_id, first.document.reflection_id)
  assert.equal(continuation.next.reflection_id, second.document.reflection_id)
  assert.equal((await store.load()).documents[0].confirmed, true)
  await store.releaseEditing()
})

test('unrelated retries and changed confirmation drafts do not resume review navigation', async () => {
  const first = addDocument(domain.createPreparationDraft(), 'first.pdf', 'c'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', 'd'.repeat(64))
  let draft = domain.recordExtraction(second.draft, first.document.reflection_id, 3, [1, 2, 3], 'Text')
  let intent
  await assert.rejects(confirmReviewAndFindNext(draft, first.document.reflection_id, async value => {
    draft = value
    intent = { draftId: value.draft_id, revision: value.revision, reflectionId: first.document.reflection_id }
    throw new Error('Storage unavailable')
  }), /Storage unavailable/)
  let retried = 0
  const retry = async () => { retried++ }
  assert.equal(await retryReviewSave(retry, () => draft, () => first.document.reflection_id, null), null)
  assert.equal(await retryReviewSave(retry, () => draft, () => second.document.reflection_id, intent), null)
  const changedText = domain.updatePreparedText(draft, first.document.reflection_id, 'Changed')
  assert.equal(await retryReviewSave(retry, () => changedText, () => first.document.reflection_id, intent), null)
  const changedPages = domain.setDocumentPageSelection(draft, first.document.reflection_id, { mode: 'range', start: 2, end: 3 })
  assert.equal(await retryReviewSave(retry, () => changedPages, () => first.document.reflection_id, intent), null)
  let selected = first.document.reflection_id
  assert.equal(await retryReviewSave(async () => { selected = second.document.reflection_id }, () => draft, () => selected, intent), null)
  assert.equal(retried, 4)
})

test('outdated confirmations remain outstanding for navigation', async () => {
  const first = addDocument(domain.createPreparationDraft(), 'first.pdf', 'e'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', 'f'.repeat(64))
  let draft = domain.recordExtraction(second.draft, first.document.reflection_id, 3, [1, 2, 3], 'First')
  draft = domain.confirmPreparedText(manuallyPrepare(draft, second.document.reflection_id), second.document.reflection_id)
  draft = domain.parsePreparationDraft({
    ...draft,
    documents: draft.documents.map(document => document.reflection_id === second.document.reflection_id
      ? { ...document, confirmed_pages: [1] } : document),
  })
  const next = await confirmReviewAndFindNext(draft, first.document.reflection_id, async () => {})
  assert.equal(next.reflection_id, second.document.reflection_id)
  assert.equal(next.confirmed, true)
})

test('blank or whitespace-only review text cannot be confirmed', () => {
  const added = addDocument(domain.createPreparationDraft())
  let draft = domain.recordExtraction(added.draft, added.document.reflection_id, 3, [1, 2, 3], 'Text')
  assert.equal(canConfirmReview(draft, draft.documents[0]), true)
  for (const text of ['', ' \n\t']) {
    draft = domain.updatePreparedText(draft, added.document.reflection_id, text)
    assert.equal(canConfirmReview(draft, draft.documents[0]), false)
    const acknowledged = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
    assert.throws(() => domain.confirmPreparedText(acknowledged, added.document.reflection_id), /darf nicht leer sein/)
  }
})

test('progress separates confirmed, deferred, outstanding and unsaved confirmations', () => {
  const first = addDocument(domain.createPreparationDraft(), 'first.pdf', '1'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', '2'.repeat(64))
  const third = addDocument(second.draft, 'third.pdf', '3'.repeat(64))
  let draft = domain.confirmPreparedText(manuallyPrepare(third.draft, first.document.reflection_id), first.document.reflection_id)
  draft = domain.setDocumentDeferred(draft, second.document.reflection_id, true)
  draft = domain.recordExtractionFailure(draft, third.document.reflection_id, 'Extraction failed', 1)
  const none = new Set()
  assert.deepEqual(reviewProgress(draft, none), { confirmed: 1, deferred: 1, outstanding: 1, total: 3 })
  assert.equal(reviewStatus(draft, draft.documents[2], none), 'failed')
  assert.equal(findNextReview(draft, first.document.reflection_id).reflection_id, third.document.reflection_id)
  assert.equal(findNextReview(draft, third.document.reflection_id).reflection_id, third.document.reflection_id)
  assert.deepEqual(reviewProgress(draft, new Set([first.document.reflection_id])), { confirmed: 0, deferred: 1, outstanding: 2, total: 3 })
  assert.equal(reviewStatus(draft, draft.documents[0], new Set([first.document.reflection_id])), 'unsaved')
  draft = domain.setDocumentDeferred(draft, first.document.reflection_id, true)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set([first.document.reflection_id])), 'deferred')
  draft = domain.setDocumentDeferred(draft, first.document.reflection_id, false)
  assert.equal(reviewStatus(draft, draft.documents[0], none), 'confirmed')
})

test('a failed confirmation save is outstanding until persistence recovers', async () => {
  entries.clear()
  writeFailure = null
  let state = 'saved'
  const unsaved = new Set()
  const store = new PreparationStore(storage, next => {
    state = next
    if (next === 'saved') unsaved.clear()
  })
  assert.equal(await store.acquireEditing(), true)
  const added = addDocument(await store.initialize())
  let draft = domain.recordExtraction(added.draft, added.document.reflection_id, 3, [1, 2, 3], 'Text')
  writeFailure = new Error('Storage unavailable')
  await assert.rejects(confirmReviewAndFindNext(draft, added.document.reflection_id, async next => {
    draft = next
    unsaved.add(added.document.reflection_id)
    await store.save(next)
  }), /Storage unavailable/)
  assert.equal(state, 'failed')
  assert.equal(reviewStatus(draft, draft.documents[0], unsaved), 'unsaved')
  assert.equal(reviewProgress(draft, unsaved).confirmed, 0)
  writeFailure = null
  await store.retry()
  assert.equal(state, 'saved')
  assert.equal(reviewStatus(draft, draft.documents[0], unsaved), 'confirmed')
  assert.equal(reviewProgress(draft, unsaved).confirmed, 1)
  await store.releaseEditing()
})

test('readiness follows finalization validation for empty, deferred, outstanding and frozen batches', () => {
  const empty = domain.createPreparationDraft()
  assert.deepEqual(reviewProgress(empty, new Set()), { confirmed: 0, deferred: 0, outstanding: 0, total: 0 })
  assert.match(domain.preparationFinalizationError(empty), /mindestens eine bestätigte/)
  assert.throws(() => domain.createFinalizedPreparation(empty), /mindestens eine bestätigte/)
  const first = addDocument(empty, 'first.pdf', '4'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', '5'.repeat(64))
  let draft = domain.setDocumentDeferred(second.draft, first.document.reflection_id, true)
  draft = domain.setDocumentDeferred(draft, second.document.reflection_id, true)
  assert.deepEqual(reviewProgress(draft, new Set()), { confirmed: 0, deferred: 2, outstanding: 0, total: 2 })
  assert.match(domain.preparationFinalizationError(draft), /mindestens eine bestätigte/)
  assert.throws(() => domain.createFinalizedPreparation(draft), /mindestens eine bestätigte/)
  draft = domain.setDocumentDeferred(draft, first.document.reflection_id, false)
  assert.match(domain.preparationFinalizationError(draft), /R001/)
  assert.throws(() => domain.createFinalizedPreparation(draft), /R001/)
  draft = domain.confirmPreparedText(manuallyPrepare(draft, first.document.reflection_id), first.document.reflection_id)
  assert.equal(domain.preparationFinalizationError(draft), null)
  assert.deepEqual(reviewProgress(draft, new Set()), { confirmed: 1, deferred: 1, outstanding: 0, total: 2 })
  const frozen = domain.createFinalizedPreparation(draft)
  assert.equal(domain.preparationFinalizationError(frozen), null)
  assert.equal(domain.createFinalizedPreparation(frozen), frozen)
  draft = domain.setDocumentDeferred(draft, second.document.reflection_id, false)
  assert.match(domain.preparationFinalizationError(draft), /R002/)
})

test('editing, page changes, failed extraction and recovery update readiness and status', () => {
  const added = addDocument(domain.createPreparationDraft())
  let draft = domain.confirmPreparedText(manuallyPrepare(added.draft, added.document.reflection_id), added.document.reflection_id)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'confirmed')
  draft = domain.updatePreparedText(draft, added.document.reflection_id, 'Changed text')
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'outstanding')
  assert.match(domain.preparationFinalizationError(draft), /R001/)
  draft = domain.confirmPreparedText(domain.setDocumentPseudonymized(draft, added.document.reflection_id, true), added.document.reflection_id)
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'range', start: 2, end: 3 })
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'outdated')
  draft = domain.recordExtractionFailure(draft, added.document.reflection_id, 'Failed', 3)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'failed')
  draft = domain.setDocumentDeferred(draft, added.document.reflection_id, true)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'deferred')
  draft = domain.setDocumentDeferred(draft, added.document.reflection_id, false)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'failed')
})

test('a failed extraction cannot be finalized even with an inconsistent stored confirmation', () => {
  const added = addDocument(domain.createPreparationDraft())
  let draft = domain.confirmPreparedText(manuallyPrepare(added.draft, added.document.reflection_id), added.document.reflection_id)
  draft = domain.parsePreparationDraft({ ...draft, documents: [{ ...draft.documents[0], extraction_error: 'Failed' }] })
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'failed')
  assert.match(domain.preparationFinalizationError(draft), /Extraktionsfehler/)
  assert.throws(() => domain.createFinalizedPreparation(draft), /Extraktionsfehler/)
})

test('confirmation and readiness enforce the bundle text limit using Unicode code points', () => {
  const added = addDocument(domain.createPreparationDraft())
  for (const character of ['a', '😀']) {
    let draft = domain.recordExtraction(added.draft, added.document.reflection_id, 1, [1], character.repeat(100000))
    assert.equal(canConfirmReview(draft, draft.documents[0]), true)
    draft = domain.confirmPreparedText(domain.setDocumentPseudonymized(draft, added.document.reflection_id, true), added.document.reflection_id)
    assert.equal(domain.preparationFinalizationError(draft), null)
    assert.equal(domain.createFinalizedPreparation(draft).pending_finalization.bundle.reflections[0].prepared_text, character.repeat(100000))
    const legacy = domain.parsePreparationDraft({
      ...draft, documents: [{ ...draft.documents[0], prepared_text: character.repeat(100001) }],
    })
    assert.equal(reviewStatus(legacy, legacy.documents[0], new Set()), 'outstanding')
    assert.equal(findNextReview(legacy, legacy.documents[0].reflection_id).reflection_id, legacy.documents[0].reflection_id)
    assert.match(domain.preparationFinalizationError(legacy), /zu lang/)
    draft = domain.updatePreparedText(draft, added.document.reflection_id, character.repeat(100001))
    assert.equal(canConfirmReview(draft, draft.documents[0]), false)
    assert.match(domain.preparedTextError(draft.documents[0]), /zu lang.*100.000/)
    assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'outstanding')
    assert.deepEqual(reviewProgress(draft, new Set()), { confirmed: 0, deferred: 0, outstanding: 1, total: 1 })
    assert.match(domain.preparationFinalizationError(draft), /zu lang/)
    const acknowledged = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
    assert.throws(() => domain.confirmPreparedText(acknowledged, added.document.reflection_id), /zu lang/)
    assert.throws(() => domain.createFinalizedPreparation(draft), /zu lang/)
    assert.equal(draft.documents[0].prepared_text, character.repeat(100001))
  }
})

test('draft document limit bounds active bundle size, including deferred documents', () => {
  const added = addDocument(domain.createPreparationDraft())
  const ready = domain.confirmPreparedText(manuallyPrepare(added.draft, added.document.reflection_id), added.document.reflection_id)
  const documents = Array.from({ length: 1000 }, (_, index) => ({
    ...ready.documents[0],
    reflection_id: crypto.randomUUID(),
    reflection_label: `R${String(index + 1).padStart(3, '0')}`,
    content_sha256: index.toString(16).padStart(64, '0'),
  }))
  const draft = domain.parsePreparationDraft({ ...ready, documents, next_label: 1001 })
  assert.equal(domain.preparationFinalizationError(draft), null)
  assert.equal(domain.createFinalizedPreparation(draft).pending_finalization.bundle.reflections.length, 1000)
  const deferred = domain.setDocumentDeferred(draft, documents[0].reflection_id, true)
  assert.equal(domain.createFinalizedPreparation(deferred).pending_finalization.bundle.reflections.length, 999)
  assert.throws(() => addDocument(deferred, 'extra.pdf', 'f'.repeat(64)), /höchstens 1.000/)
  assert.throws(() => domain.parsePreparationDraft({ ...draft, documents: [...documents, documents[0]] }), /ungültig/)
})

test('validation feedback is derived and resolves without clearing unrelated reflection errors', () => {
  const first = addDocument(domain.createPreparationDraft(), 'first.pdf', '6'.repeat(64))
  const second = addDocument(first.draft, 'second.pdf', '7'.repeat(64))
  let draft = domain.recordExtractionFailure(second.draft, first.document.reflection_id, 'Failed', 3)
  draft = domain.recordExtractionFailure(draft, second.document.reflection_id, 'Failed too', 3)
  const errors = { [first.document.reflection_id]: 'First error', [second.document.reflection_id]: 'Second error' }
  assert.deepEqual(unresolvedReviewErrors(draft, errors), errors)
  draft = domain.setDocumentDeferred(draft, second.document.reflection_id, true)
  assert.deepEqual(unresolvedReviewErrors(draft, errors), errors)
  draft = domain.setDocumentDeferred(draft, second.document.reflection_id, false)
  assert.match(domain.preparationFinalizationError(draft), /R001/)
  draft = domain.recordExtraction(draft, first.document.reflection_id, 3, [1, 2, 3], 'Text')
  draft = domain.confirmPreparedText(domain.setDocumentPseudonymized(draft, first.document.reflection_id, true), first.document.reflection_id)
  assert.deepEqual(unresolvedReviewErrors(draft, errors), { [second.document.reflection_id]: 'Second error' })
  assert.match(domain.preparationFinalizationError(draft), /R002/)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'confirmed')
})

test('effective page selection changes invalidate confirmation until matching re-extraction', () => {
  let draft = domain.createPreparationDraft()
  const added = addDocument(draft)
  draft = manuallyPrepare(added.draft, added.document.reflection_id)
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  assert.equal(draft.documents[0].confirmed, true)

  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'range', start: 2, end: 3 })
  assert.equal(draft.documents[0].confirmed, false)
  assert.equal(domain.isDocumentSelectionFresh(draft, draft.documents[0]), false)
  assert.throws(() => domain.confirmPreparedText(draft, added.document.reflection_id), /Seitenauswahl hat sich geändert/)

  assert.throws(() => domain.recordExtraction(draft, added.document.reflection_id, 3, [2, 3], 'Neue Seitenauswahl'), /manuelle Textkorrekturen überschreiben/)
  draft = domain.recordExtraction(draft, added.document.reflection_id, 3, [2, 3], 'Neue Seitenauswahl', true)
  assert.equal(domain.isDocumentSelectionFresh(draft, draft.documents[0]), true)
  assert.throws(() => domain.confirmPreparedText(draft, added.document.reflection_id), /pseudonymisiert/)
  draft = domain.updatePreparedText(draft, added.document.reflection_id, 'Manuell korrigierter neuer Text')
  assert.equal(draft.documents[0].pseudonymized, false)
  draft = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
  assert.equal(domain.confirmPreparedText(draft, added.document.reflection_id).documents[0].confirmed, true)
})

test('one-page inherited selection requires explicit correction and preserves unrelated failures', () => {
  let draft = domain.setBatchPageSelection(domain.createPreparationDraft(), { mode: 'skip_first' })
  const added = addDocument(draft)
  draft = domain.recordPageSelectionFailure(added.draft, added.document.reflection_id, 1)
  assert.match(domain.pageSelectionError(draft, draft.documents[0]), /nur eine Seite/)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'invalid-selection')
  assert.equal(canAutoExtract(draft, draft.documents[0]), false)
  assert.equal(draft.documents[0].prepared_text, '')
  assert.equal(draft.documents[0].page_selection_override, null)
  const excessiveRange = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'range', start: 1, end: 2 })
  assert.match(domain.pageSelectionError(excessiveRange, excessiveRange.documents[0]), /nur Seite 1/)
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'all' })
  assert.equal(domain.pageSelectionError(draft, draft.documents[0]), null)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'not-extracted')
  assert.equal(canAutoExtract(draft, draft.documents[0]), true)
  assert.match(domain.preparationFinalizationError(draft), /R001/)
  draft = domain.recordExtraction(draft, added.document.reflection_id, 1, [1], 'Unicode α')
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'outstanding')
  assert.equal(draft.documents[0].confirmed, false)
  draft = domain.setBatchPageSelection(draft, { mode: 'range', start: 2, end: 3 })
  assert.equal(domain.pageSelectionError(draft, draft.documents[0]), null)
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, null)
  assert.match(domain.pageSelectionError(draft, draft.documents[0]), /nur eine Seite/)
  draft = domain.recordExtractionFailure(draft, added.document.reflection_id, 'Unrelated PDF error', 1)
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'all' })
  assert.equal(draft.documents[0].extraction_error, 'Unrelated PDF error')
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'failed')
})

test('legacy selection failures clear only when the effective selection becomes valid', () => {
  const added = addDocument(domain.setBatchPageSelection(domain.createPreparationDraft(), { mode: 'skip_first' }))
  let draft = domain.recordExtractionFailure(added.draft, added.document.reflection_id, 'Der Seitenbereich muss zwischen 1 und 1 liegen.', 1)
  const alreadyCorrected = domain.parsePreparationDraft({
    ...draft, documents: [{ ...draft.documents[0], page_selection_override: { mode: 'all' } }],
  })
  assert.equal(domain.pageSelectionError(alreadyCorrected, alreadyCorrected.documents[0]), null)
  assert.equal(reviewStatus(alreadyCorrected, alreadyCorrected.documents[0], new Set()), 'not-extracted')
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'range', start: 2, end: 3 })
  assert.match(domain.pageSelectionError(draft, draft.documents[0]), /nur eine Seite/)
  assert.ok(draft.documents[0].extraction_error)
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'all' })
  assert.equal(draft.documents[0].extraction_error, null)
  assert.equal(reviewStatus(draft, draft.documents[0], new Set()), 'not-extracted')
})

test('automatic extraction excludes unsupported files and any previously prepared text', () => {
  const added = addDocument(domain.createPreparationDraft())
  let draft = domain.recordPageSelectionFailure(added.draft, added.document.reflection_id, 1)
  assert.equal(canAutoExtract(draft, draft.documents[0]), true)
  for (const [message, kind] of [
    ['Das PDF ist passwortgeschützt und kann hier nicht verarbeitet werden.', 'password'],
    ['Auf den ausgewählten Seiten wurde kein Text gefunden. Bilddateien und Scans ohne Textebene werden nicht per OCR erkannt.', 'empty'],
    ['Die PDF-Datei ist beschädigt oder ungültig.', 'invalid'],
    ['Unexpected failure', 'other'],
  ]) {
    const failed = domain.recordExtractionFailure(draft, added.document.reflection_id, message, 1)
    assert.equal(extractionFailureKind(failed.documents[0]), kind)
    assert.equal(canAutoExtract(failed, failed.documents[0]), false)
    assert.equal(canAutoExtract(failed, failed.documents[0], true), kind === 'empty')
  }
  const deferred = domain.setDocumentDeferred(draft, added.document.reflection_id, true)
  assert.equal(canAutoExtract(deferred, deferred.documents[0]), false)
  draft = domain.recordExtraction(draft, added.document.reflection_id, 1, [1], 'Original')
  assert.equal(canAutoExtract(draft, draft.documents[0]), false)
  draft = domain.confirmPreparedText(domain.setDocumentPseudonymized(draft, added.document.reflection_id, true), added.document.reflection_id)
  assert.equal(canAutoExtract(draft, draft.documents[0]), false)
  assert.throws(() => domain.recordExtraction(draft, added.document.reflection_id, 1, [1], 'Replacement'), /vorbereiteten Text überschreiben/)
  assert.equal(draft.documents[0].prepared_text, 'Original')
  assert.equal(draft.documents[0].confirmed, true)
  draft = domain.updatePreparedText(draft, added.document.reflection_id, '')
  assert.equal(canAutoExtract(draft, draft.documents[0]), false)
})

test('page selection with the same effective pages preserves confirmation', () => {
  let draft = domain.createPreparationDraft()
  const added = addDocument(draft)
  assert.equal(added.draft.documents[0].reflection_id, added.document.reflection_id)
  draft = manuallyPrepare(added.draft, added.document.reflection_id, [1, 2, 3])
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  draft = domain.setDocumentPageSelection(draft, added.document.reflection_id, { mode: 'range', start: 1, end: 3 })
  assert.equal(draft.documents[0].confirmed, true)
})

test('confirmation freshness matches the pages required by finalization', () => {
  const added = addDocument(domain.createPreparationDraft())
  let draft = domain.confirmPreparedText(manuallyPrepare(added.draft, added.document.reflection_id), added.document.reflection_id)
  assert.equal(domain.isDocumentConfirmationFresh(draft, draft.documents[0]), true)
  draft = domain.parsePreparationDraft({
    ...draft,
    documents: [{ ...draft.documents[0], confirmed_pages: [1] }],
  })
  assert.equal(domain.isDocumentConfirmationFresh(draft, draft.documents[0]), false)
  assert.throws(() => domain.createFinalizedPreparation(draft), /aktuellen Seitenauswahl/)
})

test('unchanged extracted text can be reviewed and confirmed; later edits invalidate confirmation', () => {
  let draft = domain.createPreparationDraft()
  const added = addDocument(draft)
  draft = domain.recordExtraction(added.draft, added.document.reflection_id, 3, [1, 2, 3], 'Bereits pseudonymisierter Text')
  assert.equal(draft.documents[0].manually_edited, false)
  assert.throws(() => domain.confirmPreparedText(draft, added.document.reflection_id), /pseudonymisiert/)

  draft = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  assert.equal(draft.documents[0].confirmed, true)
  assert.equal(draft.documents[0].prepared_text, 'Bereits pseudonymisierter Text')

  draft = domain.updatePreparedText(draft, added.document.reflection_id, 'Nachträglich korrigierter Text')
  assert.equal(draft.documents[0].confirmed, false)
  assert.equal(draft.documents[0].pseudonymized, false)
  assert.throws(() => domain.confirmPreparedText(draft, added.document.reflection_id), /pseudonymisiert/)
})

test('finalization freezes stable reflection IDs and escapes confidential CSV cells', () => {
  let draft = domain.createPreparationDraft()
  const added = addDocument(draft, '=HYPERLINK("https://example.invalid")', 'b'.repeat(64))
  draft = manuallyPrepare(added.draft, added.document.reflection_id)
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  const deferred = addDocument(draft, 'later.pdf', 'e'.repeat(64))
  draft = domain.setDocumentDeferred(deferred.draft, deferred.document.reflection_id, true)

  const snapshot = domain.createFinalizedPreparation(draft, '2026-01-02T03:04:05.000Z')
  assert.equal(snapshot.pending_finalization.bundle.reflections[0].reflection_id, added.document.reflection_id)
  assert.equal(domain.createFinalizedPreparation(snapshot), snapshot)
  const csv = domain.mappingCsv(snapshot.pending_finalization)
  assert.ok(csv.startsWith('\uFEFF"bundle_id","reflection_id","reflection_label","original_filename"\r\n'))
  assert.ok(csv.includes(`"'=HYPERLINK(""https://example.invalid"")"`))

  draft = domain.markMappingSaved(snapshot)
  draft = domain.markWorkspaceImportSucceeded(draft)
  assert.equal(domain.canCompleteFinalization(draft), true)
  draft = domain.completeFinalization(draft)
  assert.deepEqual(draft.documents.map(document => document.reflection_id), [deferred.document.reflection_id])
  assert.equal(draft.pending_finalization, null)
})

test('JSON-only finalization requires both acknowledgements, preserves deferred files and retries cleanup', async () => {
  entries.clear()
  writeFailure = null
  const store = new PreparationStore(storage)
  assert.equal(await store.acquireEditing(), true)
  let draft = await store.initialize()
  const added = addDocument(draft, 'prepared.pdf', 'f'.repeat(64))
  draft = domain.recordExtraction(added.draft, added.document.reflection_id, 2, [1, 2], 'Bereits anonymisierter Text')
  draft = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  const deferred = addDocument(draft, 'deferred.pdf', '1'.repeat(64))
  draft = domain.setDocumentDeferred(deferred.draft, deferred.document.reflection_id, true)
  draft = domain.createFinalizedPreparation(draft)
  const frozenBundleId = draft.pending_finalization.bundle.bundle_id
  await store.save(draft)

  draft = domain.markBundleSaved(draft)
  assert.equal(domain.canCompleteFinalization(draft), false)
  await store.save(draft)
  assert.equal(domain.parsePreparationDraft({
    ...draft,
    pending_finalization: { ...draft.pending_finalization, bundle_saved: undefined },
  }).pending_finalization.bundle_saved, false)

  draft = domain.markMappingSaved(draft)
  assert.equal(domain.canCompleteFinalization(draft), true)
  assert.equal(draft.pending_finalization.workspace_imported, false)
  assert.equal(draft.pending_finalization.bundle.bundle_id, frozenBundleId)
  assert.ok([...entries.keys()].every(key => key.startsWith(PREPARATION_PREFIX)))

  writeFailure = new Error('QuotaExceededError during JSON-only cleanup')
  await assert.rejects(store.save(domain.completeFinalization(draft)), /QuotaExceededError/)
  writeFailure = null
  await store.retry()
  const recovered = await store.load()
  assert.equal(recovered.pending_finalization, null)
  assert.deepEqual(recovered.documents.map(document => document.reflection_id), [deferred.document.reflection_id])
  await store.releaseEditing()
})

test('import-marker failures retry the exact pending state and never clean up before persisted transfer acknowledgement', async () => {
  entries.clear()
  writeFailure = null
  const store = new PreparationStore(storage)
  const receipts = memoryReceiptStorage()
  assert.equal(await store.acquireEditing(), true)
  const { draft } = await createPersistedFinalization(store, false)
  const bundleId = draft.pending_finalization.bundle.bundle_id

  writeFailure = new Error('Injected import-marker failure')
  await assert.rejects(finalization.persistWorkspaceImportSucceeded(store, draft.draft_id, bundleId), /Injected import-marker failure/)
  await assert.rejects(finalization.completePersistedWorkspaceTransfer(store, receipts, draft.draft_id, bundleId), /Paketübertragung ist noch nicht gespeichert/)
  assert.equal((await store.load()).pending_finalization.workspace_imported, false)
  assert.equal((await store.load()).documents.length, 1)
  assert.equal(receipts.value, undefined)

  await assert.rejects(store.retry(), /Injected import-marker failure/)
  assert.equal((await store.load()).pending_finalization.workspace_imported, false)
  assert.equal((await store.load()).documents.length, 1)

  writeFailure = null
  await store.retry()
  const persisted = await finalization.persistWorkspaceImportSucceeded(store, draft.draft_id, bundleId)
  assert.equal(persisted.pending_finalization.workspace_imported, true)
  assert.equal(domain.canCompleteFinalization(persisted), true)
  await store.releaseEditing()
})

test('persisted transfer recovery finishes cleanup after reload and preserves deferred records', async () => {
  entries.clear()
  writeFailure = null
  const receipts = memoryReceiptStorage()
  const first = new PreparationStore(storage)
  assert.equal(await first.acquireEditing(), true)
  const { draft, deferred } = await createPersistedFinalization(first)
  const bundleId = draft.pending_finalization.bundle.bundle_id
  await finalization.persistWorkspaceImportSucceeded(first, draft.draft_id, bundleId)

  writeFailure = new Error('Injected cleanup failure')
  await assert.rejects(finalization.completePersistedWorkspaceTransfer(first, receipts, draft.draft_id, bundleId), /Injected cleanup failure/)
  assert.equal((await first.load()).pending_finalization.workspace_imported, true)
  assert.equal((await first.load()).documents.length, 2)
  assert.equal(receipts.value.bundle_id, bundleId)
  await assert.rejects(first.releaseEditing(), /Injected cleanup failure/)

  writeFailure = null
  const afterReload = new PreparationStore(storage)
  assert.equal(await afterReload.acquireEditing(), true)
  const recovered = await finalization.recoverPersistedWorkspaceTransfer(afterReload, receipts)
  assert.ok(recovered)
  assert.equal(recovered.draft.pending_finalization, null)
  assert.deepEqual(recovered.draft.documents, [deferred])
  assert.equal(recovered.receipt.bundle_id, bundleId)
  await afterReload.releaseEditing()

  const afterCleanupReload = new PreparationStore(storage)
  assert.equal(await afterCleanupReload.acquireEditing(), true)
  const durableReceipt = await finalization.recoverPersistedWorkspaceTransfer(afterCleanupReload, receipts)
  assert.deepEqual(durableReceipt, recovered)
  await afterCleanupReload.releaseEditing()
})

test('read-only and interrupted startup cannot clean or authorize navigation until the preparation lock is held', async () => {
  entries.clear()
  writeFailure = null
  lockHeld = false
  const receipts = memoryReceiptStorage()
  const writer = new PreparationStore(storage)
  assert.equal(await writer.acquireEditing(), true)
  const { draft } = await createPersistedFinalization(writer, false)
  const bundleId = draft.pending_finalization.bundle.bundle_id
  await finalization.persistWorkspaceImportSucceeded(writer, draft.draft_id, bundleId)
  await writer.releaseEditing()

  lockHeld = true
  const reader = new PreparationStore(storage)
  assert.equal(await reader.acquireEditing(), false)
  assert.equal(reader.canEdit, false)
  const writesBeforeReadOnlyRecovery = sessionWriteCount
  assert.equal(await finalization.recoverPersistedWorkspaceTransfer(reader, receipts), undefined)
  await assert.rejects(
    finalization.completePersistedWorkspaceTransfer(reader, receipts, draft.draft_id, bundleId),
    /schreibgeschützt/,
  )
  assert.equal(sessionWriteCount, writesBeforeReadOnlyRecovery)
  assert.equal(receipts.value, undefined)
  assert.equal((await reader.load()).pending_finalization.workspace_imported, true)
  assert.equal((await reader.load()).documents.length, 1)

  lockHeld = false
  assert.equal(await reader.acquireEditing(), true)
  await reader.releaseEditing()
  const writesBeforeInterruptedRecovery = sessionWriteCount
  assert.equal(await finalization.recoverPersistedWorkspaceTransfer(reader, receipts), undefined)
  assert.equal(sessionWriteCount, writesBeforeInterruptedRecovery)
  assert.equal((await reader.load()).pending_finalization.workspace_imported, true)

  assert.equal(await reader.acquireEditing(), true)
  const recovered = await finalization.recoverPersistedWorkspaceTransfer(reader, receipts)
  assert.ok(recovered)
  assert.equal(recovered.draft.pending_finalization, null)
  assert.equal(recovered.draft.documents.length, 0)
  assert.equal(recovered.receipt.bundle_id, bundleId)
  await reader.releaseEditing()
})

test('stale transfer receipts and unacknowledged imports never authorize cleanup or navigation', async () => {
  entries.clear()
  writeFailure = null
  const store = new PreparationStore(storage)
  const receipts = memoryReceiptStorage()
  assert.equal(await store.acquireEditing(), true)
  const { draft } = await createPersistedFinalization(store, false)
  const staleReceipt = {
    draft_id: draft.draft_id,
    bundle_id: 'stale-bundle',
    completion_revision: draft.revision,
  }
  await receipts.write(staleReceipt)
  assert.equal(await finalization.recoverPersistedWorkspaceTransfer(store, receipts), undefined)
  assert.equal(receipts.value, undefined)
  assert.equal((await store.load()).pending_finalization.workspace_imported, false)
  assert.equal((await store.load()).documents.length, 1)
  await store.releaseEditing()
})

test('JSON acknowledgement and cleanup retries stay on preparation and preserve deferred records', async () => {
  entries.clear()
  writeFailure = null
  const store = new PreparationStore(storage)
  const receipts = memoryReceiptStorage()
  assert.equal(await store.acquireEditing(), true)
  const { draft, deferred } = await createPersistedFinalization(store)
  const bundleId = draft.pending_finalization.bundle.bundle_id

  const acknowledged = domain.markBundleSaved(draft)
  writeFailure = new Error('Injected JSON acknowledgement failure')
  await assert.rejects(store.save(acknowledged), /Injected JSON acknowledgement failure/)
  assert.equal((await store.load()).pending_finalization.bundle_saved, false)
  await assert.rejects(store.retry(), /Injected JSON acknowledgement failure/)
  assert.equal((await store.load()).pending_finalization.bundle_saved, false)
  writeFailure = null
  await store.retry()
  const persistedAcknowledgement = await store.load()
  assert.equal(persistedAcknowledgement.pending_finalization.bundle_saved, true)
  assert.equal(persistedAcknowledgement.pending_finalization.workspace_imported, false)

  writeFailure = new Error('Injected JSON cleanup failure')
  await assert.rejects(finalization.completePersistedJsonFinalization(store, draft.draft_id, bundleId), /Injected JSON cleanup failure/)
  assert.equal((await store.load()).pending_finalization.bundle_saved, true)
  assert.equal(receipts.value, undefined)
  await assert.rejects(store.releaseEditing(), /Injected JSON cleanup failure/)

  writeFailure = null
  const afterReload = new PreparationStore(storage)
  assert.equal(await afterReload.acquireEditing(), true)
  const completed = await finalization.completePersistedJsonFinalization(afterReload, draft.draft_id, bundleId)
  assert.equal(completed.pending_finalization, null)
  assert.deepEqual(completed.documents, [deferred])
  assert.equal(await finalization.recoverPersistedWorkspaceTransfer(afterReload, receipts), undefined)
  await afterReload.releaseEditing()
})

test('duplicate PDF hashes and invalid page selections are rejected', () => {
  const added = addDocument(domain.createPreparationDraft())
  assert.throws(() => addDocument(added.draft, 'copy.pdf', 'a'.repeat(64)), /already|enthalten/)
  assert.deepEqual(domain.resolvePageSelection({ mode: 'skip_first' }, 3), [2, 3])
  assert.throws(() => domain.resolvePageSelection({ mode: 'skip_first' }, 1), /Seitenbereich/)
  assert.throws(() => domain.resolvePageSelection({ mode: 'range', start: 2, end: 4 }, 3), /Seitenbereich/)
})

test('preparation persistence recovers namespaced drafts and retains failed writes for retry', async () => {
  entries.clear()
  writeFailure = null
  const first = new PreparationStore(storage)
  assert.equal(await first.acquireEditing(), true)
  let draft = await first.initialize()
  const added = addDocument(draft)
  draft = added.draft
  await first.save(draft)
  assert.ok([...entries.keys()].every(key => key.startsWith(PREPARATION_PREFIX)))
  assert.ok([...entries.keys()].every(key => !key.startsWith('g1.1::')))
  await first.releaseEditing()

  const second = new PreparationStore(storage)
  assert.equal(await second.acquireEditing(), true)
  const recovered = await second.load()
  assert.equal(recovered.documents[0].reflection_id, added.document.reflection_id)
  writeFailure = new Error('QuotaExceededError')
  const revised = domain.setDocumentDeferred(recovered, added.document.reflection_id, true)
  await assert.rejects(second.save(revised), /QuotaExceededError/)
  assert.equal((await second.load()).documents[0].deferred, false)
  writeFailure = null
  await second.retry()
  assert.equal((await second.load()).documents[0].deferred, true)
  await second.releaseEditing()
})

test('the preparation lock prevents concurrent editing and unlocks after release', async () => {
  const first = new PreparationStore(storage)
  const second = new PreparationStore(storage)
  assert.equal(await first.acquireEditing(), true)
  assert.equal(await second.acquireEditing(), false)
  await first.releaseEditing()
  assert.equal(await second.acquireEditing(), true)
  await second.releaseEditing()
})

test('a failed post-import cleanup retries the frozen bundle without creating duplicate M4 sessions', async () => {
  entries.clear()
  writeFailure = null
  const firstPreparation = new PreparationStore(storage)
  assert.equal(await firstPreparation.acquireEditing(), true)
  let draft = await firstPreparation.initialize()
  const added = addDocument(draft, 'private-name.pdf', 'c'.repeat(64))
  const deferred = addDocument(added.draft, 'later.pdf', 'd'.repeat(64))
  draft = domain.recordExtraction(deferred.draft, added.document.reflection_id, 3, [1, 2, 3], 'Extrahierter Text')
  draft = domain.setDocumentDeferred(draft, deferred.document.reflection_id, true)
  draft = domain.updatePreparedText(draft, added.document.reflection_id, 'Manuell korrigierter Text')
  draft = domain.setDocumentPseudonymized(draft, added.document.reflection_id, true)
  draft = domain.confirmPreparedText(draft, added.document.reflection_id)
  draft = domain.markMappingSaved(domain.createFinalizedPreparation(draft))
  await firstPreparation.save(draft)
  await firstPreparation.releaseEditing()

  const firstWorkspace = new G11Workspace(storage)
  assert.equal(await firstWorkspace.acquireEditing(), true)
  await firstWorkspace.initialize('L03')
  const firstImport = await firstWorkspace.importBundle(draft.pending_finalization.bundle, crypto.randomUUID())
  assert.equal(firstImport.created, true)
  await firstWorkspace.releaseEditing()
  assert.equal((await firstWorkspace.list()).length, 1)

  const failingCleanup = new PreparationStore(storage)
  assert.equal(await failingCleanup.acquireEditing(), true)
  const persistedDraft = await failingCleanup.load()
  const importedDraft = domain.markWorkspaceImportSucceeded(persistedDraft)
  await failingCleanup.save(importedDraft)
  writeFailure = new Error('QuotaExceededError during cleanup')
  await assert.rejects(failingCleanup.save(domain.completeFinalization(importedDraft)), /QuotaExceededError/)
  assert.equal((await failingCleanup.load()).pending_finalization.workspace_imported, true)
  await assert.rejects(failingCleanup.releaseEditing(), /QuotaExceededError/)

  writeFailure = null
  const recoveredPreparation = new PreparationStore(storage)
  assert.equal(await recoveredPreparation.acquireEditing(), true)
  const recoveredDraft = await recoveredPreparation.load()
  await recoveredPreparation.releaseEditing()
  const retryWorkspace = new G11Workspace(storage)
  assert.equal(await retryWorkspace.acquireEditing(), true)
  await retryWorkspace.recover()
  const duplicateRetry = await retryWorkspace.importBundle(recoveredDraft.pending_finalization.bundle, crypto.randomUUID())
  assert.equal(duplicateRetry.created, false)
  assert.equal((await retryWorkspace.list()).length, 1)
  await retryWorkspace.releaseEditing()
  assert.equal(await recoveredPreparation.acquireEditing(), true)
  await recoveredPreparation.save(domain.completeFinalization(await recoveredPreparation.load()))
  assert.deepEqual((await recoveredPreparation.load()).documents.map(document => document.reflection_id), [deferred.document.reflection_id])
  await recoveredPreparation.releaseEditing()
})
