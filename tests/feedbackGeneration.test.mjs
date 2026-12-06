import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'
import { confirmPair, createArtifact, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { AnalyticsGenerationCoordinator } = require(process.env.PREBI_ANALYTICS_GENERATION_MODULE)
const { FeedbackApiError } = require(process.env.PREBI_FEEDBACK_API_MODULE)
const { feedbackEligibility, PairedFeedbackGenerationCoordinator } = require(process.env.PREBI_FEEDBACK_GENERATION_MODULE)
const { SharedGenerationQueueCoordinator } = require(process.env.PREBI_GENERATION_LIFECYCLE_MODULE)
const contracts = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

const prefix = 'g1.1::'
const workspaces = new Set()
let held = false

const locks = {
  async request(_name, _options, callback) {
    if (held) return callback(null)
    held = true
    try { return await callback({}) }
    finally { held = false }
  },
}
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } })

function createStorage(sessions) {
  const entries = new Map([
    [`${prefix}workspace`, {
      lecturer_id: 'synthetic-lecturer',
      selected_session_id: sessions[0]?.session_id ?? null,
      last_exported_at: null,
      last_exported_revisions: {},
      last_exported_schema_version: '1.2.0',
    }],
    ...sessions.map(session => [`${prefix}session::${session.session_id}`, structuredClone(session)]),
  ])
  let failWriteWhen
  let failWriteError
  let failListError
  let failReadWhen
  let readsBeforeFailure = 0
  let failReadError
  const storage = {
    entries,
    failNextWrite(predicate, error = new Error('Synthetic quota failure')) {
      failWriteWhen = predicate
      failWriteError = error
    },
    failNextList(error) { failListError = error },
    failReadAfter(predicate, skippedReads, error) {
      failReadWhen = predicate
      readsBeforeFailure = skippedReads
      failReadError = error
    },
    async readSession(key) {
      if (failReadWhen?.(key)) {
        if (readsBeforeFailure > 0) readsBeforeFailure--
        else {
          failReadWhen = undefined
          throw failReadError
        }
      }
      return structuredClone(entries.get(key))
    },
    async writeSession(key, value) {
      if (failWriteWhen?.(key, value)) {
        failWriteWhen = undefined
        throw failWriteError
      }
      entries.set(key, structuredClone(value))
    },
    async writeSessionsAtomically(replacements) {
      for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
    },
    async listSessions(keyPrefix) {
      if (failListError) {
        const error = failListError
        failListError = undefined
        throw error
      }
      return [...entries]
        .filter(([key]) => key.startsWith(keyPrefix))
        .map(([key, value]) => ({ key, value: structuredClone(value) }))
    },
    async replaceSessions(keyPrefix, replacements) {
      const next = new Map([...entries].filter(([key]) => !key.startsWith(keyPrefix)))
      for (const entry of replacements) next.set(entry.key, structuredClone(entry.value))
      entries.clear()
      for (const [key, value] of next) entries.set(key, value)
    },
  }
  return storage
}

async function setupWorkspace(sessions) {
  const storage = createStorage(sessions)
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  return { workspace, storage }
}

function coordinator(workspace, generate, hasConsent = () => true) {
  return new PairedFeedbackGenerationCoordinator(workspace, { generate, hasConsent })
}

function makeGenerator(sessions, calls, overrides = {}) {
  return async (condition, analytics, reference) => {
    const session = sessions.find(item => item.reflection_id === analytics.document_id)
    assert.ok(session)
    assert.deepEqual(reference, {
      type: 'analytics',
      revision: 0,
      state: 'confirmed',
      confirmed_at: session.analytics.confirmed_at,
    })
    calls.push({ sessionId: session.session_id, condition, source: structuredClone(analytics), reference })
    const override = overrides[`${session.session_id}:${condition}`]
    if (override instanceof Error) throw override
    if (typeof override === 'function') return override(condition, session)
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  }
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 2))
  }
  throw new Error('Timed out waiting for synthetic asynchronous operation.')
}

function deferred() {
  let resolve
  const promise = new Promise(accept => { resolve = accept })
  return { promise, resolve }
}

afterEach(async () => {
  await Promise.all([...workspaces].map(workspace => workspace.releaseEditing()))
  workspaces.clear()
  held = false
})

