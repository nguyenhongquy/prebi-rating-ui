import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createArtifact, createConfirmedSession } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const api = require(process.env.PREBI_FEEDBACK_API_MODULE)

const referenceFor = session => ({
  type: 'analytics',
  revision: 0,
  state: 'confirmed',
  confirmed_at: session.analytics.confirmed_at,
})

test('v2 request posts the complete unchanged confirmed analytics and verifies direct artifact/header', async () => {
  const session = createConfirmedSession({ text: 'Keep exact\ttext\nand spaces. ' })
  const artifact = createArtifact(session, 'G1')
  let callCount = 0
  const result = await api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    fetcher: async (url, init) => {
      callCount++
      assert.equal(url, '/api/v2/feedback')
      assert.equal(init.method, 'POST')
      assert.equal(init.cache, 'no-store')
      assert.equal(init.redirect, 'error')
      assert.equal(init.headers['Content-Type'], 'application/json')
      const body = JSON.parse(init.body)
      assert.deepEqual(Object.keys(body), ['condition', 'confirmed_analytics', 'confirmed_analytics_reference'])
      assert.equal(body.condition, 'G1')
      assert.deepEqual(body.confirmed_analytics, session.analytics.reviewed)
      assert.deepEqual(body.confirmed_analytics_reference, referenceFor(session))
      return new Response(JSON.stringify(artifact), {
        status: 200,
        headers: { 'X-PReBi-Backend-Commit': artifact.provenance.backend_commit },
      })
    },
  })
  assert.equal(callCount, 1)
  assert.deepEqual(result.artifact, artifact)
  assert.equal(result.generationBackendCommit, artifact.provenance.backend_commit)
})

test('v2 request rejects unsupported source, text limits and exact UTF-8 body overflow before fetch', () => {
  const session = createConfirmedSession()
  const source = structuredClone(session.analytics.reviewed)
  source.metadata.codebook_version = '0.2.0'
  assert.throws(() => api.createFeedbackGenerationRequest('G1', source, referenceFor(session)), /nicht geeignet/)
  assert.throws(() => api.createFeedbackGenerationRequest('G1', session.analytics.reviewed, {
    ...referenceFor(session),
    confirmed_at: '2026-02-29T10:00:00Z',
  }), /Confirmed analytics reference/)

  const minimal = {
    condition: 'G1',
    confirmed_analytics: { document_id: 'doc', document_text: 'text' },
    confirmed_analytics_reference: referenceFor(session),
  }
  const exact = structuredClone(minimal)
  exact.confirmed_analytics.padding = ''
  const baseBytes = new TextEncoder().encode(JSON.stringify(exact)).byteLength
  exact.confirmed_analytics.padding = 'x'.repeat(api.MAX_FEEDBACK_BODY_BYTES - baseBytes)
  const exactBody = api.serializeFeedbackGenerationRequest(exact)
  assert.equal(new TextEncoder().encode(exactBody).byteLength, api.MAX_FEEDBACK_BODY_BYTES)
  const oversized = structuredClone(exact)
  oversized.confirmed_analytics.padding += 'x'
  assert.throws(() => api.serializeFeedbackGenerationRequest(oversized), error => error.category === 'invalid_request')
})

test('safe error allowlist distinguishes reflection errors from systemic failures without leaking response bodies', async () => {
  const session = createConfirmedSession()
  const cases = [
    [422, 'invalid_request', 'continue'],
    [502, 'invalid_feedback', 'continue'],
    [502, 'provider_failure', 'pause'],
    [503, 'credentials_unavailable', 'pause'],
    [503, 'tracing_configuration_error', 'pause'],
    [503, 'limiter_unavailable', 'pause'],
    [503, 'provenance_unavailable', 'pause'],
    [500, 'internal_error', 'pause'],
  ]
  for (const [status, code, disposition] of cases) {
    await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
      fetcher: async () => new Response(JSON.stringify({ code, detail: 'CONFIDENTIAL REFLECTION TEXT' }), { status }),
    }), error => {
      assert.equal(error.category, code)
      assert.equal(error.disposition, disposition)
      assert.equal(error.message.includes('CONFIDENTIAL'), false)
      return true
    })
  }
})

test('malformed success, mismatched condition/header and uncertain transport fail closed without retries', async () => {
  const session = createConfirmedSession()
  let calls = 0
  const fetcher = response => async () => {
    calls++
    return response
  }
  const wrongCondition = createArtifact(session, 'G1')
  wrongCondition.provenance.condition = 'G1.1'
  await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    fetcher: fetcher(new Response(JSON.stringify(wrongCondition), {
      status: 200,
      headers: { 'X-PReBi-Backend-Commit': wrongCondition.provenance.backend_commit },
    })),
  }), error => error.category === 'malformed_success' && error.disposition === 'pause')

  const mismatch = createArtifact(session, 'G1')
  await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    fetcher: fetcher(new Response(JSON.stringify(mismatch), {
      status: 200,
      headers: { 'X-PReBi-Backend-Commit': 'c'.repeat(40) },
    })),
  }), error => error.category === 'malformed_success' && error.disposition === 'pause')

  await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    fetcher: fetcher(new Response('not json', { status: 200 })),
  }), error => error.category === 'malformed_success')
  await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    fetcher: async () => { calls++; throw new Error('private transport detail') },
  }), error => error.category === 'transport_uncertain' && error.disposition === 'interrupted')
  assert.equal(calls, 4)
})

test('IAP authentication denial is explicit, pauses generation, and never retries or exposes login HTML', async () => {
  const session = createConfirmedSession()
  for (const [status, category] of [[401, 'session_expired'], [403, 'access_denied']]) {
    let calls = 0
    await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
      fetcher: async () => {
        calls++
        return new Response('<html>PRIVATE IAP LOGIN PAGE</html>', {
          status,
          headers: { 'Content-Type': 'text/html' },
        })
      },
    }), error => error.category === category
      && error.disposition === 'pause'
      && !error.message.includes('PRIVATE'))
    assert.equal(calls, 1)
  }
})

test('an unexpected successful HTML login response is never accepted as feedback', async () => {
  const session = createConfirmedSession()
  let calls = 0
  await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    fetcher: async () => {
      calls++
      return new Response('<html>LOGIN</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })
    },
  }), error => error.category === 'malformed_success' && error.disposition === 'pause')
  assert.equal(calls, 1)
})

test('240-second timeout includes response body transfer and becomes interrupted without automatic retry', async () => {
  const session = createConfirmedSession()
  let calls = 0
  await assert.rejects(api.generateFeedback('G1', session.analytics.reviewed, referenceFor(session), {
    timeoutMs: 1,
    fetcher: async (_url, init) => {
      calls++
      return {
        ok: true,
        headers: new Headers({ 'X-PReBi-Backend-Commit': 'b'.repeat(40) }),
        text: () => new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
        }),
      }
    },
  }), error => error.category === 'timeout' && error.disposition === 'interrupted')
  assert.equal(calls, 1)
  assert.equal(api.DEFAULT_FEEDBACK_TIMEOUT_MS, 240_000)
  assert.equal(api.MAX_FEEDBACK_TEXT_CODE_POINTS, 15_000)
  assert.equal(api.MAX_FEEDBACK_BODY_BYTES, 2_411_745)
})
