import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const directory = dirname(process.env.PREBI_G11_WORKSPACE_MODULE)
const paths = ['demoMode.js', 'localSessions.js', 'g11Workspace.js', 'preparationPersistence.js']
  .map(name => join(directory, name))

test('demo and standard builds use separate database and workspace locks', async () => {
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const originalIndexedDB = globalThis.indexedDB
  try {
    for (const demo of [false, true]) {
      for (const path of paths) delete require.cache[require.resolve(path)]
      globalThis.__PREBI_DEMO__ = demo
      let databaseName
      const locks = []
      globalThis.indexedDB = { open(name) { databaseName = name; throw new Error('test open') } }
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: { locks: { request(name, _options, callback) { locks.push(name); return Promise.resolve(callback(null)) } } },
      })
      const storage = require(paths[1])
      const { G11Workspace } = require(paths[2])
      const { PreparationStore } = require(paths[3])
      await assert.rejects(storage.readSession('test'), /test open/)
      assert.equal(databaseName, demo ? 'prebi-demo-v0.1-local-sessions' : 'prebi-local-sessions')
      assert.equal(await new G11Workspace().acquireEditing(), false)
      assert.equal(await new PreparationStore().acquireEditing(), false)
      assert.deepEqual(locks, demo
        ? ['prebi:demo-v0.1:g1.1:workspace', 'prebi:demo-v0.1:g1.1:preparation']
        : ['prebi:g1.1:workspace', 'prebi:g1.1:preparation'])
    }
  } finally {
    delete globalThis.__PREBI_DEMO__
    if (originalIndexedDB === undefined) delete globalThis.indexedDB
    else globalThis.indexedDB = originalIndexedDB
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
    else delete globalThis.navigator
  }
})
