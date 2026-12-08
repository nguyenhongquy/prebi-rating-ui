import { mkdir, mkdtemp, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const staticResourceRules = [
  { path: /^\/$|^\/index\.html$/, types: ['document'] },
  { path: /^\/(?:PReBi_Logo\.png|ph-ludwigsburg-logo\.png|favicon\.ico)$/, types: ['image'] },
  { path: /^\/(?:@vite\/client|@react-refresh)$/, types: ['script'] },
  { path: /^\/src\/[A-Za-z0-9._/-]+\.(?:tsx?|css)$/, types: ['script', 'stylesheet'] },
  { path: /^\/node_modules\/\.vite\/deps\/[A-Za-z0-9._/-]+\.js$/, types: ['script'] },
  { path: /^\/node_modules\/vite\/dist\/client\/env\.mjs$/, types: ['script'] },
  { path: /^\/public\/fonts\/Figtree\/Figtree-(?:Regular|Medium|SemiBold|Bold)\.ttf$/, types: ['font'] },
]

function isAllowedStaticRequest(request, origin) {
  let url
  try {
    url = new URL(request.url())
  } catch {
    return false
  }
  const resourceRule = staticResourceRules.find(rule => rule.path.test(url.pathname))
  return url.origin === origin
    && !url.username
    && !url.password
    && ['GET', 'HEAD'].includes(request.method())
    && resourceRule?.types.includes(request.resourceType()) === true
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
      const response = await route.fetch({ maxRedirects: 0 })
      if (response.status() >= 300 && response.status() < 400) {
        blockedRequests.push({
          type: 'http-redirect',
          method: request.method(),
          resourceType: request.resourceType(),
          status: response.status(),
          url: request.url(),
          location: response.headers().location,
        })
        await route.abort()
        return
      }
      await route.fulfill({ response })
      return
    }
    blockedRequests.push({
      type: 'http',
      method: request.method(),
      resourceType: request.resourceType(),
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
