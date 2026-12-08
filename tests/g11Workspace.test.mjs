import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import test, { afterEach } from 'node:test'
import { confirmPair, createArtifact, createConfirmedSession, now, useEligibleHistoricalProvenance } from './feedbackTestUtils.mjs'
import { buildWp7WorkspaceExport } from './wp7/fixtures.mjs'

const require = createRequire(import.meta.url)
const modulePath = process.env.PREBI_G11_WORKSPACE_MODULE
const contractsPath = process.env.PREBI_RESEARCH_CONTRACTS_MODULE
const compiledLocalModule = `${modulePath.slice(0, modulePath.lastIndexOf('/') + 1)}localSessions.js`
const entries = new Map()
let writeFailure = null
let replaceFailure = null
let held = false
let gatedReadKey = null
let readGate = null
let onReadStart = null
let writeGate = null
let onWriteStart = null
let onWriteComplete = null
let writeAttemptCount = 0
const readGates = new Map()
const workspaces = new Set()

const storage = {
  async readSession(key) {
    const queuedGates = readGates.get(key)
    const queuedGate = queuedGates?.shift()
    if (queuedGate) {
      queuedGate.started()
      await queuedGate.promise
    }
    if (key === gatedReadKey && readGate) {
      onReadStart?.()
      onReadStart = null
      await readGate
    }
    return structuredClone(entries.get(key))
  },
  async writeSession(key, value) {
    writeAttemptCount++
    onWriteStart?.()
    onWriteStart = null
    if (writeFailure) throw writeFailure
    if (writeGate) await writeGate
    entries.set(key, structuredClone(value))
    onWriteComplete?.()
    onWriteComplete = null
  },
  async writeSessionsAtomically(replacements) {
    if (writeFailure) throw writeFailure
    if (writeGate) await writeGate
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
  async listSessions(prefix) {
    return [...entries].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value: structuredClone(value) }))
  },
  async replaceSessions(prefix, replacements) {
    if (replaceFailure) throw replaceFailure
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
const { G11Workspace, MAX_WORKSPACE_EXPORT_BYTES, createAutosaver, createLatestRequestGuard, createWorkspaceRefreshCoordinator, hasChangesSinceWorkspaceExport, parseWorkspaceExport, serializeWorkspaceExport, workspaceExportByteLength } = require(modulePath)
const contracts = require(contractsPath)
const { defaultFeedbackLetterConfiguration } = require(`${modulePath.slice(0, modulePath.lastIndexOf('/') + 1)}feedbackLetterConfiguration.js`)
const feedbackContracts = require(process.env.PREBI_FEEDBACK_CONTRACTS_MODULE)
const { createFeedbackPairPresentation } = require(process.env.PREBI_FEEDBACK_GENERATION_PRESENTATION_MODULE)
const { completeAnalyticsReview, createAnalyticsReviewEvaluation } = require(process.env.PREBI_ANALYTICS_REVIEW_COMPLETION_MODULE)
const { applyAnalyticsReviewDraft, applyCorrectionDraftToWorkspace, createClassificationDraft } = require(process.env.PREBI_ANALYTICS_REVIEW_DRAFT_MODULE)
const { AnalyticsGenerationCoordinator } = require(process.env.PREBI_ANALYTICS_GENERATION_MODULE)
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
  gatedReadKey = null
  readGate = null
  onReadStart = null
  writeGate = null
  onWriteStart = null
  onWriteComplete = null
  writeAttemptCount = 0
  readGates.clear()
})

function bundle(index) {
  return contracts.createReflectionBundle([{ reflection_label: `R${String(index + 1).padStart(3, '0')}`, prepared_text: `Reflexion ${index}` }])
}

function completedAnalytics(session, attemptId = 'wp5-guarded-apply-attempt') {
  const timestamp = '2026-12-01T10:00:00.000Z'
  const text = session.prepared_text
  const analytics = {
    original: {
      document_id: session.reflection_id,
      original_text: text,
      document_text: text,
      segments: [{
        segment_id: 's1',
        text,
        char_offset_start: 0,
        char_offset_end: Array.from(text).length,
        order: 0,
        scope: 'in_scope',
        scope_confidence: 'confirmed',
        scope_explanation: null,
        boundary_uncertainty: null,
        process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
        edit_history: [],
      }],
      state: 'original',
      metadata: {
        schema_version: '1.0.0',
        codebook_version: '0.2.0',
        prompt_version: '1.1.0',
        model_identifier: 'gemini-3.5-flash-lite',
        analysis_timestamp: timestamp,
      },
      next_segment_number: 2,
    },
    reviewed: null,
    confirmed_at: null,
    locked_at: null,
    source_schema_version: '1.0.0',
    source_model_version: 'gemini-3.5-flash-lite',
    source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
    generation_backend_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
  }
  const pending = contracts.beginAnalyticsRequest(session, attemptId, timestamp)
  return contracts.finishAnalyticsRequest(pending, attemptId, 'succeeded', timestamp, analytics)
}

async function newWorkspace(id = 'L03') {
  entries.clear()
  writeFailure = null
  replaceFailure = null
  gatedReadKey = null
  readGate = null
  onReadStart = null
  writeGate = null
  writeAttemptCount = 0
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(id)
  return workspace
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await predicate()) return
    await new Promise(resolve => setTimeout(resolve, 2))
  }
  throw new Error('Timed out waiting for synthetic asynchronous operation.')
}

function delayNextRead(key) {
  let markStarted
  let release
  const started = new Promise(resolve => { markStarted = resolve })
  const promise = new Promise(resolve => { release = resolve })
  const queued = readGates.get(key) ?? []
  queued.push({ started: markStarted, promise })
  readGates.set(key, queued)
  return { started, release }
}

test('letter configuration saves durably, isolates callers, resets, and tracks the exported snapshot', async () => {
  const workspace = await newWorkspace()
  const defaults = defaultFeedbackLetterConfiguration()
  const { session } = await workspace.importBundle(bundle(10), crypto.randomUUID())
  const before = await workspace.list()
  const configurationA = { ...defaults, title: 'Version A', salutation: '', section_headings: { ...defaults.section_headings, strengths: 'Eigenes Lob' } }
  await workspace.saveLetterConfiguration(configurationA)
  configurationA.section_headings.strengths = 'Mutated after save'
  const exportedA = await workspace.exportWorkspace()
  assert.equal(exportedA.letter_configuration.section_headings.strengths, 'Eigenes Lob')
  const configurationB = { ...defaults, title: 'Version B' }
  await workspace.saveLetterConfiguration(configurationB)
  await workspace.recordExport(exportedA)
  let metadata = await workspace.metadata()
  assert.equal(metadata.letter_configuration.title, 'Version B')
  assert.equal(metadata.last_exported_letter_configuration.title, 'Version A')
  assert.equal(hasChangesSinceWorkspaceExport([session], metadata.last_exported_revisions, metadata.last_exported_schema_version, metadata.letter_configuration, metadata.last_exported_letter_configuration), true)
  const lease = workspace.beginGenerationLease()
  await assert.rejects(workspace.saveLetterConfiguration(defaults), /Analysewarteschlange/)
  workspace.finishGenerationLease(lease)
  await workspace.releaseEditing()
  assert.equal(await workspace.acquireEditing(), true)
  assert.deepEqual(await workspace.getLetterConfiguration(), configurationB)
  const result = await workspace.getLetterConfiguration()
  result.title = 'Mutated'
  assert.deepEqual(await workspace.getLetterConfiguration(), configurationB)
  writeFailure = new Error('injected metadata failure')
  await assert.rejects(workspace.saveLetterConfiguration(defaults), /injected metadata failure/)
  await assert.rejects(workspace.resetLetterConfiguration(), /injected metadata failure/)
  assert.deepEqual((await workspace.exportWorkspace([], true)).letter_configuration, configurationB)
  writeFailure = null
  assert.deepEqual(await workspace.resetLetterConfiguration(), defaults)
  assert.deepEqual(await workspace.list(), before)
  metadata = await workspace.metadata()
  assert.equal(metadata.last_exported_letter_configuration.title, 'Version A')
  await workspace.releaseEditing()
  await assert.rejects(workspace.saveLetterConfiguration(configurationB), /schreibgeschützt/)
})

test('workspace export reads metadata and sessions together and validates their relationship', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(50), crypto.randomUUID())
  const listSessions = storage.listSessions
  const readSession = storage.readSession
  const reads = []
  storage.listSessions = async prefix => {
    reads.push(prefix)
    return listSessions(prefix)
  }
  storage.readSession = async key => {
    reads.push(key)
    return readSession(key)
  }
  try {
    const snapshot = await workspace.exportWorkspace()
    assert.deepEqual(reads, ['g1.1::'])
    assert.deepEqual(snapshot.sessions, [session])
    const metadataKey = 'g1.1::workspace'
    entries.set(metadataKey, { ...entries.get(metadataKey), lecturer_id: 'different-lecturer' })
    await assert.rejects(workspace.exportWorkspace(), /WP4_CONTRACT/)
  } finally {
    storage.listSessions = listSessions
    storage.readSession = readSession
  }
})

test('generation completion after the snapshot boundary belongs to the next export', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(54), crypto.randomUUID())
  const timestamp = '2026-12-01T10:00:00.000Z'
  const pending = contracts.beginAnalyticsRequest(session, 'snapshot-attempt', timestamp)
  await workspace.save(pending)
  const completed = completedAnalytics(session, 'snapshot-attempt')
  const originalList = storage.listSessions
  let interleaved = false
  storage.listSessions = async prefix => {
    const snapshot = await originalList(prefix)
    if (prefix === 'g1.1::' && !interleaved) {
      interleaved = true
      entries.set(`g1.1::session::${session.session_id}`, structuredClone(completed))
    }
    return snapshot
  }
  try {
    assert.deepEqual((await workspace.exportWorkspace()).sessions[0], pending)
    assert.deepEqual((await workspace.exportWorkspace()).sessions[0], completed)
  } finally { storage.listSessions = originalList }
})

test('export freshness detects removed sessions as well as added and revised sessions', () => {
  const configuration = defaultFeedbackLetterConfiguration()
  const one = { session_id: 'one', revision: 1 }
  const two = { session_id: 'two', revision: 2 }
  const revisions = { one: 1, two: 2 }
  const changed = sessions => hasChangesSinceWorkspaceExport(sessions, revisions, '1.5.0', configuration, configuration)
  assert.equal(changed([one, two]), false)
  assert.equal(changed([one]), true)
  assert.equal(changed([one, two, { session_id: 'three', revision: 0 }]), true)
  assert.equal(changed([one, { ...two, revision: 3 }]), true)
})

test('CR2 preserves empty historical analytics representations during export', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(51), crypto.randomUUID())
  const analyzed = completedAnalytics(session)
  await workspace.save(analyzed)
  const key = `g1.1::session::${session.session_id}`
  for (const fields of [
    {},
    { uncertainty_explanations: null },
    { uncertainty_explanations: {}, segment_edit_history: [] },
  ]) {
    const stored = structuredClone(analyzed)
    Object.assign(stored.analytics, fields)
    entries.set(key, stored)
    for (const emergency of [false, true]) {
      const exported = await workspace.exportWorkspace([], emergency)
      assert.deepEqual(exported.sessions[0], stored)
    }
  }
})

test('CR2 rejects populated historical analytics fields without changing storage or export status', async () => {
  const workspace = await newWorkspace()
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session.json', import.meta.url), 'utf8'))
  const imported = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export.json', import.meta.url), 'utf8'))
  imported.sessions = [historical]
  historical.analytics.uncertainty_explanations = { s1: { provider_log: 'SYNTHETIC_SECRET' } }
  historical.analytics.segment_edit_history = [{ original_filename: 'SYNTHETIC_SECRET.pdf' }]
  assert.equal(await workspace.restore(imported, true), 'restored')
  const key = `g1.1::session::${historical.session_id}`
  const stored = await storage.readSession(key)
  assert.deepEqual(stored.analytics.uncertainty_explanations, historical.analytics.uncertainty_explanations)
  assert.deepEqual(stored.analytics.segment_edit_history, historical.analytics.segment_edit_history)
  for (const [field, otherField] of [
    ['uncertainty_explanations', 'segment_edit_history'],
    ['segment_edit_history', 'uncertainty_explanations'],
  ]) {
    const candidate = structuredClone(stored)
    delete candidate.analytics[otherField]
    entries.set(key, candidate)
    const before = structuredClone([...entries])
    for (const emergency of [false, true]) {
      await assert.rejects(workspace.exportWorkspace([], emergency), error => {
        assert.match(error.message, new RegExp(`analytics\\.${field}`))
        assert.ok(error.message.includes(historical.session_id))
        assert.ok(!error.message.includes('SYNTHETIC_SECRET'))
        return true
      })
      assert.deepEqual([...entries], before)
    }
  }
})

test('CR1 rejects unrecognized event metadata in both export modes without disclosing values', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(52), crypto.randomUUID())
  const exported = await workspace.exportWorkspace()
  await workspace.recordExport(exported)
  const key = `g1.1::session::${session.session_id}`
  const stored = structuredClone(session)
  stored.events[0].details.original_filename = 'SYNTHETIC_PRIVATE_ORIGINAL.pdf'
  stored.events[0].details.provider_log = 'SYNTHETIC_PROVIDER_LOG'
  assert.doesNotThrow(() => contracts.parseResearchSession(stored))
  entries.set(key, stored)
  const before = structuredClone([...entries])
  for (const emergency of [false, true]) {
    await assert.rejects(workspace.exportWorkspace([], emergency), error => {
      assert.match(error.message, /events\[0\]\.details\.\[unbekannt\]/)
      assert.match(error.message, /reflection_prepared/)
      assert.ok(error.message.includes(session.session_id))
      assert.ok(!error.message.includes('original_filename'))
      assert.ok(!error.message.includes('provider_log'))
      assert.ok(!error.message.includes('SYNTHETIC_PRIVATE_ORIGINAL'))
      assert.ok(!error.message.includes('SYNTHETIC_PROVIDER_LOG'))
      return true
    })
    assert.deepEqual([...entries], before)
  }
})