test('individual and batch generation run missing G1 then G1.1 per deterministically ordered reflection', async () => {
  const sessions = [
    createConfirmedSession({
      sessionId: '00000000-0000-4000-8000-000000000101',
      reflectionId: '00000000-0000-4000-8000-000000000201',
      bundleId: '00000000-0000-4000-8000-000000000001',
      text: 'First paired reflection.',
    }),
    createConfirmedSession({
      sessionId: '00000000-0000-4000-8000-000000000102',
      reflectionId: '00000000-0000-4000-8000-000000000202',
      bundleId: '00000000-0000-4000-8000-000000000002',
      text: 'Second paired reflection.',
    }),
  ]
  const { workspace } = await setupWorkspace(sessions)
  const calls = []
  const service = coordinator(workspace, makeGenerator(sessions, calls))

  await service.startBatch(sessions.map(session => session.session_id).reverse())
  const order = contracts.orderResearchSessions(sessions).map(session => session.session_id)
  assert.deepEqual(calls.map(call => [call.sessionId, call.condition]), order.flatMap(id => [[id, 'G1'], [id, 'G1.1']]))
  const persisted = await workspace.list()
  assert.ok(persisted.every(session => session.stage === 'feedback_review'))
  assert.ok(persisted.every(session => session.feedback.format === 'paired_document_generation'))
  assert.ok(persisted.every(session => !('draft' in session.feedback) && !('revisions' in session.feedback)))
  assert.equal(service.snapshot().outcomes.length, 4)
  assert.ok(service.snapshot().outcomes.every(outcome => outcome.state === 'succeeded'))
})

test('feedback queue ownership excludes stale work and another task lease', async () => {
  const session = createConfirmedSession()
  const { workspace } = await setupWorkspace([session])
  let releaseG11
  let signalG11Started
  const g11Started = new Promise(resolve => { signalG11Started = resolve })
  const service = coordinator(workspace, async (condition) => {
    if (condition === 'G1.1') {
      signalG11Started()
      return new Promise(resolve => { releaseG11 = resolve })
    }
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })

  const execution = service.startIndividual(session.session_id)
  await g11Started
  assert.equal(service.hasLiveQueue, true)
  assert.deepEqual(service.remainingTasks, [{ sessionId: session.session_id, condition: 'G1.1' }])

  const artifact = createArtifact(session, 'G1.1')
  releaseG11({ artifact, generationBackendCommit: artifact.provenance.backend_commit })
  await execution

  assert.equal(service.hasLiveQueue, false)
  assert.deepEqual(service.remainingTasks, [])

  let analyticsRunning = false
  let releaseAnalytics
  let signalAnalyticsStarted
  const analyticsStarted = new Promise(resolve => { signalAnalyticsStarted = resolve })
  const analyticsQueue = new SharedGenerationQueueCoordinator(workspace, {
    hasConsent: () => true,
    isRunning: () => analyticsRunning,
    isPaused: () => false,
    hasPendingAttempt: () => false,
    setRunning: running => { analyticsRunning = running },
    setPaused: () => {},
    onSkip: () => {},
    checkTask: async () => ({ action: 'process' }),
    processTask: async () => new Promise(resolve => {
      releaseAnalytics = () => resolve('completed')
      signalAnalyticsStarted()
    }),
    resumeAttempt: async () => 'completed',
    validateResume: async () => {},
    onComplete: () => {},
    onError: error => { throw error },
  })

  const analyticsExecution = analyticsQueue.startQueue(async () => ['analytics-task'])
  await analyticsStarted
  assert.equal(workspace.generationActive, true)
  assert.equal(service.hasLiveQueue, false)
  assert.deepEqual(service.remainingTasks, [])
  releaseAnalytics()
  await analyticsExecution
})

test('unexpected storage failures never enter feedback progress or rejected action messages', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const service = coordinator(workspace, makeGenerator([session], calls))
  const sentinel = 'SENTINEL_LOCAL_STORAGE_PATH'
  storage.failNextList(new Error(sentinel))

  await assert.rejects(service.startIndividual(session.session_id), error => {
    assert.doesNotMatch(error.message, new RegExp(sentinel))
    return true
  })

  assert.doesNotMatch(service.snapshot().message, new RegExp(sentinel))
  assert.match(service.snapshot().message, /unerwarteter Fehler/)
  assert.equal(calls.length, 0)
  assert.equal(workspace.generationActive, false)
})

test('paired eligibility and domain transition reject unsupported or historically locked inputs', () => {
  const session = createConfirmedSession()
  assert.deepEqual(feedbackEligibility(session, true, true, 'saved'), { eligible: true, conditions: ['G1', 'G1.1'] })
  assert.equal(feedbackEligibility(session, false, true, 'saved').eligible, false)
  assert.equal(feedbackEligibility(session, true, false, 'saved').eligible, false)
  assert.equal(feedbackEligibility(session, true, true, 'failed').eligible, false)

  const unsupported = structuredClone(session)
  unsupported.analytics.reviewed.metadata.codebook_version = '0.2.0'
  assert.equal(feedbackEligibility(unsupported, true, true, 'saved').eligible, false)
  assert.throws(() => contracts.beginPairedFeedbackRequest(unsupported, 'G1', 'unsupported-attempt', now), /supported, unmodified/)

  const textChanged = structuredClone(session)
  textChanged.analytics.reviewed.document_text += ' changed'
  assert.throws(() => contracts.beginPairedFeedbackRequest(textChanged, 'G1', 'changed-attempt', now), /supported, unmodified/)

  const historical = structuredClone(session)
  historical.analytics.locked_at = now
  historical.feedback = { format: 'document_generation', original: { document_id: session.reflection_id } }
  assert.equal(feedbackEligibility(historical, true, true, 'saved').eligible, false)
  assert.throws(() => contracts.beginPairedFeedbackRequest(historical, 'G1', 'historical-attempt', now), /Historical single-generation/)
})

