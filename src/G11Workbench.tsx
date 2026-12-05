import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { AppShell } from './AppShell'
import { createAutosaver, createWorkspaceRefreshCoordinator, G11Workspace, hasChangesSinceWorkspaceExport, parseResearchSession, parseWorkspaceExport, type PersistenceState, type ResearchSession, type WorkspaceExport } from './g11Workspace'
import { AnalyticsGenerationCoordinator, type AnalyticsEligibility, type GenerationProgress } from './analyticsGeneration'
import { brandId, createReflectionBundle, createResearchSession, isAnalyticsReviewReadOnly, type Evaluation } from './researchContracts'
import analyticsReviewQuestionnaire from '../questionnaires/g1.1/analytics-review-1.1.0.json'
import AnalyticsReviewPanel from './AnalyticsReviewPanel'
import { applyCorrectionDraftToWorkspace, type AnalyticsReviewDraft, type AnalyticsReviewView } from './analyticsReviewDraft'
import { completeAnalyticsReview, type AnalyticsReviewDecision, type AnalyticsReviewEvaluationInput } from './analyticsReviewCompletion'
import { createAnalyticsReviewEvaluationSummary } from './analyticsReviewPresentation'
import { consumeWorkspaceTransferReceipt, localTransferReceiptStorage } from './preparationFinalization'
import { PreparationStore } from './preparationPersistence'
import './G11Workbench.css'

type DraftDestination =
  | { kind: 'session'; sessionId: string }
  | { kind: 'view'; view: AnalyticsReviewView }
  | { kind: 'route'; href: string }
  | { kind: 'finalize'; decision: AnalyticsReviewDecision }
  | { kind: 'import' | 'restore' | 'export' | 'emergency-export' }

type DraftExitChoice = 'apply' | 'discard' | 'stay'
type EvaluationExitChoice = 'discard' | 'stay'
type SessionEvaluationDraft = AnalyticsReviewEvaluationInput & { sessionId: string }
type PendingFinalization = {
  sessionId: string
  expectedRevision: number
  decision: AnalyticsReviewDecision
  lecturerId: string
}

type SessionSummary = Pick<ResearchSession, 'session_id' | 'reflection_id' | 'stage' | 'revision'> & {
  analyticsRequestState: NonNullable<ResearchSession['analytics_request']>['state']
  persistenceState: PersistenceState
}

const stateLabels: Record<PersistenceState, string> = {
  unsaved: 'Änderungen noch nicht gespeichert',
  saving: 'Änderungen werden gespeichert',
  saved: 'Lokal gespeichert',
  failed: 'Speichern fehlgeschlagen',
}

const requestStateLabels: Record<NonNullable<ResearchSession['analytics_request']>['state'], string> = {
  idle: 'Nicht angefragt',
  pending: 'Ausstehend',
  succeeded: 'Erfolgreich',
  failed: 'Fehlgeschlagen',
  interrupted: 'Unterbrochen',
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Die Aktion ist fehlgeschlagen.'
}

function displayReflection(session: ResearchSession) {
  return session.prepared_text
}

const reviewScaleQuestions = analyticsReviewQuestionnaire.items.slice(0, 2) as Array<{
  id: 'segmentation_quality' | 'classification_quality'
  label: string
  type: 'scale'
  scale: { min: number; max: number; labels: Record<string, string> }
}>
const reviewCommentQuestion = analyticsReviewQuestionnaire.items[2]

