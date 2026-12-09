import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { FIXED_FEEDBACK_DISCLOSURE, type FeedbackLetterConfiguration } from './feedbackLetterConfiguration'
import FeedbackLetterEditor from './FeedbackLetterEditor'
import type { G11Workspace, ResearchSession } from './g11Workspace'
import { canonicalJson } from './ratingValidation'
import { createStudentLetterPresentation, type StudentLetterPresentation } from './studentLetterPresentation'
import { StudentPdfBatchExportController, type StudentPdfProgress } from './studentPdfBatchExport'
import { canDiscloseToStudents } from './workspaceAuthorizations'
import { renderStudentFeedbackPdf } from './studentLetterPdfRenderer'
import { isDemoBuild } from './demoMode'
import {
  createStudentPdfExportSnapshot, deriveStudentPdfFilenames, isStudentPdfSnapshotContextCurrent,
  type StudentPdfExportMode, type StudentPdfExportSnapshot, type StudentPdfSnapshotContext,
} from './studentPdfBatchSnapshot'

const initialProgress: StudentPdfProgress = { phase: 'idle', items: [], zipStatus: 'idle' }

function StudentPreview({ presentation }: { presentation: StudentLetterPresentation }) {
  const { configuration: config, content } = presentation
  return <article className="g11-student-preview" aria-label="Vorschau des Briefinhalts">
    <p>PReBi · {presentation.reflectionLabel}</p>
    <h3>{config.title}</h3>
    <p>{config.salutation}</p><p>{config.introduction}</p>
    {content.scope === 'annotated_reflection_and_feedback' && <>
      <h4>{config.reflection_heading}</h4>
      <p>SW: Situationswahrnehmung · UA: Ursachenanalyse · HA: Handlungsalternativen</p>
      {content.segments.map(segment => <div key={segment.display_id} id={`preview-${segment.display_id}`}>
        <p><strong>{segment.display_id} · {segment.scope === 'in_scope' ? 'Im Fokus' : segment.scope === 'out_of_scope' ? 'Außerhalb des Fokus' : 'Fokus ungewiss'}</strong>
          {segment.scope_confidence === 'uncertain' && ' · Fokus-Zuordnung ungewiss'}
          {segment.boundary_uncertain && ' · Segmentgrenze ungewiss'}
          {segment.process_labels.length === 0 && ' · Keine Prozesskategorie zugeordnet'}
          {segment.process_labels.map(label => ` · ${label.label}${label.confidence === 'uncertain' ? ' · ungewiss' : ''}`)}
        </p><p>{segment.text}</p>
      </div>)}
    </>}
    {content.sections.map(section => <div key={section.category}>
      <h4>{config.section_headings[section.category]}</h4>
      <ul>{'messages' in section
        ? section.messages.map((text, index) => <li key={index}>{text}</li>)
        : section.items.map((item, index) => <li key={index}>{item.message}{item.references.map(ref => <Fragment key={ref}> <a href={`#preview-${ref}`}>{ref}</a></Fragment>)}</li>)}</ul>
    </div>)}
    <p>{config.closing}</p><p>{config.signature}</p><p>{FIXED_FEEDBACK_DISCLOSURE}</p>
  </article>
}