test('unexpected feedback preflight exceptions produce a fixed eligibility reason', () => {
  const session = createConfirmedSession()
  let documentTextReads = 0
  const reviewed = new Proxy(session.analytics.reviewed, {
    get(target, property, receiver) {
      if (property === 'document_text' && ++documentTextReads === 3) {
        throw new Error('SENTINEL_PREFLIGHT_DETAILS')
      }
      return Reflect.get(target, property, receiver)
    },
  })

  const eligibility = feedbackEligibility({
    ...session,
    analytics: { ...session.analytics, reviewed },
  }, true, true, 'saved')

  assert.equal(eligibility.eligible, false)
  assert.match(eligibility.reason, /nicht sicher vorbereitet/)
  assert.doesNotMatch(eligibility.reason, /SENTINEL_PREFLIGHT_DETAILS/)
})

test('paired history binds request events, exact analytics references, and the permanent lock', () => {
  const session = confirmPair(createConfirmedSession())
  assert.doesNotThrow(() => contracts.parseResearchSession(session))

  const extraReferenceField = structuredClone(session)
  extraReferenceField.events.find(event => event.type === 'feedback_requested')
    .details.confirmed_analytics_reference.extra = true
  assert.throws(() => contracts.parseResearchSession(extraReferenceField), /Confirmed analytics reference is invalid/)

  const mismatchedReference = structuredClone(session)
  mismatchedReference.events.find(event => event.type === 'feedback_requested')
    .details.confirmed_analytics_reference.confirmed_at = '2026-12-01T10:00:00.001Z'
  assert.throws(() => contracts.parseResearchSession(mismatchedReference), /exact locked analytics reference/)

  const mismatchedRequestTime = structuredClone(session)
  mismatchedRequestTime.events.find(event => event.type === 'feedback_requested').timestamp = '2026-12-01T10:00:00.001Z'
  assert.throws(() => contracts.parseResearchSession(mismatchedRequestTime), /start time must match/)

  const mismatchedLock = structuredClone(session)
  mismatchedLock.analytics.locked_at = '2026-12-01T10:00:01.000Z'
  assert.throws(() => contracts.parseResearchSession(mismatchedLock), /lock must match/)
})

test('confirmed reviewed analytics cannot change before or during the first feedback lock', () => {
  const session = createConfirmedSession()
  const changedBeforeLock = structuredClone(session)
  changedBeforeLock.analytics.reviewed.segments[0].scope_explanation = 'changed annotation'
  changedBeforeLock.revision++
  assert.throws(
    () => contracts.assertResearchSessionTransition(session, changedBeforeLock),
    /Confirmed reviewed analytics are immutable/,
  )

  const pending = contracts.beginPairedFeedbackRequest(session, 'G1', 'first-lock-attempt', now)
  const changedAtLock = structuredClone(pending)
  changedAtLock.analytics.reviewed.segments[0].scope_explanation = 'changed during lock'
  changedAtLock.revision++
  assert.throws(
    () => contracts.assertResearchSessionTransition(session, changedAtLock),
    /Confirmed reviewed analytics are immutable/,
  )
})

test('paired histories reject concurrent, stale, duplicate, orphaned and reordered attempts', () => {
  const session = createConfirmedSession()
  const pending = contracts.beginPairedFeedbackRequest(session, 'G1', 'pending-g1-attempt', now)
  const dualPending = structuredClone(pending)
  const secondAttempt = 'pending-g11-attempt'
  dualPending.feedback.conditions['G1.1'] = {
    request: { state: 'pending', attempt_id: secondAttempt, started_at: now, finished_at: null, safe_error_category: null },
    attempt_ids: [secondAttempt],
    original: null,
  }
  dualPending.events.push({
    sequence: dualPending.events.at(-1).sequence + 1,
    timestamp: now,
    type: 'feedback_requested',
    details: {
      attempt_id: secondAttempt,
      condition: 'G1.1',
      confirmed_analytics_reference: {
        type: 'analytics',
        revision: 0,
        state: 'confirmed',
        confirmed_at: session.analytics.confirmed_at,
      },
    },
  })
  assert.throws(() => contracts.parseResearchSession(dualPending), /Only one paired feedback condition/)

  const complete = confirmPair(session)
  const staleCurrentAttempt = structuredClone(complete)
  staleCurrentAttempt.feedback.conditions.G1.request.attempt_id = 'stale-attempt'
  assert.throws(() => contracts.parseResearchSession(staleCurrentAttempt), /current request must match its latest attempt/)

  const duplicateRequest = structuredClone(complete)
  duplicateRequest.events.push({
    ...structuredClone(duplicateRequest.events.find(event => event.type === 'feedback_requested')),
    sequence: duplicateRequest.events.at(-1).sequence + 1,
  })
  assert.throws(() => contracts.parseResearchSession(duplicateRequest), /only one request event/)

  const orphanOutcome = structuredClone(complete)
  orphanOutcome.events.push({
    sequence: orphanOutcome.events.at(-1).sequence + 1,
    timestamp: now,
    type: 'feedback_failed',
    details: { attempt_id: 'orphan-attempt', condition: 'G1', safe_error_category: 'provider_failure' },
  })
  assert.throws(() => contracts.parseResearchSession(orphanOutcome), /must occur once and after its matching request/)

  const reorderedOutcome = structuredClone(complete)
  const requestIndex = reorderedOutcome.events.findIndex(event => event.type === 'feedback_requested')
  const outcomeIndex = reorderedOutcome.events.findIndex(event => event.type === 'feedback_succeeded')
  const [outcomeEvent] = reorderedOutcome.events.splice(outcomeIndex, 1)
  reorderedOutcome.events.splice(requestIndex, 0, outcomeEvent)
  reorderedOutcome.events.forEach((event, index) => { event.sequence = index + 1 })
  assert.throws(() => contracts.parseResearchSession(reorderedOutcome), /must occur once and after its matching request/)
})

