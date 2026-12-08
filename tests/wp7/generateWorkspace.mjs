import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildWp7WorkspaceExport } from './fixtures.mjs'

const require = createRequire(import.meta.url)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const records = new Map()
const storage = {
  async readSession(key) { return structuredClone(records.get(key)) },
  async writeSession(key, value) { records.set(key, structuredClone(value)) },
  async writeSessionsAtomically(entries) {
    for (const { key, value } of entries) records.set(key, structuredClone(value))
  },
  async listSessions(prefix) {
    return [...records].filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => ({ key, value: structuredClone(value) }))
  },
  async replaceSessions(prefix, entries) {
    for (const key of records.keys()) if (key.startsWith(prefix)) records.delete(key)
    for (const { key, value } of entries) records.set(key, structuredClone(value))
  },
}
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { locks: { async request(_name, _options, callback) { return callback({}) } } },
})

const exported = domain.parseWorkspaceExport(buildWp7WorkspaceExport())
const workspace = new G11Workspace(storage)
assert.equal(await workspace.acquireEditing(), true)
try {
  assert.equal(await workspace.restore(exported, false), 'restored')
  const restored = await workspace.list()
  assert.deepEqual(restored, domain.orderResearchSessions(exported.sessions))
  const output = new URL('./synthetic-workspace.json', import.meta.url)
  writeFileSync(output, `${JSON.stringify(exported, null, 2)}\n`)
  console.log(`Validated and restored ${restored.length} synthetic sessions; wrote ${output.pathname}`)
} finally {
  await workspace.releaseEditing()
}
