import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'

const require = createRequire(import.meta.url)
const modulePath = process.env.PREBI_G11_WORKSPACE_MODULE
const compiledLocalModule = `${modulePath.slice(0, modulePath.lastIndexOf('/') + 1)}localSessions.js`
const entries = new Map()
const workspaces = new Set()
let writeFailure
let failWriteWhen
let held = false
let gatedReadKey
let readGate
let onReadStart
let replaceGate
let onReplaceStart

const storage = {
  async readSession(key) {
    if (key === gatedReadKey && readGate) {
      onReadStart?.()
      onReadStart = undefined
      await readGate
    }
    return structuredClone(entries.get(key))
  },
  async writeSession(key, value) {
    if (failWriteWhen?.(key, value)) {
      failWriteWhen = undefined
      throw writeFailure ?? new Error('Synthetic quota failure')
    }
    entries.set(key, structuredClone(value))
  },
  async writeSessionsAtomically(replacements) {
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
  async listSessions(prefix) {
    return [...entries].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value: structuredClone(value) }))
  },
  async replaceSessions(prefix, replacements) {
    onReplaceStart?.()
    onReplaceStart = undefined
    if (replaceGate) await replaceGate
    const next = new Map([...entries].filter(([key]) => !key.startsWith(prefix)))
    for (const entry of replacements) next.set(entry.key, structuredClone(entry.value))
    entries.clear()
    for (const [key, value] of next) entries.set(key, value)
  },
}

require.cache[compiledLocalModule] = {
  id: compiledLocalModule, filename: compiledLocalModule, loaded: true,
  exports: {
    readSession: storage.readSession,
    writeSession: storage.writeSession,
    writeSessionsAtomically: storage.writeSessionsAtomically,
    listSessions: storage.listSessions,
    replaceSessions: storage.replaceSessions,
  },
}

const { G11Workspace, createAutosaver } = require(modulePath)
const { AnalyticsApiError } = require(process.env.PREBI_ANALYTICS_API_MODULE)
const { AnalyticsGenerationCoordinator } = require(process.env.PREBI_ANALYTICS_GENERATION_MODULE)
const { applyAnalyticsReviewDraft, createClassificationDraft } = require(process.env.PREBI_ANALYTICS_REVIEW_DRAFT_MODULE)
const { createGenerationOutcomeSummary } = require(process.env.PREBI_ANALYTICS_REVIEW_PRESENTATION_MODULE)
const contracts = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

const locks = {
  async request(_name, _options, callback) {
    if (held) return callback(null)
    held = true
    try { return await callback({}) }
    finally { held = false }
  },
}
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } })

afterEach(async () => {
  await Promise.all([...workspaces].map(workspace => workspace.releaseEditing()))
  workspaces.clear()
  entries.clear()
  writeFailure = undefined
  failWriteWhen = undefined
  gatedReadKey = undefined
  readGate = undefined
  onReadStart = undefined
  replaceGate = undefined
  onReplaceStart = undefined
})

function artifact(documentId, text) {
  return {
    document_id: documentId,
    original_text: text,
    document_text: text,
    segments: [{
      scope: 'in_scope',
      scope_confidence: 'confirmed',
      scope_explanation: null,
      boundary_uncertainty: null,
      process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
      segment_id: 's1',
      text,
      char_offset_start: 0,
      char_offset_end: Array.from(text).length,
      order: 0,
      edit_history: [],
    }],
    state: 'original',
    metadata: {
      schema_version: '1.0.0',
      codebook_version: '0.1.0',
      prompt_version: '1.1.0',
      model_identifier: 'synthetic-model',
      analysis_timestamp: '2026-11-30T12:00:00.000Z',
    },
    next_segment_number: 2,
  }
}

function generated(documentId, text) {
  return { artifact: artifact(documentId, text), generationBackendCommit: 'b'.repeat(40) }
}