test('complete contract validation precedes privacy eligibility without exposing validator details', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(55), crypto.randomUUID())
  const key = `g1.1::session::${session.session_id}`
  const invalid = structuredClone(session)
  invalid.events[0].details.SYNTHETIC_PRIVATE_KEY = 'SYNTHETIC_SECRET'
  invalid.lecturer_id = 'different-lecturer'
  entries.set(key, invalid)
  for (const emergency of [false, true]) {
    await assert.rejects(workspace.exportWorkspace([], emergency), error => {
      assert.match(error.message, /WP4_CONTRACT/)
      assert.ok(!error.message.includes('SYNTHETIC_PRIVATE'))
      assert.ok(!error.message.includes('different-lecturer'))
      return true
    })
  }
})

test('export excludes unrelated local records while preserving filename-like research text', async () => {
  const workspace = await newWorkspace()
  const researchText = 'Synthetische Reflexion über beispiel.pdf.'
  const input = contracts.createReflectionBundle([{ reflection_label: 'R001', prepared_text: researchText }])
  const { session } = await workspace.importBundle(input, crypto.randomUUID())
  entries.set('preparation::private', { filename: 'SYNTHETIC_PRIVATE_ORIGINAL.pdf' })
  entries.set('g1.1::private-mapping', { log: 'SYNTHETIC_PROVIDER_LOG' })
  const exported = await workspace.exportWorkspace()
  assert.equal(exported.sessions.find(item => item.session_id === session.session_id).prepared_text, researchText)
  assert.doesNotMatch(JSON.stringify(exported), /SYNTHETIC_PRIVATE_ORIGINAL|SYNTHETIC_PROVIDER_LOG/)
})

test('unknown technical error categories block both modes without value disclosure', async () => {
  const workspace = await newWorkspace()
  await workspace.restore(buildWp7WorkspaceExport(), true)
  const session = (await workspace.list()).find(item => item.reflection_label === 'R010')
  const event = session.events.find(item => item.type === 'feedback_failed')
  session.feedback.conditions['G1.1'].request.safe_error_category = 'SYNTHETIC_PRIVATE_ERROR'
  event.details.safe_error_category = 'SYNTHETIC_PRIVATE_ERROR'
  assert.doesNotThrow(() => contracts.parseResearchSession(session))
  entries.set(`g1.1::session::${session.session_id}`, session)
  for (const emergency of [false, true]) {
    await assert.rejects(workspace.exportWorkspace([], emergency), error => {
      assert.match(error.message, /safe_error_category/)
      assert.ok(!error.message.includes('SYNTHETIC_PRIVATE_ERROR'))
      return true
    })
  }
})

test('CR4 preserves recognized model metadata and rejects unknown values in both export modes', async () => {
  const workspace = await newWorkspace()
  await workspace.restore(buildWp7WorkspaceExport(), true)
  const snapshot = await workspace.exportWorkspace()
  await workspace.recordExport(snapshot)
  const session = snapshot.sessions[0]
  assert.equal(session.analytics.original.metadata.model_identifier, 'gemini-3.5-flash-lite')
  assert.equal(session.feedback.conditions.G1.original.provenance.model_name, 'gemini-3.5-flash-lite')
  const key = `g1.1::session::${session.session_id}`
  const scenarios = [
    [candidate => {
      candidate.analytics.original.metadata.model_identifier = 'SYNTHETIC_PRIVATE_FILENAME.pdf'
      candidate.analytics.reviewed.metadata.model_identifier = 'SYNTHETIC_PRIVATE_FILENAME.pdf'
    }, 'analytics.original.metadata.model_identifier'],
    [candidate => { candidate.analytics.source_model_version = 'SYNTHETIC_PRIVATE_LOG' }, 'analytics.source_model_version'],
    [candidate => {
      candidate.analytics.original.metadata.prompt_version = '99.0.0'
      candidate.analytics.reviewed.metadata.prompt_version = '99.0.0'
    }, 'analytics.original.metadata.prompt_version'],
    [candidate => {
      candidate.feedback.conditions.G1.original.provenance.model_name = 'unrecognized-model'
      candidate.feedback.conditions['G1.1'].original.provenance.model_name = 'unrecognized-model'
    }, 'feedback.conditions.G1.original.provenance.model_name'],
  ]
  for (const [modify, path] of scenarios) {
    const candidate = structuredClone(session)
    modify(candidate)
    assert.doesNotThrow(() => contracts.parseResearchSession(candidate))
    entries.set(key, candidate)
    const before = structuredClone([...entries])
    for (const emergency of [false, true]) {
      await assert.rejects(workspace.exportWorkspace([], emergency), error => {
        assert.ok(error.message.includes(path))
        assert.ok(!error.message.includes('SYNTHETIC_PRIVATE'))
        assert.ok(!error.message.includes('unrecognized-model'))
        assert.ok(!error.message.includes('99.0.0'))
        return true
      })
      assert.deepEqual([...entries], before)
    }
  }
})

test('CR-R01 rejects unrecognized analytics schema and codebook versions without changing storage', async () => {
  const workspace = await newWorkspace('synthetic-lecturer')
  const session = createConfirmedSession()
  const key = `g1.1::session::${session.session_id}`
  entries.set(key, structuredClone(session))
  for (const codebook of ['0.1.0', '0.2.0']) {
    const candidate = structuredClone(session)
    for (const artifact of ['original', 'reviewed']) candidate.analytics[artifact].metadata.codebook_version = codebook
    entries.set(key, candidate)
    for (const emergency of [false, true]) assert.deepEqual((await workspace.exportWorkspace([], emergency)).sessions[0], candidate)
  }
  for (const [field, value] of [
    ['schema_version', '99.0.0'],
    ['schema_version', '1.0.0-SYNTHETIC-PRIVATE'],
    ['codebook_version', '99.0.0'],
    ['codebook_version', '0.1.0-SYNTHETIC-PRIVATE'],
  ]) {
    const candidate = structuredClone(session)
    for (const artifact of ['original', 'reviewed']) candidate.analytics[artifact].metadata[field] = value
    assert.doesNotThrow(() => contracts.parseResearchSession(candidate))
    entries.set(key, candidate)
    const before = structuredClone([...entries])
    for (const emergency of [false, true]) {
      await assert.rejects(workspace.exportWorkspace([], emergency), error => {
        assert.ok(error.message.includes(`analytics.original.metadata.${field}`))
        assert.ok(!error.message.includes(value))
        return true
      })
      assert.deepEqual([...entries], before)
    }
  }
  entries.set(key, session)
  const imported = await workspace.exportWorkspace()
  for (const artifact of ['original', 'reviewed']) imported.sessions[0].analytics[artifact].metadata.schema_version = '99.0.0'
  assert.equal(await workspace.restore(imported, true), 'restored')
  const stored = await workspace.load(session.session_id)
  assert.equal(stored.analytics.original.metadata.schema_version, '99.0.0')
  for (const emergency of [false, true]) await assert.rejects(workspace.exportWorkspace([], emergency), /WP4_PRIVACY/)
  assert.deepEqual(await workspace.load(session.session_id), stored)
})

test('CR4 keeps unrecognized historical model identifiers importable and unchanged', async () => {
  const workspace = await newWorkspace()
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/examples/example-research-session-1.2.0.json', import.meta.url), 'utf8'))
  const imported = {
    kind: 'prebi_workspace_export', schema_version: '1.2.0',
    exported_at: now, lecturer_id: historical.lecturer_id, application_version: '0.1.0', sessions: [historical],
  }
  assert.equal(await workspace.restore(imported, true), 'restored')
  const stored = await workspace.load(historical.session_id)
  assert.equal(stored.analytics.original.metadata.model_identifier, historical.analytics.original.metadata.model_identifier)
  assert.equal(stored.feedback.original.provenance.model_name, historical.feedback.original.provenance.model_name)
  for (const emergency of [false, true]) await assert.rejects(workspace.exportWorkspace([], emergency), /WP4_PRIVACY/)
  assert.deepEqual(await workspace.load(historical.session_id), stored)
})

test('CR3 permits recognized historical artifacts and rejects nested historical metadata', async () => {
  const workspace = await newWorkspace()
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/examples/example-research-session-1.2.0.json', import.meta.url), 'utf8'))
  for (const artifact of [historical.analytics.original, historical.analytics.reviewed]) {
    artifact.metadata.model_identifier = 'gemini-3.5-flash-lite'
    artifact.metadata.prompt_version = '1.1.0'
  }
  useEligibleHistoricalProvenance(historical.feedback.original)
  historical.feedback.original.provenance.generation_parameters = { temperature: 0.3, top_p: 0.8, top_k: 10, max_output_tokens: 100, seed: -1 }
  historical.feedback.revisions = [{ revision: 1, timestamp: now, trigger: 'field_blur', feedback: structuredClone(historical.feedback.draft) }]
  const imported = {
    kind: 'prebi_workspace_export', schema_version: '1.2.0',
    exported_at: now, lecturer_id: historical.lecturer_id, application_version: '0.1.0', sessions: [historical],
  }
  assert.equal(await workspace.restore(imported, true), 'restored')
  const stored = await workspace.load(historical.session_id)
  for (const emergency of [false, true]) assert.deepEqual((await workspace.exportWorkspace([], emergency)).sessions[0], stored)
  const key = `g1.1::session::${historical.session_id}`
  for (const [modify, path] of [
    [candidate => { candidate.feedback.original.provenance.generation_parameters.SYNTHETIC_PRIVATE_KEY = 'SYNTHETIC_SECRET' }, 'feedback.original.provenance.generation_parameters'],
    [candidate => { candidate.feedback.draft.SYNTHETIC_PRIVATE_KEY = 'SYNTHETIC_SECRET' }, 'feedback.draft'],
    [candidate => { candidate.feedback.revisions[0].feedback.SYNTHETIC_PRIVATE_KEY = 'SYNTHETIC_SECRET' }, 'feedback.revisions[0].feedback'],
  ]) {
    const candidate = structuredClone(stored)
    modify(candidate)
    assert.doesNotThrow(() => contracts.parseResearchSession(candidate))
    entries.set(key, candidate)
    for (const emergency of [false, true]) {
      await assert.rejects(workspace.exportWorkspace([], emergency), error => {
        assert.ok(error.message.includes(path))
        assert.ok(!error.message.includes('SYNTHETIC_PRIVATE_KEY'))
        assert.ok(!error.message.includes('SYNTHETIC_SECRET'))
        return true
      })
      assert.deepEqual(await workspace.load(historical.session_id), candidate)
    }
  }
})

test('CR-R01 checks historical feedback technical provenance without changing imported data', async () => {
  const workspace = await newWorkspace()
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/examples/example-research-session-1.2.0.json', import.meta.url), 'utf8'))
  for (const artifact of [historical.analytics.original, historical.analytics.reviewed]) {
    artifact.metadata.model_identifier = 'gemini-3.5-flash-lite'
    artifact.metadata.prompt_version = '1.1.0'
  }
  useEligibleHistoricalProvenance(historical.feedback.original)
  historical.feedback.draft = structuredClone(historical.feedback.original)
  historical.feedback.revisions = [{ revision: 1, timestamp: now, trigger: 'field_blur', feedback: structuredClone(historical.feedback.original) }]
  const imported = {
    kind: 'prebi_workspace_export', schema_version: '1.2.0',
    exported_at: now, lecturer_id: historical.lecturer_id, application_version: '0.1.0', sessions: [historical],
  }
  await workspace.restore(imported, true)
  const stored = await workspace.load(historical.session_id)
  for (const emergency of [false, true]) assert.deepEqual((await workspace.exportWorkspace([], emergency)).sessions[0], stored)
  const key = `g1.1::session::${historical.session_id}`
  for (const [location, select] of [
    ['original', feedback => feedback.original],
    ['draft', feedback => feedback.draft],
    ['revisions[0].feedback', feedback => feedback.revisions[0].feedback],
  ]) {
    for (const [path, mutate, value] of [
      ['rubric_id', provenance => { provenance.rubric_id = 'synthetic-private' }, 'synthetic-private'],
      ['rubric_version', provenance => { provenance.rubric_version = '1.3.0+private' }, '1.3.0+private'],
      ['pipeline_version', provenance => { provenance.pipeline_version = '99.0.0' }, '99.0.0'],
      ['prompt_components[0].artifact_id', provenance => { provenance.prompt_components[0].artifact_id = 'synthetic-private' }, 'synthetic-private'],
      ['prompt_components[0].version', provenance => { provenance.prompt_components[0].version = '3.0.0+private' }, '3.0.0+private'],
    ]) {
      const candidate = structuredClone(stored)
      mutate(select(candidate.feedback).provenance)
      assert.doesNotThrow(() => contracts.parseResearchSession(candidate))
      entries.set(key, candidate)
      const before = structuredClone([...entries])
      for (const emergency of [false, true]) {
        await assert.rejects(workspace.exportWorkspace([], emergency), error => {
          assert.ok(error.message.includes(`feedback.${location}.provenance.${path}`))
          assert.ok(!error.message.includes(value))
          return true
        })
        assert.deepEqual([...entries], before)
      }
    }
  }
  const unknown = structuredClone(imported)
  unknown.sessions[0].feedback.original.provenance.pipeline_version = '99.0.0'
  assert.equal(await workspace.restore(unknown, true), 'restored')
  assert.equal((await workspace.load(historical.session_id)).feedback.original.provenance.pipeline_version, '99.0.0')
  for (const emergency of [false, true]) await assert.rejects(workspace.exportWorkspace([], emergency), /WP4_PRIVACY/)
})

test('CR-R01 checks paired feedback rubric and pipeline provenance in both conditions', async () => {
  const workspace = await newWorkspace('synthetic-lecturer')
  for (const condition of ['G1', 'G1.1']) {
    const confirmed = createConfirmedSession()
    const attempt = `synthetic-${condition}`
    const pending = contracts.beginPairedFeedbackRequest(confirmed, condition, attempt, now)
    const artifact = createArtifact(confirmed, condition)
    const session = contracts.finishPairedFeedbackRequest(pending, condition, attempt, 'succeeded', now, artifact, undefined, artifact.provenance.backend_commit)
    const key = `g1.1::session::${session.session_id}`
    for (const [field, value] of [['rubric_id', 'synthetic-private'], ['rubric_version', '9.0.0'], ['pipeline_version', '9.0.0']]) {
      const candidate = structuredClone(session)
      candidate.feedback.conditions[condition].original.provenance[field] = value
      assert.doesNotThrow(() => contracts.parseResearchSession(candidate))
      entries.set(key, candidate)
      for (const emergency of [false, true]) {
        await assert.rejects(workspace.exportWorkspace([], emergency), error =>
          error.message.includes(`feedback.conditions.${condition}.original.provenance.${field}`) && !error.message.includes(value))
      }
    }
    entries.delete(key)
  }
})

