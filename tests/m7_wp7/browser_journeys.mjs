import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

async function sessions(page) {
  return page.evaluate(async () => new Promise((resolve, reject) => {
    const request = indexedDB.open('prebi-local-sessions', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('sessions', 'readonly')
      const result = transaction.objectStore('sessions').getAll()
      result.onerror = () => reject(result.error)
      result.onsuccess = () => {
        database.close()
        resolve(result.result.filter(entry => entry.key.startsWith('g1.1::session::')).map(entry => entry.value))
      }
    }
  }))
}

async function waitForSession(page, predicate, timeout = 120_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const session = (await sessions(page)).find(predicate)
    if (session) return session
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('Timed out waiting for the synthetic persisted session state.')
}

async function withTimeout(promise, message, milliseconds = 90_000) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

async function freshWorkspace(browser, origin, confirmedExport) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  let blockedHttp = 0
  let blockedWebSockets = 0
  const errors = []
  const requests = []
  const responses = []
  let activeRequests = 0
  let maximumActiveRequests = 0
  await context.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== origin) {
      blockedHttp++
      await route.abort()
    } else await route.continue()
  })
  context.routeWebSocket('**/*', socket => {
    blockedWebSockets++
    socket.close()
  })
  await context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (entry, ...args) {
      const condition = entry?.value?.feedback?.conditions?.G1
      if (entry?.key?.startsWith('g1.1::session::')
          && window.__wp7Fault
          && condition?.request?.state === window.__wp7Fault) {
        window.__wp7FailedSnapshot = structuredClone(entry.value)
        window.__wp7Fault = null
        window.__wp7FaultCount = (window.__wp7FaultCount || 0) + 1
        throw new DOMException('Synthetic persistence failure', 'QuotaExceededError')
      }
      return put.call(this, entry, ...args)
    }
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/v2/feedback') {
      requests.push(request.postDataJSON())
      activeRequests++
      maximumActiveRequests = Math.max(maximumActiveRequests, activeRequests)
    }
  })
  const endRequest = request => {
    if (new URL(request.url()).pathname === '/api/v2/feedback') activeRequests--
  }
  page.on('requestfinished', endRequest)
  page.on('requestfailed', endRequest)
  page.on('response', response => {
    if (new URL(response.url()).pathname === '/api/v2/feedback' && response.status() === 200) {
      responses.push(response.json().then(body => ({ body, commit: response.headers()['x-prebi-backend-commit'] })))
    }
  })
  await page.goto(`${origin}/?workflow=g1.1`, { waitUntil: 'networkidle' })
  await page.getByLabel('Arbeitsbereichscode').fill('synthetic-wp7-recovery')
  await page.getByRole('button', { name: 'Arbeitsbereich initialisieren' }).click()
  await page.getByText('Arbeitsbereich verwalten').click()
  await page.locator('input[type=file]').nth(1).setInputFiles({
    name: 'synthetic-confirmed.json', mimeType: 'application/json', buffer: Buffer.from(confirmedExport),
  })
  await page.getByText('Arbeitsbereich wiederhergestellt.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
  await page.locator('.g11-generation input[type=checkbox]').check()
  await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).waitFor()
  return {
    page, context, requests, responses, maxActiveRequests: () => maximumActiveRequests,
    async close() {
      assert.equal(blockedHttp, 0)
      assert.equal(blockedWebSockets, 0)
      assert.deepEqual(errors, [])
      assert.equal(context.serviceWorkers().length, 0)
      await context.close()
    },
  }
}

function clonedSession(original, label, position) {
  const sessionId = randomUUID()
  const reflectionId = randomUUID()
  const clone = JSON.parse(JSON.stringify(original)
    .replaceAll(original.session_id, sessionId)
    .replaceAll(original.reflection_id, reflectionId))
  clone.reflection_label = label
  clone.bundle_position = position
  return clone
}

