import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import {
  assertScreenshotSetComplete,
  createCaptureSession,
} from './capture-helpers.mjs'

let browser

before(async () => {
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
})

async function startFixtureServer(handler) {
  const server = createServer(handler)
  let websocketUpgrades = 0
  server.on('upgrade', () => { websocketUpgrades += 1 })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  return {
    server,
    url: `http://127.0.0.1:${port}/`,
    websocketUpgrades: () => websocketUpgrades,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve())
    }),
  }
}

test('allows only local static resources in a fresh service-worker-free context', async t => {
  const fixture = await startFixtureServer((request, response) => {
    if (request.url === '/') {
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end(`<!doctype html><script src="/src/fixture.js"></script><h1>Local fixture</h1>
        <script>
          const socket = new WebSocket('ws://' + location.host + '/?token=fixture')
          socket.addEventListener('close', () => { window.hmrSocketClosed = true }, { once: true })
        </script>`)
    } else if (request.url === '/src/fixture.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' })
      response.end('window.fixtureLoaded = true')
    } else {
      response.writeHead(404)
      response.end()
    }
  })
  t.after(() => fixture.close())

  const capture = await createCaptureSession(browser, {
    baseUrl: fixture.url,
    viewport: { width: 800, height: 600 },
  })
  t.after(() => capture.close())

  await capture.page.goto(fixture.url)
  await capture.page.waitForFunction(() => window.fixtureLoaded === true)
  await capture.page.waitForFunction(() => window.hmrSocketClosed === true)
  capture.assertClean()
  assert.deepEqual(capture.blockedRequests, [])
  assert.equal(capture.expectedBlockedRequests.length, 1)
  assert.equal(fixture.websocketUpgrades(), 0)
  assert.deepEqual(capture.pageErrors, [])
  assert.equal(capture.context.serviceWorkers().length, 0)
})

test('blocks external HTTP, same-origin API, and WebSocket attempts and fails the capture', async t => {
  const fixture = await startFixtureServer((request, response) => {
    if (request.url === '/') {
      response.writeHead(200, { 'content-type': 'text/html' })
      response.end(`<!doctype html><script>
        const external = fetch('https://outside.invalid/resource').catch(() => undefined)
        const api = fetch('/api/unexpected').catch(() => undefined)
        const websocket = new Promise(resolve => {
          const socket = new WebSocket('ws://' + location.host + '/socket')
          socket.addEventListener('error', resolve, { once: true })
          socket.addEventListener('close', resolve, { once: true })
        })
        Promise.all([external, api, websocket]).then(() => { window.fixtureFinished = true })
      </script>`)
    } else {
      response.writeHead(404)
      response.end()
    }
  })
  t.after(() => fixture.close())

  const capture = await createCaptureSession(browser, {
    baseUrl: fixture.url,
    viewport: { width: 800, height: 600 },
  })
  t.after(() => capture.close())

  await capture.page.goto(fixture.url)
  await capture.page.waitForFunction(() => window.fixtureFinished === true)
  assert.equal(fixture.websocketUpgrades(), 0)
  assert.deepEqual(
    capture.blockedRequests.map(request => request.type).sort(),
    ['http', 'http', 'websocket'],
  )
  assert.ok(capture.blockedRequests.some(request => request.url.includes('outside.invalid')))
  assert.ok(capture.blockedRequests.some(request => request.url.includes('/api/unexpected')))
  assert.throws(() => capture.assertClean(), /Capture isolation failed/)
})

test('fails on page errors and incomplete staged screenshot sets', async t => {
  const fixture = await startFixtureServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' })
    response.end('<!doctype html><script>setTimeout(() => { throw new Error("fixture page error") }, 0)</script>')
  })
  t.after(() => fixture.close())

  const capture = await createCaptureSession(browser, {
    baseUrl: fixture.url,
    viewport: { width: 800, height: 600 },
  })
  t.after(() => capture.close())

  await capture.page.goto(fixture.url)
  await capture.page.waitForTimeout(50)
  assert.throws(() => capture.assertClean(), /fixture page error/)

  const staging = await mkdtemp(join(tmpdir(), 'prebi-capture-test-'))
  t.after(() => rm(staging, { recursive: true, force: true }))
  await mkdir(staging, { recursive: true })
  await writeFile(join(staging, '01-start.png'), Buffer.from('synthetic image'))
  await assert.rejects(
    assertScreenshotSetComplete(staging, ['01-start.png', '02-bewerten.png']),
    /Incomplete capture/,
  )
})