test('CR3 validates paired generation parameter domains without changing artifacts', async () => {
  const workspace = await newWorkspace()
  await workspace.restore(buildWp7WorkspaceExport(), true)
  const session = (await workspace.exportWorkspace()).sessions[0]
  const key = `g1.1::session::${session.session_id}`
  for (const parameters of [
    { temperature: -0.1 }, { top_p: 1.1 }, { top_k: 0 },
    { seed: '1' }, { SYNTHETIC_PRIVATE_KEY: { log: 'SYNTHETIC_SECRET' } },
  ]) {
    const candidate = structuredClone(session)
    for (const condition of ['G1', 'G1.1']) candidate.feedback.conditions[condition].original.provenance.generation_parameters = parameters
    assert.doesNotThrow(() => contracts.parseResearchSession(candidate))
    entries.set(key, candidate)
    for (const emergency of [false, true]) {
      await assert.rejects(workspace.exportWorkspace([], emergency), error => {
        assert.match(error.message, /generation_parameters/)
        assert.ok(!error.message.includes('SYNTHETIC_PRIVATE_KEY'))
        assert.ok(!error.message.includes('SYNTHETIC_SECRET'))
        return true
      })
    }
  }
})

test('recording an old export after replacement cannot mark the replacement as exported', async () => {
  const workspace = await newWorkspace()
  await workspace.importBundle(bundle(53), crypto.randomUUID())
  const previous = await workspace.exportWorkspace()
  const replacement = structuredClone(previous)
  replacement.sessions[0].prepared_text = 'Replacement with the same session ID and revision.'
  assert.equal(await workspace.restore(replacement, true), 'restored')
  const before = await workspace.metadata()
  await assert.rejects(workspace.recordExport(previous), /nicht mehr zum aktuellen Arbeitsbereich/)
  assert.deepEqual(await workspace.metadata(), before)
})

test('workspace byte measurement uses the exact UTF-8 download serialization', () => {
  const workspace = {
    kind: 'prebi_workspace_export', schema_version: '1.5.0', exported_at: now,
    lecturer_id: 'L03', application_version: 'ä', sessions: [], letter_configuration: defaultFeedbackLetterConfiguration(),
  }
  assert.equal(workspaceExportByteLength(workspace), Buffer.byteLength(serializeWorkspaceExport(workspace), 'utf8'))
  const overhead = workspaceExportByteLength({ ...workspace, application_version: '' })
  workspace.application_version = 'ä'.repeat((MAX_WORKSPACE_EXPORT_BYTES - overhead) / 2)
    + 'a'.repeat((MAX_WORKSPACE_EXPORT_BYTES - overhead) % 2)
  assert.equal(workspaceExportByteLength(workspace), MAX_WORKSPACE_EXPORT_BYTES)
  workspace.application_version += 'a'
  assert.equal(workspaceExportByteLength(workspace), MAX_WORKSPACE_EXPORT_BYTES + 1)
})

test('oversized normal export fails without loss while emergency export preserves the complete artifact', async () => {
  const workspace = await newWorkspace()
  await workspace.restore(buildWp7WorkspaceExport(), true)
  const target = (await workspace.list()).find(item => item.reflection_label === 'R005')
  target.feedback.review.selected_review.draft.assessment.component_assessments[0].justification = 'ä'.repeat(25_000_000)
  assert.doesNotThrow(() => contracts.parseResearchSession(target))
  const key = `g1.1::session::${target.session_id}`
  entries.set(key, target)
  const before = await workspace.metadata()
  await assert.rejects(workspace.exportWorkspace(), /50\.000\.000 Bytes/)
  assert.deepEqual(await workspace.metadata(), before)
  const emergency = await workspace.exportWorkspace([], true)
  assert.ok(workspaceExportByteLength(emergency) > MAX_WORKSPACE_EXPORT_BYTES)
  assert.deepEqual(emergency.sessions.find(item => item.session_id === target.session_id), target)
  assert.deepEqual(await workspace.metadata(), before)
  console.log(`WP4 synthetic 10-session oversized emergency: ${workspaceExportByteLength(emergency)} UTF-8 bytes`)
})

test('populated v1.0 through v1.4 workspaces restore as exact established migrations', async () => {
  const source10 = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export.json', import.meta.url), 'utf8'))
  const source11 = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export-1.1.0.json', import.meta.url), 'utf8'))
  const session12 = JSON.parse(readFileSync(new URL('../schemas/g1.1/examples/example-research-session-1.2.0.json', import.meta.url), 'utf8'))
  for (const artifact of [session12.analytics.original, session12.analytics.reviewed]) {
    artifact.metadata.model_identifier = 'gemini-3.5-flash-lite'
    artifact.metadata.prompt_version = '1.1.0'
  }
  useEligibleHistoricalProvenance(session12.feedback.original)
  const migrated = contracts.migrateResearchSession(session12)
  const sources = [source10, source11, ...['1.2.0', '1.3.0', '1.4.0'].map(version => ({
    kind: 'prebi_workspace_export', schema_version: version, exported_at: now,
    lecturer_id: session12.lecturer_id, application_version: '0.1.0',
    sessions: [version === '1.2.0' ? session12 : { ...migrated, schema_version: version }],
  }))]
  const workspace = await newWorkspace()
  for (const source of sources) {
    const expected = contracts.migrateWorkspaceExport(source)
    assert.ok(['restored', 'identical'].includes(await workspace.restore(source, true)))
    assert.deepEqual(await workspace.list(), expected.sessions)
    if (source.schema_version === '1.0.0' || source.schema_version === '1.1.0') {
      await assert.rejects(workspace.exportWorkspace(), /WP4_PRIVACY/)
    } else {
      assert.deepEqual((await workspace.exportWorkspace()).sessions, expected.sessions)
    }
  }
})

test('representative mixed synthetic workspace remains below the recovery limit', async () => {
  const workspace = await newWorkspace()
  await workspace.restore(buildWp7WorkspaceExport(), true)
  const exported = await workspace.exportWorkspace()
  const bytes = workspaceExportByteLength(exported)
  assert.equal(exported.sessions.length, 10)
  assert.ok(bytes < MAX_WORKSPACE_EXPORT_BYTES)
  console.log(`WP4 synthetic mixed 10-session workspace: ${bytes} UTF-8 bytes`)
})

test('empty customized workspace requires confirmation before historical restore and rolls back failures', async () => {
  const workspace = await newWorkspace()
  const defaults = defaultFeedbackLetterConfiguration()
  const custom = { ...defaults, title: 'Custom' }
  await workspace.saveLetterConfiguration(custom)
  const current = await workspace.exportWorkspace()
  const historic = { kind: current.kind, schema_version: '1.4.0', exported_at: current.exported_at, lecturer_id: current.lecturer_id, application_version: current.application_version, sessions: [] }
  assert.equal(contracts.classifyWorkspaceRestore(current, historic).type, 'different-workspace')
  assert.equal(contracts.classifyWorkspaceRestore(current, current).type, 'identical-workspace')
  const before = await workspace.metadata()
  await assert.rejects(workspace.restore(historic, false), /ausdrücklich/)
  assert.deepEqual(await workspace.metadata(), before)
  replaceFailure = new Error('injected restore failure')
  await assert.rejects(workspace.restore(historic, true), /injected restore failure/)
  assert.deepEqual(await workspace.metadata(), before)
  replaceFailure = null
  assert.equal(await workspace.restore(current, false), 'identical')
  assert.deepEqual(await workspace.metadata(), before)
  assert.equal(await workspace.restore(historic, true), 'restored')
  assert.deepEqual(await workspace.getLetterConfiguration(), defaults)
})

test('configuration-only changes in a populated workspace require replacement confirmation', async () => {
  const workspace = await newWorkspace()
  await workspace.importBundle(bundle(11), crypto.randomUUID())
  const original = await workspace.exportWorkspace()
  const changed = structuredClone(original)
  changed.letter_configuration.title = 'Different title'
  assert.equal(contracts.classifyWorkspaceRestore(original, changed).type, 'different-workspace')
  await assert.rejects(workspace.restore(changed, false), /ausdrücklich/)
  assert.deepEqual(await workspace.exportWorkspace().then(value => value.sessions), original.sessions)
  assert.equal(await workspace.restore(changed, true), 'restored')
  const restored = await workspace.exportWorkspace()
  assert.deepEqual(restored.sessions, original.sessions)
  assert.deepEqual(restored.letter_configuration, changed.letter_configuration)
})

test('stored historical metadata migrates defaults and rejects a present invalid configuration', async () => {
  const workspace = await newWorkspace()
  const metadata = await workspace.metadata()
  await workspace.releaseEditing()
  const { letter_configuration: _configuration, last_exported_letter_configuration: _snapshot, ...historical } = metadata
  entries.set('g1.1::workspace', historical)
  assert.equal(await workspace.acquireEditing(), true)
  assert.deepEqual((await workspace.metadata()).letter_configuration, defaultFeedbackLetterConfiguration())
  assert.equal((await workspace.metadata()).last_exported_letter_configuration, null)
  await workspace.releaseEditing()
  const invalid = { ...historical, letter_configuration: null }
  entries.set('g1.1::workspace', invalid)
  await assert.rejects(workspace.acquireEditing(), /Briefkonfiguration/)
  assert.deepEqual(entries.get('g1.1::workspace'), invalid)
  const invalidExportSnapshot = { ...historical, last_exported_letter_configuration: undefined }
  entries.set('g1.1::workspace', invalidExportSnapshot)
  await assert.rejects(workspace.acquireEditing(), /Briefkonfiguration/)
  assert.deepEqual(entries.get('g1.1::workspace'), invalidExportSnapshot)
})