async function setupWorkspace(texts = ['Synthetic reflection one.', 'Synthetic reflection two.']) {
  entries.clear()
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize('synthetic-lecturer')
  const bundle = contracts.createReflectionBundle(
    texts.map((prepared_text, index) => ({ reflection_label: `R${String(index + 1).padStart(3, '0')}`, prepared_text })),
    undefined,
    '2026-11-30T12:00:00.000Z',
  )
  const imported = await workspace.importBundle(bundle, crypto.randomUUID())
  return { workspace, sessions: await workspace.list(), imported }
}

function coordinator(workspace, generate, consent = () => true) {
  return new AnalyticsGenerationCoordinator(workspace, { generate, hasConsent: consent })
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 2))
  }
  throw new Error('Timed out waiting for synthetic asynchronous operation.')
}

test('batch orders selected sessions by bundle order and persists pending/outcomes before advancing', async () => {
  const { workspace, sessions } = await setupWorkspace()
  const requestOrder = []
  let active = 0
  let maximumActive = 0
  const generate = async (id, text) => {
    active++
    maximumActive = Math.max(maximumActive, active)
    requestOrder.push(id)
    const current = await workspace.load(sessions.find(item => item.reflection_id === id).session_id)
    assert.equal(current.analytics_request.state, 'pending')
    if (requestOrder.length > 1) {
      const previous = await workspace.load(sessions.find(item => item.reflection_id === requestOrder[0]).session_id)
      assert.equal(previous.analytics_request.state, 'succeeded')
    }
    active--
    return generated(id, text)
  }
  const service = coordinator(workspace, generate)
  await service.startBatch(sessions.map(item => item.session_id).reverse())
  assert.deepEqual(requestOrder, sessions.map(item => item.reflection_id))
  assert.equal(maximumActive, 1)
  for (const item of sessions) {
    const saved = await workspace.load(item.session_id)
    assert.equal(saved.analytics_request.state, 'succeeded')
    assert.equal(saved.analytics.generation_backend_commit, 'b'.repeat(40))
    assert.equal(saved.analytics.source_schema_version, '1.0.0')
    assert.equal(saved.analytics.original.original_text, saved.prepared_text)
  }
  await service.startIndividual(sessions[0].session_id)
  assert.equal(requestOrder.length, 2)
})

test('WP5 correction autosaves on another reflection while generation remains active', async () => {
  const { workspace, sessions } = await setupWorkspace([
    'Synthetic active generation reflection.',
    'Synthetic eligible review reflection.',
    'Synthetic waiting generation reflection.',
  ])
  const reviewSession = sessions[1]
  const timestamp = '2026-12-01T10:00:00.000Z'
  const pendingReview = contracts.beginAnalyticsRequest(reviewSession, 'wp5-review-attempt', timestamp)
  const generatedReview = contracts.finishAnalyticsRequest(pendingReview, 'wp5-review-attempt', 'succeeded', timestamp, {
    original: artifact(reviewSession.reflection_id, reviewSession.prepared_text),
    reviewed: null,
    confirmed_at: null,
    locked_at: null,
    source_schema_version: '1.0.0',
    source_model_version: 'synthetic-model',
    source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
    generation_backend_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
  })
  await workspace.save(generatedReview)

  const requests = []
  let finishFirstRequest
  const service = coordinator(workspace, (id, text) => {
    requests.push(id)
    if (requests.length === 1) return new Promise(resolve => { finishFirstRequest = () => resolve(generated(id, text)) })
    return Promise.resolve(generated(id, text))
  })
  const starting = service.startBatch([sessions[0].session_id, sessions[2].session_id])
  await waitFor(() => Boolean(finishFirstRequest))

  const currentReview = await workspace.load(reviewSession.session_id)
  const draft = createClassificationDraft(currentReview, 's1')
  draft.classification.scope = 'out_of_scope'
  const corrected = applyAnalyticsReviewDraft(currentReview, draft, 'synthetic-lecturer', timestamp)
  const autosaver = createAutosaver(workspace, 50)
  autosaver.schedule(corrected)
  await autosaver.flush()

  assert.equal(workspace.generationActive, true)
  assert.equal(workspace.persistenceState(reviewSession.session_id), 'saved')
  assert.equal(requests.length, 1)
  finishFirstRequest()
  await starting

  assert.deepEqual(requests, [sessions[0].reflection_id, sessions[2].reflection_id])
  assert.equal((await workspace.load(reviewSession.session_id)).analytics.reviewed.segments[0].scope, 'out_of_scope')
  assert.deepEqual(service.snapshot().completed, [sessions[0].session_id, sessions[2].session_id])
})

