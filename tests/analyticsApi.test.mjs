import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { AnalyticsApiError, MAX_ANALYTICS_BODY_BYTES, generateAnalytics, validateAnalyticsPayload } = require(process.env.PREBI_ANALYTICS_API_MODULE)

function artifact(documentId, text) {
  const length = Array.from(text).length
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
      char_offset_end: length,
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

function jsonResponse(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

const commitHeader = { 'X-PReBi-Backend-Commit': 'a'.repeat(40) }

test('analytics POST preserves exact unicode text and accepts only verified original provenance', async () => {
  const id = 'reflection-😀'
  const text = '  Hallo\r\n😀e\u0301 \n'
  let dispatches = 0
  const result = await generateAnalytics(id, text, {
    fetcher: async (url, init) => {
      dispatches++
      assert.equal(url, '/api/g1.1/analytics')
      assert.equal(init.method, 'POST')
      assert.deepEqual(JSON.parse(init.body), { document_id: id, reflection_text: text })
      assert.equal(Object.keys(JSON.parse(init.body)).sort().join(','), 'document_id,reflection_text')
      assert.equal(init.headers['Content-Type'], 'application/json')
      return jsonResponse(artifact(id, text), 200, commitHeader)
    },
  })
  assert.equal(dispatches, 1)
  assert.equal(result.artifact.original_text, text)
  assert.equal(result.generationBackendCommit, 'a'.repeat(40))
})

test('ID/text code-point bounds reject blank or oversized input without dispatch', async () => {
  let dispatches = 0
  const fetcher = async () => { dispatches++; return jsonResponse({}) }
  for (const [id, text] of [
    ['  ', 'text'],
    ['x'.repeat(129), 'text'],
    ['id', ' \n '],
    ['id', '😀'.repeat(15_001)],
  ]) {
    await assert.rejects(generateAnalytics(id, text, { fetcher }), error => error.category === 'invalid_request')
  }
  assert.equal(dispatches, 0)
  assert.equal(Array.from(validateAnalyticsPayload('😀'.repeat(128), 'x'.repeat(15_000)).document_id).length, 128)
})

test('serialized UTF-8 body-size guard blocks dispatch at 100 KiB', async () => {
  const NativeTextEncoder = globalThis.TextEncoder
  let dispatches = 0
  globalThis.TextEncoder = class {
    encode(value) {
      assert.equal(typeof value, 'string')
      return { byteLength: MAX_ANALYTICS_BODY_BYTES + 1 }
    }
  }
  try {
    await assert.rejects(
      generateAnalytics('r-1', 'synthetic text', { fetcher: async () => { dispatches++; return jsonResponse({}) } }),
      error => error.category === 'invalid_request',
    )
  } finally {
    globalThis.TextEncoder = NativeTextEncoder
  }
  assert.equal(dispatches, 0)
})

test('successful analytics rejects altered text, wrong identity/state, invalid coverage, and non-automatic provenance', async () => {
  const id = 'r-1'
  const text = '😀 exact text'
  const mutations = [
    value => { value.document_id = 'other' },
    value => { value.original_text = 'changed' },
    value => { value.document_text = 'changed' },
    value => { value.state = 'working' },
    value => { value.segments[0].char_offset_end-- },
    value => { value.segments[0].process_labels[0].source = 'lecturer' },
    value => { delete value.segments[0].process_labels[0].source },
    value => { value.segments[0].edit_history = [{ operation: 'split' }] },
  ]
  for (const mutate of mutations) {
    const invalid = artifact(id, text)
    mutate(invalid)
    await assert.rejects(
      generateAnalytics(id, text, { fetcher: async () => jsonResponse(invalid, 200, commitHeader) }),
      error => error.category === 'malformed_success' && error.disposition === 'pause',
    )
  }
})

test('all allowlisted backend status/category pairs map safely and unknown pairs pause', async () => {
  const cases = [
    [422, 'invalid_request', 'continue'],
    [502, 'invalid_analytics', 'continue'],
    [502, 'provider_failure', 'pause'],
    [503, 'credentials_unavailable', 'pause'],
    [503, 'limiter_unavailable', 'pause'],
    [503, 'tracing_configuration_error', 'pause'],
    [503, 'provenance_unavailable', 'pause'],
    [500, 'internal_error', 'pause'],
  ]
  for (const [status, code, disposition] of cases) {
    await assert.rejects(
      generateAnalytics('r-1', 'text', { fetcher: async () => jsonResponse({ code, detail: 'PRIVATE PROVIDER BODY' }, status) }),
      error => error instanceof AnalyticsApiError
        && error.category === code
        && error.disposition === disposition
        && !error.message.includes('PRIVATE'),
    )
  }
  await assert.rejects(
    generateAnalytics('r-1', 'text', { fetcher: async () => jsonResponse({ code: 'invalid_analytics' }, 503) }),
    error => error.category === 'unknown_backend_error' && error.disposition === 'pause',
  )
})

test('missing or malformed backend attestation and malformed responses pause safely', async () => {
  for (const headers of [{}, { 'X-PReBi-Backend-Commit': 'not-a-commit' }]) {
    await assert.rejects(
      generateAnalytics('r-1', 'text', { fetcher: async () => jsonResponse(artifact('r-1', 'text'), 200, headers) }),
      error => error.category === 'provenance_unavailable',
    )
  }
  await assert.rejects(
    generateAnalytics('r-1', 'text', { fetcher: async () => jsonResponse({ code: 'secret' }, 200, commitHeader) }),
    error => error.category === 'malformed_success',
  )
  await assert.rejects(
    generateAnalytics('r-1', 'text', { fetcher: async () => new Response('{', { status: 200, headers: { 'Content-Type': 'application/json', ...commitHeader } }) }),
    error => error.category === 'malformed_success',
  )
})

test('IAP authentication denial is explicit, pauses generation, and never retries or exposes login HTML', async () => {
  for (const [status, category] of [[401, 'session_expired'], [403, 'access_denied']]) {
    let calls = 0
    await assert.rejects(
      generateAnalytics('r-1', 'synthetic text', {
        fetcher: async () => {
          calls++
          return new Response('<html>PRIVATE IAP LOGIN PAGE</html>', {
            status,
            headers: { 'Content-Type': 'text/html' },
          })
        },
      }),
      error => error instanceof AnalyticsApiError
        && error.category === category
        && error.disposition === 'pause'
        && !error.message.includes('PRIVATE'),
    )
    assert.equal(calls, 1)
  }
})

test('an unexpected successful HTML login response is never accepted as analytics', async () => {
  let calls = 0
  await assert.rejects(
    generateAnalytics('r-1', 'synthetic text', {
      fetcher: async () => {
        calls++
        return new Response('<html>LOGIN</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })
      },
    }),
    error => error.category === 'malformed_success' && error.disposition === 'pause',
  )
  assert.equal(calls, 1)
})

test('frontend timeout covers response-body consumption and records uncertain outcome', async () => {
  const fetcher = async (_url, init) => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'Content-Type': 'application/json', ...commitHeader }),
    text: () => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('body interrupted')), { once: true })
    }),
  })
  await assert.rejects(
    generateAnalytics('r-1', 'text', { fetcher, timeoutMs: 5 }),
    error => error.category === 'timeout' && error.disposition === 'interrupted',
  )
})

test('response-body transport interruption is uncertain while malformed JSON is systemic', async () => {
  const interruptedBody = async () => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'Content-Type': 'application/json', ...commitHeader }),
    text: async () => { throw new TypeError('Synthetic response stream interruption') },
  })
  await assert.rejects(
    generateAnalytics('r-1', 'text', { fetcher: interruptedBody }),
    error => error.category === 'response_body_transport_uncertain' && error.disposition === 'interrupted',
  )

  await assert.rejects(
    generateAnalytics('r-1', 'text', {
      fetcher: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'Content-Type': 'application/json', ...commitHeader }),
        text: async () => '{',
      }),
    }),
    error => error.category === 'malformed_success' && error.disposition === 'pause',
  )
})

test('transport errors are uncertain and are never retried automatically', async () => {
  let dispatches = 0
  await assert.rejects(
    generateAnalytics('r-1', 'text', { fetcher: async () => { dispatches++; throw new Error('PRIVATE') } }),
    error => error.category === 'transport_uncertain' && error.disposition === 'interrupted' && !error.message.includes('PRIVATE'),
  )
  assert.equal(dispatches, 1)
})