export default function G11Workbench() {
  const statuses = useRef(new Map<string, PersistenceState>())
  const [persistenceBySession, setPersistenceBySession] = useState<Record<string, PersistenceState>>({})
  const [generationProgress, setGenerationProgress] = useState<GenerationProgress>({
    running: false, paused: false, queueSessionIds: [], currentSessionId: null, completed: [], exclusions: {}, message: '',
  })
  const [consent, setConsent] = useState(false)
  const consentRef = useRef(false)
  const preparationComplete = useRef(new URLSearchParams(window.location.search).get('preparationComplete') === '1')
  const [batchSelection, setBatchSelection] = useState<string[]>([])
  const [selectedEligibility, setSelectedEligibility] = useState<AnalyticsEligibility | null>(null)
  const selectedId = useRef<string | null>(null)
  const correctionDraftRef = useRef<AnalyticsReviewDraft | null>(null)
  const applyingCorrection = useRef(false)
  const draftDialogReturnFocus = useRef<HTMLElement | null>(null)
  const draftDialogWasOpen = useRef(false)
  const workspace = useRef(new G11Workspace(undefined, (id, state) => {
    statuses.current.set(id, state)
    setPersistenceBySession(Object.fromEntries(statuses.current))
    if (selectedId.current === id) setSaveState(state)
    if (workspace.current?.generationActive) void refresh().catch(error => setError(message(error)))
  }))
  const refreshCoordinator = useRef(createWorkspaceRefreshCoordinator(workspace.current))
  const autosaver = useRef(createAutosaver(workspace.current))
  const coordinator = useRef(new AnalyticsGenerationCoordinator(workspace.current, {
    hasConsent: () => consentRef.current,
    onChange: setGenerationProgress,
  }))
  const [metadata, setMetadata] = useState<Awaited<ReturnType<G11Workspace['metadata']>>>()
  const metadataRef = useRef(metadata)
  metadataRef.current = metadata
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [session, setSession] = useState<ResearchSession | null>(null)
  const [reviewView, setReviewView] = useState<AnalyticsReviewView>('original')
  const [correctionDraft, setCorrectionDraft] = useState<AnalyticsReviewDraft | null>(null)
  correctionDraftRef.current = correctionDraft
  const [pendingDraftDestination, setPendingDraftDestination] = useState<DraftDestination | null>(null)
  const [resolvingDraftDestination, setResolvingDraftDestination] = useState(false)
  const [applyingCorrectionState, setApplyingCorrectionState] = useState(false)
  const [evaluationDraft, setEvaluationDraft] = useState<SessionEvaluationDraft | null>(null)
  const evaluationDraftRef = useRef<SessionEvaluationDraft | null>(null)
  evaluationDraftRef.current = evaluationDraft
  const [pendingEvaluationDestination, setPendingEvaluationDestination] = useState<DraftDestination | null>(null)
  const [pendingFinalization, setPendingFinalization] = useState<PendingFinalization | null>(null)
  const finalizing = useRef(false)
  const [finalizingState, setFinalizingState] = useState(false)
  const [lecturerId, setLecturerId] = useState('')
  const [saveState, setSaveState] = useState<PersistenceState>('saved')
  const [writable, setWritable] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const bundleInput = useRef<HTMLInputElement>(null)
  const restoreInput = useRef<HTMLInputElement>(null)
  const stayWithDraftButton = useRef<HTMLButtonElement>(null)
  const stayWithEvaluationButton = useRef<HTMLButtonElement>(null)
  const cancelFinalizationButton = useRef<HTMLButtonElement>(null)
  const completedReviewHeading = useRef<HTMLHeadingElement>(null)
  const evaluationDialogReturnFocus = useRef<HTMLElement | null>(null)
  const evaluationDialogWasOpen = useRef(false)
  const finalizationDialogReturnFocus = useRef<HTMLElement | null>(null)
  const finalizationDialogWasOpen = useRef(false)

  async function refresh(selected?: string | null) {
    const snapshot = await refreshCoordinator.current.refresh(selected)
    if (!snapshot) return
    if (!snapshot.metadata) {
      setMetadata(undefined)
      setSessions([])
      setSession(null)
      selectedId.current = null
      setSaveState('saved')
      return
    }
    const summaries = snapshot.sessions.map(({ session_id, reflection_id, stage, revision, analytics_request }) => ({
      session_id,
      reflection_id,
      stage,
      revision,
      analyticsRequestState: analytics_request?.state ?? 'idle',
      persistenceState: workspace.current.persistenceState(session_id),
    }))
    const id = snapshot.selectedSessionId
    setMetadata(snapshot.metadata)
    setLecturerId(snapshot.metadata.lecturer_id)
    setSessions(summaries)
    selectedId.current = id
    setSession(snapshot.selectedSession)
    setSaveState(id ? workspace.current.persistenceState(id) : 'saved')
  }

  useEffect(() => {
    let active = true
    if (!session) {
      setSelectedEligibility(null)
      return () => { active = false }
    }
    void coordinator.current.eligibility(session.session_id).then(value => {
      if (active) setSelectedEligibility(value)
    })
    return () => { active = false }
  }, [session?.session_id, consent, writable, saveState, persistenceBySession])

  useEffect(() => {
    setReviewView(session?.analytics?.reviewed ? 'working' : 'original')
  }, [session?.session_id])

  useEffect(() => {
    if (pendingDraftDestination) {
      stayWithDraftButton.current?.focus()
      draftDialogWasOpen.current = true
    } else if (draftDialogWasOpen.current) {
      draftDialogReturnFocus.current?.focus()
      draftDialogReturnFocus.current = null
      draftDialogWasOpen.current = false
    }
  }, [pendingDraftDestination])

  useEffect(() => {
    if (pendingEvaluationDestination) {
      stayWithEvaluationButton.current?.focus()
      evaluationDialogWasOpen.current = true
    } else if (evaluationDialogWasOpen.current) {
      evaluationDialogReturnFocus.current?.focus()
      evaluationDialogReturnFocus.current = null
      evaluationDialogWasOpen.current = false
    }
  }, [pendingEvaluationDestination])

  useEffect(() => {
    if (pendingFinalization) {
      cancelFinalizationButton.current?.focus()
      finalizationDialogWasOpen.current = true
    } else if (finalizationDialogWasOpen.current) {
      const completed = session?.stage === 'analytics_confirmed' || session?.stage === 'analytics_rejected'
      if (completed) completedReviewHeading.current?.focus()
      else finalizationDialogReturnFocus.current?.focus()
      finalizationDialogReturnFocus.current = null
      finalizationDialogWasOpen.current = false
    }
  }, [pendingFinalization, session?.stage])

  async function takeLock() {
    setWritable(false)
    setError('')
    let acquired = false
    try {
      acquired = await workspace.current.acquireEditing()
      if (!acquired) {
        await refresh()
        setNotice('Der Arbeitsbereich ist bereits in einem anderen Fenster geöffnet. Schließen Sie dieses Fenster, bevor Sie die Bearbeitung hier fortsetzen.')
        return false
      }
      const recovered = await workspace.current.recover()
      await refresh()
      setWritable(true)
      setNotice(recovered.length
        ? `${recovered.length} unterbrochene Anfrage(n) als ungewissen Arbeitsstand wiederhergestellt. Es wurde nichts erneut angefragt.`
        : '')
      return true
    } catch (caught) {
      setWritable(false)
      if (acquired) {
        try { await workspace.current.releaseEditing() }
        catch (releaseError) {
          setError(`${message(caught)} ${message(releaseError)}`)
          return false
        }
      }
      setError(message(caught))
      return false
    }
  }

  useEffect(() => {
    void (async () => {
      const acquired = await takeLock()
      if (preparationComplete.current) {
        preparationComplete.current = false
        try {
          const receipt = await consumeWorkspaceTransferReceipt(new PreparationStore(), localTransferReceiptStorage)
          if (receipt) {
            setNotice(acquired
              ? 'Die Reflexionen wurden erfolgreich in den Analysearbeitsbereich übertragen.'
              : 'Die Reflexionen wurden erfolgreich übertragen; der Analysearbeitsbereich ist derzeit nicht zur Bearbeitung gesperrt.')
          }
        } catch (failure) {
          setError(message(failure))
        } finally {
          const url = new URL(window.location.href)
          url.searchParams.delete('preparationComplete')
          window.history.replaceState(window.history.state, '', url)
        }
      }
    })()
    return () => { void workspace.current.releaseEditing() }
  }, [])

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
    const previousId = selectedId.current
    const requestedId = id || null
    refreshCoordinator.current.setIntendedSelection(requestedId)
    setBusy(true)
    try {
      await autosaver.current.flush()
      await workspace.current.select(requestedId)
      await refresh()
      setError('')
    } catch (caught) {
      refreshCoordinator.current.setIntendedSelection(previousId)
      try {
        await workspace.current.select(previousId)
        await refresh()
        setError(`${message(caught)} Wechseln Sie nicht, bevor Sie erneut gespeichert haben.`)
      } catch (rollbackError) {
        try {
          const actualSelection = (await workspace.current.metadata())?.selected_session_id ?? null
          refreshCoordinator.current.setIntendedSelection(actualSelection)
          await refresh()
          setError(`${message(caught)} Die vorherige Auswahl konnte nicht wiederhergestellt werden: ${message(rollbackError)}`)
        } catch (recoveryError) {
          setError(`${message(caught)} Die Auswahl konnte nicht zuverlässig wiederhergestellt werden: ${message(recoveryError)}`)
        }
      }
    }
    finally { setBusy(false) }
  }

  function requestDestination(destination: DraftDestination) {
    if (destination.kind === 'emergency-export') {
      void performDestination(destination).catch(caught => setError(message(caught)))
      return
    }
    if (correctionDraftRef.current) {
      if (!pendingDraftDestination && document.activeElement instanceof HTMLElement) {
        draftDialogReturnFocus.current = document.activeElement
      }
      setPendingDraftDestination(destination)
      return
    }
    void performDestination(destination).catch(caught => setError(message(caught)))
  }

  async function performDestination(destination: DraftDestination) {
    const activeEvaluation = evaluationDraftRef.current
    const leavesEvaluationSession = destination.kind === 'route'
      || destination.kind === 'import'
      || destination.kind === 'restore'
      || (destination.kind === 'session' && destination.sessionId !== activeEvaluation?.sessionId)
    if (leavesEvaluationSession && activeEvaluation && hasEvaluationDraftContent(activeEvaluation)) {
      if (!pendingEvaluationDestination && document.activeElement instanceof HTMLElement) {
        evaluationDialogReturnFocus.current = document.activeElement
      }
      setPendingEvaluationDestination(destination)
      return
    }
    if (destination.kind === 'session') {
      await selectSession(destination.sessionId)
      return
    }
    if (destination.kind === 'view') {
      setReviewView(destination.view)
      return
    }
    if (destination.kind === 'route' || destination.kind === 'import' || destination.kind === 'restore') {
      await autosaver.current.flush()
      if (workspace.current.workspacePersistenceState(sessions.map(item => item.session_id)) !== 'saved') {
        throw new Error('Der Arbeitsstand ist noch nicht gespeichert. Beheben Sie den Speicherstatus, bevor Sie fortfahren.')
      }
    }
    if (destination.kind === 'route') {
      window.location.assign(destination.href)
    } else if (destination.kind === 'import') {
      bundleInput.current?.click()
    } else if (destination.kind === 'restore') {
      restoreInput.current?.click()
    } else if (destination.kind === 'export') {
      await exportWorkspace()
    } else if (destination.kind === 'emergency-export') {
      await exportWorkspace(true)
    } else if (destination.kind === 'finalize') {
      await prepareFinalization(destination.decision)
    }
  }

  function handleAppNavigation(href: string) {
    if (pendingFinalization) return false
    if (!correctionDraftRef.current
      && !(evaluationDraftRef.current && hasEvaluationDraftContent(evaluationDraftRef.current))) return true
    requestDestination({ kind: 'route', href })
    return false
  }

  async function applyCorrectionDraft() {
    if (applyingCorrection.current) throw new Error('Die Korrektur wird bereits angewendet.')
    const draft = correctionDraftRef.current
    const currentMetadata = metadataRef.current
    if (!draft || !currentMetadata) throw new Error('Es liegt kein anwendbarer Korrekturentwurf vor.')
    applyingCorrection.current = true
    setApplyingCorrectionState(true)
    try {
      const updated = await applyCorrectionDraftToWorkspace(
        workspace.current,
        draft,
        currentMetadata.lecturer_id,
        () => correctionDraftRef.current === draft
          && selectedId.current === draft.sessionId
          && metadataRef.current?.lecturer_id === currentMetadata.lecturer_id
          && !workspace.current.isAnalyticsRequestActive(draft.sessionId),
        snapshot => autosaver.current.schedule(snapshot),
      )
      if (correctionDraftRef.current === draft) {
        correctionDraftRef.current = null
        setCorrectionDraft(null)
      }
      setReviewView('working')
      await refresh(draft.sessionId)
      setNotice(updated.revision === draft.baseRevision
        ? 'Die Klassifikation ist unverändert. Es wurde keine neue Korrektur gespeichert.'
        : 'Korrektur angewendet. Der Arbeitsstand wird lokal gespeichert; Entwürfe werden nicht exportiert.')
    } finally {
      applyingCorrection.current = false
      setApplyingCorrectionState(false)
    }
  }

  async function applyCurrentCorrection() {
    setError('')
    try { await applyCorrectionDraft() }
    catch (caught) { setError(message(caught)) }
  }

  async function resolveDraftDestination(choice: DraftExitChoice) {
    const destination = pendingDraftDestination
    if (!destination || resolvingDraftDestination) return
    if (choice === 'stay') {
      setPendingDraftDestination(null)
      return
    }
    setResolvingDraftDestination(true)
    let draftWasApplied = false
    try {
      if (choice === 'apply') {
        await applyCorrectionDraft()
        draftWasApplied = true
      } else {
        setCorrectionDraft(null)
      }
      await performDestination(destination)
      setPendingDraftDestination(null)
    } catch (caught) {
      setError(message(caught))
      if (draftWasApplied || choice === 'discard') setPendingDraftDestination(null)
    } finally { setResolvingDraftDestination(false) }
  }

  async function resolveEvaluationDraftDestination(choice: EvaluationExitChoice) {
    const destination = pendingEvaluationDestination
    if (!destination) return
    if (choice === 'stay') {
      setPendingEvaluationDestination(null)
      return
    }
    const current = evaluationDraftRef.current
    if (current?.sessionId === selectedId.current) {
      const empty: SessionEvaluationDraft = {
        sessionId: current.sessionId,
        segmentationQuality: null,
        classificationQuality: null,
        comment: '',
      }
      evaluationDraftRef.current = empty
      setEvaluationDraft(empty)
    }
    setPendingEvaluationDestination(null)
    try { await performDestination(destination) }
    catch (caught) { setError(message(caught)) }
  }

  function currentEvaluationInput(sessionId: string): AnalyticsReviewEvaluationInput {
    const current = evaluationDraftRef.current
    return current?.sessionId === sessionId
      ? {
        segmentationQuality: current.segmentationQuality,
        classificationQuality: current.classificationQuality,
        comment: current.comment,
      }
      : { segmentationQuality: null, classificationQuality: null, comment: '' }
  }

  function updateEvaluationDraft(changes: Partial<AnalyticsReviewEvaluationInput>) {
    const sessionId = selectedId.current
    if (!sessionId) return
    const current = evaluationDraftRef.current
    const next: SessionEvaluationDraft = {
      sessionId,
      segmentationQuality: current?.sessionId === sessionId ? current.segmentationQuality : null,
      classificationQuality: current?.sessionId === sessionId ? current.classificationQuality : null,
      comment: current?.sessionId === sessionId ? current.comment : '',
      ...changes,
    }
    evaluationDraftRef.current = next
    setEvaluationDraft(next)
  }

  async function prepareFinalization(decision: AnalyticsReviewDecision) {
    const sessionId = selectedId.current
    const owner = metadataRef.current?.lecturer_id
    if (!sessionId || !owner) throw new Error('Wählen Sie eine Sitzung in einem initialisierten Arbeitsbereich aus.')
    setBusy(true)
    setError('')
    try {
      await autosaver.current.flush()
      const applied = await workspace.current.listApplied()
      if (workspace.current.workspacePersistenceState(applied.map(item => item.session_id)) !== 'saved') {
        throw new Error('Alle Sitzungen müssen gespeichert sein, bevor die Analytikprüfung abgeschlossen wird.')
      }
      const latest = await workspace.current.load(sessionId)
      if (!latest || latest.session_id !== sessionId) throw new Error('Die ausgewählte Sitzung ist nicht mehr vorhanden.')
      if (selectedId.current !== sessionId || metadataRef.current?.lecturer_id !== owner) {
        throw new Error('Die Arbeitsbereichsauswahl oder Bearbeitungsberechtigung hat sich geändert.')
      }
      if (latest.stage !== 'analytics_review' || latest.analytics_request?.state !== 'succeeded') {
        throw new Error('Nur eine erfolgreich analysierte Sitzung in der Prüfphase kann abgeschlossen werden.')
      }
      if (workspace.current.isAnalyticsRequestActive(sessionId)) {
        throw new Error('Für diese Sitzung ist noch eine Analytikanfrage aktiv.')
      }
      if (correctionDraftRef.current) throw new Error('Wenden Sie den Korrekturentwurf an, verwerfen Sie ihn oder bleiben Sie in der Prüfung.')
      setSession(latest)
      setSaveState(workspace.current.persistenceState(sessionId))
      if (!finalizationDialogReturnFocus.current && document.activeElement instanceof HTMLElement) {
        finalizationDialogReturnFocus.current = document.activeElement
      }
      setPendingFinalization({ sessionId, expectedRevision: latest.revision, decision, lecturerId: owner })
    } finally { setBusy(false) }
  }

  async function confirmFinalization() {
    const pending = pendingFinalization
    if (!pending || finalizing.current) return
    finalizing.current = true
    setFinalizingState(true)
    setBusy(true)
    setError('')
    try {
      const completed = await completeAnalyticsReview(workspace.current, autosaver.current, {
        sessionId: pending.sessionId,
        expectedRevision: pending.expectedRevision,
        decision: pending.decision,
        evaluation: currentEvaluationInput(pending.sessionId),
        timestamp: new Date().toISOString(),
        isContextCurrent: () => selectedId.current === pending.sessionId
          && metadataRef.current?.lecturer_id === pending.lecturerId
          && correctionDraftRef.current === null,
      })
      evaluationDraftRef.current = null
      setEvaluationDraft(null)
      try {
        await refresh(pending.sessionId)
        setNotice(completed.stage === 'analytics_confirmed'
          ? 'Die Analytikprüfung wurde bestätigt und lokal gespeichert.'
          : 'Die Analytikprüfung wurde abgelehnt und lokal gespeichert.')
      } catch (refreshError) {
        setError(`Der Abschluss ist lokal gespeichert, aber die Anzeige konnte nicht aktualisiert werden: ${message(refreshError)}`)
      }
      setPendingFinalization(null)
    } catch (caught) {
      let latest: ResearchSession | undefined
      try { latest = await workspace.current.load(pending.sessionId) }
      catch (recoveryError) {
        setError(`${message(caught)} Der aktuelle Abschlussstand konnte nicht geladen werden: ${message(recoveryError)}`)
        setPendingFinalization(null)
        return
      }
      const completionApplied = latest?.stage === 'analytics_confirmed' || latest?.stage === 'analytics_rejected'
      if (completionApplied) {
        evaluationDraftRef.current = null
        setEvaluationDraft(null)
        const persistenceState = workspace.current.persistenceState(pending.sessionId)
        try {
          await refresh(pending.sessionId)
          setNotice(persistenceState === 'saved'
            ? 'Der Abschluss ist lokal gespeichert, aber die Anzeige konnte erst nach einem erneuten Laden aktualisiert werden.'
            : 'Der vollständige Abschluss ist angewendet, aber noch nicht dauerhaft gespeichert. Speichern Sie exakt diesen Stand erneut oder erstellen Sie einen Notexport.')
        } catch (refreshError) {
          setError(`${message(caught)} Die Abschlussanzeige konnte nicht aktualisiert werden: ${message(refreshError)}`)
        }
      } else if (latest?.stage === 'analytics_review' && latest.revision !== pending.expectedRevision) {
        setSession(latest)
        setError('Die Sitzung wurde zwischenzeitlich geändert. Prüfen Sie den aktuellen Stand und öffnen Sie die Abschlussbestätigung erneut.')
      } else {
        setError(message(caught))
      }
      setPendingFinalization(null)
    } finally {
      finalizing.current = false
      setFinalizingState(false)
      setBusy(false)
    }
  }

  function cancelFinalization() {
    if (!finalizing.current) setPendingFinalization(null)
  }

  function requestSessionSelection(sessionId: string) {
    requestDestination({ kind: 'session', sessionId })
  }

  function requestReviewView(view: AnalyticsReviewView) {
    if (view === reviewView) return
    requestDestination({ kind: 'view', view })
  }

  function changeConsent(value: boolean) {
    consentRef.current = value
    setConsent(value)
  }

  function toggleBatchSelection(sessionId: string) {
    setBatchSelection(current => current.includes(sessionId)
      ? current.filter(id => id !== sessionId)
      : [...current, sessionId])
  }

  async function startIndividualGeneration(retry = false) {
    if (!session) return
    setError('')
    try {
      if (retry) await coordinator.current.retryGeneration(session.session_id)
      else await coordinator.current.startIndividual(session.session_id)
      await refresh()
    } catch (caught) {
      setError(message(caught))
    }
  }

  async function startBatchGeneration() {
    setError('')
    try {
      await coordinator.current.startBatch(batchSelection)
      await refresh()
    } catch (caught) {
      setError(message(caught))
    }
  }

  async function resumeGeneration() {
    setError('')
    try {
      await coordinator.current.resume()
      await refresh()
    } catch (caught) {
      setError(message(caught))
    }
  }

  async function retrySessionSave(sessionId: string) {
    setError('')
    try {
      await autosaver.current.retry(sessionId)
      await refresh()
      setNotice('Der exakte gespeicherte Arbeitsstand wurde erneut gesichert. Eine Analyseanfrage wird nicht automatisch gestartet; setzen Sie die Warteschlange ausdrücklich fort.')
    } catch (caught) {
      setError(message(caught))
    }
  }

  async function exportWorkspace(emergency = false) {
    setBusy(true)
    setError('')
    try {
      try { await autosaver.current.flush() }
      catch (caught) { if (!emergency) throw caught }
      const exported = parseWorkspaceExport(await workspace.current.exportWorkspace([], emergency))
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
      refreshCoordinator.current.clearIntendedSelection()
      await refresh()
      setNotice(outcome === 'identical'
        ? 'Der Arbeitsbereich ist identisch; es war kein Ersatz erforderlich.'
        : recovered.length ? 'Arbeitsbereich wiederhergestellt; unterbrochene Anfragen wurden als ungewiss markiert.' : 'Arbeitsbereich wiederhergestellt.')
      setError('')
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  async function testSyntheticAutosave() {
    setBusy(true)
    setError('')
    try {
      const bundle = createReflectionBundle([{ reflection_label: 'R001', prepared_text: 'Synthetischer Text für den isolierten Autosave-Test.' }])
      const prepared = createResearchSession(brandId<ResearchSession['lecturer_id']>('synthetic-test'), bundle.bundle_id, bundle.reflections[0])
      let persisted: ResearchSession | undefined
      const isolatedPersistence = {
        markUnsaved() {},
        async save(value: ResearchSession) { persisted = parseResearchSession(value) },
        async flush() {},
        async retry() {},
      }
      const isolatedAutosaver = createAutosaver(isolatedPersistence, 5)
      isolatedAutosaver.schedule({ ...prepared, revision: 1, updated_at: new Date().toISOString() })
      await new Promise(resolve => setTimeout(resolve, 20))
      if (!persisted || persisted.prepared_text !== prepared.prepared_text || persisted.revision !== 1) {
        throw new Error('Der isolierte Autosave-Test hat den synthetischen Stand nicht unverändert gespeichert.')
      }
      setNotice('Synthetischer Autosave erfolgreich. Der Test war isoliert im Arbeitsspeicher; echte Sitzungen und der vorbereitete Text wurden nicht verändert.')
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  const changedSinceExport = Boolean(metadata && hasChangesSinceWorkspaceExport(sessions, metadata.last_exported_revisions, metadata.last_exported_schema_version))
  const latestExport = metadata?.last_exported_at ? new Date(metadata.last_exported_at).toLocaleString('de-DE') : 'Noch kein Export'
  const workspaceSaveState = workspace.current.workspacePersistenceState(sessions.map(item => item.session_id))
  const hasCorrectionDraft = Boolean(correctionDraft)
  const activeEvaluationDraft = session && evaluationDraft?.sessionId === session.session_id
    ? evaluationDraft
    : session ? { sessionId: session.session_id, segmentationQuality: null, classificationQuality: null, comment: '' } : null
  const hasEvaluationDraft = Boolean(evaluationDraft
    && session?.session_id === evaluationDraft.sessionId
    && hasEvaluationDraftContent(evaluationDraft))
  const completedReviewEvaluations = session?.evaluations.filter(item => item.questionnaire_id === 'analytics_review') ?? []
  const reviewCompleted = session?.stage === 'analytics_confirmed' || session?.stage === 'analytics_rejected'
  useEffect(() => {
    if (workspaceSaveState === 'saved' && !hasCorrectionDraft && !hasEvaluationDraft) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [workspaceSaveState, hasCorrectionDraft, hasEvaluationDraft])

  const generationExclusions = Object.entries(generationProgress.exclusions).map(([id, reason]) => ({
    id,
    reflectionId: sessions.find(item => item.session_id === id)?.reflection_id ?? id,
    reason,
  }))
  const generationStateLabel = (item: SessionSummary) => {
    if (generationProgress.queueSessionIds.includes(item.session_id)
      && !generationProgress.completed.includes(item.session_id)
      && item.session_id !== generationProgress.currentSessionId) return 'Wartend'
    if (item.session_id === generationProgress.currentSessionId && generationProgress.running) return 'Ausstehend'
    return requestStateLabels[item.analyticsRequestState]
  }

  return <AppShell workflow="G1.1 workspace" onNavigate={handleAppNavigation}>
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
          <button disabled={!writable || busy || Boolean(pendingFinalization) || workspace.current.generationActive} onClick={() => requestDestination({ kind: 'import' })}>Reflexionspaket importieren</button>
          <input ref={bundleInput} hidden type="file" accept="application/json,.json" onChange={event => void importBundle(event)} />
          <button disabled={!writable || busy || Boolean(pendingFinalization)} onClick={() => requestDestination({ kind: 'export' })}>Arbeitsstand exportieren</button>
          <button disabled={!writable || busy || Boolean(pendingFinalization) || workspace.current.generationActive} onClick={() => requestDestination({ kind: 'restore' })}>Arbeitsstand wiederherstellen</button>
          <input ref={restoreInput} hidden type="file" accept="application/json,.json" onChange={event => void restoreWorkspace(event)} />
          <span>{changedSinceExport ? 'Export des aktuellen Stands empfohlen' : 'Export des aktuellen Stands initiiert'} · {latestExport} · Externe Sicherung nicht überprüft</span>
        </section>
        <section>
          <h2>Reflexionen</h2>
          {sessions.length
            ? <label>Sitzung auswählen <select value={session?.session_id ?? ''} onChange={event => requestSessionSelection(event.target.value)} disabled={!writable || busy || Boolean(pendingFinalization)}>
              <option value="">Keine Sitzung ausgewählt</option>
              {sessions.map(item => <option key={item.session_id} value={item.session_id}>{item.reflection_id} · {item.stage} · Revision {item.revision}</option>)}
            </select></label>
            : <p>Noch keine vorbereiteten Reflexionen importiert.</p>}
          {sessions.length > 0 && <fieldset className="g11-session-list">
            <legend>Reflexionen für die sequenzielle Analyse auswählen</legend>
            {sessions.map(item => <label key={item.session_id} className="g11-session-choice">
              <input
                type="checkbox"
                checked={batchSelection.includes(item.session_id)}
                onChange={() => toggleBatchSelection(item.session_id)}
                disabled={!writable || busy || Boolean(pendingFinalization)}
              />
              <span>
                {item.reflection_id} · {item.stage} · Analyse {generationStateLabel(item)} · {stateLabels[persistenceBySession[item.session_id] ?? item.persistenceState]}
              </span>
            </label>)}
            <button disabled={!writable || !consent || !batchSelection.length || generationProgress.running || coordinator.current.snapshot().paused || Boolean(correctionDraft) || Boolean(pendingFinalization)} onClick={() => void startBatchGeneration()}>
              Ausgewählte Reflexionen nacheinander analysieren
            </button>
          </fieldset>}
        </section>
        <section aria-label="Analytikgenerierung">
          <h2>Analytikgenerierung</h2>
          <label className="g11-consent">
            <input type="checkbox" checked={consent} onChange={event => changeConsent(event.target.checked)} disabled={Boolean(pendingFinalization)} />
            Ich stimme der externen Verarbeitung der ausgewählten vorbereiteten Reflexionstexte durch den Analysedienst zu. Diese Zustimmung gilt nur für diese Anwendungssitzung.
          </label>
          <p>Es werden nur Reflexionskennung und der unveränderte vorbereitete Text übertragen. Anfragen laufen einzeln und nacheinander; nach einem Neustart wird nichts automatisch erneut gesendet.</p>
          {session && <div>
            <p>Reflexion {session.reflection_id}: {requestStateLabels[session.analytics_request?.state ?? 'idle']} · {selectedEligibility?.eligible ? 'generierungsfähig' : selectedEligibility?.reason ?? 'Prüfung läuft'}</p>
            <button
              disabled={!writable || !consent || !selectedEligibility?.eligible || generationProgress.running || coordinator.current.snapshot().paused || Boolean(correctionDraft) || Boolean(pendingFinalization)}
              onClick={() => void startIndividualGeneration(session.analytics_request?.state === 'failed' || session.analytics_request?.state === 'interrupted')}
            >
              {session.analytics_request?.state === 'failed' || session.analytics_request?.state === 'interrupted'
                ? 'Fehlgeschlagene Analyse ausdrücklich erneut versuchen'
                : 'Analyse für diese Reflexion starten'}
            </button>
          </div>}
          {(generationProgress.running || generationProgress.paused || generationProgress.queueSessionIds.length > 0) && <div className="g11-generation-progress" role="status" aria-live="polite">
            <p>
              Warteschlange: {generationProgress.completed.length}/{generationProgress.queueSessionIds.length} abgeschlossen
              {generationProgress.currentSessionId
                ? ` · Aktiv: ${sessions.find(item => item.session_id === generationProgress.currentSessionId)?.reflection_id ?? generationProgress.currentSessionId}`
                : ''}
              {generationProgress.paused ? ' · angehalten' : ''}
            </p>
            <p>{generationProgress.message}</p>
            {generationProgress.running && <button disabled={Boolean(pendingFinalization)} onClick={() => coordinator.current.pause()}>Nach der aktiven Anfrage pausieren</button>}
            {generationProgress.paused && <button disabled={!writable || !consent || generationProgress.running || Boolean(correctionDraft) || Boolean(pendingFinalization)} onClick={() => void resumeGeneration()}>Warteschlange ausdrücklich fortsetzen</button>}
          </div>}
          {generationExclusions.length > 0 && <div role="status">
            <h3>Nicht generiert</h3>
            <ul>{generationExclusions.map(item => <li key={item.id}>{item.reflectionId}: {item.reason}</li>)}</ul>
          </div>}
        </section>
        {workspaceSaveState !== 'saved' && <section className="g11-warning" role="status" aria-live="polite">
          <h2>Speicherstatus des Arbeitsbereichs: {stateLabels[workspaceSaveState]}</h2>
          <ul>
            {sessions.filter(item => (persistenceBySession[item.session_id] ?? item.persistenceState) !== 'saved').map(item => {
              const status = persistenceBySession[item.session_id] ?? item.persistenceState
              return <li key={item.session_id}>
                {item.reflection_id}: {stateLabels[status]}
                {status === 'failed' && <button onClick={() => void retrySessionSave(item.session_id)}>Exakten Stand erneut speichern</button>}
              </li>
            })}
          </ul>
          <p>Speichern und erneutes Generieren sind getrennte Aktionen. Eine Speicherwiederholung sendet keine Anfrage.</p>
        </section>}
        <section className="g11-actions" aria-label="Autosave testen">
          <button disabled={!writable || busy} onClick={() => void testSyntheticAutosave()}>Synthetischen Autosave testen</button>
          <small>Testet das Speichern mit einer isolierten synthetischen Sitzung im Arbeitsspeicher. Es werden keine Forschungsdaten verändert.</small>
        </section>
        {session && <section className="g11-detail">
          <h2>Reflexion {session.reflection_id}</h2>
          {isAnalyticsReviewReadOnly(session) && <p role="status">Die historische Analyse enthält geänderten Reflexionstext und ist schreibgeschützt.</p>}
          <p>Arbeitsphase: {session.stage} · Analyse: {requestStateLabels[session.analytics_request?.state ?? 'idle']} · Feedback: {session.feedback_request?.state ?? 'idle'}</p>
          <pre>{displayReflection(session)}</pre>
          <label>Vorbereiteter Reflexionstext
            <textarea value={session.prepared_text} readOnly />
          </label>
          <label>Feedback
            <textarea value={typeof session.feedback?.draft === 'string' ? session.feedback.draft : session.feedback?.draft ? JSON.stringify(session.feedback.draft, null, 2) : typeof session.feedback?.original === 'string' ? session.feedback.original : session.feedback?.original ? JSON.stringify(session.feedback.original, null, 2) : ''} readOnly />
          </label>
          <p role="status">{stateLabels[saveState]}</p>
          {saveState !== 'saved' && <button disabled={!writable || busy} onClick={() => void retrySessionSave(session.session_id)}>Exakten Stand erneut speichern</button>}
        </section>}
        {session && <AnalyticsReviewPanel
          session={session}
          view={reviewView}
          draft={correctionDraft}
          writable={writable}
          persistenceReady={workspaceSaveState === 'saved'}
          busy={busy || resolvingDraftDestination || applyingCorrectionState}
          onViewChange={requestReviewView}
          onDraftChange={setCorrectionDraft}
          onError={caught => setError(message(caught))}
          onApply={() => void applyCurrentCorrection()}
        />}
        {session?.stage === 'analytics_review' && session.analytics_request?.state === 'succeeded' && activeEvaluationDraft && <>
          <section className="g11-evaluation" aria-labelledby="g11-evaluation-title">
            <h2 id="g11-evaluation-title">Rückblickende Bewertung der ursprünglichen Analytik</h2>
            <p>Die optionalen Antworten bewerten ausschließlich die ursprüngliche automatische Segmentierung und Klassifikation, nicht die korrigierte Arbeitsversion. Die Originalanalyse bleibt oben über „Original anzeigen“ zugänglich.</p>
            {completedReviewEvaluations.length > 0 && <div className="g11-evaluation-history" aria-label="Vorhandene historische Bewertungen">
              <h3>Vorhandene Bewertungseinträge (schreibgeschützt)</h3>
              {completedReviewEvaluations.map((item, index) => <EvaluationSummary key={`${item.timestamp}-${index}`} evaluation={item} index={index} />)}
            </div>}
            {reviewScaleQuestions.map(question => {
              const value = question.id === 'segmentation_quality'
                ? activeEvaluationDraft.segmentationQuality
                : activeEvaluationDraft.classificationQuality
              return <label key={question.id} htmlFor={`g11-${question.id}`}>
                {question.label}
                <select
                  id={`g11-${question.id}`}
                  value={value === null ? '' : String(value)}
                  disabled={!writable || busy || Boolean(pendingFinalization)}
                  onChange={event => {
                    const rating = event.target.value ? Number(event.target.value) : null
                    if (question.id === 'segmentation_quality') updateEvaluationDraft({ segmentationQuality: rating })
                    else updateEvaluationDraft({ classificationQuality: rating })
                  }}
                >
                  <option value="">Keine Angabe</option>
                  {Array.from({ length: question.scale.max - question.scale.min + 1 }, (_, index) => question.scale.min + index)
                    .map(rating => <option value={rating} key={rating}>{rating} · {question.scale.labels[String(rating)]}</option>)}
                </select>
              </label>
            })}
            <label htmlFor="g11-analytics-review-comment">{reviewCommentQuestion.label}
              <textarea
                id="g11-analytics-review-comment"
                value={activeEvaluationDraft.comment}
                disabled={!writable || busy || Boolean(pendingFinalization)}
                onChange={event => updateEvaluationDraft({ comment: event.target.value })}
              />
            </label>
            <p aria-live="polite">
              {Array.from(activeEvaluationDraft.comment).length} / 5000 Unicode-Codepoints
              {Array.from(activeEvaluationDraft.comment).length > 5000 ? ' · Bitte kürzen Sie den Kommentar; er wird nicht automatisch abgeschnitten.' : ''}
            </p>
            <h3>Abschlussentscheidung</h3>
            <p>Bestätigen Sie nur, wenn die Analytik überprüft wurde. Eine Bestätigung ist auch ohne Korrekturen und bei verbleibender Unsicherheit möglich. Erhebliche Fehler in der Reflexionsvorbereitung erfordern eine Ablehnung. Bei möglichen Datenschutzproblemen stoppen Sie die weitere Verarbeitung und folgen Sie dem geltenden Verfahren.</p>
            <p>Bestätigung oder Ablehnung ist endgültig. Sie können die Entscheidung aufschieben, indem Sie in dieser Prüfphase bleiben.</p>
            <div className="g11-finalization-actions">
              <button
                type="button"
                disabled={!writable || busy || workspaceSaveState !== 'saved' || Boolean(pendingFinalization)}
                onClick={event => {
                  finalizationDialogReturnFocus.current = event.currentTarget
                  void requestDestination({ kind: 'finalize', decision: 'confirm' })
                }}
              >Analytik bestätigen</button>
              <button
                type="button"
                disabled={!writable || busy || workspaceSaveState !== 'saved' || Boolean(pendingFinalization)}
                onClick={event => {
                  finalizationDialogReturnFocus.current = event.currentTarget
                  void requestDestination({ kind: 'finalize', decision: 'reject' })
                }}
              >Analytik ablehnen</button>
            </div>
            {workspaceSaveState !== 'saved' && <p role="status">Die Entscheidung ist gesperrt, bis alle Arbeitsstände im Arbeitsbereich gespeichert sind.</p>}
          </section>
        </>}
        {session && reviewCompleted && <section className="g11-completed-review" aria-labelledby="g11-completed-review-title">
          <h2 id="g11-completed-review-title" ref={completedReviewHeading} tabIndex={-1}>
            Analytikprüfung {session.stage === 'analytics_confirmed' ? 'bestätigt' : 'abgelehnt'}
          </h2>
          <p>
            {saveState === 'saved'
              ? 'Der Abschluss ist lokal gespeichert.'
              : 'Der vollständige Abschluss ist angewendet, aber noch nicht dauerhaft gespeichert.'}
          </p>
          {saveState !== 'saved' && <button disabled={!writable || busy} onClick={() => void retrySessionSave(session.session_id)}>
            Exakten vollständigen Abschluss erneut speichern
          </button>}
          <h3>Bewertung (schreibgeschützt)</h3>
          {completedReviewEvaluations.length
            ? completedReviewEvaluations.map((item, index) => <EvaluationSummary key={`${item.timestamp}-${index}`} evaluation={item} index={index} />)
            : <p>Für diesen historischen Abschluss ist kein Bewertungseintrag vorhanden.</p>}
        </section>}
      </>}
      {pendingDraftDestination && correctionDraft && <div className="g11-draft-dialog-backdrop">
        <section
          className="g11-draft-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="g11-draft-dialog-title"
          aria-describedby="g11-draft-dialog-description"
          onKeyDown={event => {
            if (event.key === 'Escape' && !resolvingDraftDestination) {
              event.preventDefault()
              void resolveDraftDestination('stay')
            } else if (event.key === 'Tab') {
              const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
              if (!buttons.length) return
              const first = buttons[0]
              const last = buttons[buttons.length - 1]
              const active = event.currentTarget.ownerDocument.activeElement
              if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
                event.preventDefault()
                first.focus()
              }
            }
          }}
        >
          <h2 id="g11-draft-dialog-title">Nicht gespeicherten Korrekturentwurf verlassen?</h2>
          <p id="g11-draft-dialog-description">Wenden Sie den Entwurf an, verwerfen Sie ihn oder bleiben Sie hier. Der Entwurf selbst wird nicht gespeichert.</p>
          <div className="g11-draft-dialog-actions">
            <button type="button" disabled={resolvingDraftDestination} onClick={() => void resolveDraftDestination('apply')}>Anwenden</button>
            <button type="button" disabled={resolvingDraftDestination} onClick={() => void resolveDraftDestination('discard')}>Verwerfen</button>
            <button ref={stayWithDraftButton} type="button" disabled={resolvingDraftDestination} onClick={() => void resolveDraftDestination('stay')}>Hier bleiben</button>
          </div>
        </section>
      </div>}
      {pendingEvaluationDestination && <div className="g11-draft-dialog-backdrop">
        <section
          className="g11-draft-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="g11-evaluation-dialog-title"
          aria-describedby="g11-evaluation-dialog-description"
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault()
              void resolveEvaluationDraftDestination('stay')
            } else if (event.key === 'Tab') {
              const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
              if (!buttons.length) return
              const first = buttons[0]
              const last = buttons[buttons.length - 1]
              const active = event.currentTarget.ownerDocument.activeElement
              if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
                event.preventDefault()
                first.focus()
              }
            }
          }}
        >
          <h2 id="g11-evaluation-dialog-title">Unfertige Bewertung verlassen?</h2>
          <p id="g11-evaluation-dialog-description">Die Antworten sind nur vorübergehend in diesem Fenster gespeichert und werden nicht exportiert. Verwerfen Sie sie ausdrücklich oder bleiben Sie in der Prüfung.</p>
          <div className="g11-draft-dialog-actions">
            <button type="button" onClick={() => void resolveEvaluationDraftDestination('discard')}>Bewertung verwerfen und fortfahren</button>
            <button ref={stayWithEvaluationButton} type="button" onClick={() => void resolveEvaluationDraftDestination('stay')}>Hier weiter prüfen</button>
          </div>
        </section>
      </div>}
      {pendingFinalization && <div className="g11-draft-dialog-backdrop">
        <section
          className="g11-draft-dialog g11-finalization-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="g11-finalization-dialog-title"
          aria-describedby="g11-finalization-dialog-description"
          onKeyDown={event => {
            if (event.key === 'Escape' && !finalizing.current) {
              event.preventDefault()
              cancelFinalization()
            } else if (event.key === 'Tab') {
              const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
              if (!buttons.length) return
              const first = buttons[0]
              const last = buttons[buttons.length - 1]
              const active = event.currentTarget.ownerDocument.activeElement
              if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
                event.preventDefault()
                first.focus()
              }
            }
          }}
        >
          <h2 id="g11-finalization-dialog-title">
            {pendingFinalization.decision === 'confirm' ? 'Analytik endgültig bestätigen?' : 'Analytik endgültig ablehnen?'}
          </h2>
          <p id="g11-finalization-dialog-description">
            {pendingFinalization.decision === 'confirm'
              ? 'Die überprüfte Original- oder Arbeitsanalytik wird bestätigt. Diese Entscheidung kann nicht rückgängig gemacht werden.'
              : 'Die Analytik wird abgelehnt; für diese Sitzung kann keine Feedbackgenerierung beginnen. Diese Entscheidung kann nicht rückgängig gemacht werden.'}
          </p>
          <p>Die Bewertung wird gemeinsam mit dieser Entscheidung gespeichert. Bei einem Speicherfehler bleibt der vollständige Abschluss als ungespeicherter Arbeitsstand erhalten.</p>
          <div className="g11-draft-dialog-actions">
            <button ref={cancelFinalizationButton} type="button" disabled={finalizingState} onClick={cancelFinalization}>Abbrechen</button>
            <button type="button" disabled={finalizingState || busy} onClick={() => void confirmFinalization()}>
              {finalizingState ? 'Abschluss wird gespeichert …' : pendingFinalization.decision === 'confirm' ? 'Ja, Analytik bestätigen' : 'Ja, Analytik ablehnen'}
            </button>
          </div>
        </section>
      </div>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="g11-error" role="alert">{error}</p>}
      {workspaceSaveState !== 'saved' && <button disabled={busy} onClick={() => requestDestination({ kind: 'emergency-export' })}>Notexport aller betroffenen Arbeitsstände</button>}
    </main>
  </AppShell>
}