test('paired history remains valid when G1.1 is the first condition requested', () => {
  const session = createConfirmedSession()
  let paired = contracts.beginPairedFeedbackRequest(session, 'G1.1', 'first-g11-attempt', now)
  const g11Artifact = createArtifact(session, 'G1.1')
  paired = contracts.finishPairedFeedbackRequest(
    paired,
    'G1.1',
    'first-g11-attempt',
    'succeeded',
    now,
    g11Artifact,
    undefined,
    g11Artifact.provenance.backend_commit,
  )
  paired = contracts.beginPairedFeedbackRequest(paired, 'G1', 'second-g1-attempt', now)
  const g1Artifact = createArtifact(session, 'G1')
  paired = contracts.finishPairedFeedbackRequest(
    paired,
    'G1',
    'second-g1-attempt',
    'succeeded',
    now,
    g1Artifact,
    undefined,
    g1Artifact.provenance.backend_commit,
  )

  assert.doesNotThrow(() => contracts.parseResearchSession(paired))
})

test('partial success is preserved and explicit retry dispatches only the missing condition with the same lock', async () => {
  const session = createConfirmedSession()
  const { workspace } = await setupWorkspace([session])
  const calls = []
  const failedOnce = new Set()
  const generate = async (condition, analytics, reference) => {
    calls.push({ condition, analytics: structuredClone(analytics), reference })
    if (condition === 'G1.1' && !failedOnce.size) {
      failedOnce.add(condition)
      throw new FeedbackApiError('provider_failure', 'pause', 'Safe test failure.')
    }
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  }
  const service = coordinator(workspace, generate)
  await service.startIndividual(session.session_id)
  let current = await workspace.load(session.session_id)
  assert.equal(current.stage, 'analytics_confirmed')
  assert.ok(current.feedback.conditions.G1.original)
  assert.equal(current.feedback.conditions['G1.1'].original, null)
  const lockTime = current.analytics.locked_at
  const lockedAnalytics = structuredClone(current.analytics.reviewed)

  await service.resume()
  await service.retryGeneration(session.session_id)
  current = await workspace.load(session.session_id)
  assert.equal(current.stage, 'feedback_review')
  assert.ok(current.feedback.conditions.G1.original)
  assert.ok(current.feedback.conditions['G1.1'].original)
  assert.equal(current.analytics.locked_at, lockTime)
  assert.deepEqual(current.analytics.reviewed, lockedAnalytics)
  assert.deepEqual(calls.map(call => call.condition), ['G1', 'G1.1', 'G1.1'])
  assert.deepEqual(calls[0].analytics, calls[2].analytics)
  assert.deepEqual(calls[0].reference, calls[2].reference)
})

test('pending-save failure sends no request; exact save retry then explicit resume dispatches once', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const service = coordinator(workspace, makeGenerator([session], calls))
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions.G1.request.state === 'pending', new Error('SENTINEL_PENDING_SAVE'))

  await service.startIndividual(session.session_id)
  assert.equal(calls.length, 0)
  assert.equal(service.snapshot().paused, true)
  assert.doesNotMatch(service.snapshot().message, /SENTINEL_PENDING_SAVE/)
  assert.match(service.snapshot().message, /exakt diesen Stand erneut/)
  const pending = await workspace.load(session.session_id)
  assert.equal(service.currentAttemptId, pending.feedback.conditions.G1.request.attempt_id)
  await workspace.retry(session.session_id)
  await service.resume()
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  const saved = await workspace.load(session.session_id)
  assert.ok(saved.analytics.locked_at)
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
})

