import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'

const require = createRequire(import.meta.url)
const modulePath = process.env.PREBI_G11_WORKSPACE_MODULE
const compiledLocalModule = `${modulePath.slice(0, modulePath.lastIndexOf('/') + 1)}localSessions.js`
const entries = new Map()
let writeFailure = null
let replaceFailure = null
let held = false
const workspaces = new Set()

const storage = {
  async readSession(key) { return structuredClone(entries.get(key)) },
  async writeSession(key, value) {
    if (writeFailure) throw writeFailure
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
const { G11Workspace, createAutosaver, parseWorkspaceExport } = require(modulePath)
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
})

function bundle(index) {
  return { bundle_id: `bundle-${index}`, reflection_id: `reflection-${index}`, reflection: `Reflexion ${index}` }
}

async function newWorkspace(id = 'L03') {
  entries.clear()
  writeFailure = null
  replaceFailure = null
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(id)
  return workspace
}

test('persists 20 independent sessions and duplicate imports do not replace contributions', async () => {
  const workspace = await newWorkspace()
  const imported = []
  for (let index = 0; index < 20; index++) imported.push(await workspace.importBundle(bundle(index), `session-${index}`))
  assert.equal((await workspace.list()).length, 20)
  const first = imported[0].session
  const edited = { ...first, revision: 1, contribution: { ...first.contribution, comment: 'Beitrag bleibt erhalten.' } }
  await workspace.save(edited)
  const duplicate = await workspace.importBundle(bundle(0), 'new-session-id')
  assert.equal(duplicate.created, false)
  assert.equal(duplicate.session.session_id, 'session-0')
  assert.equal((await workspace.load('session-0')).contribution.comment, 'Beitrag bleibt erhalten.')
  assert.equal((await workspace.load('session-1')).contribution.comment, '')
  await workspace.select('session-1')
  await workspace.releaseEditing()
  const reloaded = new G11Workspace(storage)
  workspaces.add(reloaded)
  assert.equal(await reloaded.acquireEditing(), true)
  assert.equal((await reloaded.metadata()).selected_session_id, 'session-1')
  await reloaded.releaseEditing()
})

test('importing a different reflection persists it as the selected session after reload', async () => {
  const workspace = await newWorkspace()
  await workspace.importBundle(bundle(1), 'session-1')
  await workspace.importBundle(bundle(2), 'session-2')
  assert.equal((await workspace.metadata()).selected_session_id, 'session-2')
  await workspace.releaseEditing()

  const reloaded = new G11Workspace(storage)
  workspaces.add(reloaded)
  assert.equal(await reloaded.acquireEditing(), true)
  assert.equal((await reloaded.metadata()).selected_session_id, 'session-2')
  await reloaded.releaseEditing()
})

test('bundle import atomically writes its session and selected-session metadata', async () => {
  const workspace = await newWorkspace()
  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(workspace.importBundle(bundle(21), 'session-21'), /QuotaExceededError/)
  assert.equal((await workspace.list()).length, 0)
  assert.equal((await workspace.metadata()).selected_session_id, null)
  writeFailure = null
  await workspace.importBundle(bundle(21), 'session-21')
  assert.equal((await workspace.metadata()).selected_session_id, 'session-21')
  await workspace.releaseEditing()
})

test('debounced edits flush the latest session snapshot before switching or exporting', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(1), 'session-1')
  const autosaver = createAutosaver(workspace, 50)
  const first = { ...session, revision: 1, contribution: { ...session.contribution, comment: 'alt' } }
  const latest = { ...first, revision: 2, contribution: { ...first.contribution, comment: 'neu' } }
  autosaver.schedule(first)
  autosaver.schedule(latest)
  await autosaver.flush()
  assert.equal((await workspace.load('session-1')).contribution.comment, 'neu')
  await assert.rejects(workspace.save(first), /älterer Arbeitsstand/)
  const exported = await workspace.exportWorkspace()
  assert.equal(exported.sessions[0].contribution.comment, 'neu')
  await workspace.recordExport(exported, '2026-11-29T12:00:00.000Z')
  assert.equal((await workspace.metadata()).last_exported_revisions['session-1'], 2)
  await workspace.releaseEditing()
})