async function verifyBatch(browser, origin, confirmedExport, completedExport, stateFile) {
  const mixed = JSON.parse(confirmedExport)
  const confirmed = mixed.sessions[0]
  const complete = JSON.parse(completedExport).sessions[0]
  const first = clonedSession(confirmed, 'R101', 0)
  const second = clonedSession(confirmed, 'R102', 1)
  const historical = clonedSession(confirmed, 'R103', 2)
  historical.analytics.locked_at = historical.analytics.confirmed_at
  historical.feedback = { format: 'legacy', original: { content: 'Synthetic historical feedback.' } }
  historical.stage = 'feedback_review'
  const incompatible = clonedSession(complete, 'R104', 3)
  incompatible.feedback.conditions['G1.1'].original.provenance.model_name = 'synthetic-incompatible-model'
  incompatible.stage = 'analytics_confirmed'
  mixed.sessions = [first, second, historical, incompatible]
  const workspace = await freshWorkspace(browser, origin, JSON.stringify(mixed))
  const { page, requests } = workspace
  const before = JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations
  let release
  let reached
  const gate = new Promise(resolve => { release = resolve })
  const responseReached = new Promise(resolve => { reached = resolve })
  let intercepted = false
  try {
    for (const label of ['R103', 'R104']) {
      assert.equal(await page.getByLabel(`${label} für die Rückmeldungen auswählen`).isDisabled(), true)
    }
    await page.getByLabel('R101 für die Rückmeldungen auswählen').check()
    await page.getByLabel('R102 für die Rückmeldungen auswählen').check()
    await page.route('**/api/v2/feedback', async route => {
      if (new URL(route.request().url()).origin !== origin) {
        await route.abort()
        throw new Error('Unexpected non-origin feedback request.')
      }
      if (intercepted) return route.continue()
      intercepted = true
      const response = await route.fetch()
      assert.equal(response.status(), 200)
      reached()
      await gate
      await route.fulfill({ response })
    })
    await page.getByRole('button', { name: 'Ausgewählte Reflexionen nacheinander bearbeiten (2)' }).click()
    await withTimeout(responseReached, 'Timed out waiting for the synthetic first response.')
    await page.getByRole('button', { name: 'Nach der aktiven Anfrage pausieren' }).click()
    release()
    await waitForSession(page, session => session.session_id === first.session_id
      && session.feedback?.conditions.G1.request.state === 'succeeded')
    await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).waitFor()
    assert.equal(requests.length, 1, 'Cooperative pause must stop before the next dispatch.')
    await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).click()
    const deadline = Date.now() + 120_000
    let saved
    do {
      saved = await sessions(page)
      if (saved.filter(item => ['R101', 'R102'].includes(item.reflection_label))
        .every(item => item.stage === 'feedback_review')) break
      await new Promise(resolve => setTimeout(resolve, 100))
    } while (Date.now() < deadline)
    assert.equal(saved.filter(item => ['R101', 'R102'].includes(item.reflection_label))
      .filter(item => item.stage === 'feedback_review').length, 2)
    assert.deepEqual(requests.map(item => [item.confirmed_analytics.document_id, item.condition]), [
      [first.reflection_id, 'G1'], [first.reflection_id, 'G1.1'],
      [second.reflection_id, 'G1'], [second.reflection_id, 'G1.1'],
    ])
    assert.equal(workspace.maxActiveRequests(), 1)
    const responses = await Promise.all(workspace.responses)
    assert.equal(responses.length, 4)
    for (const response of responses) {
      assert.equal(response.commit, '52b9a55704a9f9219ab262f99f92012093c9d80f')
      assert.equal(response.body.provenance.backend_commit, response.commit)
    }
    for (const original of [first, second]) {
      const savedSession = saved.find(item => item.session_id === original.session_id)
      assert.ok(savedSession.analytics.locked_at)
      for (const request of requests.filter(item => item.confirmed_analytics.document_id === original.reflection_id)) {
        assert.deepEqual(request.confirmed_analytics, original.analytics.reviewed)
        assert.deepEqual(request.confirmed_analytics_reference, {
          type: 'analytics', revision: 0, state: 'confirmed', confirmed_at: original.analytics.confirmed_at,
        })
      }
      const g1 = savedSession.feedback.conditions.G1
      const g11 = savedSession.feedback.conditions['G1.1']
      assert.ok(g1.original && g11.original)
      for (const condition of ['G1', 'G1.1']) {
        const response = responses.find(item => item.body.document_id === original.reflection_id
          && item.body.provenance.condition === condition)
        assert.deepEqual(savedSession.feedback.conditions[condition].original, response.body)
      }
      assert.notEqual(g1.original.provenance.run_id, g11.original.provenance.run_id)
      assert.notDeepEqual(g1.attempt_ids, g11.attempt_ids)
      for (const key of ['model_name', 'generation_parameters', 'rubric_id', 'rubric_version',
        'rubric_artifact_sha256', 'pipeline_version', 'backend_commit']) {
        assert.deepEqual(g1.original.provenance[key], g11.original.provenance[key])
      }
      for (const condition of ['G1', 'G1.1']) {
        const history = savedSession.events.filter(event => event.details?.condition === condition)
        assert.deepEqual(history.map(event => event.type), ['feedback_requested', 'feedback_succeeded'])
        assert.equal(history[0].details.attempt_id, savedSession.feedback.conditions[condition].attempt_ids[0])
      }
      assert.equal('draft' in savedSession.feedback, false)
      assert.equal('revisions' in savedSession.feedback, false)
    }
    assert.deepEqual(saved.find(item => item.session_id === historical.session_id).feedback, historical.feedback)
    assert.deepEqual(saved.find(item => item.session_id === incompatible.session_id).feedback, incompatible.feedback)
    await page.getByRole('button', { name: 'Reflexion R103 öffnen' }).click()
    await page.getByText('Historischer Legacy-Datensatz (schreibgeschützt)', { exact: false }).first().waitFor()
    assert.equal(await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).count(), 0)
    await page.getByRole('button', { name: 'Reflexion R104 öffnen' }).click()
    await page.getByText('Das vollständige, nicht vergleichbare Paar bleibt unverändert erhalten.', { exact: false }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).count(), 0)
    await page.reload({ waitUntil: 'networkidle' })
    assert.deepEqual(await sessions(page), saved)
    await page.getByRole('button', { name: 'Rückmeldungen', exact: true }).click()
    await page.locator('.g11-generation input[type=checkbox]').check()
    for (const label of ['R101', 'R102', 'R103', 'R104']) {
      assert.equal(await page.getByLabel(`${label} für die Rückmeldungen auswählen`).isDisabled(), true)
    }
    assert.equal(requests.length, 4)
    assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations - before, 4)
    return { selected: 2, excluded: 2, dispatches: 4, modelInvocations: 4, originals: 4, maxConcurrent: 1, cooperativePause: true }
  } finally {
    release()
    await workspace.close()
  }
}

