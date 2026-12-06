import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'
import { createArtifact, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { AnalyticsGenerationCoordinator } = require(process.env.PREBI_ANALYTICS_GENERATION_MODULE)
const { FeedbackApiError } = require(process.env.PREBI_FEEDBACK_API_MODULE)
const { feedbackEligibility, PairedFeedbackGenerationCoordinator } = require(process.env.PREBI_FEEDBACK_GENERATION_MODULE)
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
  const storage = {
    entries,
    failNextWrite(predicate) { failWriteWhen = predicate },
    async readSession(key) { return structuredClone(entries.get(key)) },
    async writeSession(key, value) {
      if (failWriteWhen?.(key, value)) {
        failWriteWhen = undefined
        throw new Error('Synthetic quota failure')
      }
      entries.set(key, structuredClone(value))
    },
    async writeSessionsAtomically(replacements) {
      for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
    },
    async listSessions(keyPrefix) {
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
    && value.feedback.conditions.G1.request.state === 'pending')

  await service.startIndividual(session.session_id)
  assert.equal(calls.length, 0)
  assert.equal(service.snapshot().paused, true)
  const pending = await workspace.load(session.session_id)
  assert.equal(service.currentAttemptId, pending.feedback.conditions.G1.request.attempt_id)
  await workspace.retry(session.session_id)
  await service.resume()
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  const saved = await workspace.load(session.session_id)
  assert.ok(saved.analytics.locked_at)
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
})

test('outcome-save failure retries the exact outcome without redispatch or duplicate transition', async () => {
  const session = createConfirmedSession()
  const { workspace, storage } = await setupWorkspace([session])
  const calls = []
  const service = coordinator(workspace, makeGenerator([session], calls))
  storage.failNextWrite((_key, value) => value.feedback?.format === 'paired_document_generation'
    && value.feedback.conditions.G1.request.state === 'succeeded')

  await service.startIndividual(session.session_id)
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  assert.equal(service.snapshot().paused, true)
  await workspace.retry(session.session_id)
  await service.resume()
  assert.equal(calls.filter(call => call.condition === 'G1').length, 1)
  assert.equal(calls.filter(call => call.condition === 'G1.1').length, 1)
  const saved = await workspace.load(session.session_id)
  assert.equal(saved.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(saved.events.filter(event => event.type === 'feedback_succeeded'
    && event.details.condition === 'G1').length, 1)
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
