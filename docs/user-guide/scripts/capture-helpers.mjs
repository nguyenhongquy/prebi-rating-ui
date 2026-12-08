import { mkdir, mkdtemp, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const staticPathPrefixes = [
  '/@fs/',
  '/@id/',
  '/@vite/',
  '/@react-refresh',
  '/assets/',
  '/node_modules/',
  '/public/fonts/',
  '/src/',
]
const staticPaths = new Set([
  '/',
  '/PReBi_Logo.png',
  '/favicon.ico',
  '/index.html',
  '/ph-ludwigsburg-logo.png',
])

function isAllowedStaticRequest(request, origin) {
  const url = new URL(request.url())
  return url.origin === origin
    && ['GET', 'HEAD'].includes(request.method())
    && (staticPaths.has(url.pathname)
      || staticPathPrefixes.some(prefix => url.pathname.startsWith(prefix)))
}

function isExpectedLocalHmrSocket(socketUrl, baseUrl) {
  const expectedOrigin = new URL(baseUrl)
  expectedOrigin.protocol = expectedOrigin.protocol === 'https:' ? 'wss:' : 'ws:'
  const actual = new URL(socketUrl)
  return actual.origin === expectedOrigin.origin
    && actual.pathname === '/'
    && actual.searchParams.has('token')
}

export async function createCaptureSession(browser, { baseUrl, viewport }) {
  const origin = new URL(baseUrl).origin
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport,
  })
  const blockedRequests = []
  const expectedBlockedRequests = []
  const pageErrors = []

  await context.route('**/*', async route => {
    const request = route.request()
    if (isAllowedStaticRequest(request, origin)) {
      await route.continue()
      return
    }
    blockedRequests.push({
      type: 'http',
      method: request.method(),
      url: request.url(),
    })
    await route.abort()
  })
  context.routeWebSocket('**/*', socket => {
    const request = { type: 'websocket', url: socket.url() }
    if (isExpectedLocalHmrSocket(request.url, baseUrl)) expectedBlockedRequests.push(request)
    else blockedRequests.push(request)
    socket.close()
  })

  const page = await context.newPage()
  page.on('pageerror', error => pageErrors.push(error.message))

  return {
    context,
    page,
    get blockedRequests() {
      return [...blockedRequests]
    },
    get expectedBlockedRequests() {
      return [...expectedBlockedRequests]
    },
    get pageErrors() {
      return [...pageErrors]
    },
    assertClean() {
      const failures = [
        ...blockedRequests.map(request => `${request.type} ${request.url}`),
        ...pageErrors.map(message => `page error: ${message}`),
      ]
      if (failures.length > 0) {
        throw new Error(`Capture isolation failed:\n${failures.join('\n')}`)
      }
    },
    close() {
      return context.close()
    },
  }
}

export async function assertScreenshotSetComplete(directory, expectedNames) {
  const entries = await readdir(directory, { withFileTypes: true })
  const actualNames = entries.filter(entry => entry.isFile() && entry.name.endsWith('.png'))
    .map(entry => entry.name)
    .sort()
  const expected = [...expectedNames].sort()
  if (actualNames.length !== expected.length
      || actualNames.some((name, index) => name !== expected[index])) {
    throw new Error(`Incomplete capture: expected ${expected.join(', ')}; found ${actualNames.join(', ')}.`)
  }
  for (const name of expected) {
    if ((await stat(join(directory, name))).size === 0) {
      throw new Error(`Incomplete capture: ${name} is empty.`)
    }
  }
}

export async function createCaptureStagingDirectory(bookDirectory) {
  const stagingRoot = join(bookDirectory, '.capture-staging')
  await mkdir(stagingRoot, { recursive: true })
  return mkdtemp(join(stagingRoot, 'run-'))
}