test('metadata operations reject overlap and recheck ownership after delayed reads', async () => {
  const workspace = await newWorkspace()
  const defaults = defaultFeedbackLetterConfiguration()
  const snapshot = await workspace.exportWorkspace()
  const read = delayNextRead('g1.1::workspace')
  const save = workspace.saveLetterConfiguration({ ...defaults, title: 'Delayed' })
  await read.started
  await assert.rejects(workspace.select(null), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(workspace.recordExport(snapshot), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(workspace.initialize('L03'), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(workspace.resetLetterConfiguration(), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(workspace.importBundle(bundle(12), crypto.randomUUID()), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(workspace.restore(snapshot, true), /anderer Arbeitsbereichsvorgang/)
  const release = workspace.releaseEditing()
  read.release()
  await assert.rejects(save, /übernommen/)
  await release
  assert.equal(await workspace.acquireEditing(), true)
  assert.deepEqual(await workspace.getLetterConfiguration(), defaults)
})

test('metadata in-flight commit completes before editing lock handover', async () => {
  const workspace = await newWorkspace()
  const defaults = defaultFeedbackLetterConfiguration()
  let releaseWrite
  let notifyWrite
  const started = new Promise(resolve => { notifyWrite = resolve })
  writeGate = new Promise(resolve => { releaseWrite = resolve })
  onWriteStart = notifyWrite
  const save = workspace.saveLetterConfiguration({ ...defaults, title: 'Durable' })
  await started
  let released = false
  const release = workspace.releaseEditing().then(() => { released = true })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(released, false)
  writeGate = null
  releaseWrite()
  assert.equal((await save).title, 'Durable')
  await release
  assert.equal(await workspace.acquireEditing(), true)
  assert.equal((await workspace.getLetterConfiguration()).title, 'Durable')
})

test('configuration save, reset, export and restore preserve mixed research sessions', async () => {
  const workspace = await newWorkspace()
  const historical = buildWp7WorkspaceExport()
  assert.equal(await workspace.restore(historical, true), 'restored')
  const sessions = await workspace.list()
  const configuration = {
    title: 'Neuer Titel', salutation: '', introduction: 'Erster Absatz\n\nZweiter Absatz',
    reflection_heading: 'Reflexion',
    section_headings: { strengths: 'A', weaknesses: 'B', suggestions: 'C' },
    closing: 'Abschluss', signature: 'Signatur',
  }
  await workspace.saveLetterConfiguration(configuration)
  const exported = await workspace.exportWorkspace()
  assert.deepEqual(exported.letter_configuration, configuration)
  assert.deepEqual(exported.sessions, sessions)
  await workspace.resetLetterConfiguration()
  assert.deepEqual(await workspace.list(), sessions)
  await assert.rejects(workspace.restore(exported, false), /ausdrücklich/)
  assert.equal(await workspace.restore(exported, true), 'restored')
  assert.deepEqual(await workspace.list(), sessions)
  assert.deepEqual(await workspace.getLetterConfiguration(), configuration)
})

function partialFeedbackPair(session) {
  const pendingG1 = contracts.beginPairedFeedbackRequest(session, 'G1', 'refresh-g1-attempt', now)
  const completedG1 = contracts.finishPairedFeedbackRequest(
    pendingG1,
    'G1',
    'refresh-g1-attempt',
    'succeeded',
    now,
    createArtifact(session, 'G1'),
    undefined,
    'b'.repeat(40),
  )
  const pendingG11 = contracts.beginPairedFeedbackRequest(completedG1, 'G1.1', 'refresh-g11-attempt', now)
  return contracts.finishPairedFeedbackRequest(
    pendingG11,
    'G1.1',
    'refresh-g11-attempt',
    'failed',
    now,
    undefined,
    'provider_failure',
  )
}

function createModernReviewSession() {
  const session = confirmPair(createConfirmedSession())
  const displayOrder = { A: 'G1', B: 'G1.1' }
  const review = {
    protocol_id: 'm8_paired_feedback_review',
    protocol_version: '1.0.0',
    display_order: displayOrder,
    assigned_at: now,
  }
  session.feedback.review = review
  const appendEvent = (type, details) => session.events.push({
    sequence: session.events.at(-1).sequence + 1,
    timestamp: now,
    type,
    details,
  })
  appendEvent('feedback_comparison_assigned', { display_order: displayOrder })
  review.paired_evaluation = { status: 'skipped', skipped_at: now }
  appendEvent('paired_feedback_evaluation_resolved', { status: 'skipped' })
  const original = session.feedback.conditions.G1.original
  review.selection = {
    label: 'A',
    condition: 'G1',
    generation_run_id: original.provenance.run_id,
    selected_at: now,
  }
  appendEvent('feedback_condition_selected', {
    label: 'A',
    condition: 'G1',
    generation_run_id: original.provenance.run_id,
  })
  const reference = {
    type: 'feedback',
    condition: 'G1',
    generation_run_id: original.provenance.run_id,
    revision: 0,
  }
  review.selected_review = {
    draft: feedbackContracts.projectEditableFeedbackContent(original),
    revisions: [],
    baseline_reference: reference,
  }
  session.evaluations.push({
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: reference,
    timestamp: now,
  })
  appendEvent('evaluation_skipped', {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    artifact: reference,
  })
  return contracts.parseResearchSession(session)
}

function createPreBaselineReviewSession() {
  const session = createModernReviewSession()
  const selectedReview = session.feedback.review.selected_review
  delete selectedReview.baseline_reference
  selectedReview.revisions = []
  selectedReview.draft = feedbackContracts.projectEditableFeedbackContent(
    session.feedback.conditions.G1.original,
  )
  session.evaluations = session.evaluations.filter(item => item.questionnaire_id !== 'feedback_baseline')
  session.events = session.events.filter(event => event.type !== 'evaluation_skipped')
  session.events.forEach((event, index) => { event.sequence = index + 1 })
  return contracts.parseResearchSession(session)
}

function workspaceExport(sessions) {
  return {
    kind: 'prebi_workspace_export',
    schema_version: '1.4.0',
    exported_at: now,
    lecturer_id: sessions[0].lecturer_id,
    application_version: 'synthetic-test',
    sessions,
  }
}

test('persists 20 independent M3 sessions and duplicate bundle imports preserve them', async () => {
  const workspace = await newWorkspace()
  const testBundle = contracts.parseReflectionBundle(JSON.parse(readFileSync(new URL('../public/examples/synthetic-20-reflection-bundle.json', import.meta.url), 'utf8')))
  const imported = await workspace.importBundle(testBundle, crypto.randomUUID())
  assert.equal((await workspace.list()).length, 20)
  const first = imported.session
  const edited = { ...first, revision: 1, updated_at: '2026-11-29T12:00:00.000Z' }
  await workspace.save(edited)
  const duplicate = await workspace.importBundle(testBundle, crypto.randomUUID())
  assert.equal(duplicate.created, false)
  assert.equal((await workspace.load(first.session_id)).revision, 1)
  await workspace.releaseEditing()
  const reloaded = new G11Workspace(storage)
  workspaces.add(reloaded)
  assert.equal(await reloaded.acquireEditing(), true)
  await reloaded.releaseEditing()
})

test('importing a different reflection persists it as the selected session after reload', async () => {
  const workspace = await newWorkspace()
  const firstBundle = bundle(1)
  const first = await workspace.importBundle(firstBundle, crypto.randomUUID())
  const second = await workspace.importBundle(bundle(2), crypto.randomUUID())
  assert.equal((await workspace.metadata()).selected_session_id, second.session.session_id)
  await workspace.releaseEditing()

  const reloaded = new G11Workspace(storage)
  workspaces.add(reloaded)
  assert.equal(await reloaded.acquireEditing(), true)
  assert.equal((await reloaded.metadata()).selected_session_id, second.session.session_id)
  await reloaded.importBundle(firstBundle, crypto.randomUUID())
  assert.equal((await reloaded.metadata()).selected_session_id, first.session.session_id)
  await reloaded.releaseEditing()
})

test('bundle import atomically writes all M3 sessions and metadata', async () => {
  const workspace = await newWorkspace()
  const multi = contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Erste Reflexion' },
    { reflection_label: 'R002', prepared_text: 'Zweite Reflexion' },
  ])
  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(workspace.importBundle(multi, crypto.randomUUID()), /QuotaExceededError/)
  assert.equal((await workspace.list()).length, 0)
  writeFailure = null
  const imported = await workspace.importBundle(multi, crypto.randomUUID())
  assert.equal((await workspace.list()).length, 2)
  assert.equal((await workspace.metadata()).selected_session_id, imported.session.session_id)
})

test('autosave flush preserves the latest M3 session snapshot', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(1), crypto.randomUUID())
  const autosaver = createAutosaver(workspace, 50)
  const first = { ...session, revision: 1, updated_at: '2026-11-29T12:00:01.000Z' }
  const latest = { ...first, revision: 2, updated_at: '2026-11-29T12:00:02.000Z' }
  autosaver.schedule(first)
  autosaver.schedule(latest)
  await autosaver.flush()
  assert.equal((await workspace.load(session.session_id)).revision, 2)
  await assert.rejects(workspace.save(first), /älterer Arbeitsstand/)
  const exported = await workspace.exportWorkspace()
  assert.equal(exported.kind, 'prebi_workspace_export')
  assert.equal(parseWorkspaceExport(exported).sessions[0].revision, 2)
})

test('CR-R24: workspace save enforces baseline immutability and restore rejects pre-baseline edits', async () => {
  const workspace = await newWorkspace()
  const session = createModernReviewSession()
  await workspace.save(session)

  const changedBaseline = structuredClone(session)
  changedBaseline.evaluations.find(item => item.questionnaire_id === 'feedback_baseline').timestamp = '2026-12-01T10:00:01.000Z'
  changedBaseline.revision++
  changedBaseline.updated_at = '2026-12-01T10:00:01.000Z'
  await assert.rejects(workspace.save(changedBaseline), /baseline evaluation is immutable/)

  const invalidRestore = structuredClone(session)
  delete invalidRestore.feedback.review.selected_review.baseline_reference
  invalidRestore.evaluations = []
  invalidRestore.events = invalidRestore.events.filter(event => event.type !== 'evaluation_skipped')
  invalidRestore.events.forEach((event, index) => { event.sequence = index + 1 })
  invalidRestore.feedback.review.selected_review.draft.feedback = {
    strengths: [{ message: 'Not allowed before baseline.' }],
  }
  await assert.rejects(workspace.restore(workspaceExport([invalidRestore]), true), /before the baseline is resolved/)
})

test('CR-R30: repeated baseline and final drafts persist through workspace save, export and restore', async () => {
  const workspace = await newWorkspace('synthetic-lecturer')
  const baselineSession = createPreBaselineReviewSession()
  const baselineReference = {
    type: 'feedback',
    condition: baselineSession.feedback.review.selection.condition,
    generation_run_id: baselineSession.feedback.review.selection.generation_run_id,
    revision: 0,
  }
  const baselineDraft1 = contracts.recordEvaluation(baselineSession, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: baselineReference,
    timestamp: now,
    responses: { overall_quality: 2 },
  }, now)
  const baselineDraft2 = contracts.recordEvaluation(baselineDraft1, {
    ...baselineDraft1.evaluations.at(-1),
    timestamp: '2026-12-01T10:00:01.000Z',
    responses: { overall_quality: 3, comment: 'Updated baseline draft.' },
  }, '2026-12-01T10:00:01.000Z')

  const finalSession = createModernReviewSession()
  const finalReference = {
    type: 'feedback',
    condition: finalSession.feedback.review.selection.condition,
    generation_run_id: finalSession.feedback.review.selection.generation_run_id,
    revision: 0,
  }
  const finalDraft1 = contracts.recordEvaluation(finalSession, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: finalReference,
    timestamp: now,
    responses: { overall_quality: 2 },
  }, now)
  const finalDraft2 = contracts.recordEvaluation(finalDraft1, {
    ...finalDraft1.evaluations.at(-1),
    timestamp: '2026-12-01T10:00:01.000Z',
    responses: { overall_quality: 3, comment: 'Updated final draft.' },
  }, '2026-12-01T10:00:01.000Z')

  await workspace.save(baselineDraft1)
  await workspace.save(baselineDraft2)
  await workspace.save(finalDraft1)
  await workspace.save(finalDraft2)
  const exported = await workspace.exportWorkspace()
  assert.deepEqual(exported.sessions.find(session => session.session_id === baselineSession.session_id).events, baselineDraft2.events)
  assert.deepEqual(exported.sessions.find(session => session.session_id === finalSession.session_id).events, finalDraft2.events)
  await workspace.releaseEditing()
  entries.clear()

  const restoredWorkspace = new G11Workspace(storage)
  workspaces.add(restoredWorkspace)
  assert.equal(await restoredWorkspace.acquireEditing(), true)
  await restoredWorkspace.initialize('synthetic-lecturer')
  assert.equal(await restoredWorkspace.restore(exported, false), 'restored')
  const restoredBaseline = await restoredWorkspace.load(baselineSession.session_id)
  const restoredFinal = await restoredWorkspace.load(finalSession.session_id)
  assert.deepEqual(restoredBaseline.evaluations, baselineDraft2.evaluations)
  assert.deepEqual(restoredFinal.evaluations, finalDraft2.evaluations)
  assert.deepEqual(restoredBaseline.events, baselineDraft2.events)
  assert.deepEqual(restoredFinal.events, finalDraft2.events)
})

test('WP2-T22–T24: draft and checkpoint survive persistence failure, exact retry, export and restore', async () => {
  const workspace = await newWorkspace('synthetic-lecturer')
  const initial = createModernReviewSession()
  await workspace.save(initial)
  const draft = contracts.currentSelectedFeedbackDraft(initial)
  draft.assessment.component_assessments[0].justification = 'Pending WP2 edit'
  const edited = contracts.updateSelectedFeedbackDraft(initial, draft, now)
  workspace.markUnsaved(edited.session_id, edited)
  await workspace.persistenceBarrier(edited)
  assert.deepEqual((await workspace.load(edited.session_id)).feedback.review.selected_review.draft, draft)

  const checkpoint = contracts.checkpointSelectedFeedback(edited, 'field_blur', now)
  workspace.markUnsaved(checkpoint.session_id, checkpoint)
  writeFailure = new Error('Synthetic WP2 checkpoint write failure')
  await assert.rejects(workspace.save(checkpoint), /Synthetic WP2 checkpoint write failure/)
  assert.equal(workspace.persistenceState(checkpoint.session_id), 'failed')
  const emergency = await workspace.exportWorkspace([], true)
  assert.deepEqual(emergency.sessions.find(session => session.session_id === checkpoint.session_id), checkpoint)
  writeFailure = null
  await workspace.retry(checkpoint.session_id)
  const persisted = await workspace.load(checkpoint.session_id)
  assert.deepEqual(persisted, checkpoint)
  assert.equal(persisted.feedback.review.selected_review.revisions.length, 1)
  assert.equal(persisted.events.filter(event => event.type === 'feedback_revision_recorded').length, 1)
  await assert.rejects(workspace.save(edited), /älterer Arbeitsstand/)
  const conflicting = structuredClone(checkpoint)
  conflicting.feedback.review.selected_review.draft.assessment.component_assessments[0].justification = 'Conflict'
  await assert.rejects(workspace.save(conflicting), /Versionskonflikt/)
  const exported = await workspace.exportWorkspace()
  await workspace.releaseEditing()
  entries.clear()
  const restored = new G11Workspace(storage)
  workspaces.add(restored)
  assert.equal(await restored.acquireEditing(), true)
  await restored.initialize('synthetic-lecturer')
  assert.equal(await restored.restore(exported, false), 'restored')
  assert.deepEqual(await restored.load(checkpoint.session_id), checkpoint)
  assert.deepEqual(contracts.checkpointSelectedFeedback(await restored.load(checkpoint.session_id), 'field_blur', now), checkpoint)
})

test('WP2-T28: finalization-prepared checkpoint passes transition, persistence and restore', async () => {
  const workspace = await newWorkspace('synthetic-lecturer')
  const initial = createModernReviewSession()
  await workspace.save(initial)
  const draft = contracts.currentSelectedFeedbackDraft(initial)
  draft.assessment.component_assessments[0].justification = 'Finalization checkpoint'
  const edited = contracts.updateSelectedFeedbackDraft(initial, draft, now)
  const checkpoint = contracts.checkpointSelectedFeedback(edited, 'finalization_prepared', now)
  assert.doesNotThrow(() => contracts.assertResearchSessionTransition(initial, checkpoint))
  await workspace.save(checkpoint)
  assert.deepEqual(await workspace.load(checkpoint.session_id), checkpoint)
  const exported = await workspace.exportWorkspace()
  await workspace.releaseEditing()
  entries.clear()
  const restored = new G11Workspace(storage)
  workspaces.add(restored)
  assert.equal(await restored.acquireEditing(), true)
  await restored.initialize('synthetic-lecturer')
  assert.equal(await restored.restore(exported, false), 'restored')
  const restoredCheckpoint = await restored.load(checkpoint.session_id)
  assert.deepEqual(restoredCheckpoint, checkpoint)
  assert.deepEqual(contracts.checkpointSelectedFeedback(restoredCheckpoint, 'finalization_prepared', now), checkpoint)
})

test('WP2-T19–T20: applied, saved, queued and emergency boundaries reject invalid checkpoints', async () => {
  const workspace = await newWorkspace('synthetic-lecturer')
  const initial = createModernReviewSession()
  await workspace.save(initial)
  workspace.markUnsaved(initial.session_id, initial)
  const invalid = structuredClone(initial)
  invalid.feedback.review.selected_review.draft.assessment.component_assessments[0].justification = 'Changed'
  invalid.feedback.review.selected_review.revisions.push({
    revision: 1,
    timestamp: now,
    trigger: 'field_blur',
    feedback: structuredClone(invalid.feedback.review.selected_review.draft),
  })
  invalid.revision++
  assert.throws(() => workspace.markUnsaved(invalid.session_id, invalid), /exactly one revision event/)
  await assert.rejects(workspace.save(invalid), /exactly one revision event/)
  await assert.rejects(workspace.exportWorkspace([invalid], true), /WP4_CONTRACT/)
  await workspace.save(initial)

  const draft1 = contracts.currentSelectedFeedbackDraft(initial)
  draft1.assessment.component_assessments[0].justification = 'Checkpoint one'
  const first = contracts.checkpointSelectedFeedback(contracts.updateSelectedFeedbackDraft(initial, draft1, now), 'field_blur', now)
  const draft2 = contracts.currentSelectedFeedbackDraft(first)
  draft2.assessment.component_assessments[0].justification = 'Checkpoint two'
  const second = contracts.checkpointSelectedFeedback(contracts.updateSelectedFeedbackDraft(first, draft2, now), 'field_blur', now)
  await workspace.save(second)
  assert.deepEqual(await workspace.load(second.session_id), second)
  assert.equal(second.feedback.review.selected_review.revisions.length, 2)
})