async function verifyPersistence(browser, origin, confirmedExport, stateFile) {
  const results = {}
  for (const fault of ['pending', 'succeeded']) {
    const workspace = await freshWorkspace(browser, origin, confirmedExport)
    const { page, requests, responses } = workspace
    const modelBefore = JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations
    try {
      await page.evaluate(value => { window.__wp7Fault = value }, fault)
      await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
      const saveRetry = page.getByRole('button', { name: 'Exakten Stand erneut speichern' }).first()
      await saveRetry.waitFor({ timeout: 90_000 })
      assert.equal(await page.evaluate(() => window.__wp7FaultCount), 1)
      const before = requests.length
      assert.equal(before, fault === 'pending' ? 0 : 1)
      const [storedBefore] = await sessions(page)
      if (fault === 'succeeded') {
        assert.equal(storedBefore.feedback.conditions.G1.request.state, 'pending')
        assert.equal(storedBefore.feedback.conditions.G1.original, null)
      }
      await saveRetry.click()
      await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).waitFor()
      await saveRetry.waitFor({ state: 'hidden', timeout: 10_000 })
      assert.equal(requests.length, before, 'Save recovery must not redispatch.')
      const [recovered] = await sessions(page)
      assert.deepEqual(recovered, await page.evaluate(() => window.__wp7FailedSnapshot))
      if (fault === 'pending') assert.equal(recovered.feedback.conditions.G1.request.state, 'pending')
      else {
        assert.equal(recovered.feedback.conditions.G1.request.state, 'succeeded')
        assert.ok(recovered.feedback.conditions.G1.original)
        const [response] = await Promise.all(responses)
        assert.deepEqual(recovered.feedback.conditions.G1.original, response.body)
      }
      await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).click()
      await page.getByText('Bereit zum Rückmeldungsvergleich.', { exact: false }).first().waitFor({ timeout: 90_000 })
      assert.deepEqual(requests.map(item => item.condition), ['G1', 'G1.1'])
      const [complete] = await sessions(page)
      assert.ok(complete.feedback.conditions.G1.original)
      assert.ok(complete.feedback.conditions['G1.1'].original)
      if (fault === 'succeeded') {
        assert.deepEqual(complete.feedback.conditions.G1.original, recovered.feedback.conditions.G1.original)
      }
      const modelInvocations = JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations - modelBefore
      assert.equal(modelInvocations, 2)
      results[fault] = { dispatchesBeforeSaveRetry: before, totalDispatches: requests.length, modelInvocations, originals: 2 }
    } finally {
      await workspace.close()
    }
  }
  return results
}

