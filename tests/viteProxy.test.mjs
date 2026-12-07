import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createServer } from 'vite'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const backendCommit = 'd'.repeat(40)

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve(server.address().port)
    })
  })
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
  })
}

test('Vite proxies G1.1 and G1 paths unchanged and preserves the generic API fallback', async () => {
  const received = []
  const backend = createHttpServer((request, response) => {
    const chunks = []
    request.on('data', chunk => chunks.push(chunk))
    request.on('end', () => {
      received.push({ url: request.url, body: Buffer.concat(chunks).toString() })
      response.setHeader('Content-Type', 'application/json')
      response.setHeader('X-PReBi-Backend-Commit', backendCommit)
      response.end(JSON.stringify({ path: request.url }))
    })
  })
  const backendPort = await listen(backend)
  const originalBackendTarget = process.env.PREBI_G1_BACKEND_URL
  process.env.PREBI_G1_BACKEND_URL = `http://127.0.0.1:${backendPort}`
  let vite
  try {
    vite = await createServer({
      configFile: `${projectRoot}/vite.config.ts`,
      logLevel: 'silent',
      server: { host: '127.0.0.1', port: 0, strictPort: false },
    })
    await vite.listen()
    const address = vite.httpServer.address()
    assert.ok(address && typeof address !== 'string')
    const origin = `http://127.0.0.1:${address.port}`

    const analyticsBody = JSON.stringify({ document_id: 'synthetic-r1', reflection_text: 'Synthetic reflection.' })
    const analyticsResponse = await fetch(`${origin}/api/g1.1/analytics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: analyticsBody,
    })
    assert.equal((await analyticsResponse.json()).path, '/api/g1.1/analytics')
    assert.equal(analyticsResponse.headers.get('X-PReBi-Backend-Commit'), backendCommit)
    assert.deepEqual(received[0], { url: '/api/g1.1/analytics', body: analyticsBody })

    const g1Response = await fetch(`${origin}/api/g1/generate`)
    assert.equal((await g1Response.json()).path, '/api/g1/generate')
    assert.equal(received[1].url, '/api/g1/generate')

    const feedbackBody = JSON.stringify({ condition: 'G1', synthetic: true })
    const feedbackResponse = await fetch(`${origin}/api/v2/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: feedbackBody,
    })
    assert.equal((await feedbackResponse.json()).path, '/api/v2/feedback')
    assert.equal(feedbackResponse.headers.get('X-PReBi-Backend-Commit'), backendCommit)
    assert.deepEqual(received[2], { url: '/api/v2/feedback', body: feedbackBody })

    const genericProxy = vite.config.server.proxy['/api']
    assert.equal(genericProxy.target, 'http://127.0.0.1:8000')
    assert.equal(genericProxy.rewrite('/api/v1/synthetic'), '/v1/synthetic')
  } finally {
    if (vite) await vite.close()
    await close(backend)
    if (originalBackendTarget === undefined) delete process.env.PREBI_G1_BACKEND_URL
    else process.env.PREBI_G1_BACKEND_URL = originalBackendTarget
  }
})