test('pending-save failure sends no request; explicit exact save retry and continuation dispatch once', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic pending failure.'])
  const sessionId = sessions[0].session_id
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  writeFailure = new Error('QuotaExceededError')
  failWriteWhen = key => key === `g1.1::session::${sessionId}`
  await service.startIndividual(sessionId)
  assert.equal(calls, 0)
  assert.equal(workspace.persistenceState(sessionId), 'failed')
  const failedSnapshot = await workspace.load(sessionId)
  assert.equal(failedSnapshot.analytics_request.state, 'pending')
  const attempt = failedSnapshot.analytics_request.attempt_id
  writeFailure = undefined
  await workspace.retry(sessionId)
  assert.equal((await workspace.load(sessionId)).analytics_request.attempt_id, attempt)
  assert.equal(calls, 0)
  await service.resume()
  assert.equal(calls, 1)
  assert.equal((await workspace.load(sessionId)).analytics_request.state, 'succeeded')
})

test('outcome-save failure retains complete result and exact retry does not regenerate or transition again', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic outcome failure.'])
  const sessionId = sessions[0].session_id
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  writeFailure = new Error('QuotaExceededError')
  failWriteWhen = (key, value) => key === `g1.1::session::${sessionId}` && value.analytics_request?.state === 'succeeded'
  await service.startIndividual(sessionId)
  const inMemory = await workspace.load(sessionId)
  assert.equal(calls, 1)
  assert.equal(inMemory.analytics_request.state, 'succeeded')
  assert.equal(inMemory.analytics.original.original_text, inMemory.prepared_text)
  const exactSnapshot = structuredClone(inMemory)
  writeFailure = undefined
  await workspace.retry(sessionId)
  assert.deepEqual(await workspace.load(sessionId), exactSnapshot)
  assert.equal(calls, 1)
  await service.resume()
  assert.equal(calls, 1)
  assert.equal((await workspace.load(sessionId)).events.filter(event => event.type === 'analytics_succeeded').length, 1)
})

test('cooperative pause finishes active outcome, then explicit resume continues sequentially', async () => {
  const { workspace, sessions } = await setupWorkspace()
  let finishFirst
  let calls = 0
  const service = coordinator(workspace, (id, text) => {
    calls++
    if (calls === 1) return new Promise(resolve => { finishFirst = () => resolve(generated(id, text)) })
    return Promise.resolve(generated(id, text))
  })
  const started = service.startBatch(sessions.map(item => item.session_id))
  await waitFor(() => Boolean(finishFirst))
  service.pause()
  finishFirst()
  await started
  assert.equal(calls, 1)
  assert.equal((await workspace.load(sessions[0].session_id)).analytics_request.state, 'succeeded')
  assert.equal((await workspace.load(sessions[1].session_id)).analytics_request.state, 'idle')
  assert.equal(service.snapshot().paused, true)
  await service.resume()
  assert.equal(calls, 2)
  assert.equal((await workspace.load(sessions[1].session_id)).analytics_request.state, 'succeeded')
})