async function verifyFailures(browser, origin, confirmedExport, stateFile) {
  const results = {}
  for (const direction of ['G1', 'G1.1']) {
    const workspace = await freshWorkspace(browser, origin, confirmedExport)
    const { page, requests } = workspace
    try {
      const state = JSON.parse(readFileSync(stateFile, 'utf8'))
      const before = state.model_invocations
      const firstFailedInvocation = before + (direction === 'G1' ? 1 : 2)
      state.scripted_failures = Object.fromEntries(
        [0, 1, 2].map(offset => [String(firstFailedInvocation + offset), direction === 'G1' ? 'invalid' : 'temporary']),
      )
      writeFileSync(stateFile, JSON.stringify(state))
      await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
      if (direction === 'G1') {
        await waitForSession(page, session => session.feedback?.conditions.G1.request.state === 'failed'
          && session.feedback?.conditions['G1.1'].request.state === 'succeeded')
        await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).waitFor({ timeout: 120_000 })
      } else {
        await waitForSession(page, session => session.feedback?.conditions['G1.1'].request.state === 'failed')
        await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).waitFor({ timeout: 120_000 })
        assert.deepEqual(requests.map(item => item.condition), ['G1', 'G1.1'])
        await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).click()
        await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).waitFor()
      }
      const [partial] = await sessions(page)
      const successful = direction === 'G1' ? 'G1.1' : 'G1'
      assert.equal(partial.feedback.conditions[direction].request.state, 'failed')
      assert.equal(partial.feedback.conditions[direction].original, null)
      assert.ok(partial.feedback.conditions[successful].original)
      assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations - before, 4)
      await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).click()
      await page.getByText('Bereit zum Rückmeldungsvergleich.', { exact: false }).first().waitFor({ timeout: 90_000 })
      const [complete] = await sessions(page)
      assert.deepEqual(complete.feedback.conditions[successful].original, partial.feedback.conditions[successful].original)
      assert.deepEqual(requests.map(item => item.condition), ['G1', 'G1.1', direction])
      assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations - before, 5)
      results[direction] = { failedInvocations: 3, totalModelInvocations: 5, dispatches: requests.length, originals: 2 }
    } finally {
      await workspace.close()
    }
  }
  return results
}