test('G1.1 pending and outcome save retries preserve the attempt without redispatch', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const service = coordinator(workspace, makeGenerator([session], calls))
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions['G1.1'].request.state === 'pending')

  await service.startIndividual(session.session_id)
  assert.deepEqual(calls.map(call => call.condition), ['G1'])
  assert.equal(service.currentAttemptId, (await workspace.load(session.session_id)).feedback.conditions['G1.1'].request.attempt_id)

  await workspace.retry(session.session_id)
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions['G1.1'].request.state === 'succeeded')
  await service.resume()
  assert.deepEqual(calls.map(call => call.condition), ['G1', 'G1.1'])
  assert.equal(service.snapshot().paused, true)

  await workspace.retry(session.session_id)
  await service.resume()
  const saved = await workspace.load(session.session_id)
  assert.deepEqual(calls.map(call => call.condition), ['G1', 'G1.1'])
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(saved.feedback.conditions['G1.1'].request.state, 'succeeded')
  assert.equal(saved.events.filter(event => event.type === 'feedback_succeeded'
    && event.details.condition === 'G1.1').length, 1)
})

test('oversized serialized analytics is excluded before a feedback attempt or lock is created', async () => {
  const session = createConfirmedSession()
  const segment = session.analytics.reviewed.segments[0]
  const snapshot = {
    scope: segment.scope,
    scope_confidence: segment.scope_confidence,
    scope_explanation: segment.scope_explanation,
    boundary_uncertainty: segment.boundary_uncertainty,
    process_labels: segment.process_labels,
    segment_id: segment.segment_id,
    text: segment.text,
    char_offset_start: segment.char_offset_start,
    char_offset_end: segment.char_offset_end,
    order: segment.order,
  }
  segment.edit_history = [{
    timestamp: now,
    actor: 'lecturer',
    operation: 'corrected_text',
    before: [snapshot],
    after: [snapshot],
    rationale: 'x'.repeat(2_500_000),
  }]
  const { workspace } = await setupWorkspace([session])
  let calls = 0
  const service = coordinator(workspace, async () => { calls++; throw new Error('Must not dispatch.') })

  await service.startIndividual(session.session_id)

  assert.equal(calls, 0)
  const saved = await workspace.load(session.session_id)
  assert.equal(saved.feedback, null)
  assert.equal(saved.analytics.locked_at, null)
  assert.match(service.snapshot().exclusions[session.session_id], /Größenlimit/)
})

test('outcome-save failure retries the exact outcome without redispatch or duplicate transition', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const service = coordinator(workspace, makeGenerator([session], calls))
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions.G1.request.state === 'succeeded', new Error('SENTINEL_OUTCOME_SAVE'))

  await service.startIndividual(session.session_id)
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  assert.equal(service.snapshot().paused, true)
  assert.doesNotMatch(service.snapshot().message, /SENTINEL_OUTCOME_SAVE/)
  assert.match(service.snapshot().message, /Die Anfrage wird nicht wiederholt/)
  await workspace.retry(session.session_id)
  const sessionKey = `${prefix}session::${session.session_id}`
  storage.failReadAfter(key => key === sessionKey, 1, new Error('SENTINEL_RESUME_SAVE'))
  await service.resume()
  assert.doesNotMatch(service.snapshot().message, /SENTINEL_RESUME_SAVE/)
  assert.match(service.snapshot().message, /exakten Feedbackausgang erneut/)
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  await workspace.retry(session.session_id)
  await service.resume()
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  assert.equal(calls.filter(call => call.condition === 'G1.1').length, 1)
  const saved = await workspace.load(session.session_id)
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(saved.events.filter(event => event.type === 'feedback_succeeded'
    && event.details.condition === 'G1').length, 1)
})

test('completed feedback is persisted and emergency-exportable while another session has a failed save', async () => {
  const session = createConfirmedSession()
  const otherSession = contracts.createResearchSession(
    contracts.brandId('synthetic-lecturer'),
    contracts.brandUUID('00000000-0000-4000-8000-000000000301'),
    {
      reflection_id: contracts.brandUUID('00000000-0000-4000-8000-000000000302'),
      reflection_label: 'R002',
      prepared_text: 'A separate reflection with a pending analytics request.',
    },
    '00000000-0000-4000-8000-000000000303',
    now,
    1,
  )
  const { workspace, storage } = await setupWorkspace([session, otherSession])
  const calls = []
  const expectedArtifact = createArtifact(session, 'G1')
  let releaseGeneration
  const service = coordinator(workspace, makeGenerator([session], calls, {
    [`${session.session_id}:G1`]: async () => {
      await new Promise(resolve => { releaseGeneration = resolve })
      return { artifact: expectedArtifact, generationBackendCommit: expectedArtifact.provenance.backend_commit }
    },
  }))

  const starting = service.startIndividual(session.session_id)
  await waitFor(() => Boolean(releaseGeneration))

  const otherPending = contracts.beginAnalyticsRequest(otherSession, 'other-analytics-attempt', now)
  storage.failNextWrite((key, value) => key === `${prefix}session::${otherSession.session_id}`
    && value.analytics_request?.state === 'pending')
  await assert.rejects(workspace.save(otherPending), /Synthetic quota failure/)

  releaseGeneration()
  await starting

  assert.deepEqual(calls.map(call => call.condition), ['G1'])
  assert.equal(service.snapshot().paused, true)
  const emergencyExport = await workspace.exportWorkspace([], true)
  const exportedOutcome = emergencyExport.sessions.find(item => item.session_id === session.session_id)
  const exportedUnsaved = emergencyExport.sessions.find(item => item.session_id === otherSession.session_id)
  assert.equal(exportedOutcome.feedback.conditions.G1.request.state, 'succeeded')
  assert.deepEqual(exportedOutcome.feedback.conditions.G1.original, expectedArtifact)
  assert.equal(exportedUnsaved.analytics_request.state, 'pending')

  await workspace.retry(otherSession.session_id)
  await service.resume()
  assert.deepEqual(calls.map(call => call.condition), ['G1', 'G1.1'])
  assert.equal((await workspace.load(session.session_id)).feedback.conditions.G1.request.state, 'succeeded')
})