test('WP5 applied corrections autosave, reload, and export without persisting the transient draft', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(20), crypto.randomUUID())
  const timestamp = '2026-12-01T10:00:00.000Z'
  const text = session.prepared_text
  const analytics = {
    original: {
      document_id: session.reflection_id,
      original_text: text,
      document_text: text,
      segments: [{
        segment_id: 's1',
        text,
        char_offset_start: 0,
        char_offset_end: Array.from(text).length,
        order: 0,
        scope: 'in_scope',
        scope_confidence: 'confirmed',
        scope_explanation: null,
        boundary_uncertainty: null,
        process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
        edit_history: [],
      }],
      state: 'original',
      metadata: {
        schema_version: '1.0.0',
        codebook_version: '0.2.0',
        prompt_version: '1.1.0',
        model_identifier: 'gemini-3.5-flash-lite',
        analysis_timestamp: timestamp,
      },
      next_segment_number: 2,
    },
    reviewed: null,
    confirmed_at: null,
    locked_at: null,
    source_schema_version: '1.0.0',
    source_model_version: 'gemini-3.5-flash-lite',
    source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
    generation_backend_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
  }
  const pending = contracts.beginAnalyticsRequest(session, 'wp5-mock-attempt', timestamp)
  const generated = contracts.finishAnalyticsRequest(
    pending,
    'wp5-mock-attempt',
    'succeeded',
    timestamp,
    analytics,
  )
  const draft = createClassificationDraft(generated, 's1')
  draft.classification.scope = 'out_of_scope'
  const corrected = applyAnalyticsReviewDraft(generated, draft, 'synthetic-wp5-reviewer', timestamp)
  const autosaver = createAutosaver(workspace, 50)
  autosaver.schedule(corrected)
  await autosaver.flush()

  const persisted = await workspace.load(session.session_id)
  assert.deepEqual(persisted, corrected)
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
  assert.equal(Object.hasOwn(persisted, 'correctionDraft'), false)
  const exported = parseWorkspaceExport(await workspace.exportWorkspace())
  const exportedSession = exported.sessions.find(item => item.session_id === session.session_id)
  assert.equal(exportedSession.analytics.reviewed.segments[0].scope, 'out_of_scope')
  assert.equal(Object.hasOwn(exportedSession, 'correctionDraft'), false)

  await workspace.releaseEditing()
  const reloaded = new G11Workspace(storage)
  workspaces.add(reloaded)
  assert.equal(await reloaded.acquireEditing(), true)
  assert.deepEqual(await reloaded.load(session.session_id), corrected)
  await reloaded.releaseEditing()
})

test('WP5 apply rejects ownership loss while loading the latest applied snapshot', async () => {
  const workspace = await newWorkspace()
  const { session: imported } = await workspace.importBundle(bundle(30), crypto.randomUUID())
  const reviewable = completedAnalytics(imported)
  const key = `g1.1::session::${reviewable.session_id}`
  entries.set(key, structuredClone(reviewable))
  const draft = createClassificationDraft(reviewable, 's1')
  draft.classification.scope = 'out_of_scope'

  let releaseRead
  let readStarted
  const started = new Promise(resolve => { readStarted = resolve })
  readGate = new Promise(resolve => { releaseRead = resolve })
  gatedReadKey = key
  onReadStart = () => readStarted()
  let applied = 0
  const applying = applyCorrectionDraftToWorkspace(workspace, draft, 'synthetic-wp5-reviewer', () => true, () => { applied++ })

  await started
  await workspace.releaseEditing()
  releaseRead()
  await assert.rejects(applying, /während des Anwendens geändert/)
  assert.equal(applied, 0)
  assert.equal(entries.get(key).revision, reviewable.revision)
})

test('WP5 emergency export preserves an active draft and includes a nonselected failed snapshot', async () => {
  const workspace = await newWorkspace()
  const { session: selected } = await workspace.importBundle(bundle(33), crypto.randomUUID())
  const { session: nonselected } = await workspace.importBundle(bundle(34), crypto.randomUUID())
  await workspace.select(selected.session_id)

  const applied = completedAnalytics(selected, 'wp5-emergency-export-attempt')
  const selectedKey = `g1.1::session::${selected.session_id}`
  entries.set(selectedKey, structuredClone(applied))
  workspace.markUnsaved(applied.session_id, applied)
  const draft = createClassificationDraft(applied, 's1')
  draft.classification.scope = 'out_of_scope'
  const originalDraft = structuredClone(draft)
  const failedSnapshot = { ...nonselected, revision: nonselected.revision + 1, updated_at: '2026-12-01T10:01:00.000Z' }

  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(workspace.save(failedSnapshot), /QuotaExceededError/)
  assert.equal(workspace.persistenceState(nonselected.session_id), 'failed')
  const exported = parseWorkspaceExport(await workspace.exportWorkspace([], true))

  assert.deepEqual(draft, originalDraft)
  assert.equal(exported.sessions.find(item => item.session_id === selected.session_id).analytics.reviewed, null)
  assert.equal(exported.sessions.find(item => item.session_id === nonselected.session_id).revision, failedSnapshot.revision)
  assert.equal(Object.hasOwn(exported.sessions.find(item => item.session_id === selected.session_id), 'correctionDraft'), false)

  writeFailure = null
  await workspace.retry(nonselected.session_id)
  await workspace.save(applied)
})

test('WP5 apply serializes duplicate actions and excludes selection or replacement during load', async () => {
  const workspace = await newWorkspace()
  const { session: imported } = await workspace.importBundle(bundle(31), crypto.randomUUID())
  const reviewable = completedAnalytics(imported)
  const key = `g1.1::session::${reviewable.session_id}`
  entries.set(key, structuredClone(reviewable))
  const draft = createClassificationDraft(reviewable, 's1')
  draft.classification.scope = 'out_of_scope'

  let releaseRead
  let readStarted
  const started = new Promise(resolve => { readStarted = resolve })
  readGate = new Promise(resolve => { releaseRead = resolve })
  gatedReadKey = key
  onReadStart = () => readStarted()
  const autosaver = createAutosaver(workspace, 50)
  const applying = applyCorrectionDraftToWorkspace(
    workspace,
    draft,
    'synthetic-wp5-reviewer',
    () => true,
    snapshot => autosaver.schedule(snapshot),
  )

  await started
  await assert.rejects(
    applyCorrectionDraftToWorkspace(workspace, draft, 'synthetic-wp5-reviewer', () => true, () => {}),
    /anderer Arbeitsbereichsvorgang/,
  )
  await assert.rejects(workspace.select(null), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(workspace.importBundle(bundle(32), crypto.randomUUID()), /anderer Arbeitsbereichsvorgang/)
  releaseRead()
  const updated = await applying
  await autosaver.flush()

  assert.equal(updated.revision, reviewable.revision + 1)
  assert.equal((await workspace.load(reviewable.session_id)).analytics.reviewed.segments[0].scope, 'out_of_scope')
  assert.equal((await workspace.load(reviewable.session_id)).analytics.reviewed.segments[0].edit_history.length, 1)
})

test('newer explicit selection rejects an older refresh that resolves afterward', async () => {
  const workspace = await newWorkspace()
  const { session: sessionA } = await workspace.importBundle(bundle(41), crypto.randomUUID())
  const { session: sessionB } = await workspace.importBundle(bundle(42), crypto.randomUUID())
  await workspace.select(sessionA.session_id)
  const refreshCoordinator = createWorkspaceRefreshCoordinator(workspace)
  refreshCoordinator.setIntendedSelection(sessionA.session_id)
  assert.equal((await refreshCoordinator.refresh()).selectedSession.session_id, sessionA.session_id)

  const sessionAKey = `g1.1::session::${sessionA.session_id}`
  const olderLoad = delayNextRead(sessionAKey)
  const olderRefresh = refreshCoordinator.refresh()
  await olderLoad.started

  refreshCoordinator.setIntendedSelection(sessionB.session_id)
  await workspace.select(sessionB.session_id)
  const newerSnapshot = await refreshCoordinator.refresh()
  olderLoad.release()
  const staleSnapshot = await olderRefresh

  assert.equal(newerSnapshot.selectedSessionId, sessionB.session_id)
  assert.equal(newerSnapshot.selectedSession.session_id, sessionB.session_id)
  assert.equal(newerSnapshot.selectedSession.reflection_id, sessionB.reflection_id)
  assert.ok(newerSnapshot.persistedSessions.some(session => session.session_id === sessionB.session_id))
  assert.equal(staleSnapshot, null)
  assert.equal(refreshCoordinator.intendedSelection, sessionB.session_id)

  const displayedSnapshot = await refreshCoordinator.refresh()
  assert.equal(displayedSnapshot.selectedSession.session_id, sessionB.session_id)
  assert.equal(displayedSnapshot.selectedSession.prepared_text, sessionB.prepared_text)
})

test('refresh publication rejects an older persisted read after an exact save and preserves durable readiness', async () => {
  const workspace = await newWorkspace()
  const session = createConfirmedSession()
  const partial = partialFeedbackPair(session)
  const pendingRetry = contracts.beginPairedFeedbackRequest(partial, 'G1.1', 'refresh-retry-attempt', now)
  const complete = contracts.finishPairedFeedbackRequest(
    pendingRetry,
    'G1.1',
    'refresh-retry-attempt',
    'succeeded',
    now,
    createArtifact(session, 'G1.1'),
    undefined,
    'b'.repeat(40),
  )
  const sessionKey = `g1.1::session::${session.session_id}`
  entries.set(sessionKey, structuredClone(partial))
  const metadata = await workspace.metadata()
  entries.set('g1.1::workspace', { ...metadata, selected_session_id: session.session_id })

  writeFailure = new Error('SENTINEL_RETRY_STORAGE_FAILURE')
  await assert.rejects(workspace.save(complete), /SENTINEL_RETRY_STORAGE_FAILURE/)
  writeFailure = null

  const current = await workspace.load(session.session_id)
  const beforeRetry = await workspace.list()
  const progress = {
    running: false,
    paused: false,
    selectedSessionIds: [],
    queueSessionIds: [],
    queueConditions: [],
    currentSessionId: null,
    currentCondition: null,
    outcomes: [],
    exclusions: {},
    message: '',
  }
  const unsavedPresentation = createFeedbackPairPresentation(
    current,
    beforeRetry.find(item => item.session_id === session.session_id),
    workspace.persistenceState(session.session_id),
    progress,
  )
  assert.equal(unsavedPresentation.state, 'unsaved')
  assert.equal(unsavedPresentation.ready, false)

  let markPersistedReadStarted
  let releasePersistedRead
  const persistedReadStarted = new Promise(resolve => { markPersistedReadStarted = resolve })
  const persistedReadGate = new Promise(resolve => { releasePersistedRead = resolve })
  let delayFirstPersistedRead = true
  const refreshCoordinator = createWorkspaceRefreshCoordinator({
    metadata: () => workspace.metadata(),
    load: sessionId => workspace.load(sessionId),
    listSnapshot: async () => {
      const snapshot = await workspace.listSnapshot()
      if (delayFirstPersistedRead) {
        delayFirstPersistedRead = false
        markPersistedReadStarted()
        await persistedReadGate
      }
      return snapshot
    },
  })
  let publishedSnapshot
  const publishRefresh = async () => {
    const snapshot = await refreshCoordinator.refresh()
    if (snapshot) publishedSnapshot = snapshot
    return snapshot
  }

  const olderRefresh = publishRefresh()
  await persistedReadStarted
  await workspace.retry(session.session_id)

  const newerSnapshot = await publishRefresh()
  assert.ok(newerSnapshot)
  const durablePresentation = createFeedbackPairPresentation(
    newerSnapshot.selectedSession,
    newerSnapshot.persistedSessions.find(item => item.session_id === session.session_id),
    workspace.persistenceState(session.session_id),
    progress,
  )
  assert.equal(durablePresentation.state, 'ready')
  assert.equal(durablePresentation.ready, true)
  assert.equal(publishedSnapshot, newerSnapshot)

  releasePersistedRead()
  assert.equal(await olderRefresh, null)
  assert.equal(publishedSnapshot, newerSnapshot)
  assert.equal(publishedSnapshot.persistedSessions[0].feedback.conditions['G1.1'].request.state, 'succeeded')
})

test('workspace transition invalidation prevents an in-flight refresh from publishing', async () => {
  const workspace = await newWorkspace()
  let markPersistedReadStarted
  let releasePersistedRead
  const persistedReadStarted = new Promise(resolve => { markPersistedReadStarted = resolve })
  const persistedReadGate = new Promise(resolve => { releasePersistedRead = resolve })
  const refreshCoordinator = createWorkspaceRefreshCoordinator({
    metadata: () => workspace.metadata(),
    load: sessionId => workspace.load(sessionId),
    listSnapshot: async () => {
      const snapshot = await workspace.listSnapshot()
      markPersistedReadStarted()
      await persistedReadGate
      return snapshot
    },
  })

  const refresh = refreshCoordinator.refresh()
  await persistedReadStarted
  refreshCoordinator.invalidate()
  releasePersistedRead()

  assert.equal(await refresh, null)
})

test('WP5 latest-request guard ignores older refreshes that complete last', async () => {
  const guard = createLatestRequestGuard()
  let selected = 'initial'
  let resolveOlder
  let resolveNewer
  const olderResult = new Promise(resolve => { resolveOlder = resolve })
  const newerResult = new Promise(resolve => { resolveNewer = resolve })
  const olderIsCurrent = guard.begin()
  const olderRefresh = olderResult.then(value => {
    if (olderIsCurrent()) selected = value
  })
  const newerIsCurrent = guard.begin()
  const newerRefresh = newerResult.then(value => {
    if (newerIsCurrent()) selected = value
  })

  resolveNewer('new selection')
  await newerRefresh
  resolveOlder('stale selection')
  await olderRefresh
  assert.equal(selected, 'new selection')

  const invalidated = guard.begin()
  guard.invalidate()
  assert.equal(invalidated(), false)
})

test('backup status includes every session, including new and non-selected sessions', () => {
  const configuration = defaultFeedbackLetterConfiguration()
  const sessions = [
    { session_id: 'session-one', revision: 3 },
    { session_id: 'session-two', revision: 5 },
  ]
  assert.equal(hasChangesSinceWorkspaceExport(sessions, { 'session-one': 3, 'session-two': 5 }, '1.5.0', configuration, configuration), false)
  assert.equal(hasChangesSinceWorkspaceExport(sessions, { 'session-one': 3, 'session-two': 4 }, '1.5.0', configuration, configuration), true)
  assert.equal(hasChangesSinceWorkspaceExport([...sessions, { session_id: 'session-three', revision: 0 }], { 'session-one': 3, 'session-two': 5 }, '1.5.0', configuration, configuration), true)
  assert.equal(hasChangesSinceWorkspaceExport(sessions, { 'session-one': 3, 'session-two': 5 }, '1.3.0', configuration, null), true)
})

test('synthetic autosave persists only an isolated in-memory session and preserves prepared text', async () => {
  const bundle = contracts.createReflectionBundle([{ reflection_label: 'R001', prepared_text: 'Synthetic prepared text remains immutable.' }])
  const prepared = contracts.createResearchSession(contracts.brandId('synthetic-test'), bundle.bundle_id, bundle.reflections[0])
  const before = [...entries]
  let persisted
  const isolated = {
    markUnsaved() {},
    async save(session) { persisted = contracts.parseResearchSession(session) },
    async flush() {},
    async retry() {},
  }
  const autosaver = createAutosaver(isolated, 5)
  const update = { ...prepared, revision: 1, updated_at: '2026-11-29T12:00:00.000Z' }
  autosaver.schedule(update)
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(persisted.revision, 1)
  assert.equal(persisted.prepared_text, prepared.prepared_text)
  assert.equal(prepared.revision, 0)
  assert.deepEqual([...entries], before)
})

test('failed writes retain pending M3 snapshots and can retry', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(2), crypto.randomUUID())
  const autosaver = createAutosaver(workspace, 50)
  const changed = { ...session, revision: 1, updated_at: '2026-11-29T12:00:03.000Z' }
  autosaver.schedule(changed)
  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(autosaver.flush(), /QuotaExceededError/)
  assert.equal((await workspace.load(session.session_id)).revision, 1)
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).revision, 0)
  writeFailure = null
  await autosaver.retry(session.session_id)
  assert.equal((await workspace.load(session.session_id)).revision, 1)
})

