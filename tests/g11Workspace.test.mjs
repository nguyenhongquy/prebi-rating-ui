import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import test, { afterEach } from 'node:test'

const require = createRequire(import.meta.url)
const modulePath = process.env.PREBI_G11_WORKSPACE_MODULE
const contractsPath = process.env.PREBI_RESEARCH_CONTRACTS_MODULE
const compiledLocalModule = `${modulePath.slice(0, modulePath.lastIndexOf('/') + 1)}localSessions.js`
const entries = new Map()
let writeFailure = null
let replaceFailure = null
let held = false
let writeGate = null
const workspaces = new Set()

const storage = {
  async readSession(key) { return structuredClone(entries.get(key)) },
  async writeSession(key, value) {
    if (writeFailure) throw writeFailure
    if (writeGate) await writeGate
    entries.set(key, structuredClone(value))
  },
  async writeSessionsAtomically(replacements) {
    if (writeFailure) throw writeFailure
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
const { G11Workspace, createAutosaver, hasChangesSinceWorkspaceExport, parseWorkspaceExport } = require(modulePath)
const contracts = require(contractsPath)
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
  writeGate = null
})

function bundle(index) {
  return contracts.createReflectionBundle([{ reflection_label: `R${String(index + 1).padStart(3, '0')}`, prepared_text: `Reflexion ${index}` }])
}

async function newWorkspace(id = 'L03') {
  entries.clear()
  writeFailure = null
  replaceFailure = null
  writeGate = null
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(id)
  return workspace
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

test('backup status includes every session, including new and non-selected sessions', () => {
  const sessions = [
    { session_id: 'session-one', revision: 3 },
    { session_id: 'session-two', revision: 5 },
  ]
  assert.equal(hasChangesSinceWorkspaceExport(sessions, { 'session-one': 3, 'session-two': 5 }), false)
  assert.equal(hasChangesSinceWorkspaceExport(sessions, { 'session-one': 3, 'session-two': 4 }), true)
  assert.equal(hasChangesSinceWorkspaceExport([...sessions, { session_id: 'session-three', revision: 0 }], { 'session-one': 3, 'session-two': 5 }), true)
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
  assert.equal((await workspace.load(session.session_id)).revision, 0)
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