test('consent withdrawal before dispatch persists interruption and makes no provider call', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  let consent = true
  const service = coordinator(workspace, makeGenerator([session], calls), () => consent)
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions.G1.request.state === 'pending')
  await service.startIndividual(session.session_id)
  await workspace.retry(session.session_id)
  consent = false
  await service.resume()

  const saved = await workspace.load(session.session_id)
  assert.equal(calls.length, 0)
  assert.equal(saved.feedback.conditions.G1.request.state, 'interrupted')
  assert.equal(saved.analytics.locked_at, saved.events.find(event => event.type === 'feedback_requested').timestamp)
})

test('superseded pending feedback is not dispatched and releases the stale queue context', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const originalWrite = storage.writeSession
  let calls = 0
  const service = coordinator(workspace, async () => {
    calls++
    throw new Error('A superseded attempt must not be dispatched.')
  })
  storage.writeSession = async (key, value) => {
    await originalWrite(key, value)
    if (key === `${prefix}session::${session.session_id}`
      && value.feedback?.format === 'paired_document_generation'
      && value.feedback.conditions.G1.request.state === 'pending') {
      storage.entries.set(key, contracts.beginPairedFeedbackRequest(session, 'G1', 'replacement-attempt'))
    }
  }
  try {
    await service.startIndividual(session.session_id)
  } finally {
    storage.writeSession = originalWrite
  }

  assert.equal(calls, 0)
  assert.equal(service.currentAttemptId, null)
  assert.equal(workspace.generationActive, false)
  assert.equal((await workspace.load(session.session_id)).feedback.conditions.G1.request.attempt_id, 'replacement-attempt')
})

test('ownership loss on feedback success or failure rejects stale outcomes and clears the lifecycle', async () => {
  for (const outcome of ['success', 'failure']) {
    const session = createConfirmedSession()
    const { workspace } = await setupWorkspace([session])
    let settleGeneration
    const service = coordinator(workspace, () => new Promise((resolve, reject) => {
      settleGeneration = () => {
        if (outcome === 'success') {
          const artifact = createArtifact(session, 'G1')
          resolve({ artifact, generationBackendCommit: artifact.provenance.backend_commit })
        } else {
          reject(new FeedbackApiError('provider_failure', 'pause', 'Synthetic provider failure.'))
        }
      }
    }))
    const starting = service.startIndividual(session.session_id)
    await waitFor(() => Boolean(settleGeneration))
    await workspace.releaseEditing()
    settleGeneration()
    await starting

    const stored = await workspace.load(session.session_id)
    assert.equal(stored.feedback.conditions.G1.request.state, 'pending')
    assert.equal(stored.events.filter(event => event.type.startsWith('feedback_')
      && event.type !== 'feedback_requested').length, 0)
    assert.equal(service.currentAttemptId, null)
    assert.equal(workspace.generationActive, false)
    assert.equal(service.snapshot().paused, true)
  }
})