test('M3 recovery converts pending requests and preserves event history', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(3), crypto.randomUUID())
  let pending = contracts.beginAnalyticsRequest(session, 'analytics-1', '2026-11-29T12:00:00.000Z')
  await workspace.save(pending)
  const recovered = await workspace.recover()
  assert.deepEqual(recovered, ['analytics-1'])
  const restored = await workspace.load(session.session_id)
  assert.equal(restored.analytics_request.state, 'interrupted')
  assert.equal(restored.events.at(-1).type, 'analytics_interrupted')
})

test('workspace restore validates M3 export before replacement and rolls back transaction', async () => {
  const workspace = await newWorkspace()
  await workspace.importBundle(bundle(4), crypto.randomUUID())
  const exported = await workspace.exportWorkspace()
  assert.equal(await workspace.restore(exported, false), 'identical')
  assert.throws(() => parseWorkspaceExport({ ...exported, schema_version: '99.0.0' }), /schema_version|unsupported|Unsupported/)
  replaceFailure = new Error('Transaction aborted')
  await assert.rejects(workspace.restore({ ...exported, lecturer_id: 'L04', sessions: [] }, true), /Transaction aborted/)
  replaceFailure = null
  await assert.rejects(workspace.restore({ ...exported, lecturer_id: 'L04', sessions: [] }, false), /ausdrücklich/)
  assert.equal((await workspace.list()).length, 1)
  assert.equal(await workspace.restore({ ...exported, lecturer_id: 'L04', sessions: [] }, true), 'restored')
  assert.equal((await workspace.list()).length, 0)
})

test('microsecond provenance survives API validation, persistence, reload and workspace export/restore for both conditions', async () => {
  const workspace = await newWorkspace()
  const session = createConfirmedSession({ lecturerId: 'L03' })
  const api = require(process.env.PREBI_FEEDBACK_API_MODULE)
  let paired = session
  for (const [condition, timestamp] of [
    ['G1', '2026-12-06T22:09:43.700653Z'],
    ['G1.1', '2026-12-06T22:09:43.123000Z'],
  ]) {
    const artifact = createArtifact(session, condition)
    artifact.provenance.generation_timestamp = timestamp
    const result = await api.generateFeedback(condition, session.analytics.reviewed, artifact.confirmed_analytics_reference, {
      fetcher: async () => new Response(JSON.stringify(artifact), {
        status: 200, headers: { 'X-PReBi-Backend-Commit': artifact.provenance.backend_commit },
      }),
    })
    assert.equal(result.artifact.provenance.generation_timestamp, timestamp)
    const attempt = `timestamp-${condition}`
    paired = contracts.beginPairedFeedbackRequest(paired, condition, attempt, now)
    paired = contracts.finishPairedFeedbackRequest(
      paired, condition, attempt, 'succeeded', now, result.artifact, undefined, result.generationBackendCommit,
    )
  }
  await workspace.save(paired)
  const loaded = await workspace.load(session.session_id)
  const exported = await workspace.exportWorkspace()
  await workspace.releaseEditing()
  const restoredWorkspace = await newWorkspace()
  assert.equal(await restoredWorkspace.restore(exported, true), 'restored')
  const restored = await restoredWorkspace.load(session.session_id)
  for (const condition of ['G1', 'G1.1']) {
    const expected = paired.feedback.conditions[condition].original.provenance.generation_timestamp
    assert.equal(loaded.feedback.conditions[condition].original.provenance.generation_timestamp, expected)
    assert.equal(exported.sessions[0].feedback.conditions[condition].original.provenance.generation_timestamp, expected)
    assert.equal(restored.feedback.conditions[condition].original.provenance.generation_timestamp, expected)
  }
})

test('exclusive lock settles an in-flight save before handover', async () => {
  const first = new G11Workspace(storage)
  const second = new G11Workspace(storage)
  workspaces.add(first)
  workspaces.add(second)
  assert.equal(await first.acquireEditing(), true)
  await first.initialize('L03')
  const { session } = await first.importBundle(bundle(5), crypto.randomUUID())
  let resolveWrite
  writeGate = new Promise(resolve => { resolveWrite = resolve })
  const changed = { ...session, revision: 1, updated_at: '2026-11-29T12:00:04.000Z' }
  const saving = first.save(changed)
  await Promise.resolve()
  let released = false
  const releasing = first.releaseEditing().then(() => { released = true })
  await Promise.resolve()
  assert.equal(released, false)
  assert.equal(await second.acquireEditing(), false)
  resolveWrite()
  await saving
  await releasing
  assert.equal(await second.acquireEditing(), true)
  await second.releaseEditing()
})

test('historical workspace migration is atomic, precedes recovery, and requires a new backup', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(8), crypto.randomUUID())
  const pending = contracts.beginAnalyticsRequest(session, 'old-attempt', '2026-11-29T12:00:00.000Z')
  const { bundle_position: _position, ...oldPending } = pending
  const historical = { ...oldPending, schema_version: '1.0.0' }
  const metadataKey = 'g1.1::workspace'
  const sessionKey = `g1.1::session::${session.session_id}`
  const { last_exported_schema_version: _version, ...oldMetadata } = await workspace.metadata()
  await workspace.releaseEditing()
  entries.set(sessionKey, historical)
  entries.set(metadataKey, { ...oldMetadata, last_exported_at: '2026-11-29T12:00:00.000Z', last_exported_revisions: { [session.session_id]: historical.revision } })
  const before = structuredClone([...entries])

  writeFailure = new Error('Transaction aborted')
  await assert.rejects(workspace.acquireEditing(), /Transaction aborted/)
  assert.equal(workspace.canEdit, false)
  assert.deepEqual([...entries], before)
  writeFailure = null
  assert.equal(await workspace.acquireEditing(), true)
  const migrated = await workspace.load(session.session_id)
  assert.deepEqual(migrated, { ...historical, schema_version: '1.4.0', bundle_position: null })
  const metadata = await workspace.metadata()
  assert.equal(metadata.last_exported_schema_version, null)
  assert.equal(hasChangesSinceWorkspaceExport([migrated], metadata.last_exported_revisions, metadata.last_exported_schema_version, metadata.letter_configuration, metadata.last_exported_letter_configuration), true)
  assert.deepEqual(await workspace.recover(), ['old-attempt'])
  assert.equal((await workspace.load(session.session_id)).analytics_request.state, 'interrupted')
  const exported = await workspace.exportWorkspace()
  await workspace.recordExport(exported)
  const savedMetadata = await workspace.metadata()
  assert.equal(savedMetadata.last_exported_schema_version, '1.5.0')
  assert.equal(hasChangesSinceWorkspaceExport(exported.sessions, savedMetadata.last_exported_revisions, savedMetadata.last_exported_schema_version, savedMetadata.letter_configuration, savedMetadata.last_exported_letter_configuration), false)
})

test('historical restore is migrated before comparing and never invents positions', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(9), crypto.randomUUID())
  const { bundle_position: _position, ...oldSession } = session
  const historical = {
    kind: 'prebi_workspace_export', schema_version: '1.0.0', exported_at: '2026-11-29T12:00:00.000Z',
    lecturer_id: 'L03', application_version: '0.1.0', sessions: [{ ...oldSession, schema_version: '1.0.0' }],
  }
  await assert.rejects(workspace.restore(historical, false), /ausdrücklich/)
  assert.equal(await workspace.restore(historical, true), 'restored')
  assert.equal((await workspace.list())[0].bundle_position, null)
  assert.equal(await workspace.restore(historical, false), 'identical')
  assert.equal((await workspace.exportWorkspace()).schema_version, '1.5.0')
})

test('terminal historical sessions migrate without weakening terminal protection', async () => {
  entries.clear()
  writeFailure = null
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session.json', import.meta.url), 'utf8'))
  const key = `g1.1::session::${historical.session_id}`
  entries.set(key, historical)
  entries.set('g1.1::workspace', { lecturer_id: historical.lecturer_id, selected_session_id: historical.session_id, last_exported_at: null, last_exported_revisions: {} })
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  const migrated = await workspace.load(historical.session_id)
  assert.deepEqual(migrated, contracts.migrateResearchSession(historical))
  await assert.rejects(workspace.save({ ...migrated, revision: migrated.revision + 1 }), /schreibgeschützt/)
  assert.deepEqual(await workspace.load(historical.session_id), migrated)
})

test('invalid historical sessions block migration without changing storage', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(11), crypto.randomUUID())
  await workspace.releaseEditing()
  const key = `g1.1::session::${session.session_id}`
  entries.set(key, { ...session, schema_version: '9.0.0' })
  const before = structuredClone([...entries])
  await assert.rejects(workspace.acquireEditing(), /Unsupported/)
  assert.equal(workspace.canEdit, false)
  assert.deepEqual([...entries], before)
})

test('releasing while migration is pending does not leave the workspace lock held', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(10), crypto.randomUUID())
  await workspace.releaseEditing()
  const { bundle_position: _position, ...oldSession } = session
  entries.set(`g1.1::session::${session.session_id}`, { ...oldSession, schema_version: '1.0.0' })
  let unblock
  writeGate = new Promise(resolve => { unblock = resolve })
  const acquiring = workspace.acquireEditing()
  await new Promise(resolve => setTimeout(resolve, 0))
  const releasing = workspace.releaseEditing()
  unblock()
  assert.equal(await acquiring, false)
  await releasing
  writeGate = null
  const next = new G11Workspace(storage)
  workspaces.add(next)
  assert.equal(await next.acquireEditing(), true)
})

test('older save completion cannot report the newer applied snapshot as saved', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(12), crypto.randomUUID())
  let releaseFirst
  let markFirstWriteStarted
  const firstWriteStarted = new Promise(resolve => { markFirstWriteStarted = resolve })
  onWriteStart = markFirstWriteStarted
  writeGate = new Promise(resolve => { releaseFirst = resolve })
  const first = { ...session, revision: 1, updated_at: '2026-11-29T12:00:10.000Z' }
  const second = { ...first, revision: 2, updated_at: '2026-11-29T12:00:11.000Z' }
  const savingFirst = workspace.save(first)
  await firstWriteStarted
  let releaseSecond
  writeGate = new Promise(resolve => { releaseSecond = resolve })
  const savingSecond = workspace.save(second)
  releaseFirst()
  await savingFirst
  assert.equal(workspace.persistenceState(session.session_id), 'saving')
  releaseSecond()
  await savingSecond
  writeGate = null
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
  assert.equal((await workspace.load(session.session_id)).revision, 2)
})

test('older autosave completion retains a newer scheduled snapshot through emergency export', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(14), crypto.randomUUID())
  const autosaver = createAutosaver(workspace, 60_000)
  const first = { ...session, revision: 1, updated_at: '2026-11-30T12:00:20.000Z' }
  const second = { ...first, revision: 2, updated_at: '2026-11-30T12:00:21.000Z' }
  const initialAttempts = writeAttemptCount
  let releaseFirst
  let markFirstWriteStarted
  let markFirstWriteComplete
  const firstWriteStarted = new Promise(resolve => { markFirstWriteStarted = resolve })
  const firstWriteComplete = new Promise(resolve => { markFirstWriteComplete = resolve })
  onWriteStart = markFirstWriteStarted
  onWriteComplete = markFirstWriteComplete
  writeGate = new Promise(resolve => { releaseFirst = resolve })

  const savingFirst = workspace.save(first)
  await firstWriteStarted
  autosaver.schedule(second)
  releaseFirst()
  await savingFirst
  await firstWriteComplete
  await waitFor(() => workspace.persistenceState(session.session_id) === 'unsaved')

  assert.equal(writeAttemptCount - initialAttempts, 1)
  assert.equal((await workspace.load(session.session_id)).revision, 2)
  assert.equal((await workspace.listApplied()).find(item => item.session_id === session.session_id).revision, 2)
  const emergency = await workspace.exportWorkspace([], true)
  assert.equal(emergency.sessions.find(item => item.session_id === session.session_id).revision, 2)

  await autosaver.flush()
  writeGate = null
  assert.equal(writeAttemptCount - initialAttempts, 2)
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).revision, 2)
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
})