test('reflection-specific errors continue; systemic errors pause without automatic retry', async () => {
  const { workspace, sessions } = await setupWorkspace()
  let calls = 0
  const service = coordinator(workspace, async (id, text) => {
    calls++
    if (calls === 1) throw new AnalyticsApiError('invalid_analytics', 'continue', 'Invalid synthetic output.')
    return generated(id, text)
  })
  await service.startBatch(sessions.map(item => item.session_id))
  assert.equal(calls, 2)
  assert.equal((await workspace.load(sessions[0].session_id)).analytics_request.state, 'failed')
  assert.equal((await workspace.load(sessions[1].session_id)).analytics_request.state, 'succeeded')

  await workspace.releaseEditing()
  const secondWorkspace = await setupWorkspace()
  let systemicCalls = 0
  const paused = coordinator(secondWorkspace.workspace, async (id, text) => {
    systemicCalls++
    if (systemicCalls === 1) throw new AnalyticsApiError('credentials_unavailable', 'pause', 'Credentials unavailable.')
    return generated(id, text)
  })
  await paused.startBatch(secondWorkspace.sessions.map(item => item.session_id))
  assert.equal(systemicCalls, 1)
  assert.equal(paused.snapshot().paused, true)
  await paused.resume()
  assert.equal(systemicCalls, 2)
  assert.equal((await secondWorkspace.workspace.load(secondWorkspace.sessions[0].session_id)).analytics_attempt_ids.length, 1)
  assert.equal((await secondWorkspace.workspace.load(secondWorkspace.sessions[1].session_id)).analytics_request.state, 'succeeded')
})

test('active retry ignores its prior failure until the new attempt produces an outcome', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic retry outcome.'])
  const sessionId = sessions[0].session_id
  const sessionKey = `g1.1::session::${sessionId}`
  const prior = coordinator(workspace, async () => {
    throw new AnalyticsApiError('invalid_analytics', 'continue', 'Invalid synthetic result.')
  })
  await prior.startIndividual(sessionId)
  const previousOutcome = await workspace.load(sessionId)
  assert.equal(previousOutcome.analytics_request.state, 'failed')

  let releasePending
  let pendingWriteStarted = false
  const pendingWriteGate = new Promise(resolve => { releasePending = resolve })
  const originalWrite = storage.writeSession
  storage.writeSession = async (key, value) => {
    if (key === sessionKey && value.analytics_request?.state === 'pending') {
      pendingWriteStarted = true
      await pendingWriteGate
    }
    return originalWrite(key, value)
  }

  let retryCalls = 0
  const retry = coordinator(workspace, async () => {
    retryCalls++
    throw new AnalyticsApiError('invalid_analytics', 'continue', 'Invalid synthetic retry result.')
  })
  writeFailure = new Error('Synthetic retry outcome save failure')
  failWriteWhen = (key, value) => key === sessionKey && value.analytics_request?.state === 'failed'
  const starting = retry.startIndividual(sessionId)
  try {
    await waitFor(() => pendingWriteStarted)
    const currentAttemptId = retry.currentAttemptId
    assert.ok(currentAttemptId)
    assert.notEqual(currentAttemptId, previousOutcome.analytics_request.attempt_id)

    const persistedWhilePending = entries.get(sessionKey)
    assert.equal(persistedWhilePending.analytics_request.state, 'failed')
    assert.deepEqual(createGenerationOutcomeSummary(
      [sessionId],
      [],
      [{
        session_id: sessionId,
        analyticsRequestState: persistedWhilePending.analytics_request.state,
        analyticsAttemptId: persistedWhilePending.analytics_request.attempt_id,
      }],
      sessionId,
      currentAttemptId,
    ), {
      eligibleRequests: 1,
      completedRequests: 0,
      durableSuccesses: 0,
      failedRequests: 0,
      interruptedRequests: 0,
    })

    releasePending()
    await starting
    const retryOutcome = await workspace.load(sessionId)
    assert.equal(retryOutcome.analytics_request.state, 'failed')
    assert.equal(retryOutcome.analytics_request.attempt_id, currentAttemptId)
    assert.equal(workspace.persistenceState(sessionId), 'failed')
    assert.deepEqual(createGenerationOutcomeSummary(
      [sessionId],
      [],
      [{
        session_id: sessionId,
        analyticsRequestState: retryOutcome.analytics_request.state,
        analyticsAttemptId: retryOutcome.analytics_request.attempt_id,
      }],
      sessionId,
      currentAttemptId,
    ), {
      eligibleRequests: 1,
      completedRequests: 0,
      durableSuccesses: 0,
      failedRequests: 1,
      interruptedRequests: 0,
    })

    writeFailure = undefined
    await workspace.retry(sessionId)
    await retry.resume()
    assert.equal(retryCalls, 1)
    assert.equal(retry.currentAttemptId, null)
    assert.deepEqual(retry.snapshot().completed, [sessionId])
  } finally {
    releasePending()
    storage.writeSession = originalWrite
  }
})

