import assert from 'node:assert/strict'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'

export async function startWp7BrowserHarness(browser) {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0 },
  })
  await server.listen()
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`

  async function openWorkspace(exportValue, { existingContext, restore = true } = {}) {
    const context = existingContext ?? await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true })
    const errors = []
    const blockedRequests = []
    let nextDialogDecision = true
    context.on('page', currentPage => {
      currentPage.on('pageerror', error => errors.push(error.message))
      currentPage.on('dialog', dialog => {
        const accept = nextDialogDecision
        nextDialogDecision = true
        return accept ? dialog.accept() : dialog.dismiss()
      })
    })
    if (!existingContext) {
      await context.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.origin !== origin || url.pathname.startsWith('/api/')) {
          blockedRequests.push(url.href)
          return route.abort()
        }
        return route.continue()
      })
      await context.addInitScript(() => {
        const originalPut = IDBObjectStore.prototype.put
        const committed = new WeakSet()
        window.__wp7CommittedSessionWrites = 0
        window.__wp7AttemptedSessionWrites = 0
        window.__wp7Fault = null
        IDBObjectStore.prototype.put = function (entry, ...args) {
          const value = entry?.value
          const isSession = typeof entry?.key === 'string' && entry.key.startsWith('g1.1::session::')
          if (isSession) window.__wp7AttemptedSessionWrites++
          if (isSession && !committed.has(this.transaction)) {
            committed.add(this.transaction)
            this.transaction.addEventListener('complete', () => { window.__wp7CommittedSessionWrites++ }, { once: true })
          }
          const fault = window.__wp7Fault
          const revisions = value?.feedback?.review?.selected_review?.revisions
          if (isSession && revisions?.at(-1)?.trigger === 'component_reset') {
            window.__wp7LastResetCandidate = structuredClone(value)
          }
          const shouldFail = fault === 'assigned' && value?.feedback?.review?.protocol_id === 'm8_paired_feedback_review'
            && !value.feedback.review.paired_evaluation
            || fault === 'paired-submitted' && value?.feedback?.review?.paired_evaluation?.status === 'submitted'
            || fault === 'selected' && Boolean(value?.feedback?.review?.selection)
            || fault === 'baseline' && value?.evaluations?.some(item => item.questionnaire_id === 'feedback_baseline'
              && item.status !== 'draft')
            || fault === 'final' && value?.evaluations?.some(item => item.questionnaire_id === 'feedback_final'
              && item.status !== 'draft')
            || fault === 'checkpoint' && revisions?.at(-1)?.trigger === 'field_blur'
            || fault === 'approved' && value?.stage === 'approved'
            || fault === 'rejected' && value?.stage === 'feedback_rejected'
            || fault === 'restore' && value?.reflection_label === 'R101'
          if (isSession && shouldFail) {
            window.__wp7Fault = null
            window.__wp7FailedCandidate = structuredClone(value)
            window.__wp7InjectedFaults = (window.__wp7InjectedFaults ?? 0) + 1
            throw new DOMException('Synthetic WP7 IndexedDB failure', 'QuotaExceededError')
          }
          return originalPut.call(this, entry, ...args)
        }
      })
    }

    const page = await context.newPage()
    page.setDefaultTimeout(7000)
    await page.goto(`${origin}/?workflow=g1.1`)
    await page.getByRole('heading', { name: 'Reflexionsanalyse' }).waitFor()
    const setup = page.getByRole('heading', { name: 'Arbeitsbereich einrichten' })
    if (await setup.isVisible()) {
      await page.getByLabel('Arbeitsbereichscode').fill(exportValue.lecturer_id)
      await page.getByRole('button', { name: 'Arbeitsbereich initialisieren' }).click()
    }
    if (restore) {
      await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
      await page.locator('input[type=file]').nth(1).setInputFiles({
        name: 'synthetic-wp7-workspace.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(exportValue)),
      })
      const notice = page.getByText(/Arbeitsbereich wiederhergestellt|identisch/, { exact: false })
      await notice.waitFor()
      if (await page.getByRole('dialog').count()) await page.getByRole('button', { name: 'Fortfahren' }).click()
      await page.getByText('Arbeitsbereich verwalten', { exact: true }).click()
    }
    return {
      context,
      page,
      dismissNextDialog() { nextDialogDecision = false },
      async close() {
        await context.close()
        assert.deepEqual(errors, [], 'Browser page errors')
        assert.deepEqual(blockedRequests, [], 'Unexpected network/API requests')
      },
    }
  }

  return {
    origin,
    openWorkspace,
    async close() { await server.close() },
  }
}

export async function readWorkspaceState(page) {
  return page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('prebi-local-sessions', 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const entries = await new Promise((resolve, reject) => {
      const transaction = database.transaction('sessions', 'readonly')
      const request = transaction.objectStore('sessions').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
    return Object.fromEntries(entries.map(entry => [entry.key, entry.value]))
  })
}

export async function readDurableSession(page, sessionId) {
  const state = await readWorkspaceState(page)
  return state[`g1.1::session::${sessionId}`]
}

export async function clickReviews(page, label, { acceptConsent = true } = {}) {
  await page.getByRole('button', { name: 'Reflexion ' + label + ' öffnen' }).click()
  await page.locator('.g11-selected-reflection').getByRole('heading', { name: label }).waitFor()
  const task = page.getByRole('button', { name: 'Rückmeldungen', exact: true })
  if (await task.getAttribute('aria-pressed') !== 'true') await task.click()
  let consent
  const workbench = page.locator('.feedback-review-workbench')
  if (await workbench.count()) consent = page.locator('.g11-consent input[type=checkbox]')
  else {
    await page.locator('.g11-generation').waitFor()
    consent = page.locator('.g11-generation input[type=checkbox]')
  }
  await consent.first().waitFor()
  consent = consent.first()
  if (acceptConsent && !await consent.isChecked()) await consent.check()
}

export async function enterReviewWorkbench(page) {
  const action = page.getByRole('button', { name: 'Vergleich und Prüfung öffnen' })
  if (await action.count()) await action.click()
  await page.locator('.feedback-review-workbench').waitFor()
}