test('a failed asynchronous save preparation cannot replace a newer applied snapshot', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(15), crypto.randomUUID())
  const autosaver = createAutosaver(workspace, 60_000)
  const first = { ...session, revision: 1, updated_at: '2026-11-30T12:00:22.000Z' }
  const second = { ...first, revision: 2, updated_at: '2026-11-30T12:00:23.000Z' }
  const key = `g1.1::session::${session.session_id}`
  const originalRead = storage.readSession
  let releaseRead
  let markReadStarted
  let blockRead = true
  const readStarted = new Promise(resolve => { markReadStarted = resolve })
  const readGate = new Promise(resolve => { releaseRead = resolve })
  storage.readSession = async requestedKey => {
    if (requestedKey === key && blockRead) {
      blockRead = false
      markReadStarted()
      await readGate
      throw new Error('Synthetic save preparation failure')
    }
    return originalRead(requestedKey)
  }
  try {
    const savingFirst = workspace.save(first)
    await readStarted
    autosaver.schedule(second)
    releaseRead()
    await assert.rejects(savingFirst, /Synthetic save preparation failure/)
    assert.equal((await workspace.load(session.session_id)).revision, 2)
    assert.equal((await workspace.listApplied()).find(item => item.session_id === session.session_id).revision, 2)
    const emergency = await workspace.exportWorkspace([], true)
    assert.equal(emergency.sessions.find(item => item.session_id === session.session_id).revision, 2)

    await autosaver.retry(session.session_id)
    assert.equal((await storage.readSession(key)).revision, 2)
    assert.equal((await workspace.load(session.session_id)).revision, 2)
    assert.equal(workspace.persistenceState(session.session_id), 'saved')
  } finally {
    releaseRead()
    storage.readSession = originalRead
  }
})

test('workspace-wide persistence state includes a nonselected failed snapshot', async () => {
  const workspace = await newWorkspace()
  const sessions = await workspace.importBundle(contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Selected synthetic reflection.' },
    { reflection_label: 'R002', prepared_text: 'Nonselected synthetic reflection.' },
  ]), crypto.randomUUID())
  const all = await workspace.list()
  const selectedId = sessions.session.session_id
  const nonselected = all.find(session => session.session_id !== selectedId)
  const changed = { ...nonselected, revision: nonselected.revision + 1, updated_at: '2026-11-30T12:00:15.000Z' }
  writeFailure = new Error('Synthetic nonselected quota failure')
  await assert.rejects(workspace.save(changed), /Synthetic nonselected quota failure/)
  assert.equal(workspace.persistenceState(selectedId), 'saved')
  assert.equal(workspace.persistenceState(nonselected.session_id), 'failed')
  assert.equal(workspace.workspacePersistenceState([selectedId]), 'failed')
})

test('ordinary flush does not silently retry a known failed write', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(13), crypto.randomUUID())
  const autosaver = createAutosaver(workspace, 50)
  const changed = { ...session, revision: 1, updated_at: '2026-11-29T12:00:12.000Z' }
  autosaver.schedule(changed)
  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(autosaver.flush(), /QuotaExceededError/)
  writeFailure = null
  await assert.rejects(workspace.flush(), /ausdrückliche Speicherwiederholung/)
  assert.equal((await workspace.load(session.session_id)).revision, 1)
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).revision, 0)
  await autosaver.retry(session.session_id)
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).revision, 1)
})

test('autosaver flush leaves failed snapshots for explicit retry and preserves emergency export', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(16), crypto.randomUUID())
  const autosaver = createAutosaver(workspace, 5)
  const changed = { ...session, revision: 1, updated_at: '2026-11-30T12:00:24.000Z' }
  const initialAttempts = writeAttemptCount
  autosaver.schedule(changed)
  writeFailure = new Error('Synthetic autosave quota failure')
  await waitFor(() => workspace.persistenceState(session.session_id) === 'failed')
  writeFailure = null
  assert.equal(writeAttemptCount - initialAttempts, 1)

  await assert.rejects(autosaver.flush(), /Speichern fehlgeschlagen|ausdrückliche Speicherwiederholung/)
  assert.equal(writeAttemptCount - initialAttempts, 1)
  assert.equal((await workspace.load(session.session_id)).revision, 1)
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).revision, 0)
  const emergency = await workspace.exportWorkspace([], true)
  assert.equal(emergency.sessions.find(item => item.session_id === session.session_id).revision, 1)

  await autosaver.retry(session.session_id)
  assert.equal(writeAttemptCount - initialAttempts, 2)
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).revision, 1)
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
})

test('emergency export restores the latest applied snapshot into a fresh workspace', async () => {
  const source = await newWorkspace()
  const imported = await source.importBundle(contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Selected synthetic reflection.' },
    { reflection_label: 'R003', prepared_text: 'Non-selected synthetic reflection.' },
  ]), crypto.randomUUID())
  const sessions = await source.list()
  const nonSelected = sessions.find(item => item.session_id !== imported.session.session_id)
  const changed = {
    ...completedAnalytics(nonSelected, 'wp7-emergency-restore-attempt'),
    revision: nonSelected.revision + 1,
    updated_at: '2026-12-01T10:01:00.000Z',
  }
  const autosaver = createAutosaver(source, 5)
  autosaver.schedule(changed)
  writeFailure = new Error('Synthetic emergency-export persistence failure')
  await waitFor(() => source.persistenceState(changed.session_id) === 'failed')
  writeFailure = null

  const emergency = await source.exportWorkspace([], true)
  assert.deepEqual(emergency.sessions.find(item => item.session_id === changed.session_id), changed)
  assert.equal(emergency.sessions.length, 2)

  await source.releaseEditing()
  const restored = await newWorkspace()
  assert.equal(await restored.restore(emergency, true), 'restored')
  assert.deepEqual(await restored.list(), emergency.sessions)
})

test('WP6 evaluation uses questionnaire 1.1.0, preserves Unicode comments and rejects invalid input', () => {
  const comment = '😀'.repeat(5000)
  const evaluation = createAnalyticsReviewEvaluation({
    segmentationQuality: 4,
    classificationQuality: null,
    comment,
  }, '2026-12-01T10:00:00.000Z')
  assert.equal(evaluation.status, 'submitted')
  assert.equal(evaluation.questionnaire_id, 'analytics_review')
  assert.equal(evaluation.questionnaire_version, '1.1.0')
  assert.equal(evaluation.artifact.type, 'analytics')
  assert.equal(evaluation.artifact.revision, 0)
  assert.equal(evaluation.responses.comment, comment)
  assert.equal(Array.from(evaluation.responses.comment).length, 5000)

  assert.equal(createAnalyticsReviewEvaluation({
    segmentationQuality: null,
    classificationQuality: null,
    comment: ' \n\t ',
  }).status, 'skipped')
  assert.throws(() => createAnalyticsReviewEvaluation({
    segmentationQuality: 6,
    classificationQuality: null,
    comment: '',
  }), /integer from 1 to 5/)
  assert.throws(() => createAnalyticsReviewEvaluation({
    segmentationQuality: null,
    classificationQuality: null,
    comment: '😀'.repeat(5001),
  }), /5000 Unicode code points/)
})

test('WP6 confirmation composes evaluation and decision into one durable snapshot', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(51), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-confirm-attempt')
  await workspace.save(reviewable)
  const autosaver = createAutosaver(workspace, 60_000)
  const initialAttempts = writeAttemptCount
  const completed = await completeAnalyticsReview(workspace, autosaver, {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'confirm',
    evaluation: {
      segmentationQuality: 4,
      classificationQuality: null,
      comment: '  Synthetische Bewertung 😀  ',
    },
    timestamp: '2026-12-01T10:01:00.000Z',
    isContextCurrent: () => true,
  })

  assert.equal(writeAttemptCount - initialAttempts, 1)
  assert.equal(completed.stage, 'analytics_confirmed')
  assert.equal(completed.analytics.reviewed.state, 'confirmed')
  assert.equal(completed.evaluations.length, 1)
  assert.deepEqual(completed.evaluations[0], {
    questionnaire_id: 'analytics_review',
    questionnaire_version: '1.1.0',
    status: 'submitted',
    artifact: { type: 'analytics', revision: 0 },
    timestamp: '2026-12-01T10:01:00.000Z',
    responses: {
      segmentation_quality: 4,
      classification_quality: null,
      comment: '  Synthetische Bewertung 😀  ',
    },
  })
  assert.deepEqual(completed.events.slice(-2).map(event => event.type), ['evaluation_submitted', 'analytics_confirmed'])
  assert.equal((await storage.readSession(`g1.1::session::${session.session_id}`)).stage, 'analytics_confirmed')
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
})

test('WP6 empty evaluation is skipped and rejection does not duplicate a comment', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(52), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-reject-attempt')
  await workspace.save(reviewable)
  const completed = await completeAnalyticsReview(workspace, createAutosaver(workspace, 60_000), {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'reject',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '   ' },
    timestamp: '2026-12-01T10:02:00.000Z',
    isContextCurrent: () => true,
  })

  assert.equal(completed.stage, 'analytics_rejected')
  assert.equal(completed.evaluations[0].status, 'skipped')
  assert.equal(completed.evaluations[0].responses.comment, null)
  assert.equal(completed.analytics.rejection.timestamp, '2026-12-01T10:02:00.000Z')
  assert.equal(Object.hasOwn(completed.analytics.rejection, 'explanation'), false)
  assert.deepEqual(completed.events.slice(-2).map(event => event.type), ['evaluation_skipped', 'analytics_rejected'])
  assert.throws(() => contracts.beginFeedbackRequest(completed, 'wp6-rejected-feedback'), /paired G1\/G1\.1 lifecycle/)
})

test('WP6 failed finalization retains the exact complete snapshot for explicit retry', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(53), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-failed-save-attempt')
  await workspace.save(reviewable)
  const autosaver = createAutosaver(workspace, 60_000)
  const key = `g1.1::session::${session.session_id}`
  const before = structuredClone(await storage.readSession(key))
  const initialAttempts = writeAttemptCount
  writeFailure = new Error('Synthetic finalization quota failure')

  await assert.rejects(completeAnalyticsReview(workspace, autosaver, {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: 5, comment: 'Synthetic comment' },
    timestamp: '2026-12-01T10:03:00.000Z',
    isContextCurrent: () => true,
  }), /Synthetic finalization quota failure/)

  const applied = await workspace.load(session.session_id)
  assert.equal(writeAttemptCount - initialAttempts, 1)
  assert.equal(applied.stage, 'analytics_confirmed')
  assert.equal(applied.evaluations.length, 1)
  assert.equal((await storage.readSession(key)).revision, before.revision)
  assert.equal((await storage.readSession(key)).evaluations.length, 0)
  assert.equal(workspace.persistenceState(session.session_id), 'failed')
  const emergency = await workspace.exportWorkspace([], true)
  assert.equal(emergency.sessions.find(item => item.session_id === session.session_id).stage, 'analytics_confirmed')

  writeFailure = null
  await autosaver.retry(session.session_id)
  const durable = await storage.readSession(key)
  assert.deepEqual(durable, applied)
  assert.equal(writeAttemptCount - initialAttempts, 2)
  assert.deepEqual(durable.events.slice(-2).map(event => event.type), ['evaluation_submitted', 'analytics_confirmed'])
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
})

test('WP6 finalization guard excludes duplicate decisions and selection until completion releases', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(54), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-guard-attempt')
  await workspace.save(reviewable)
  const key = `g1.1::session::${session.session_id}`
  const delayedRead = delayNextRead(key)
  const autosaver = createAutosaver(workspace, 60_000)
  const completing = completeAnalyticsReview(workspace, autosaver, {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:04:00.000Z',
    isContextCurrent: () => true,
  })
  await delayedRead.started
  await assert.rejects(workspace.select(null), /anderer Arbeitsbereichsvorgang/)
  await assert.rejects(completeAnalyticsReview(workspace, autosaver, {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'reject',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:04:01.000Z',
    isContextCurrent: () => true,
  }), /anderer Arbeitsbereichsvorgang/)
  delayedRead.release()
  const completed = await completing
  assert.equal(completed.stage, 'analytics_confirmed')
  assert.deepEqual(completed.events.slice(-2).map(event => event.type), ['evaluation_skipped', 'analytics_confirmed'])
})

test('WP6 completion is blocked by a failed unsaved snapshot in another session', async () => {
  const workspace = await newWorkspace()
  const multi = contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Selected synthetic reflection.' },
    { reflection_label: 'R002', prepared_text: 'Non-selected synthetic reflection.' },
  ])
  const imported = await workspace.importBundle(multi, crypto.randomUUID())
  const sessions = await workspace.list()
  const nonSelected = sessions.find(item => item.session_id !== imported.session.session_id)
  const reviewable = completedAnalytics(imported.session, 'wp6-workspace-gate-attempt')
  await workspace.save(reviewable)

  const autosaver = createAutosaver(workspace, 60_000)
  autosaver.schedule({ ...nonSelected, revision: 1, updated_at: '2026-12-01T10:05:00.000Z' })
  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(autosaver.flush(), /QuotaExceededError/)
  const attemptsAfterFailure = writeAttemptCount

  await assert.rejects(completeAnalyticsReview(workspace, autosaver, {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:05:01.000Z',
    isContextCurrent: () => true,
  }), /ausdrückliche Speicherwiederholung/)
  assert.equal(writeAttemptCount, attemptsAfterFailure)
  const stored = await workspace.load(reviewable.session_id)
  assert.equal(stored.stage, 'analytics_review')
  assert.equal(stored.evaluations.length, 0)
})