test('consent is rechecked after the pending barrier and before dispatch', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic consent guard.'])
  let consent = true
  let unblockWrite
  let pendingWriteStarted = false
  const writeGate = new Promise(resolve => { unblockWrite = resolve })
  const originalWrite = storage.writeSession
  storage.writeSession = async (key, value) => {
    if (key === `g1.1::session::${sessions[0].session_id}` && value.analytics_request?.state === 'pending') {
      pendingWriteStarted = true
      await writeGate
    }
    return originalWrite(key, value)
  }
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) }, () => consent)
  const starting = service.startIndividual(sessions[0].session_id)
  await waitFor(() => pendingWriteStarted)
  consent = false
  unblockWrite()
  await starting
  storage.writeSession = originalWrite
  assert.equal(calls, 0)
  assert.equal((await workspace.load(sessions[0].session_id)).analytics_request.state, 'interrupted')
})

test('interrupted-outcome save failure recovers as an exact outcome and never dispatches that attempt', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic consent withdrawal.'])
  const sessionId = sessions[0].session_id
  let consent = true
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) }, () => consent)
  const originalWrite = storage.writeSession
  storage.writeSession = async (key, value) => {
    await originalWrite(key, value)
    if (key === `g1.1::session::${sessionId}` && value.analytics_request?.state === 'pending') {
      consent = false
      writeFailure = new Error('Synthetic interrupted-outcome quota failure')
      failWriteWhen = (failedKey, failedValue) => failedKey === key && failedValue.analytics_request?.state === 'interrupted'
    }
  }
  try {
    await service.startIndividual(sessionId)
    const interrupted = await workspace.load(sessionId)
    assert.equal(calls, 0)
    assert.equal(interrupted.analytics_request.state, 'interrupted')
    assert.equal(workspace.persistenceState(sessionId), 'failed')
    assert.equal(service.snapshot().paused, true)
    await assert.rejects(service.resume(), /nicht gespeicherten Arbeitsstände/)
    assert.equal(service.snapshot().paused, true)

    writeFailure = undefined
    await workspace.retry(sessionId)
    assert.deepEqual(await workspace.load(sessionId), interrupted)
    await service.resume()

    const saved = await workspace.load(sessionId)
    assert.equal(calls, 0)
    assert.equal(saved.analytics_request.state, 'interrupted')
    assert.equal(saved.analytics_request.attempt_id, interrupted.analytics_request.attempt_id)
    assert.equal(saved.events.filter(event => event.type === 'analytics_requested').length, 1)
    assert.equal(saved.events.filter(event => event.type === 'analytics_interrupted').length, 1)
    assert.deepEqual(service.snapshot().completed, [sessionId])
    assert.equal(service.snapshot().currentSessionId, null)
  } finally {
    storage.writeSession = originalWrite
  }
})