async function verifyBoundaries(browser, origin, confirmedExport, stateFile) {
  const workspace = await freshWorkspace(browser, origin, confirmedExport)
  const { page, requests } = workspace
  let release
  let reached
  const gate = new Promise(resolve => { release = resolve })
  const responseReached = new Promise(resolve => { reached = resolve })
  let intercepted = false
  const before = JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations
  try {
    await page.route('**/api/v2/feedback', async route => {
      if (new URL(route.request().url()).origin !== origin) {
        await route.abort()
        throw new Error('Unexpected non-origin feedback request.')
      }
      if (intercepted) return route.continue()
      intercepted = true
      const response = await route.fetch()
      assert.equal(response.status(), 200)
      reached()
      await gate
      await route.abort('failed')
    })
    await page.getByRole('button', { name: 'Beide Rückmeldungen generieren' }).click()
    await withTimeout(responseReached, 'Timed out waiting for the synthetic uncertain response.')
    assert.equal(requests.length, 1)
    assert.equal(await page.getByRole('button', { name: 'Analytik', exact: true }).isDisabled(), true)
    await page.locator('.g11-generation input[type=checkbox]').uncheck()
    release()
    await waitForSession(page, session => session.feedback?.conditions.G1.request.state === 'interrupted')
    const [interrupted] = await sessions(page)
    assert.equal(interrupted.feedback.conditions.G1.original, null)
    assert.equal(interrupted.feedback.conditions['G1.1'].original, null)
    assert.equal('draft' in interrupted.feedback, false)
    assert.equal('revisions' in interrupted.feedback, false)
    await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).isDisabled(), true)
    await new Promise(resolve => setTimeout(resolve, 1_000))
    assert.equal(requests.length, 1, 'Uncertain transport must not trigger automatic retry.')
    await page.locator('.g11-generation input[type=checkbox]').check()
    await page.getByRole('button', { name: 'Warteschlange fortsetzen' }).click()
    await waitForSession(page, session => session.feedback?.conditions['G1.1'].request.state === 'succeeded')
    await page.getByRole('button', { name: 'Fehlende Variante erneut anfragen' }).click()
    await page.getByText('Bereit zum Rückmeldungsvergleich.', { exact: false }).first().waitFor({ timeout: 90_000 })
    const [complete] = await sessions(page)
    assert.deepEqual(requests.map(item => item.condition), ['G1', 'G1.1', 'G1'])
    assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).model_invocations - before, 3)
    assert.equal('draft' in complete.feedback, false)
    assert.equal('revisions' in complete.feedback, false)
    return { uncertainDispatches: 1, totalDispatches: 3, modelInvocations: 3, originals: 2 }
  } finally {
    release()
    await workspace.close()
  }
}

export async function runRemainingJourneys({ browser, origin, confirmedExport, completedExport, stateFile, journeyResults }) {
  journeyResults.B02 = 'RUNNING'
  const b02 = await verifyBatch(browser, origin, confirmedExport, completedExport, stateFile)
  journeyResults.B02 = 'PASS'
  process.stdout.write(`B02 evidence: ${JSON.stringify(b02)}\n`)
  journeyResults.B04 = 'RUNNING'
  const b04 = await verifyPersistence(browser, origin, confirmedExport, stateFile)
  journeyResults.B04 = 'PASS'
  process.stdout.write(`B04 evidence: ${JSON.stringify(b04)}\n`)
  journeyResults.B03 = 'RUNNING'
  const b03 = await verifyFailures(browser, origin, confirmedExport, stateFile)
  journeyResults.B03 = 'PASS'
  process.stdout.write(`B03 evidence: ${JSON.stringify(b03)}\n`)
  journeyResults.B05 = 'RUNNING'
  const b05 = await verifyBoundaries(browser, origin, confirmedExport, stateFile)
  journeyResults.B05 = 'PASS'
  process.stdout.write(`B05 evidence: ${JSON.stringify(b05)}\n`)
}
