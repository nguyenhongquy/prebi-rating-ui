import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server, adapters, reflection, originalFetch
let networkCalls = 0

before(async () => {
  server = await createServer({ mode: 'demo', server: { middlewareMode: true }, logLevel: 'silent' })
  adapters = await server.ssrLoadModule('/src/demoGeneration.ts')
  const fixtures = await server.ssrLoadModule('/src/demoFixtures.ts')
  reflection = fixtures.demoBundle.reflections[0]
  originalFetch = globalThis.fetch
  globalThis.fetch = () => { networkCalls++; throw new Error('Unexpected network fallback') }
})

after(async () => {
  globalThis.fetch = originalFetch
  await server?.close()
})

test('unsupported demo analytics and feedback inputs fail explicitly without network fallback', async () => {
  const reference = { type: 'analytics', revision: 0, state: 'confirmed', confirmed_at: '2026-12-01T10:00:00.000Z' }
  const analytics = { document_id: reflection.reflection_id, document_text: reflection.prepared_text, segments: [{ segment_id: 's1' }] }
  const invalidRequest = error => error.category === 'invalid_request' && error.disposition === 'continue'
  await assert.rejects(adapters.generateDemoAnalytics('unknown', reflection.prepared_text), invalidRequest)
  await assert.rejects(adapters.generateDemoAnalytics(reflection.reflection_id, `${reflection.prepared_text} changed`), invalidRequest)
  for (const [condition, input, ref] of [
    ['G1', { ...analytics, document_text: 'unsupported' }, reference],
    ['G1', { ...analytics, segments: [] }, reference],
    ['G1', { ...analytics, segments: [null] }, reference],
    ['unsupported', analytics, reference],
    ['G1', analytics, null],
  ]) await assert.rejects(adapters.generateDemoFeedback(condition, input, ref), invalidRequest)
  assert.equal(networkCalls, 0)
})