test('consent withdrawal preserves waiting batch items until explicit authorized resume', async () => {
  const { workspace, sessions } = await setupWorkspace([
    'Synthetic batch one.',
    'Synthetic batch two.',
    'Synthetic batch three.',
  ])
  let consent = true
  let finishFirst
  const requestOrder = []
  const service = coordinator(workspace, (id, text) => {
    requestOrder.push(id)
    if (requestOrder.length === 1) return new Promise(resolve => { finishFirst = () => resolve(generated(id, text)) })
    return Promise.resolve(generated(id, text))
  }, () => consent)
  const starting = service.startBatch(sessions.map(item => item.session_id))
  await waitFor(() => Boolean(finishFirst))
  consent = false
  finishFirst()
  await starting

  assert.deepEqual(requestOrder, [sessions[0].reflection_id])
  assert.deepEqual(service.snapshot().completed, [sessions[0].session_id])
  assert.equal(service.snapshot().paused, true)
  assert.equal(service.snapshot().currentSessionId, null)
  for (const item of sessions.slice(1)) {
    assert.equal((await workspace.load(item.session_id)).analytics_request.state, 'idle')
  }
  await assert.rejects(service.resume(), /erneut Ihre Zustimmung/)
  assert.equal(service.snapshot().paused, true)
  assert.equal(requestOrder.length, 1)

  consent = true
  await service.resume()
  assert.deepEqual(requestOrder, sessions.map(item => item.reflection_id))
  assert.deepEqual(service.snapshot().completed, sessions.map(item => item.session_id))
  assert.equal(service.snapshot().currentSessionId, null)
  for (const item of sessions) assert.equal((await workspace.load(item.session_id)).analytics_request.state, 'succeeded')
})

test('workspace-wide failed persistence blocks generation before any selected request', async () => {
  const { workspace, sessions } = await setupWorkspace()
  const selected = sessions[0]
  const nonselected = sessions[1]
  const unsaved = { ...nonselected, revision: nonselected.revision + 1, updated_at: '2026-11-30T12:00:01.000Z' }
  writeFailure = new Error('Synthetic nonselected save failure')
  failWriteWhen = key => key === `g1.1::session::${nonselected.session_id}`
  await assert.rejects(workspace.save(unsaved), /Synthetic nonselected save failure/)
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  await assert.rejects(service.startIndividual(selected.session_id), /Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände/)
  assert.equal(calls, 0)
  assert.equal(workspace.persistenceState(nonselected.session_id), 'failed')
  assert.equal(service.snapshot().queueSessionIds.length, 0)
})

test('persistence failure in a nonselected session pauses a batch without consuming waiters', async () => {
  const { workspace, sessions } = await setupWorkspace([
    'Synthetic batch one.',
    'Synthetic batch two.',
    'Synthetic batch three.',
  ])
  let finishFirst
  const requestOrder = []
  const service = coordinator(workspace, (id, text) => {
    requestOrder.push(id)
    if (requestOrder.length === 1) return new Promise(resolve => { finishFirst = () => resolve(generated(id, text)) })
    return Promise.resolve(generated(id, text))
  })
  const starting = service.startBatch(sessions.map(item => item.session_id))
  await waitFor(() => Boolean(finishFirst))

  const nonselected = await workspace.load(sessions[2].session_id)
  writeFailure = new Error('Synthetic nonselected batch write failure')
  failWriteWhen = key => key === `g1.1::session::${nonselected.session_id}`
  await assert.rejects(workspace.save({
    ...nonselected,
    revision: nonselected.revision + 1,
    updated_at: '2026-11-30T12:00:02.000Z',
  }), /Synthetic nonselected batch write failure/)
  writeFailure = undefined
  finishFirst()
  await starting

  assert.deepEqual(requestOrder, [sessions[0].reflection_id])
  assert.deepEqual(service.snapshot().completed, [sessions[0].session_id])
  assert.equal(service.snapshot().paused, true)
  assert.equal(service.snapshot().currentSessionId, null)
  assert.equal((await workspace.load(sessions[1].session_id)).analytics_request.state, 'idle')
  assert.equal((await workspace.load(sessions[2].session_id)).analytics_request.state, 'idle')

  await workspace.retry(nonselected.session_id)
  await service.resume()
  assert.deepEqual(requestOrder, sessions.map(item => item.reflection_id))
  assert.deepEqual(service.snapshot().completed, sessions.map(item => item.session_id))
})