test('WP6 completion preserves historical evaluations before appending its final evaluation', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(55), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-history-attempt')
  const historicalTimestamp = '2026-12-01T10:05:00.000Z'
  const historical = createAnalyticsReviewEvaluation({
    segmentationQuality: 4,
    classificationQuality: null,
    comment: 'Historical synthetic assessment.',
  }, historicalTimestamp)
  const withHistory = contracts.recordEvaluation(
    reviewable,
    historical,
    historicalTimestamp,
    'submitted',
    { preserveHistory: true },
  )
  await workspace.save(withHistory)

  const completed = await completeAnalyticsReview(workspace, createAutosaver(workspace, 60_000), {
    sessionId: withHistory.session_id,
    expectedRevision: withHistory.revision,
    decision: 'reject',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:05:01.000Z',
    isContextCurrent: () => true,
  })

  assert.equal(completed.stage, 'analytics_rejected')
  assert.equal(completed.evaluations.length, 2)
  assert.deepEqual(completed.evaluations[0], historical)
  assert.equal(completed.evaluations[1].status, 'skipped')
  assert.equal(completed.evaluations[1].artifact.revision, 0)
  assert.deepEqual(completed.events.slice(-2).map(event => event.type), ['evaluation_skipped', 'analytics_rejected'])
})

test('WP6 rechecks workspace persistence after an asynchronous completion read', async () => {
  const workspace = await newWorkspace()
  const multi = contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Synthetic review completion target.' },
    { reflection_label: 'R002', prepared_text: 'Synthetic concurrent generation outcome.' },
  ])
  const imported = await workspace.importBundle(multi, crypto.randomUUID())
  const sessions = await workspace.list()
  const sessionA = imported.session
  const sessionB = sessions.find(item => item.session_id !== sessionA.session_id)
  const reviewableA = completedAnalytics(sessionA, 'wp6-race-target-attempt')
  const generatedB = completedAnalytics(sessionB, 'wp6-race-outcome-attempt')
  await workspace.save(reviewableA)

  const autosaver = createAutosaver(workspace, 60_000)
  const delayedRead = delayNextRead(`g1.1::session::${sessionA.session_id}`)
  const completion = completeAnalyticsReview(workspace, autosaver, {
    sessionId: sessionA.session_id,
    expectedRevision: reviewableA.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: 5, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:06:00.000Z',
    isContextCurrent: () => true,
  })
  await delayedRead.started

  workspace.markUnsaved(sessionB.session_id, generatedB)
  writeFailure = new Error('Synthetic generation outcome quota failure')
  await assert.rejects(workspace.persistenceBarrier(generatedB), /Synthetic generation outcome quota failure/)
  const attemptsAfterOutcomeFailure = writeAttemptCount
  delayedRead.release()

  await assert.rejects(completion, /All workspace snapshots must remain saved/)
  assert.equal(writeAttemptCount, attemptsAfterOutcomeFailure)
  const targetAfterBlockedCompletion = await workspace.load(sessionA.session_id)
  assert.equal(targetAfterBlockedCompletion.stage, 'analytics_review')
  assert.equal(targetAfterBlockedCompletion.evaluations.length, 0)
  assert.equal(targetAfterBlockedCompletion.events.at(-1).type, 'analytics_succeeded')
  assert.equal((await storage.readSession(`g1.1::session::${sessionA.session_id}`)).stage, 'analytics_review')

  writeFailure = null
  await autosaver.retry(sessionB.session_id)
  assert.equal(workspace.workspacePersistenceState([sessionA.session_id, sessionB.session_id]), 'saved')
  const completedA = await completeAnalyticsReview(workspace, autosaver, {
    sessionId: sessionA.session_id,
    expectedRevision: reviewableA.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: 5, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:06:01.000Z',
    isContextCurrent: () => true,
  })
  assert.equal(completedA.stage, 'analytics_confirmed')
  assert.equal(completedA.evaluations.length, 1)
  assert.equal((await workspace.load(sessionB.session_id)).analytics_request.state, 'succeeded')
})

test('WP6 completion includes the latest applied annotation and retains remaining uncertainty', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(56), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-annotation-attempt')
  reviewable.analytics.original.segments[0].boundary_uncertainty = 'Synthetic uncertainty remains at this boundary.'
  await workspace.save(reviewable)

  const draft = createClassificationDraft(reviewable, 's1')
  draft.classification.scope = 'uncertain'
  draft.classification.scope_confidence = 'uncertain'
  draft.classification.scope_explanation = 'Synthetic scope uncertainty remains.'
  const autosaver = createAutosaver(workspace, 60_000)
  const corrected = await applyCorrectionDraftToWorkspace(
    workspace,
    draft,
    'synthetic-wp6-reviewer',
    () => true,
    snapshot => autosaver.schedule(snapshot),
  )
  await autosaver.flush()

  const completed = await completeAnalyticsReview(workspace, autosaver, {
    sessionId: corrected.session_id,
    expectedRevision: corrected.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:07:00.000Z',
    isContextCurrent: () => true,
  })

  assert.equal(completed.stage, 'analytics_confirmed')
  assert.equal(completed.analytics.reviewed.segments[0].scope, 'uncertain')
  assert.equal(completed.analytics.reviewed.segments[0].scope_confidence, 'uncertain')
  assert.equal(completed.analytics.reviewed.segments[0].boundary_uncertainty, 'Synthetic uncertainty remains at this boundary.')
  assert.equal(completed.analytics.reviewed.segments[0].edit_history.length, 1)
  const exported = parseWorkspaceExport(await workspace.exportWorkspace())
  const exportedCompleted = exported.sessions.find(item => item.session_id === completed.session_id)
  assert.deepEqual(exportedCompleted, completed)
  assert.equal(await workspace.restore(exported, false), 'identical')
  assert.deepEqual(await workspace.load(completed.session_id), completed)
})

test('WP6 rejection preserves a nonblank general comment without duplicating a rejection explanation', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(57), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-rejection-comment-attempt')
  await workspace.save(reviewable)
  const comment = 'Synthetic general comment for rejection.'

  const completed = await completeAnalyticsReview(workspace, createAutosaver(workspace, 60_000), {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'reject',
    evaluation: { segmentationQuality: 2, classificationQuality: null, comment },
    timestamp: '2026-12-01T10:07:01.000Z',
    isContextCurrent: () => true,
  })

  assert.equal(completed.stage, 'analytics_rejected')
  assert.equal(completed.evaluations[0].status, 'submitted')
  assert.equal(completed.evaluations[0].responses.comment, comment)
  assert.equal(Object.hasOwn(completed.analytics.rejection, 'explanation'), false)
  assert.deepEqual(completed.events.slice(-2).map(event => event.type), ['evaluation_submitted', 'analytics_rejected'])
})

test('WP6 completion rejects ownership loss during an asynchronous session read', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(58), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-ownership-loss-attempt')
  await workspace.save(reviewable)
  const key = `g1.1::session::${session.session_id}`
  const delayedRead = delayNextRead(key)
  const attemptsBeforeCompletion = writeAttemptCount
  const completion = completeAnalyticsReview(workspace, createAutosaver(workspace, 60_000), {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:07:02.000Z',
    isContextCurrent: () => true,
  })

  await delayedRead.started
  await workspace.releaseEditing()
  delayedRead.release()
  await assert.rejects(completion, /workspace changed during review completion/)
  assert.equal(writeAttemptCount, attemptsBeforeCompletion)
  assert.equal((await storage.readSession(key)).stage, 'analytics_review')
  assert.equal((await storage.readSession(key)).evaluations.length, 0)
})

test('WP6 completion revalidates the target revision before applying the snapshot', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(59), crypto.randomUUID())
  const reviewable = completedAnalytics(session, 'wp6-stale-revision-attempt')
  await workspace.save(reviewable)
  const key = `g1.1::session::${session.session_id}`
  const initialRead = delayNextRead(key)
  const beforeApplyRead = delayNextRead(key)
  const completion = completeAnalyticsReview(workspace, createAutosaver(workspace, 60_000), {
    sessionId: reviewable.session_id,
    expectedRevision: reviewable.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:07:03.000Z',
    isContextCurrent: () => true,
  })

  await initialRead.started
  initialRead.release()
  await beforeApplyRead.started
  const newer = { ...reviewable, revision: reviewable.revision + 1, updated_at: '2026-12-01T10:07:04.000Z' }
  await workspace.save(newer)
  const attemptsAfterNewerRevision = writeAttemptCount
  beforeApplyRead.release()

  await assert.rejects(completion, /latest applied session changed before completion/)
  assert.equal(writeAttemptCount, attemptsAfterNewerRevision)
  const stored = await storage.readSession(key)
  assert.equal(stored.revision, newer.revision)
  assert.equal(stored.stage, 'analytics_review')
  assert.equal(stored.evaluations.length, 0)
})

test('WP6 safely completes one reflection while another has an active mocked generation request', async () => {
  const workspace = await newWorkspace()
  const multi = contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Synthetic review completion target.' },
    { reflection_label: 'R002', prepared_text: 'Synthetic active generation reflection.' },
  ])
  const imported = await workspace.importBundle(multi, crypto.randomUUID())
  const sessions = await workspace.list()
  const sessionA = imported.session
  const sessionB = sessions.find(item => item.session_id !== sessionA.session_id)
  const reviewableA = completedAnalytics(sessionA, 'wp6-concurrent-completion-attempt')
  const generatedB = completedAnalytics(sessionB, 'wp6-concurrent-generation-attempt')
  await workspace.save(reviewableA)

  let markStarted
  let releaseGeneration
  const started = new Promise(resolve => { markStarted = resolve })
  const response = new Promise(resolve => { releaseGeneration = resolve })
  const coordinator = new AnalyticsGenerationCoordinator(workspace, {
    hasConsent: () => true,
    generate: async () => {
      markStarted()
      await response
      return {
        artifact: generatedB.analytics.original,
        generationBackendCommit: generatedB.analytics.generation_backend_commit,
      }
    },
  })
  const generation = coordinator.startIndividual(sessionB.session_id)
  await started
  assert.equal((await workspace.load(sessionB.session_id)).analytics_request.state, 'pending')

  const completedA = await completeAnalyticsReview(workspace, createAutosaver(workspace, 60_000), {
    sessionId: sessionA.session_id,
    expectedRevision: reviewableA.revision,
    decision: 'confirm',
    evaluation: { segmentationQuality: null, classificationQuality: null, comment: '' },
    timestamp: '2026-12-01T10:07:05.000Z',
    isContextCurrent: () => true,
  })
  releaseGeneration()
  await generation

  assert.equal(completedA.stage, 'analytics_confirmed')
  assert.equal((await workspace.load(sessionB.session_id)).analytics_request.state, 'succeeded')
  const exported = parseWorkspaceExport(await workspace.exportWorkspace())
  assert.equal(exported.sessions.find(item => item.session_id === sessionA.session_id).stage, 'analytics_confirmed')
  assert.equal(await workspace.restore(exported, false), 'identical')
})

test('emergency export includes non-selected unsaved snapshots and rejects equal-revision content conflicts', async () => {
  const workspace = await newWorkspace()
  const multi = contracts.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Selected synthetic reflection.' },
    { reflection_label: 'R002', prepared_text: 'Non-selected synthetic reflection.' },
  ])
  const imported = await workspace.importBundle(multi, crypto.randomUUID())
  const sessions = await workspace.list()
  const nonSelected = sessions.find(item => item.session_id !== imported.session.session_id)
  const unsaved = { ...nonSelected, revision: 1, updated_at: '2026-11-29T12:00:13.000Z' }
  workspace.markUnsaved(unsaved.session_id, unsaved)
  await assert.rejects(workspace.exportWorkspace(), /geplante/)
  const emergency = await workspace.exportWorkspace([], true)
  assert.equal(emergency.sessions.find(item => item.session_id === unsaved.session_id).revision, 1)
  assert.equal(emergency.sessions.length, 2)

  const stored = await workspace.load(imported.session.session_id)
  workspace.markUnsaved(imported.session.session_id, { ...stored, updated_at: '2026-11-29T12:00:14.000Z' })
  await assert.rejects(workspace.exportWorkspace([], true), /Gleich revisionierte Arbeitsstände/)
})

test('CR-R01 detects lower-revision conflicts regardless of emergency candidate order', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(55), crypto.randomUUID())
  const newer = { ...session, revision: session.revision + 1, updated_at: '2026-11-29T12:00:13.000Z' }
  const conflicting = { ...session, updated_at: '2026-11-29T12:00:14.000Z' }
  for (const candidates of [[newer, conflicting], [conflicting, newer]]) {
    await assert.rejects(workspace.exportWorkspace(candidates, true), /Gleich revisionierte Arbeitsstände/)
  }
  for (const candidates of [[newer, session], [session, newer]]) {
    assert.deepEqual((await workspace.exportWorkspace(candidates, true)).sessions[0], newer)
  }
  const newest = { ...newer, revision: newer.revision + 1, updated_at: '2026-11-29T12:00:15.000Z' }
  const conflictingNewer = { ...newer, updated_at: '2026-11-29T12:00:16.000Z' }
  for (const candidates of [[newer, newest, conflictingNewer], [conflictingNewer, newer, newest]]) {
    await assert.rejects(workspace.exportWorkspace(candidates, true), /Gleich revisionierte Arbeitsstände/)
  }
  for (const candidates of [[newest, newer, newer], [newer, newest, newer]]) {
    assert.deepEqual((await workspace.exportWorkspace(candidates, true)).sessions[0], newest)
  }
  const invalidTransition = { ...newer, prepared_text: 'Changed immutable synthetic reflection.' }
  for (const candidates of [[newest, invalidTransition], [invalidTransition, newest]]) {
    await assert.rejects(workspace.exportWorkspace(candidates, true), /WP4_CONTRACT/)
  }
  workspace.markUnsaved(session.session_id, newer)
  await assert.rejects(workspace.exportWorkspace([conflicting], true), /Gleich revisionierte Arbeitsstände/)
  assert.deepEqual((await workspace.exportWorkspace([session], true)).sessions[0], newer)
})
