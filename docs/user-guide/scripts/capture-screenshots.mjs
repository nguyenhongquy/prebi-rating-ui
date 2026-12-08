import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import {
  assertScreenshotSetComplete,
  createCaptureSession,
  createCaptureStagingDirectory,
} from './capture-helpers.mjs'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const bookDirectory = resolve(scriptDirectory, '..')
const repositoryDirectory = resolve(bookDirectory, '../..')
const appUrl = 'http://127.0.0.1:4179/?workflow=lecturer'
const screenshotNames = [
  '01-start.png',
  '02-bewerten.png',
  '03-vergleichen.png',
  '04-entwurf.png',
  '05-freigeben.png',
]
const failAfterFirstImage = process.argv.includes('--test-fail-after-first-image')
if (process.argv.length > 2 + Number(failAfterFirstImage)) {
  throw new Error('Unsupported capture argument.')
}

const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  '--host', '127.0.0.1',
  '--port', '4179',
  '--strictPort',
], { cwd: repositoryDirectory, stdio: 'inherit' })

let serverStartError
server.on('error', error => { serverStartError = error })
let browser
let capture

async function waitForServer() {
  let lastError
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (serverStartError) throw new Error('Could not start the local Vite server.', { cause: serverStartError })
    if (server.exitCode !== null) throw new Error(`Vite exited with status ${server.exitCode}.`)
    try {
      const response = await fetch(appUrl, { signal: AbortSignal.timeout(1000) })
      if (response.ok) return
      lastError = new Error(`Vite returned HTTP ${response.status}.`)
    } catch (error) {
      lastError = error
    }
    await new Promise(resolveDelay => setTimeout(resolveDelay, 500))
  }
  throw new Error('Vite did not become ready at 127.0.0.1:4179.', { cause: lastError })
}

async function stopServer() {
  if (!server.pid || server.exitCode !== null || server.signalCode !== null) return
  await new Promise(resolveExit => {
    let killTimer
    const finish = () => {
      clearTimeout(killTimer)
      resolveExit()
    }
    server.once('close', finish)
    killTimer = setTimeout(() => {
      if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL')
    }, 5000)
    killTimer.unref()
    server.kill('SIGTERM')
  })
}

try {
  await waitForServer()
  browser = await chromium.launch({ headless: true })
  capture = await createCaptureSession(browser, {
    baseUrl: appUrl,
    viewport: { width: 850, height: 1000 },
  })

  const stagingDirectory = await createCaptureStagingDirectory(bookDirectory)
  await mkdir(stagingDirectory, { recursive: true })
  const page = capture.page
  let screenshotIndex = 0
  const takeScreenshot = async name => {
    await page.screenshot({ path: resolve(stagingDirectory, name), fullPage: true })
    screenshotIndex += 1
    if (failAfterFirstImage && screenshotIndex === 1) {
      throw new Error('Deliberate test failure after the first staged screenshot.')
    }
  }

  await page.addInitScript(() => {
    let sequence = 1
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`,
    })
  })
  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Demo-Fall öffnen' }).waitFor()
  await takeScreenshot(screenshotNames[0])
  await page.getByRole('button', { name: 'Demo-Fall öffnen' }).click()
  await page.getByRole('heading', { name: 'Bewerten' }).waitFor()
  await page.locator('.lecturer-toolbar [role="status"]').filter({ hasText: 'Lokal gespeichert' }).waitFor()

  for (const [dimension, score] of [['SW', '2'], ['UA', '2.5'], ['HA', '1.5']]) {
    await page.getByLabel(`Bewertung ${dimension}`).selectOption(score)
  }
  await page.getByRole('button', { name: 'Bewertungen bestätigen und sperren' }).click()
  await page.locator('.lecturer-toolbar [role="status"]').filter({ hasText: 'Lokal gespeichert' }).waitFor()
  await takeScreenshot(screenshotNames[1])
  await page.getByRole('button', { name: '3. Vergleichen' }).click()
  await page.getByRole('button', { name: 'Fehlende Kandidaten simulieren' }).click()
  await page.locator('.lecturer-candidate [role="status"]').nth(0).filter({ hasText: 'Erfolgreich' }).waitFor()
  await page.locator('.lecturer-candidate [role="status"]').nth(1).filter({ hasText: 'Erfolgreich' }).waitFor()
  await page.getByText('G1 bevorzugt', { exact: true }).click()
  await takeScreenshot(screenshotNames[2])

  await page.getByRole('button', { name: 'Weiter zum Entwurf' }).click()
  await page.getByRole('button', { name: 'Entwurf aus G1' }).click()
  await takeScreenshot(screenshotNames[3])

  await page.getByRole('button', { name: 'Weiter zur Prüfung' }).click()
  await page.getByLabel('Ich habe den aktuellen Text und alle Belege sowie unbelegte Aussagen geprüft.').check()
  await page.getByRole('button', { name: 'Geprüften Stand freigeben' }).click()
  await page.getByText('Aktueller Stand freigegeben – nicht zugestellt.').waitFor()
  await takeScreenshot(screenshotNames[4])

  await page.waitForLoadState('networkidle')
  await capture.assertClean()
  await assertScreenshotSetComplete(stagingDirectory, screenshotNames)
  console.log(`Captured the complete synthetic workflow to ${stagingDirectory}`)
  console.log(`Blocked local Vite HMR WebSocket attempts: ${capture.expectedBlockedRequests.length}`)
} finally {
  try {
    await capture?.close()
  } finally {
    try {
      await browser?.close()
    } finally {
      await stopServer()
    }
  }
}