export default function G11Export({ workspace, context, sessions, persistedSessions, configuration, writable, consent, researchConsent, busy, changedSinceExport, latestExport, saveState, onConsent, onResearchExport, onEmergencyExport, onSaveConfiguration, getDisclosureEpoch }: {
  workspace: G11Workspace
  context: StudentPdfSnapshotContext
  sessions: ResearchSession[]
  persistedSessions: ResearchSession[]
  configuration: FeedbackLetterConfiguration
  writable: boolean
  consent: boolean
  researchConsent: boolean
  busy: boolean
  changedSinceExport: boolean
  latestExport: string
  saveState: string
  onConsent(value: boolean): void
  onResearchExport(): void
  onEmergencyExport(): void
  onSaveConfiguration(value: FeedbackLetterConfiguration): Promise<void>
  getDisclosureEpoch(): number
}) {
  const controller = useRef(new StudentPdfBatchExportController())
  const mounted = useRef(true)
  const actionInFlight = useRef(false)
  const urls = useRef(new Set<string>())
  const [selected, setSelected] = useState<ResearchSession['session_id'][]>([])
  const [preview, setPreview] = useState<{ snapshot: StudentPdfExportSnapshot; epoch: number }>()
  const [progress, setProgress] = useState<StudentPdfProgress>(initialProgress)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  function revokeUrls() {
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current.clear()
  }

  useEffect(() => () => {
    mounted.current = false
    revokeUrls()
    if (!controller.current.isBusy) controller.current.clear()
  }, [])

  const current = (snapshot: StudentPdfExportSnapshot, epoch: number) =>
    mounted.current && epoch === getDisclosureEpoch() && isStudentPdfSnapshotContextCurrent(workspace, context, snapshot)
  useEffect(() => {
    if (preview && !current(preview.snapshot, preview.epoch)) setPreview(undefined)
    const next = controller.current.getProgress()
    if (next.phase === 'invalidated') {
      revokeUrls()
      if (progress.phase !== 'invalidated') setProgress(next)
    }
  }, [workspace, context, preview, sessions, writable, consent, researchConsent, busy, progress.phase])

  const identityResult = useMemo(() => {
    try {
      return { names: deriveStudentPdfFilenames(sessions.map(session => ({
        sessionId: session.session_id, reflectionId: session.reflection_id, reflectionLabel: session.reflection_label,
      }))), error: '' }
    } catch { return { names: new Map<string, string>(), error: 'Die Reflexionskennungen sind nicht eindeutig. Der PDF-Export ist gesperrt.' } }
  }, [sessions])
  const eligible = useMemo(() => sessions.filter(session => {
    if (session.stage !== 'approved' || workspace.persistenceState(session.session_id) !== 'saved') return false
    const persisted = persistedSessions.find(item => item.session_id === session.session_id)
    if (!persisted || canonicalJson(persisted) !== canonicalJson(session)) return false
    try { createStudentLetterPresentation(persisted, configuration); return true }
    catch { return false }
  }), [sessions, persistedSessions, workspace, configuration])
  const approvedCount = sessions.filter(item => item.stage === 'approved').length
  const eligibleIds = new Set(eligible.map(item => item.session_id))
  const selection = selected.filter(id => eligibleIds.has(id))
  const persistenceReady = workspace.workspacePersistenceState(sessions.map(item => item.session_id)) === 'saved'
    && sessions.length === persistedSessions.length
    && sessions.every(item => {
      const saved = persistedSessions.find(candidate => candidate.session_id === item.session_id)
      return saved && canonicalJson(saved) === canonicalJson(item)
    })
  const blocked = !writable || !canDiscloseToStudents({ research: researchConsent, student: consent })
    || !persistenceReady || busy || working
    || workspace.generationActive || context.hasPendingRecovery() || Boolean(identityResult.error)

  async function snapshot(mode: StudentPdfExportMode, ids: ResearchSession['session_id'][]) {
    return createStudentPdfExportSnapshot(workspace, context, mode, ids)
  }
  function beginAction() {
    if (actionInFlight.current) {
      setError('Ein PDF-Vorgang läuft bereits. Warten Sie auf dessen Abschluss.')
      return false
    }
    actionInFlight.current = true
    setWorking(true)
    setError('')
    return true
  }
  function endAction() {
    actionInFlight.current = false
    if (mounted.current) setWorking(false)
    else if (!controller.current.isBusy) controller.current.clear()
  }
  async function showPreview(id: ResearchSession['session_id']) {
    if (!beginAction()) return
    setPreview(undefined)
    const epoch = getDisclosureEpoch()
    try {
      const value = await snapshot('individual', [id])
      if (!current(value, epoch)) throw new Error('Der Arbeitsbereichskontext wurde geändert.')
      setPreview({ snapshot: value, epoch })
    } catch (caught) { if (mounted.current) setError(caught instanceof Error ? caught.message : 'Die Vorschau konnte nicht geladen werden.') }
    finally { endAction() }
  }
  async function run(mode: StudentPdfExportMode, ids: ResearchSession['session_id'][]) {
    if (!beginAction()) return
    setProgress(initialProgress)
    const epoch = getDisclosureEpoch()
    try {
      controller.current.clear()
      const value = await snapshot(mode, ids)
      await controller.current.run(value, item => renderStudentFeedbackPdf(item.presentation), () => current(value, epoch), setProgress)
      if (mounted.current) setProgress(controller.current.getProgress())
    } catch (caught) { if (mounted.current) setError(caught instanceof Error ? caught.message : 'Der PDF-Export ist fehlgeschlagen.') }
    finally { endAction() }
  }
  async function retry() {
    if (!beginAction()) return
    try {
      const next = await controller.current.retryFailed(item => renderStudentFeedbackPdf(item.presentation), setProgress)
      if (mounted.current) setProgress(next)
    } catch (caught) {
      if (mounted.current) { setProgress(controller.current.getProgress()); setError(caught instanceof Error ? caught.message : 'Die Wiederholung ist fehlgeschlagen.') }
    } finally { endAction() }
  }
  function download(kind: 'pdf' | 'zip') {
    const individual = kind === 'pdf' ? controller.current.getIndividualPdf() : undefined
    const blob = kind === 'pdf' ? individual?.blob : controller.current.getArchive()
    if (!blob) {
      setProgress(controller.current.getProgress())
      setError('Die Datei ist nicht mehr verfügbar. Erstellen Sie den Export erneut.')
      return
    }
    const url = URL.createObjectURL(blob)
    urls.current.add(url)
    const link = document.createElement('a')
    link.href = url
    link.download = isDemoBuild ? `DEMO_${individual?.filename ?? 'PReBi_Rueckmeldungen.zip'}` : individual?.filename ?? 'PReBi_Rueckmeldungen.zip'
    link.click()
    setTimeout(() => { URL.revokeObjectURL(url); urls.current.delete(url) }, 1000)
  }

  const visibleProgress = controller.current.getProgress().phase === 'invalidated' ? controller.current.getProgress() : progress
  return <div className="g11-export">
    <section aria-labelledby="g11-research-export-heading">
      <h2 id="g11-research-export-heading">{isDemoBuild ? 'Demo-Sicherung (keine Forschungsdaten)' : 'Forschungsdaten'}</h2>
      <p>{sessions.length} Reflexionen · {approvedCount} freigegeben · {eligible.length} inhaltlich geeignet · {blocked ? 0 : eligible.length} aktuell exportierbar</p>
      <p role="status">{saveState} · {changedSinceExport ? 'Export des aktuellen Stands empfohlen' : 'Export des aktuellen Stands initiiert'} · Letzter Export: {latestExport}.</p>
      <p>Speichern Sie die JSON-Datei als Sicherung. Ein Download bestätigt keine sichere externe Aufbewahrung. Die Wiederherstellung finden Sie unter „Arbeitsbereich verwalten“.</p>
      <button type="button" disabled={!writable || busy} onClick={onResearchExport}>Arbeitsstand exportieren</button>
      <button type="button" disabled={busy} onClick={onEmergencyExport}>Notexport erstellen</button>
    </section>
    <section aria-labelledby="g11-student-export-heading">
      <h2 id="g11-student-export-heading">Rückmeldungen für Studierende</h2>
      <p>PDFs und ZIPs entstehen vorübergehend lokal im Browser. Ordnen Sie die angezeigten Dateikennungen manuell Ihrer M5-Zuordnung zu und verteilen Sie die Dateien selbst sicher. Keine Namen oder Zuordnungsdateien werden erzeugt.</p>
      {!writable && <p role="status">Der Arbeitsbereich ist schreibgeschützt. Aktivieren Sie die Bearbeitung für den Export.</p>}
      {context.hasPendingRecovery() && <p role="status">Ein ausstehender Arbeitsstand muss zuerst wiederhergestellt werden.</p>}
      {!persistenceReady && <p role="status">Der gesamte Arbeitsstand muss vor dem PDF-Export dauerhaft gespeichert sein.</p>}
      {(busy || working || workspace.generationActive) && <p role="status">Ein anderer Vorgang läuft; der PDF-Export ist vorübergehend gesperrt.</p>}
      {!researchConsent && <p>{isDemoBuild ? 'Aktivieren Sie zuerst die simulierte Demo-Berechtigung.' : 'Bestätigen Sie zuerst die Forschungsvoraussetzungen für diesen Arbeitsbereich.'}</p>}
      {!consent && <p>Für die lokale Vorschau und den PDF-Export ist eine gesonderte Zustimmung erforderlich.</p>}
      <label className="g11-export-consent"><input type="checkbox" checked={consent} onChange={event => {
        onConsent(event.target.checked)
        if (!event.target.checked) {
          revokeUrls()
          setPreview(undefined)
          setProgress(controller.current.getProgress())
        }
      }} />
        Ich stimme der lokalen Erstellung und Vorschau der freigegebenen Rückmeldungen in dieser Anwendungssitzung zu. Dies erlaubt keine externe Verarbeitung.</label>
      <FeedbackLetterEditor configuration={configuration} disabled={!writable || busy || working} onSave={onSaveConfiguration} />
      {identityResult.error && <p role="alert">{identityResult.error}</p>}
      {!eligible.length && <p>Keine dauerhaft gespeicherten, exportierbaren Freigaben vorhanden.</p>}
      {eligible.length > 10 && <p>Der Gesamtexport überschreitet die Grenze von 10 PDFs. Wählen Sie höchstens 10 aus.</p>}
      <ul className="g11-export-list">
        {eligible.map(item => <li key={item.session_id}>
          <label><input type="checkbox" checked={selection.includes(item.session_id)} disabled={blocked}
            onChange={event => setSelected(current => event.target.checked ? [...current, item.session_id] : current.filter(id => id !== item.session_id))} />
            {item.reflection_label} · {identityResult.names.get(item.reflection_id)}</label>
          <button type="button" disabled={blocked} onClick={() => void showPreview(item.session_id)}>Vorschau {item.reflection_label}</button>
          <button type="button" disabled={blocked} onClick={() => void run('individual', [item.session_id])}>PDF erstellen {item.reflection_label}</button>
        </li>)}
      </ul>
      {selection.length > 10 && <p role="alert">Wählen Sie höchstens 10 Reflexionen aus.</p>}
      <button type="button" disabled={blocked || !selection.length || selection.length > 10} onClick={() => void run('selected-approved', selection)}>Auswahl als ZIP erstellen</button>
      <button type="button" disabled={blocked || !eligible.length || eligible.length > 10 || eligible.length !== approvedCount} onClick={() => void run('all-approved', [])}>Alle Freigaben als ZIP erstellen</button>
      {eligible.length !== approvedCount && <p>Nicht alle Freigaben sind dauerhaft exportierbar; der Gesamtexport ist gesperrt.</p>}
      {sessions.filter(item => item.stage === 'approved' && !eligibleIds.has(item.session_id)).map(item =>
        <p key={item.session_id}>{item.reflection_label}: Nicht exportierbar. Prüfen Sie Freigabe und Speicherstatus.</p>)}
      {preview && current(preview.snapshot, preview.epoch) && <div><h3>Vorschau {preview.snapshot.items[0].identity.reflectionLabel}</h3>
        <p>Inhaltsvorschau; Seitenumbrüche entsprechen nicht unbedingt dem PDF.</p><StudentPreview presentation={preview.snapshot.items[0].presentation} /></div>}
      <div role="status" aria-live="polite">
        {working && <p>PDF-Export wird vorbereitet oder ausgeführt …</p>}
        {visibleProgress.phase !== 'idle' && <p>Exportstatus: {({
          running: 'In Bearbeitung', complete: 'Vollständig', partial: 'Teilweise erfolgreich', failed: 'Fehlgeschlagen',
          'zip-failed': 'ZIP-Erstellung fehlgeschlagen', 'partial-zip-failed': 'Teilweise erfolgreich; ZIP-Erstellung fehlgeschlagen',
          invalidated: 'Arbeitsbereich geändert; Ergebnisse verworfen', idle: '',
        })[visibleProgress.phase]}</p>}
        {visibleProgress.items.length > 0 && <ul>{visibleProgress.items.map(item => <li key={item.sessionId}>
          {item.reflectionLabel} · {item.filename}: {({ pending: 'Ausstehend', processing: 'In Bearbeitung', succeeded: 'Erfolgreich', failed: 'Fehlgeschlagen' })[item.status]} {item.error}
        </li>)}</ul>}
        {visibleProgress.zipError && <p>{visibleProgress.zipError}</p>}
      </div>
      {visibleProgress.phase === 'complete' && visibleProgress.mode === 'individual' && <button type="button" disabled={working} onClick={() => download('pdf')}>PDF herunterladen</button>}
      {visibleProgress.zipStatus === 'ready' && <button type="button" disabled={working} onClick={() => download('zip')}>ZIP herunterladen</button>}
      {(visibleProgress.items.some(item => item.status === 'failed') || visibleProgress.zipStatus === 'failed') && visibleProgress.mode !== 'individual'
        && <button type="button" disabled={blocked} onClick={() => void retry()}>Fehlgeschlagene Dateien / ZIP wiederholen</button>}
      {error && <p role="alert">{error}</p>}
    </section>
  </div>
}