test('reflection-specific G1 failure continues to G1.1 and retry preserves the successful condition', async () => {
  const session = createConfirmedSession()
  const { workspace } = await setupWorkspace([session])
  const calls = []
  let firstG1 = true
  const service = coordinator(workspace, async condition => {
    calls.push(condition)
    if (condition === 'G1' && firstG1) {
      firstG1 = false
      throw new FeedbackApiError('invalid_feedback', 'continue', 'Synthetic reflection-specific failure.')
    }
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })

  await service.startIndividual(session.session_id)
  const partial = await workspace.load(session.session_id)
  assert.equal(partial.feedback.conditions.G1.request.state, 'failed')
  const successfulG11 = structuredClone(partial.feedback.conditions['G1.1'].original)
  assert.deepEqual(calls, ['G1', 'G1.1'])

  await service.retryGeneration(session.session_id)
  const complete = await workspace.load(session.session_id)
  assert.deepEqual(calls, ['G1', 'G1.1', 'G1'])
  assert.deepEqual(complete.feedback.conditions['G1.1'].original, successfulG11)
  assert.equal(complete.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(complete.stage, 'feedback_review')
})

test('one workspace lease excludes analytics generation while paired feedback is active', async () => {
  const session = createConfirmedSession()
  const { workspace } = await setupWorkspace([session])
  let resolveGeneration
  const calls = []
  const service = coordinator(workspace, async (condition, analytics) => {
    calls.push(condition)
    if (condition === 'G1') await new Promise(resolve => { resolveGeneration = resolve })
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })
  const running = service.startIndividual(session.session_id)
  await waitFor(() => calls.length === 1)
  const analytics = new AnalyticsGenerationCoordinator(workspace, {
    generate: async () => { throw new Error('Should not dispatch analytics.') },
    hasConsent: () => true,
  })
  await assert.rejects(analytics.startIndividual(session.session_id), /läuft bereits/)
  resolveGeneration()
  await running
  assert.deepEqual(calls, ['G1', 'G1.1'])
})

test('a feedback start rejected by an active analytics lease leaves feedback progress unchanged', async () => {
  const feedbackSession = createConfirmedSession()
  const analyticsSession = contracts.createResearchSession(
    contracts.brandId('synthetic-lecturer'),
    contracts.brandUUID('00000000-0000-4000-8000-000000000311'),
    {
      reflection_id: contracts.brandUUID('00000000-0000-4000-8000-000000000312'),
      reflection_label: 'R002',
      prepared_text: 'Synthetic analytics queue ownership check.',
    },
    '00000000-0000-4000-8000-000000000313',
    now,
    1,
  )
  const { workspace } = await setupWorkspace([feedbackSession, analyticsSession])
  const feedback = coordinator(workspace, async condition => {
    const artifact = createArtifact(feedbackSession, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })
  const analyticsEntered = deferred()
  const analyticsGate = deferred()
  const analytics = new AnalyticsGenerationCoordinator(workspace, {
    hasConsent: () => true,
    generate: async () => {
      analyticsEntered.resolve()
      await analyticsGate.promise
      throw new Error('Synthetic analytics failure.')
    },
  })

  const owningAnalytics = analytics.startIndividual(analyticsSession.session_id)
  await analyticsEntered.promise
  const before = feedback.snapshot()
  try {
    let competingError
    await assert.rejects(feedback.startIndividual(feedbackSession.session_id), error => {
      competingError = error
      return true
    })
    assert.match(competingError.message, /andere Generierungswarteschlange/)
    assert.deepEqual(feedback.snapshot(), before)
    assert.equal(feedback.currentAttemptId, null)
    assert.equal(workspace.generationActive, true)
  } finally {
    analyticsGate.resolve()
    await owningAnalytics
  }
})

test('a competing start rejection cannot take ownership from an active feedback request', async () => {
  const session = createConfirmedSession()
  const { workspace } = await setupWorkspace([session])
  const calls = []
  const dispatchEntered = deferred()
  const dispatchGate = deferred()
  const beginLease = workspace.beginGenerationLease.bind(workspace)
  let lease
  workspace.beginGenerationLease = () => {
    lease = beginLease()
    return lease
  }
  const beginContext = workspace.beginFeedbackRequestContext.bind(workspace)
  let context
  workspace.beginFeedbackRequestContext = (...args) => {
    context = beginContext(...args)
    return context
  }
  const service = coordinator(workspace, async condition => {
    calls.push(condition)
    if (condition === 'G1') {
      dispatchEntered.resolve()
      await dispatchGate.promise
    }
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })

  const owningStart = service.startIndividual(session.session_id)
  await dispatchEntered.promise
  const before = service.snapshot()
  const attemptId = service.currentAttemptId
  assert.ok(attemptId)
  assert.equal(context.attemptId, attemptId)
  assert.equal(workspace.isFeedbackRequestContextCurrent(context), true)
  assert.equal(workspace.isGenerationLeaseCurrent(lease), true)

  try {
    await assert.rejects(service.startBatch([session.session_id]), /läuft bereits/)
    assert.deepEqual(service.snapshot(), before)
    assert.equal(service.currentAttemptId, attemptId)
    assert.equal(workspace.isFeedbackRequestContextCurrent(context), true)
    assert.equal(workspace.isGenerationLeaseCurrent(lease), true)
    assert.equal(workspace.generationActive, true)
    assert.deepEqual(calls, ['G1'])
  } finally {
    dispatchGate.resolve()
    await owningStart
  }

  const saved = await workspace.load(session.session_id)
  assert.deepEqual(calls, ['G1', 'G1.1'])
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(saved.feedback.conditions['G1.1'].request.state, 'succeeded')
  assert.equal(saved.events.filter(event => event.type === 'feedback_succeeded').length, 2)
})

test('a competing resume rejection cannot mutate retained-outcome recovery', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const sessionKey = `${prefix}session::${session.session_id}`
  const beginLease = workspace.beginGenerationLease.bind(workspace)
  let lease
  workspace.beginGenerationLease = () => {
    lease = beginLease()
    return lease
  }
  const beginContext = workspace.beginFeedbackRequestContext.bind(workspace)
  let context
  workspace.beginFeedbackRequestContext = (...args) => {
    context = beginContext(...args)
    return context
  }
  const service = coordinator(workspace, async condition => {
    calls.push(condition)
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions.G1.request.state === 'succeeded')

  await service.startIndividual(session.session_id)
  const retainedOutcomeProgress = service.snapshot()
  const retainedOutcomeAttemptId = service.currentAttemptId
  await assert.rejects(service.startBatch([session.session_id]), /Feedbackwarteschlange besteht bereits/)
  assert.deepEqual(service.snapshot(), retainedOutcomeProgress)
  assert.equal(service.currentAttemptId, retainedOutcomeAttemptId)
  await workspace.retry(session.session_id)
  const originalRead = storage.readSession.bind(storage)
  const recoveryReadEntered = deferred()
  const recoveryReadGate = deferred()
  let sessionReads = 0
  storage.readSession = async key => {
    if (key === sessionKey && ++sessionReads === 2) {
      recoveryReadEntered.resolve()
      await recoveryReadGate.promise
    }
    return originalRead(key)
  }

  const owningResume = service.resume()
  await recoveryReadEntered.promise
  const before = service.snapshot()
  const attemptId = service.currentAttemptId
  assert.ok(attemptId)
  assert.equal(context.attemptId, attemptId)
  assert.equal(workspace.isFeedbackRequestContextCurrent(context), true)
  assert.equal(workspace.isGenerationLeaseCurrent(lease), true)

  try {
    let competingError
    await assert.rejects(service.resume(), error => {
      competingError = error
      return true
    })
    assert.deepEqual(service.snapshot(), before)
    assert.match(competingError.message, /läuft bereits/)
    assert.equal(service.currentAttemptId, attemptId)
    assert.equal(workspace.isFeedbackRequestContextCurrent(context), true)
    assert.equal(workspace.isGenerationLeaseCurrent(lease), true)
    assert.deepEqual(calls, ['G1'])
  } finally {
    recoveryReadGate.resolve()
    await owningResume
  }

  const saved = await workspace.load(session.session_id)
  assert.deepEqual(calls, ['G1', 'G1.1'])
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(saved.feedback.conditions['G1.1'].request.state, 'succeeded')
})

test('a duplicate start rejected during preparation leaves the owning action unchanged', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const listEntered = deferred()
  const listGate = deferred()
  const originalList = storage.listSessions.bind(storage)
  let holdNextSessionList = true
  storage.listSessions = async keyPrefix => {
    if (holdNextSessionList && keyPrefix === `${prefix}session::`) {
      holdNextSessionList = false
      listEntered.resolve()
      await listGate.promise
    }
    return originalList(keyPrefix)
  }
  const beginLease = workspace.beginGenerationLease.bind(workspace)
  let lease
  workspace.beginGenerationLease = () => {
    lease = beginLease()
    return lease
  }
  const service = coordinator(workspace, async condition => {
    calls.push(condition)
    const artifact = createArtifact(session, condition)
    return { artifact, generationBackendCommit: artifact.provenance.backend_commit }
  })

  const owningStart = service.startIndividual(session.session_id)
  await listEntered.promise
  const before = service.snapshot()
  assert.equal(service.currentAttemptId, null)
  assert.equal(workspace.isGenerationLeaseCurrent(lease), true)

  try {
    await assert.rejects(service.startBatch([session.session_id]), /läuft bereits/)
    assert.deepEqual(service.snapshot(), before)
    assert.equal(service.currentAttemptId, null)
    assert.equal(workspace.isGenerationLeaseCurrent(lease), true)
    assert.equal(workspace.generationActive, true)
    assert.deepEqual(calls, [])
  } finally {
    listGate.resolve()
    await owningStart
  }

  const saved = await workspace.load(session.session_id)
  assert.deepEqual(calls, ['G1', 'G1.1'])
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(saved.feedback.conditions['G1.1'].request.state, 'succeeded')
})

test('reload recovery interrupts only pending condition, preserves success, and is idempotent', async () => {
  const session = createConfirmedSession()
  let paired = contracts.beginPairedFeedbackRequest(session, 'G1', 'first-attempt', now)
  const g1Artifact = createArtifact(session, 'G1')
  paired = contracts.finishPairedFeedbackRequest(
    paired,
    'G1',
    'first-attempt',
    'succeeded',
    now,
    g1Artifact,
    undefined,
    g1Artifact.provenance.backend_commit,
  )
  paired = contracts.beginPairedFeedbackRequest(paired, 'G1.1', 'second-attempt', now)
  const { workspace } = await setupWorkspace([paired])

  assert.deepEqual(await workspace.recover(), ['second-attempt'])
  let recovered = await workspace.load(session.session_id)
  assert.equal(recovered.feedback.conditions.G1.request.state, 'succeeded')
  assert.deepEqual(recovered.feedback.conditions.G1.original, g1Artifact)
  assert.equal(recovered.feedback.conditions['G1.1'].request.state, 'interrupted')
  assert.deepEqual(await workspace.recover(), [])
  recovered = await workspace.load(session.session_id)
  assert.equal(recovered.feedback.conditions['G1.1'].attempt_ids.length, 1)
})