test('outcome-save recovery updates multi-item progress exactly once before continuing', async () => {
  const { workspace, sessions } = await setupWorkspace()
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  writeFailure = new Error('Synthetic outcome-save failure')
  failWriteWhen = (key, value) => key === `g1.1::session::${sessions[0].session_id}`
    && value.analytics_request?.state === 'succeeded'
  await service.startBatch(sessions.map(item => item.session_id))
  const outcome = await workspace.load(sessions[0].session_id)
  assert.equal(calls, 1)
  assert.equal(service.snapshot().paused, true)
  assert.deepEqual(service.snapshot().completed, [])
  assert.equal(service.snapshot().currentSessionId, sessions[0].session_id)
  await assert.rejects(service.resume(), /nicht gespeicherten Arbeitsstände/)
  assert.equal(service.snapshot().paused, true)
  assert.deepEqual(service.snapshot().completed, [])
  assert.equal(calls, 1)

  writeFailure = undefined
  await workspace.retry(sessions[0].session_id)
  assert.deepEqual(await workspace.load(sessions[0].session_id), outcome)
  await service.resume()

  assert.equal(calls, 2)
  assert.deepEqual(service.snapshot().completed, sessions.map(item => item.session_id))
  assert.equal(service.snapshot().queueSessionIds.length, 2)
  assert.equal(service.snapshot().currentSessionId, null)
  for (const item of sessions) {
    assert.equal((await workspace.load(item.session_id)).events.filter(event => event.type === 'analytics_succeeded').length, 1)
  }
})

test('concurrent queue starts are rejected while the first start is in progress', async () => {
  const { workspace, sessions } = await setupWorkspace()
  let resolveFirst
  let calls = 0
  const service = coordinator(workspace, (id, text) => {
    calls++
    return new Promise(resolve => { resolveFirst = () => resolve(generated(id, text)) })
  })
  const starting = service.startIndividual(sessions[0].session_id)
  await assert.rejects(service.startBatch([sessions[1].session_id]), /läuft bereits/)
  await waitFor(() => Boolean(resolveFirst))
  resolveFirst()
  await starting
  assert.equal(calls, 1)
  assert.deepEqual(service.snapshot().completed, [sessions[0].session_id])
})

test('stale attempt before dispatch is not sent or substituted into the active context', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic stale attempt.'])
  const sessionId = sessions[0].session_id
  const initial = await workspace.load(sessionId)
  const originalWrite = storage.writeSession
  storage.writeSession = async (key, value) => {
    await originalWrite(key, value)
    if (key === `g1.1::session::${sessionId}` && value.analytics_request?.state === 'pending') {
      entries.set(key, structuredClone(contracts.beginAnalyticsRequest(initial, 'replacement-attempt')))
    }
  }
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  try {
    await service.startIndividual(sessionId)
  } finally {
    storage.writeSession = originalWrite
  }
  const current = await workspace.load(sessionId)
  assert.equal(calls, 0)
  assert.equal(current.analytics_request.attempt_id, 'replacement-attempt')
  assert.equal(current.analytics_request.state, 'pending')
  assert.equal(service.snapshot().paused, true)
})

test('late result from a superseded attempt cannot overwrite the newer pending attempt', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic stale response.'])
  const sessionId = sessions[0].session_id
  let resolveGeneration
  const service = coordinator(workspace, (id, text) => new Promise(resolve => {
    resolveGeneration = () => resolve(generated(id, text))
  }))
  const starting = service.startIndividual(sessionId)
  await waitFor(() => Boolean(resolveGeneration))
  const firstPending = await workspace.load(sessionId)
  const interrupted = contracts.finishAnalyticsRequest(
    firstPending,
    firstPending.analytics_request.attempt_id,
    'interrupted',
    '2026-11-30T12:00:03.000Z',
    undefined,
    'synthetic_superseded_attempt',
  )
  const replacement = contracts.beginAnalyticsRequest(interrupted, 'replacement-attempt')
  await workspace.save(replacement)
  resolveGeneration()
  await starting

  const current = await workspace.load(sessionId)
  assert.equal(current.analytics_request.attempt_id, 'replacement-attempt')
  assert.equal(current.analytics_request.state, 'pending')
  assert.equal(current.analytics, null)
  assert.equal(current.events.filter(event => event.type === 'analytics_succeeded').length, 0)
  assert.equal(service.snapshot().paused, true)
})

