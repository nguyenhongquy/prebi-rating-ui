import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { AppShell } from './AppShell'
import { createAutosaver, G11Workspace, parseWorkspaceExport, type PersistenceState, type ResearchSession, type WorkspaceExport } from './g11Workspace'
import './G11Workbench.css'

type SessionSummary = Pick<ResearchSession, 'session_id' | 'reflection_id' | 'stage' | 'revision'>

const stateLabels: Record<PersistenceState, string> = {
  unsaved: 'Änderungen noch nicht gespeichert',
  saving: 'Änderungen werden gespeichert',
  saved: 'Lokal gespeichert',
  failed: 'Speichern fehlgeschlagen',
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Die Aktion ist fehlgeschlagen.'
}

function displayReflection(session: ResearchSession) {
  const reflection = session.prepared_bundle.reflection
  return typeof reflection === 'string' ? reflection : JSON.stringify(reflection, null, 2)
}

export default function G11Workbench() {
  const statuses = useRef(new Map<string, PersistenceState>())
  const workspace = useRef(new G11Workspace(undefined, (id, state) => {
    statuses.current.set(id, state)
    if (selectedId.current === id) setSaveState(state)
  }))
  const autosaver = useRef(createAutosaver(workspace.current))
  const selectedId = useRef<string | null>(null)
  const [metadata, setMetadata] = useState<Awaited<ReturnType<G11Workspace['metadata']>>>()
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [session, setSession] = useState<ResearchSession | null>(null)
  const [lecturerId, setLecturerId] = useState('')
  const [saveState, setSaveState] = useState<PersistenceState>('saved')
  const [writable, setWritable] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const bundleInput = useRef<HTMLInputElement>(null)
  const restoreInput = useRef<HTMLInputElement>(null)

  async function refresh(selected?: string | null) {
    const meta = await workspace.current.metadata()
    setMetadata(meta)
    if (!meta) return
    setLecturerId(meta.lecturer_id)
    const summaries = (await workspace.current.list()).map(({ session_id, reflection_id, stage, revision }) => ({ session_id, reflection_id, stage, revision }))
    setSessions(summaries)
    const id = selected === undefined ? selectedId.current ?? meta.selected_session_id : selected
    selectedId.current = id
    setSession(id ? await workspace.current.load(id) ?? null : null)
    setSaveState(id ? statuses.current.get(id) ?? 'saved' : 'saved')
  }

  async function takeLock() {
    try {
      const acquired = await workspace.current.acquireEditing()
      setWritable(acquired)
      if (!acquired) {
        setNotice('Der Arbeitsbereich ist bereits in einem anderen Fenster geöffnet. Schließen Sie dieses Fenster, bevor Sie die Bearbeitung hier fortsetzen.')
        return
      }
      setNotice('')
      const recovered = await workspace.current.recover()
      if (recovered.length) setNotice(`${recovered.length} unterbrochene Anfrage(n) als ungewissen Arbeitsstand wiederhergestellt. Es wurde nichts erneut angefragt.`)
      await refresh()
    } catch (caught) {
      setError(message(caught))
    }
  }

  useEffect(() => {
    void (async () => {
      await refresh()
      await takeLock()
    })()
    return () => { void workspace.current.releaseEditing() }
  }, [])

  useEffect(() => {
    if (saveState === 'saved') return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saveState])

  async function initialize() {
    setError('')
    try {
      const meta = await workspace.current.initialize(lecturerId.trim())
      setMetadata(meta)
      setNotice('Arbeitsbereich initialisiert. Lokale Speicherung schützt nicht vor Browserdatenlöschung oder Geräteausfall.')
    } catch (caught) { setError(message(caught)) }
  }

  async function importBundle(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      if (file.size > 5_000_000) throw new Error('Das Reflexionspaket überschreitet das Limit von 5 MB.')
      const imported = await workspace.current.importBundle(JSON.parse(await file.text()), crypto.randomUUID())
      if (!imported.created) setNotice('Diese Reflexion wurde bereits importiert. Der vorhandene Arbeitsstand bleibt unverändert.')
      else setNotice('Reflexionspaket importiert und lokal gespeichert.')
      await refresh(imported.session.session_id)
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  async function selectSession(id: string) {
    setBusy(true)
    try {
      await autosaver.current.flush()
      await workspace.current.select(id || null)
      await refresh(id || null)
      setError('')
    } catch (caught) { setError(`${message(caught)} Wechseln Sie nicht, bevor Sie erneut gespeichert haben.`) }
    finally { setBusy(false) }
  }

  function edit(patch: Partial<ResearchSession['contribution']>) {
    if (!session || !writable || busy || ['approved', 'rejected'].includes(session.stage)) return
    const next = { ...session, revision: session.revision + 1, contribution: { ...session.contribution, ...patch } }
    setSession(next)
    setSessions(current => current.map(item => item.session_id === next.session_id ? { ...item, revision: next.revision } : item))
    setSaveState('unsaved')
    autosaver.current.schedule(next)
  }

  async function saveNow() {
    setBusy(true)
    try {
      await autosaver.current.flush()
      setSaveState('saved')
      setError('')
      await refresh()
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  async function exportWorkspace(emergency = false) {
    setBusy(true)
    setError('')
    try {
      try { await autosaver.current.flush() }
      catch (caught) { if (!emergency) throw caught }
      const exported = await workspace.current.exportWorkspace(session ? [session] : [], emergency)
      downloadJson(exported)
      await workspace.current.recordExport(exported)
      await refresh()
      setNotice(emergency ? 'Notexport initiiert. Prüfen Sie die heruntergeladene Datei; die externe Sicherung ist nicht verifiziert.' : 'Export initiiert. Prüfen Sie die heruntergeladene Datei; die externe Sicherung ist nicht verifiziert.')
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  async function restoreWorkspace(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      if (file.size > 50_000_000) throw new Error('Der Arbeitsbereichsexport ist zu groß.')
      const imported = parseWorkspaceExport(JSON.parse(await file.text()))
      await autosaver.current.flush()
      let outcome: 'restored' | 'identical'
      try {
        outcome = await workspace.current.restore(imported, false)
      } catch (caught) {
        if (!(caught instanceof Error) || !caught.message.includes('ausdrücklich bestätigt')) throw caught
        if (!window.confirm('Der vorhandene Arbeitsbereich wird vollständig ersetzt. Exportieren Sie den aktuellen Stand zuvor, wenn Sie ihn behalten möchten. Fortfahren?')) return
        outcome = await workspace.current.restore(imported, true)
      }
      const recovered = await workspace.current.recover()
      await refresh()
      setNotice(outcome === 'identical'
        ? 'Der Arbeitsbereich ist identisch; es war kein Ersatz erforderlich.'
        : recovered.length ? 'Arbeitsbereich wiederhergestellt; unterbrochene Anfragen wurden als ungewiss markiert.' : 'Arbeitsbereich wiederhergestellt.')
      setError('')
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  function startSyntheticRequest(type: 'analytics' | 'feedback') {
    if (!session || !writable || ['approved', 'rejected'].includes(session.stage)) return
    const attempt = { attempt_id: crypto.randomUUID(), status: 'pending' as const, error: null }
    const next = { ...session, revision: session.revision + 1, requests: { ...session.requests, [type]: [...session.requests[type], attempt] } }
    setSession(next)
    setSessions(current => current.map(item => item.session_id === next.session_id ? { ...item, revision: next.revision } : item))
    setSaveState('unsaved')
    void workspace.current.save(next).catch(caught => setError(message(caught)))
    setNotice('Synthetischer Testzustand: Es wurde keine externe Anfrage ausgelöst.')
  }

  const changedSinceExport = Boolean(session && metadata?.last_exported_revisions[session.session_id] !== session.revision)
  const latestExport = metadata?.last_exported_at ? new Date(metadata.last_exported_at).toLocaleString('de-DE') : 'Noch kein Export'

  return <AppShell workflow="G1.1 workspace">
    <main className="g11-workspace">
      <header>
        <h1>G1.1 · Forschungsarbeitsbereich</h1>
        <p>Reflexionen werden lokal in diesem Browser gespeichert. Nicht gespeicherte Änderungen sowie Browserdatenlöschung, Speicherbereinigung oder Geräteausfall sind nicht abgesichert.</p>
      </header>
      {!writable && <section className="g11-warning" role="status">
        <p>{error || 'Der Arbeitsbereich ist schreibgeschützt. Nur ein Fenster kann gleichzeitig bearbeiten.'}</p>
        <button onClick={() => void takeLock()}>Bearbeitung aktivieren</button>
      </section>}
      {metadata === undefined && <section>
        <h2>Arbeitsbereich einrichten</h2>
        <label>Dozierendenpseudonym <input value={lecturerId} onChange={event => setLecturerId(event.target.value)} disabled={!writable} /></label>
        <button disabled={!writable || !lecturerId.trim()} onClick={() => void initialize()}>Arbeitsbereich initialisieren</button>
      </section>}
      {metadata && <>
        <section className="g11-actions" aria-label="Arbeitsbereich verwalten">
          <label>Dozierendenpseudonym <input value={metadata.lecturer_id} readOnly /></label>
          <button disabled={!writable || busy} onClick={() => bundleInput.current?.click()}>Reflexionspaket importieren</button>
          <input ref={bundleInput} hidden type="file" accept="application/json,.json" onChange={event => void importBundle(event)} />
          <button disabled={!writable || busy} onClick={() => void exportWorkspace()}>Arbeitsstand exportieren</button>
          <button disabled={!writable || busy} onClick={() => restoreInput.current?.click()}>Arbeitsstand wiederherstellen</button>
          <input ref={restoreInput} hidden type="file" accept="application/json,.json" onChange={event => void restoreWorkspace(event)} />
          <span>{changedSinceExport ? 'Externe Sicherung empfohlen' : 'Exportstand aktuell'} · {latestExport}</span>
        </section>
        <section>
          <h2>Reflexionen</h2>
          {sessions.length
            ? <label>Sitzung auswählen <select value={session?.session_id ?? ''} onChange={event => void selectSession(event.target.value)} disabled={!writable || busy}>
              <option value="">Keine Sitzung ausgewählt</option>
              {sessions.map(item => <option key={item.session_id} value={item.session_id}>{item.reflection_id} · {item.stage} · Revision {item.revision}</option>)}
            </select></label>
            : <p>Noch keine vorbereiteten Reflexionen importiert.</p>}
        </section>
        {session && <section className="g11-detail">
          <h2>Reflexion {session.reflection_id}</h2>
          <p>Arbeitsphase: {session.stage} · Anfragen: Analyse {session.requests.analytics.at(-1)?.status ?? 'keine'}, Feedback {session.requests.feedback.at(-1)?.status ?? 'keine'}</p>
          <pre>{displayReflection(session)}</pre>
          <label>Vorbereiteter Reflexionstext
            <textarea value={session.contribution.reflection_text} onChange={event => edit({ reflection_text: event.target.value })} disabled={!writable || busy || ['approved', 'rejected'].includes(session.stage)} />
          </label>
          <label>Kommentar
            <textarea value={session.contribution.comment} onChange={event => edit({ comment: event.target.value })} disabled={!writable || busy || ['approved', 'rejected'].includes(session.stage)} />
          </label>
          <label>Feedbackentwurf
            <textarea value={session.contribution.feedback_draft} onChange={event => edit({ feedback_draft: event.target.value })} disabled={!writable || busy || ['approved', 'rejected'].includes(session.stage)} />
          </label>
          <p role="status">{stateLabels[saveState]}</p>
          {saveState !== 'saved' &&           <button disabled={!writable || busy} onClick={() => void saveNow()}>Speichern erneut versuchen</button>}
          <div className="g11-actions">
            <button disabled={!writable || busy || ['approved', 'rejected'].includes(session.stage)} onClick={() => startSyntheticRequest('analytics')}>Synthetischen Analysezustand testen</button>
            <button disabled={!writable || busy || ['approved', 'rejected'].includes(session.stage)} onClick={() => startSyntheticRequest('feedback')}>Synthetischen Feedbackzustand testen</button>
          </div>
          <small>Testschaltflächen erzeugen keine Forschungsartefakte und lösen keine Anfrage aus.</small>
        </section>}
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="g11-error" role="alert">{error}</p>}
      {saveState === 'failed' && <button onClick={() => void exportWorkspace(true)}>Notexport mit aktuellem Arbeitsspeicherstand</button>}
    </main>
  </AppShell>
}

function downloadJson(value: WorkspaceExport) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  const stamp = new Date().toISOString().replace('T', '_').replaceAll(':', '').replace(/\.\d{3}Z$/, 'Z')
  link.href = url
  link.download = `prebi-g1.1_${value.lecturer_id}_${stamp}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