test('failed autosaves retain the newest unsaved contribution and can be retried', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(2), 'session-2')
  const autosaver = createAutosaver(workspace, 50)
  const changed = { ...session, revision: 1, contribution: { ...session.contribution, feedback_draft: 'Noch nicht gespeichert.' } }
  autosaver.schedule(changed)
  writeFailure = new Error('QuotaExceededError')
  await assert.rejects(autosaver.flush(), /QuotaExceededError/)
  assert.equal((await workspace.load('session-2')).contribution.feedback_draft, '')
  const emergency = await workspace.exportWorkspace([changed], true)
  assert.equal(emergency.sessions[0].contribution.feedback_draft, 'Noch nicht gespeichert.')
  writeFailure = null
  await autosaver.retry('session-2')
  assert.equal((await workspace.load('session-2')).contribution.feedback_draft, 'Noch nicht gespeichert.')
  await workspace.releaseEditing()
})

test('persistence barrier commits before a caller proceeds and recovery marks pending requests interrupted', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(3), 'session-3')
  const pending = {
    ...session,
    revision: 1,
    requests: { ...session.requests, analytics: [{ attempt_id: 'attempt-1', status: 'pending', error: null }] },
  }
  let allowed = false
  await workspace.persistenceBarrier(pending).then(() => { allowed = true })
  assert.equal(allowed, true)
  assert.equal((await workspace.load('session-3')).requests.analytics[0].status, 'pending')
  assert.deepEqual(await workspace.recover(), ['attempt-1'])
  const recovered = await workspace.load('session-3')
  assert.equal(recovered.requests.analytics[0].status, 'interrupted')
  assert.equal(recovered.requests.analytics[0].attempt_id, 'attempt-1')
  await workspace.releaseEditing()
})

test('workspace restoration validates before replacement and preserves current records on rollback', async () => {
  const workspace = await newWorkspace()
  await workspace.importBundle(bundle(4), 'existing')
  const exported = await workspace.exportWorkspace()
  assert.equal(await workspace.restore(exported, false), 'identical')
  assert.throws(() => parseWorkspaceExport({ ...exported, sessions: [{ ...exported.sessions[0], schema_version: '99.0.0' }] }), /nicht unterstützte/)
  await assert.rejects(workspace.restore({ ...exported, sessions: [{ ...exported.sessions[0], schema_version: '99.0.0' }] }, true), /nicht unterstützte/)
  assert.equal((await workspace.list())[0].session_id, 'existing')
  replaceFailure = new Error('Transaction aborted')
  await assert.rejects(workspace.restore({ ...exported, lecturer_id: 'L04', sessions: [] }, true), /Transaction aborted/)
  assert.equal((await workspace.list())[0].session_id, 'existing')
  replaceFailure = null
  await assert.rejects(workspace.restore({ ...exported, lecturer_id: 'L04', sessions: [] }, false), /ausdrücklich/)
  assert.equal((await workspace.list())[0].session_id, 'existing')
  assert.equal(await workspace.restore({ ...exported, lecturer_id: 'L04', sessions: [] }, true), 'restored')
  assert.equal((await workspace.list()).length, 0)
  assert.equal(await workspace.restore(exported, true), 'restored')
  assert.equal((await workspace.list())[0].session_id, 'existing')
  await workspace.releaseEditing()
})

test('read-only workspaces cannot write, and a completed session cannot be edited', async () => {
  const workspace = await newWorkspace()
  const { session } = await workspace.importBundle(bundle(5), 'session-5')
  await workspace.releaseEditing()
  await assert.rejects(workspace.select('session-5'), /schreibgeschützt/)
  const completed = { ...session, revision: 1, stage: 'approved' }
  const otherWorkspace = new G11Workspace(storage)
  workspaces.add(otherWorkspace)
  await otherWorkspace.acquireEditing()
  await otherWorkspace.save(completed)
  await assert.rejects(otherWorkspace.save({ ...completed, revision: 2, contribution: { ...completed.contribution, comment: 'Änderung' } }), /schreibgeschützt/)
  await otherWorkspace.releaseEditing()
})

test('exclusive lock has one owner and supports an explicit retry after release', async () => {
  const first = new G11Workspace(storage)
  const second = new G11Workspace(storage)
  workspaces.add(first)
  workspaces.add(second)
  assert.equal(await first.acquireEditing(), true)
  assert.equal(await second.acquireEditing(), false)
  await first.releaseEditing()
  assert.equal(await second.acquireEditing(), true)
  await second.releaseEditing()
})