test('workspace replacement is blocked during generation; stale outcomes cannot mutate after ownership release', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic stale response.', 'Synthetic selection target.'])
  let resolveGeneration
  let calls = 0
  const service = coordinator(workspace, (id, text) => {
    calls++
    return new Promise(resolve => { resolveGeneration = () => resolve(generated(id, text)) })
  })
  const starting = service.startIndividual(sessions[0].session_id)
  await waitFor(() => Boolean(resolveGeneration))
  await workspace.select(sessions[1].session_id)
  assert.equal((await workspace.metadata()).selected_session_id, sessions[1].session_id)
  await assert.rejects(workspace.importBundle(
    contracts.createReflectionBundle([{ reflection_label: 'R001', prepared_text: 'Other.' }]),
    crypto.randomUUID(),
  ), /Analysewarteschlange/)
  const exportedWorkspace = await workspace.exportWorkspace()
  await assert.rejects(workspace.restore(exportedWorkspace, true), /Analysewarteschlange/)
  await workspace.releaseEditing()
  resolveGeneration()
  await starting
  assert.equal(calls, 1)
  assert.equal((await storage.readSession(`g1.1::session::${sessions[0].session_id}`)).analytics_request.state, 'pending')

  const restored = new G11Workspace(storage)
  workspaces.add(restored)
  assert.equal(await restored.acquireEditing(), true)
  assert.deepEqual(await restored.recover(), [ (await restored.load(sessions[0].session_id)).analytics_request.attempt_id ])
  assert.equal((await restored.load(sessions[0].session_id)).analytics_request.state, 'interrupted')
  assert.equal(calls, 1)
})

test('generation cannot overlap an import, and the guard releases after import completes', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic import exclusion.'])
  let releaseRead
  let signalReadStart
  const importReadStarted = new Promise(resolve => { signalReadStart = resolve })
  readGate = new Promise(resolve => { releaseRead = resolve })
  gatedReadKey = 'g1.1::workspace'
  onReadStart = signalReadStart
  const importing = workspace.importBundle(
    contracts.createReflectionBundle([{ reflection_label: 'R001', prepared_text: 'Synthetic imported reflection.' }]),
    crypto.randomUUID(),
  )
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  try {
    await importReadStarted
    await assert.rejects(service.startIndividual(sessions[0].session_id), /Arbeitsbereichsvorgang/)
    assert.equal(workspace.generationActive, false)
    assert.equal(calls, 0)
  } finally {
    gatedReadKey = undefined
    readGate = undefined
    releaseRead()
  }
  await importing
  await service.startIndividual(sessions[0].session_id)
  assert.equal(calls, 1)
  assert.equal(workspace.generationActive, false)
})

test('generation cannot overlap an in-progress restore and restore releases its guard', async () => {
  const { workspace, sessions } = await setupWorkspace(['Synthetic restore exclusion.'])
  const exported = await workspace.exportWorkspace()
  const replacement = { ...exported, lecturer_id: 'replacement-lecturer', sessions: [] }
  let releaseReplace
  let signalReplaceStart
  const replaceStarted = new Promise(resolve => { signalReplaceStart = resolve })
  replaceGate = new Promise(resolve => { releaseReplace = resolve })
  onReplaceStart = signalReplaceStart
  const restoring = workspace.restore(replacement, true)
  let calls = 0
  const service = coordinator(workspace, async (id, text) => { calls++; return generated(id, text) })
  try {
    await replaceStarted
    await assert.rejects(service.startIndividual(sessions[0].session_id), /Arbeitsbereichsvorgang/)
    assert.equal(workspace.generationActive, false)
    assert.equal(calls, 0)
  } finally {
    replaceGate = undefined
    releaseReplace()
  }
  assert.equal(await restoring, 'restored')
  const lease = workspace.beginGenerationLease()
  workspace.finishGenerationLease(lease)
  assert.equal(workspace.generationActive, false)
  assert.equal(calls, 0)
})