function hasEvaluationDraftContent(draft: AnalyticsReviewEvaluationInput): boolean {
  return draft.segmentationQuality !== null
    || draft.classificationQuality !== null
    || draft.comment.length > 0
}

function EvaluationSummary({ evaluation, index }: { evaluation: Evaluation; index: number }) {
  const summary = createAnalyticsReviewEvaluationSummary(evaluation)
  const status = evaluation.status === 'submitted'
    ? 'Eingereicht'
    : evaluation.status === 'skipped' ? 'Übersprungen' : 'Entwurf'
  return <section className="g11-evaluation-summary">
    <h4>Eintrag {index + 1} · {status} · Version {evaluation.questionnaire_version}</h4>
    {evaluation.status === 'skipped' && <p>Es wurden keine Bewertung oder kein nichtleerer Kommentar abgegeben.</p>}
    {summary.scaleItems.map((item, questionIndex) => <p key={`${questionIndex}-${item.label}`}>
      {item.label} {item.value}
    </p>)}
    <p>{summary.commentLabel}</p>
    <pre>{summary.comment ?? 'Kein Kommentar'}</pre>
    <p>Erfasst: <time dateTime={summary.timestamp}>{new Date(summary.timestamp).toLocaleString('de-DE')}</time></p>
    <p>Bezieht sich auf Analytik Revision 0.</p>
  </section>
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
