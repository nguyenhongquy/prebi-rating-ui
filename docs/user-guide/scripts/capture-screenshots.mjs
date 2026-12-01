import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const bookDirectory = resolve(scriptDirectory, '..')
const repositoryDirectory = resolve(bookDirectory, '../..')
const screenshotsDirectory = resolve(bookDirectory, 'images')
const appUrl = 'http://127.0.0.1:4179/?workflow=lecturer'
const server = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  '--host', '127.0.0.1',
  '--port', '4179',
  '--strictPort',
], { cwd: repositoryDirectory, stdio: 'inherit' })

let browser

try {
  await mkdir(screenshotsDirectory, { recursive: true })

  let serverReady = false
  let lastError
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Vite exited with status ${server.exitCode}.`)
    try {
      const response = await fetch(appUrl)
      if (response.ok) {
        serverReady = true
        break
      }
    } catch (error) {
      lastError = error
    }
    await new Promise(resolveDelay => setTimeout(resolveDelay, 500))
  }
  if (!serverReady) throw new Error('Vite did not become ready at 127.0.0.1:4179.', { cause: lastError })

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } })
  const page = await context.newPage()
  await page.addInitScript(() => {
    let sequence = 1
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`,
    })
  })
  await page.goto(appUrl, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Demo-Fall öffnen' }).waitFor()
  await page.screenshot({ path: resolve(screenshotsDirectory, '01-start.png'), fullPage: true })
  await page.getByRole('button', { name: 'Demo-Fall öffnen' }).click()
  await page.getByRole('heading', { name: 'Bewerten' }).waitFor()
  await page.locator('.lecturer-toolbar [role="status"]').filter({ hasText: 'Lokal gespeichert' }).waitFor()

  for (const [dimension, score] of [['SW', '2'], ['UA', '2.5'], ['HA', '1.5']]) {
    await page.getByLabel(`Bewertung ${dimension}`).selectOption(score)
  }
  await page.getByRole('button', { name: 'Bewertungen bestätigen und sperren' }).click()
  await page.locator('.lecturer-toolbar [role="status"]').filter({ hasText: 'Lokal gespeichert' }).waitFor()
  await page.screenshot({ path: resolve(screenshotsDirectory, '02-bewerten.png'), fullPage: true })
  await page.getByRole('button', { name: '3. Vergleichen' }).click()
  await page.getByRole('button', { name: 'Fehlende Kandidaten simulieren' }).click()
  await page.locator('.lecturer-candidate [role="status"]').nth(0).filter({ hasText: 'Erfolgreich' }).waitFor()
  await page.locator('.lecturer-candidate [role="status"]').nth(1).filter({ hasText: 'Erfolgreich' }).waitFor()
  await page.getByText('G1 bevorzugt', { exact: true }).click()
  await page.screenshot({ path: resolve(screenshotsDirectory, '03-vergleichen.png'), fullPage: true })

  await page.getByRole('button', { name: 'Weiter zum Entwurf' }).click()
  await page.getByRole('button', { name: 'Entwurf aus G1' }).click()
  await page.screenshot({ path: resolve(screenshotsDirectory, '04-entwurf.png'), fullPage: true })

  await page.getByRole('button', { name: 'Weiter zur Prüfung' }).click()
  await page.getByLabel('Ich habe den aktuellen Text und alle Belege sowie unbelegte Aussagen geprüft.').check()
  await page.getByRole('button', { name: 'Geprüften Stand freigeben' }).click()
  await page.getByText('Aktueller Stand freigegeben – nicht zugestellt.').waitFor()
  await page.screenshot({ path: resolve(screenshotsDirectory, '05-freigeben.png'), fullPage: true })

  console.log(`Captured workflow screenshots in ${screenshotsDirectory}`)
} finally {
  await browser?.close()
  server.kill('SIGTERM')
}
