import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { AppShell, type DemoSection } from './AppShell'
import { createAutosaver, createWorkspaceRefreshCoordinator, G11Workspace, hasChangesSinceWorkspaceExport, MAX_WORKSPACE_EXPORT_BYTES, parseWorkspaceExport, serializeWorkspaceExport, WorkspaceExportTooLargeError, workspaceExportByteLength, type PersistenceState, type ResearchSession, type WorkspaceExport } from './g11Workspace'
import { WorkspaceExportEligibilityError } from './workspaceExportEligibility'
import { AnalyticsGenerationCoordinator, type AnalyticsEligibility, type GenerationProgress } from './analyticsGeneration'
import { PairedFeedbackGenerationCoordinator, type FeedbackEligibility, type FeedbackGenerationProgress } from './feedbackGeneration'
import {
  countSelectedFeedbackConditionTasks,
  createFeedbackBatchSummary,
  createFeedbackPairPresentation,
  feedbackPresentationNeedsAttention,
  feedbackQueueTaskLabel,
  feedbackFailureGuidance,
  hasPairedFeedbackCounts,
} from './feedbackGenerationPresentation'
import { isAnalyticsReviewReadOnly, type Evaluation } from './researchContracts'
import analyticsReviewQuestionnaire from '../questionnaires/g1.1/analytics-review-1.1.0.json'
import AnalyticsReviewPanel from './AnalyticsReviewPanel'
import { analyticsForReview, applyCorrectionDraftToWorkspace, type AnalyticsReviewDraft, type AnalyticsReviewView } from './analyticsReviewDraft'
import { completeAnalyticsReview, type AnalyticsReviewDecision, type AnalyticsReviewEvaluationInput } from './analyticsReviewCompletion'
import {
  analyticsFailureGuidance,
  createAnalyticsReviewEvaluationSummary,
  createCurrentGenerationOutcomeSessionIds,
  createGenerationOutcomeSummary,
  createReflectionDisplayLabels,
} from './analyticsReviewPresentation'
import { consumeWorkspaceTransferReceipt, localTransferReceiptStorage } from './preparationFinalization'
import { PreparationStore } from './preparationPersistence'
import { createFeedbackReviewWorkflow } from './feedbackReviewWorkflow'
import FeedbackReviewWorkbench from './FeedbackReviewWorkbench'
import FeedbackLetterEditor from './FeedbackLetterEditor'
import G11Export from './G11Export'
import type { FeedbackLetterConfiguration } from './feedbackLetterConfiguration'
import { canDiscloseToStudents, canProcessExternally, canReviewResearch } from './workspaceAuthorizations'
import { isDemoBuild } from './demoMode'
import { demoBundle } from './demoFixtures'
import { generateDemoAnalytics, generateDemoFeedback } from './demoGeneration'
import { createDemoBackup, parseDemoBackup } from './demoBackup'
import { createDemoInitialWorkspace } from './demoInitialWorkspace'
import './G11Workbench.css'

type DraftDestination =
  | { kind: 'session'; sessionId: string }
  | { kind: 'view'; view: AnalyticsReviewView }
  | { kind: 'review-step'; step: 'review' | 'completion' }
  | { kind: 'route'; href: string }
  | { kind: 'workspace-section'; section: 'analysis' | 'export' }
  | { kind: 'demo-section'; section: DemoSection }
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

type SessionSummary = Pick<ResearchSession, 'session_id' | 'reflection_id' | 'reflection_label' | 'bundle_id' | 'bundle_position' | 'created_at' | 'stage' | 'revision'> & {
  analyticsRequestState: NonNullable<ResearchSession['analytics_request']>['state']
  analyticsAttemptId: string | null
  analyticsErrorCategory: string | null
  persistenceState: PersistenceState
}

type AnalyticsStatusFilter = 'all' | 'needs-analysis' | 'review' | 'completed' | 'attention'
type FeedbackStatusFilter = 'all' | 'needs-feedback' | 'pair-progress' | 'pair-ready' | 'attention'
type GenerationTask = 'analytics' | 'feedback'

const stateLabels: Record<PersistenceState, string> = {
  unsaved: 'Änderungen noch nicht gespeichert',
  saving: 'Änderungen werden gespeichert',
  saved: 'Lokal gespeichert',
  failed: 'Speichern fehlgeschlagen',
}

const feedbackRefreshError = 'Der Feedbackstatus konnte nicht sicher aktualisiert werden. Laden Sie den Arbeitsbereich erneut.'
const generationActionBusyError = 'Eine Generierungsaktion läuft bereits. Warten Sie, bis die aktive Aktion abgeschlossen ist.'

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

const reviewScaleQuestions = analyticsReviewQuestionnaire.items.slice(0, 2) as Array<{
  id: 'segmentation_quality' | 'classification_quality'
  label: string
  type: 'scale'
  scale: { min: number; max: number; labels: Record<string, string> }
}>
const reviewCommentQuestion = analyticsReviewQuestionnaire.items[2]

export default function G11Workbench() {
  const [workspaceSection, setWorkspaceSection] = useState<'preparation' | 'analysis' | 'export'>(
    () => isDemoBuild ? 'preparation' : new URLSearchParams(window.location.search).get('view') === 'export' ? 'export' : 'analysis',
  )
  const statuses = useRef(new Map<string, PersistenceState>())
  const [persistenceBySession, setPersistenceBySession] = useState<Record<string, PersistenceState>>({})
  const [generationProgress, setGenerationProgress] = useState<GenerationProgress>({
    running: false, paused: false, queueSessionIds: [], currentSessionId: null, completed: [], exclusions: {}, message: '',
  })
  const [consent, setConsent] = useState(false)
  const consentRef = useRef(false)
  const [externalConsent, setExternalConsent] = useState(false)
  const externalConsentRef = useRef(false)
  const [exportConsent, setExportConsent] = useState(false)
  const exportConsentRef = useRef(false)
  const authorizations = () => ({
    research: consentRef.current, external: externalConsentRef.current, student: exportConsentRef.current,
  })
  const currentAuthorizations = { research: consent, external: externalConsent, student: exportConsent }
  const externalAllowed = canProcessExternally(currentAuthorizations)
  const reviewAllowed = canReviewResearch(currentAuthorizations)
  const disclosureEpoch = useRef(0)
  const preparationComplete = useRef(!isDemoBuild && new URLSearchParams(window.location.search).get('preparationComplete') === '1')
  const [batchSelection, setBatchSelection] = useState<ResearchSession['session_id'][]>([])
  const [feedbackBatchSelection, setFeedbackBatchSelection] = useState<ResearchSession['session_id'][]>([])
  const [batchEligibility, setBatchEligibility] = useState<Record<string, AnalyticsEligibility>>({})
  const [feedbackBatchEligibility, setFeedbackBatchEligibility] = useState<Record<string, FeedbackEligibility>>({})
  const [analyticsStatusFilter, setAnalyticsStatusFilter] = useState<AnalyticsStatusFilter>('all')
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState<FeedbackStatusFilter>('all')
  const [generationTask, setGenerationTask] = useState<GenerationTask>('analytics')
  const [reviewWorkbenchOpen, setReviewWorkbenchOpen] = useState(false)
  const reviewFlush = useRef<(action: () => Promise<void>) => Promise<void>>(async action => action())
  const reviewedSessionId = useRef<string | null>(null)
  const [generationPreparing, setGenerationPreparing] = useState(false)
  const generationActionOwner = useRef<symbol | null>(null)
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
    void refresh().catch(() => setError('Der Arbeitsbereich konnte nach einer Änderung nicht sicher aktualisiert werden. Laden Sie ihn erneut.'))
  }))
  const refreshCoordinator = useRef(createWorkspaceRefreshCoordinator(workspace.current))
  const autosaver = useRef(createAutosaver(workspace.current))
  const feedbackReviewWorkflow = useRef(createFeedbackReviewWorkflow(workspace.current, {
    currentSessionId: () => selectedId.current,
    currentLecturerId: () => metadataRef.current?.lecturer_id ?? null,
    hasResearchConsent: () => canReviewResearch(authorizations()),
    flushPendingAutosave: () => autosaver.current.flush(),
  }))
  const coordinator = useRef(new AnalyticsGenerationCoordinator(workspace.current, {
    ...(isDemoBuild ? { generate: generateDemoAnalytics } : {}),
    hasConsent: () => canProcessExternally(authorizations()),
    onChange: setGenerationProgress,
  }))
  const [feedbackProgress, setFeedbackProgress] = useState<FeedbackGenerationProgress>({
    running: false,
    paused: false,
    selectedSessionIds: [],
    queueSessionIds: [],
    queueConditions: [],
    currentSessionId: null,
    currentCondition: null,
    outcomes: [],
    exclusions: {},
    message: '',
  })
  const feedbackCoordinator = useRef(new PairedFeedbackGenerationCoordinator(workspace.current, {
    ...(isDemoBuild ? { generate: generateDemoFeedback } : {}),
    hasConsent: () => canProcessExternally(authorizations()),
    onChange: setFeedbackProgress,
  }))
  const feedbackRemainingTasks = feedbackCoordinator.current.remainingTasks
  const feedbackHasLiveQueue = feedbackCoordinator.current.hasLiveQueue
  const [metadata, setMetadata] = useState<Awaited<ReturnType<G11Workspace['metadata']>>>()
  const metadataRef = useRef(metadata)
  metadataRef.current = metadata
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [appliedSessions, setAppliedSessions] = useState<ResearchSession[]>([])
  const [persistedSessions, setPersistedSessions] = useState<ResearchSession[]>([])
  const [session, setSession] = useState<ResearchSession | null>(null)
  const [reviewView, setReviewView] = useState<AnalyticsReviewView>('original')
  const [reviewStep, setReviewStep] = useState<'review' | 'completion'>('review')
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
  const [demoReady, setDemoReady] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [exportSizeWarning, setExportSizeWarning] = useState('')
  const [busy, setBusy] = useState(false)

  const registerReviewFlush = useCallback((callback: (action: () => Promise<void>) => Promise<void>) => {
    reviewFlush.current = callback
  }, [])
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
    if (metadataRef.current && snapshot.metadata?.lecturer_id !== metadataRef.current.lecturer_id) resetAuthorizations()
    if (!snapshot.metadata) {
      setMetadata(undefined)
      setSessions([])
      setAppliedSessions([])
      setPersistedSessions([])
      setSession(null)
      selectedId.current = null
      setSaveState('saved')
      return
    }
    const summaries = snapshot.sessions.map(({ session_id, reflection_id, reflection_label, bundle_id, bundle_position, created_at, stage, revision, analytics_request }) => ({
      session_id,
      reflection_id,
      reflection_label,
      bundle_id,
      bundle_position,
      created_at,
      stage,
      revision,
      analyticsRequestState: analytics_request?.state ?? 'idle',
      analyticsAttemptId: analytics_request?.attempt_id ?? null,
      analyticsErrorCategory: analytics_request?.safe_error_category ?? null,
      persistenceState: workspace.current.persistenceState(session_id),
    }))
    const id = snapshot.selectedSessionId
    setAppliedSessions(snapshot.sessions)
    setPersistedSessions(snapshot.persistedSessions)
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
  }, [session?.session_id, session?.revision, session?.stage, consent, externalConsent, writable, saveState, persistenceBySession])

  useEffect(() => {
    let active = true
    if (!metadata || !sessions.length) {
      setBatchEligibility({})
      return () => { active = false }
    }
    void Promise.all(sessions.map(async item => [item.session_id, await coordinator.current.eligibility(item.session_id)] as const))
      .then(entries => {
        if (active) setBatchEligibility(Object.fromEntries(entries))
      })
      .catch(caught => {
        if (active) setError(message(caught))
      })
    return () => { active = false }
  }, [metadata?.lecturer_id, sessions, consent, externalConsent, writable, persistenceBySession])

  useEffect(() => {
    let active = true
    if (!metadata || !sessions.length) {
      setFeedbackBatchEligibility({})
      return () => { active = false }
    }
    void Promise.all(sessions.map(async item => [
      item.session_id,
      await feedbackCoordinator.current.eligibility(item.session_id),
    ] as const))
      .then(entries => {
        if (active) setFeedbackBatchEligibility(Object.fromEntries(entries))
      })
      .catch(() => {
        if (active) setError('Die Feedbackberechtigung konnte nicht sicher geprüft werden. Prüfen Sie den Speicherstatus und laden Sie den Arbeitsbereich erneut.')
      })
    return () => { active = false }
  }, [metadata?.lecturer_id, sessions, consent, externalConsent, writable, persistenceBySession])

  useEffect(() => {
    setReviewView(session?.analytics?.reviewed ? 'working' : 'original')
  }, [session?.session_id])

  useEffect(() => {
    setReviewStep(session?.stage === 'analytics_confirmed'
      || session?.stage === 'analytics_rejected'
      || session?.stage === 'feedback_review'
      ? 'completion'
      : 'review')
  }, [session?.session_id, session?.stage])

  useEffect(() => {
    if (!session) {
      reviewedSessionId.current = null
      return
    }
    if (reviewedSessionId.current === session.session_id) return
    reviewedSessionId.current = session.session_id
    setReviewWorkbenchOpen(session.feedback?.format === 'paired_document_generation'
      && Boolean(session.feedback.review))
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
      const completed = session?.stage === 'analytics_confirmed'
        || session?.stage === 'analytics_rejected'
        || session?.stage === 'feedback_review'
      if (completed) completedReviewHeading.current?.focus()
      else finalizationDialogReturnFocus.current?.focus()
      finalizationDialogReturnFocus.current = null
      finalizationDialogWasOpen.current = false
    }
  }, [pendingFinalization, session?.stage])

  async function takeLock() {
    refreshCoordinator.current.invalidate()
    setWritable(false)
    setError('')
    let acquired = false
    try {
      acquired = await workspace.current.acquireEditing()
      if (!acquired) {
        await refresh()
        if (isDemoBuild) setDemoReady(true)
        setNotice('Der Arbeitsbereich ist bereits in einem anderen Fenster geöffnet. Schließen Sie dieses Fenster, bevor Sie die Bearbeitung hier fortsetzen.')
        return false
      }
      const recovered = await workspace.current.recover()
      await refresh()
      if (isDemoBuild) setDemoReady(true)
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
    refreshCoordinator.current.invalidate()
    setError('')
    setBusy(true)
    try {
      if (isDemoBuild && await workspace.current.metadata()) {
        await refresh()
        setNotice('Ein vorhandener Demo-Arbeitsbereich bleibt unverändert.')
        return
      }
      if (isDemoBuild) await workspace.current.restore(await createDemoInitialWorkspace(), false)
      const meta = isDemoBuild ? await workspace.current.metadata() : await workspace.current.initialize(lecturerId.trim())
      if (!meta) throw new Error('Der Arbeitsbereich konnte nicht initialisiert werden.')
      setMetadata(meta)
      await refresh()
      if (isDemoBuild) setWorkspaceSection('analysis')
      setNotice('Arbeitsbereich initialisiert. Lokale Speicherung schützt nicht vor Browserdatenlöschung oder Geräteausfall.')
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  async function resetDemo() {
    if (!window.confirm('Alle gespeicherten Demo-Daten dieses Arbeitsbereichs löschen? Diese Aktion kann nicht rückgängig gemacht werden.')) return
    setBusy(true)
    setError('')
    try {
      await autosaver.current.flush()
      await workspace.current.resetDemo()
      resetAuthorizations()
      refreshCoordinator.current.clearIntendedSelection()
      refreshCoordinator.current.invalidate()
      await refresh()
      setNotice('Der Demo-Arbeitsbereich wurde gelöscht.')
    } catch (caught) { setError(message(caught)) }
    finally { setBusy(false) }
  }

  async function importBundle(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    refreshCoordinator.current.invalidate()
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
    setNotice(current => current.startsWith('Die Reflexionen wurden erfolgreich') ? '' : current)
    const previousId = selectedId.current
    const requestedId = id || null
    setBusy(true)
    try {
      await reviewFlush.current(async () => {
        await autosaver.current.flush()
        refreshCoordinator.current.setIntendedSelection(requestedId)
        await workspace.current.select(requestedId)
        await refresh()
      })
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
      || destination.kind === 'workspace-section'
      || destination.kind === 'demo-section'
      || destination.kind === 'import'
      || destination.kind === 'restore'
      || (destination.kind === 'review-step' && destination.step === 'review')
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
    if (destination.kind === 'review-step') {
      setReviewStep(destination.step)
      return
    }
    if (destination.kind === 'demo-section') {
      const task = destination.section === 'analysis' ? 'analytics'
        : destination.section === 'feedback' ? 'feedback' : null
      if (task && task !== generationTask && (generationPreparing || workspace.current.generationActive)) {
        throw new Error('Die Aufgabenwahl ist gesperrt, bis die aktive Warteschlange abgeschlossen oder ausdrücklich fortgesetzt wurde.')
      }
      await reviewFlush.current(async () => {
        await autosaver.current.flush()
        if (workspace.current.workspacePersistenceState(sessions.map(item => item.session_id)) !== 'saved') {
          throw new Error('Der Arbeitsstand ist noch nicht gespeichert. Beheben Sie den Speicherstatus, bevor Sie fortfahren.')
        }
        if (task) setGenerationTask(task)
        setWorkspaceSection(task ? 'analysis' : destination.section === 'export' ? 'export' : 'preparation')
      })
      return
    }
    if (destination.kind === 'workspace-section') {
      if (destination.section === 'analysis') {
        setWorkspaceSection('analysis')
        return
      }
      await reviewFlush.current(async () => {
        await autosaver.current.flush()
        if (workspace.current.workspacePersistenceState(sessions.map(item => item.session_id)) !== 'saved') {
          throw new Error('Der Arbeitsstand ist noch nicht gespeichert. Beheben Sie den Speicherstatus, bevor Sie fortfahren.')
        }
        setWorkspaceSection(destination.section)
      })
      return
    }
    if (destination.kind === 'route' || destination.kind === 'import' || destination.kind === 'restore') {
      await reviewFlush.current(async () => {
        await autosaver.current.flush()
        if (workspace.current.workspacePersistenceState(sessions.map(item => item.session_id)) !== 'saved') {
          throw new Error('Der Arbeitsstand ist noch nicht gespeichert. Beheben Sie den Speicherstatus, bevor Sie fortfahren.')
        }
        if (destination.kind === 'route') window.location.assign(destination.href)
        else if (destination.kind === 'import') bundleInput.current?.click()
        else restoreInput.current?.click()
      })
      return
    }
    if (destination.kind === 'export') {
      await reviewFlush.current(() => exportWorkspace())
      return
    }
    if (destination.kind === 'emergency-export') {
      await exportWorkspace(true)
    } else if (destination.kind === 'finalize') {
      await prepareFinalization(destination.decision)
    }
  }

  function handleAppNavigation(href: string) {
    if (pendingFinalization) return false
    if (reviewWorkbenchOpen) {
      requestDestination({ kind: 'route', href })
      return false
    }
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
    if (!value && consentRef.current) disclosureEpoch.current++
    consentRef.current = value
    setConsent(value)
  }

  function changeExportConsent(value: boolean) {
    if (!value && exportConsentRef.current) disclosureEpoch.current++
    exportConsentRef.current = value
    setExportConsent(value)
  }

  function changeExternalConsent(value: boolean) {
    externalConsentRef.current = value
    setExternalConsent(value)
  }

  function resetAuthorizations() {
    changeConsent(false)
    changeExternalConsent(false)
    changeExportConsent(false)
  }

  function toggleBatchSelection(sessionId: ResearchSession['session_id']) {
    setBatchSelection(current => current.includes(sessionId)
      ? current.filter(id => id !== sessionId)
      : [...current, sessionId])
  }

  function toggleEligibleBatchSelection() {
    const eligibleIds = sessions
      .filter(item => batchEligibility[item.session_id]?.eligible)
      .map(item => item.session_id)
    if (eligibleIds.length && eligibleIds.every(id => batchSelection.includes(id))) {
      setBatchSelection(current => current.filter(id => !eligibleIds.includes(id)))
    } else {
      setBatchSelection(current => [...new Set([...current, ...eligibleIds])])
    }
  }

  function toggleFeedbackBatchSelection(sessionId: ResearchSession['session_id']) {
    setFeedbackBatchSelection(current => current.includes(sessionId)
      ? current.filter(id => id !== sessionId)
      : [...current, sessionId])
  }

  function toggleEligibleFeedbackSelection() {
    const eligibleIds = sessions
      .filter(item => feedbackBatchEligibility[item.session_id]?.eligible)
      .map(item => item.session_id)
    if (eligibleIds.length && eligibleIds.every(id => feedbackBatchSelection.includes(id))) {
      setFeedbackBatchSelection(current => current.filter(id => !eligibleIds.includes(id)))
    } else {
      setFeedbackBatchSelection(current => [...new Set([...current, ...eligibleIds])])
    }
  }

  async function selectGenerationTask(task: GenerationTask) {
    if (generationPreparing || workspace.current.generationActive) return
    try {
      await reviewFlush.current(async () => { setGenerationTask(task) })
    } catch (caught) {
      setError(message(caught))
    }
  }

  function beginGenerationAction(): symbol | null {
    if (generationActionOwner.current) {
      setError(generationActionBusyError)
      return null
    }
    const owner = Symbol('generation-action')
    generationActionOwner.current = owner
    setGenerationPreparing(true)
    setError('')
    return owner
  }

  function finishGenerationAction(owner: symbol) {
    if (generationActionOwner.current !== owner) return
    generationActionOwner.current = null
    setGenerationPreparing(false)
  }

  async function startIndividualGeneration(retry = false) {
    if (!session) return
    const owner = beginGenerationAction()
    if (!owner) return
    try {
      if (retry) await coordinator.current.retryGeneration(session.session_id)
      else await coordinator.current.startIndividual(session.session_id)
      await refresh()
    } catch (caught) {
      setError(message(caught))
    } finally {
      finishGenerationAction(owner)
    }
  }

  async function startBatchGeneration() {
    const owner = beginGenerationAction()
    if (!owner) return
    try {
      await coordinator.current.startBatch(batchSelection)
      await refresh()
    } catch (caught) {
      setError(message(caught))
    } finally {
      finishGenerationAction(owner)
    }
  }

  async function startFeedbackIndividual() {
    if (!session) return
    const owner = beginGenerationAction()
    if (!owner) return
    try {
      try {
        const hasPriorAttempt = session.feedback?.format === 'paired_document_generation'
          && Object.values(session.feedback.conditions).some(condition => condition.attempt_ids.length > 0)
        if (hasPriorAttempt) await feedbackCoordinator.current.retryGeneration(session.session_id)
        else await feedbackCoordinator.current.startIndividual(session.session_id)
      } catch (caught) {
        setError(message(caught))
        return
      }
      try {
        await refresh()
      } catch {
        setError(feedbackRefreshError)
      }
    } finally {
      finishGenerationAction(owner)
    }
  }

  async function startFeedbackBatch() {
    const owner = beginGenerationAction()
    if (!owner) return
    try {
      try {
        await feedbackCoordinator.current.startBatch(feedbackBatchSelection)
      } catch (caught) {
        setError(message(caught))
        return
      }
      try {
        await refresh()
      } catch {
        setError(feedbackRefreshError)
      }
    } finally {
      finishGenerationAction(owner)
    }
  }

  async function resumeGeneration() {
    const owner = beginGenerationAction()
    if (!owner) return
    try {
      await coordinator.current.resume()
      await refresh()
    } catch (caught) {
      setError(message(caught))
    } finally {
      finishGenerationAction(owner)
    }
  }

  async function resumeFeedbackGeneration() {
    const owner = beginGenerationAction()
    if (!owner) return
    try {
      try {
        await feedbackCoordinator.current.resume()
      } catch (caught) {
        setError(message(caught))
        return
      }
      try {
        await refresh()
      } catch {
        setError(feedbackRefreshError)
      }
    } finally {
      finishGenerationAction(owner)
    }
  }

  async function retrySessionSave(sessionId: string) {
    setError('')
    try {
      await autosaver.current.retry(sessionId)
    } catch (caught) {
      setError(generationTask === 'feedback'
        ? 'Der exakte Feedbackarbeitsstand konnte nicht gespeichert werden. Wiederholen Sie den Speicheraufruf vor der ausdrücklichen Fortsetzung.'
        : message(caught))
      return
    }
    try {
      await refresh()
    } catch (caught) {
      setError(generationTask === 'feedback' ? feedbackRefreshError : message(caught))
      return
    }
    setNotice('Der exakte gespeicherte Arbeitsstand wurde erneut gesichert. Eine Analyseanfrage wird nicht automatisch gestartet; setzen Sie die Warteschlange ausdrücklich fort.')
  }

  async function saveLetterConfiguration(value: FeedbackLetterConfiguration) {
    await workspace.current.saveLetterConfiguration(value)
    await refresh()
    setNotice('Die Briefvorlage wurde lokal gespeichert.')
  }

  async function exportWorkspace(emergency = false) {
    setBusy(true)
    setError('')
    try {
      try { await autosaver.current.flush() }
      catch (caught) { if (!emergency) throw caught }
      const exported = await workspace.current.exportWorkspace([], emergency)
      const oversized = workspaceExportByteLength(exported) > MAX_WORKSPACE_EXPORT_BYTES
      downloadJson(exported)
      setExportSizeWarning(oversized
        ? 'Der Notexport überschreitet 50.000.000 Bytes und kann nicht über die normale Wiederherstellung importiert werden.'
        : '')
      refreshCoordinator.current.invalidate()
      await workspace.current.recordExport(exported)
      await refresh()
      setNotice(emergency
        ? 'Notexport initiiert. Nicht gespeicherte Arbeitsstände sind möglicherweise nicht dauerhaft gespeichert. Prüfen Sie die heruntergeladene Datei; die externe Sicherung ist nicht verifiziert.'
        : 'Export initiiert. Prüfen Sie die heruntergeladene Datei; die externe Sicherung ist nicht verifiziert.')
    } catch (caught) {
      setError(generationTask === 'feedback' && !(caught instanceof WorkspaceExportEligibilityError) && !(caught instanceof WorkspaceExportTooLargeError)
        ? 'Der Feedbackarbeitsstand konnte nicht sicher exportiert werden. Prüfen Sie den Speicherstatus und versuchen Sie den Notexport erneut.'
        : message(caught))
    }
    finally { setBusy(false) }
  }

  async function restoreWorkspace(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    refreshCoordinator.current.invalidate()
    setBusy(true)
    try {
      if (file.size > MAX_WORKSPACE_EXPORT_BYTES) throw new Error('Der Arbeitsbereichsexport ist zu groß.')
      const value: unknown = JSON.parse(await file.text())
      const imported = isDemoBuild ? parseDemoBackup(value) : parseWorkspaceExport(value)
      await autosaver.current.flush()
      let outcome: 'restored' | 'identical'
      try {
        refreshCoordinator.current.invalidate()
        outcome = await workspace.current.restore(imported, false)
      } catch (caught) {
        if (!(caught instanceof Error) || !caught.message.includes('ausdrücklich bestätigt')) throw caught
        if (!window.confirm('Der vorhandene Arbeitsbereich wird vollständig ersetzt. Exportieren Sie den aktuellen Stand zuvor, wenn Sie ihn behalten möchten. Fortfahren?')) return
        refreshCoordinator.current.invalidate()
        outcome = await workspace.current.restore(imported, true)
      }
      if (outcome === 'restored') resetAuthorizations()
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

  const changedSinceExport = Boolean(metadata && hasChangesSinceWorkspaceExport(
    sessions, metadata.last_exported_revisions, metadata.last_exported_schema_version,
    metadata.letter_configuration, metadata.last_exported_letter_configuration,
  ))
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
  const reviewCompleted = session?.stage === 'analytics_confirmed'
    || session?.stage === 'analytics_rejected'
    || session?.stage === 'feedback_review'
  const selectedRequestState = session?.analytics_request?.state ?? 'idle'
  const selectedErrorCategory = session?.analytics_request?.safe_error_category ?? null
  useEffect(() => {
    if (workspaceSaveState === 'saved' && !hasCorrectionDraft && !hasEvaluationDraft) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [workspaceSaveState, hasCorrectionDraft, hasEvaluationDraft])

  const generationExclusions = Object.entries(generationProgress.exclusions).map(([id, reason]) => ({
    id,
    reflectionId: sessions.find(item => item.session_id === id)?.reflection_label ?? 'Unbekannte Reflexion',
    reason,
  }))
  const reflectionDisplayLabels = useMemo(() => createReflectionDisplayLabels(sessions), [sessions])
  const appliedById = useMemo(() => new Map(appliedSessions.map(item => [item.session_id, item])), [appliedSessions])
  const persistedById = useMemo(() => new Map(persistedSessions.map(item => [item.session_id, item])), [persistedSessions])
  const feedbackPresentations = useMemo(() => {
    const presentations = new Map<string, ReturnType<typeof createFeedbackPairPresentation>>()
    for (const item of sessions) {
      const applied = appliedById.get(item.session_id)
      if (!applied) continue
      presentations.set(item.session_id, createFeedbackPairPresentation(
      applied,
      persistedById.get(item.session_id),
      persistenceBySession[item.session_id] ?? item.persistenceState,
      feedbackProgress,
      ))
    }
    return presentations
  }, [sessions, appliedById, persistedById, persistenceBySession, feedbackProgress])
  const displayLabelForId = (id: string) => {
    const item = sessions.find(candidate => candidate.session_id === id)
    return item ? reflectionDisplayLabels.get(item.session_id) ?? item.reflection_label : 'Unbekannte Reflexion'
  }
  const generationOutcomeSummary = createGenerationOutcomeSummary(
    generationProgress.queueSessionIds,
    generationProgress.completed,
    sessions,
    generationProgress.currentSessionId,
    coordinator.current.currentAttemptId,
  )
  const currentGenerationOutcomeSessionIds = createCurrentGenerationOutcomeSessionIds(
    generationProgress.queueSessionIds,
    generationProgress.completed,
    generationProgress.currentSessionId,
    coordinator.current.currentAttemptId,
    sessions,
  )
  const showGenerationFailureGuidance = (item: SessionSummary) => {
    const failed = item.analyticsRequestState === 'failed' || item.analyticsRequestState === 'interrupted'
    const queued = generationProgress.queueSessionIds.includes(item.session_id)
    return failed && (!queued || currentGenerationOutcomeSessionIds.has(item.session_id))
  }
  const activeStatusFilter = generationTask === 'analytics' ? analyticsStatusFilter : feedbackStatusFilter
  const visibleSessions = sessions.filter(item => {
    if (generationTask === 'analytics') {
      if (analyticsStatusFilter === 'needs-analysis') return item.stage === 'prepared' && item.analyticsRequestState !== 'succeeded'
      if (analyticsStatusFilter === 'review') return item.stage === 'analytics_review' && item.analyticsRequestState === 'succeeded'
      if (analyticsStatusFilter === 'completed') return item.stage === 'analytics_confirmed' || item.stage === 'analytics_rejected'
      if (analyticsStatusFilter === 'attention') return item.analyticsRequestState === 'failed' || item.analyticsRequestState === 'interrupted'
        || (persistenceBySession[item.session_id] ?? item.persistenceState) !== 'saved'
      return true
    }
    const pair = feedbackPresentations.get(item.session_id)
    if (feedbackStatusFilter === 'needs-feedback') return Boolean(feedbackBatchEligibility[item.session_id]?.eligible)
    if (feedbackStatusFilter === 'pair-progress') return ['pending', 'partial', 'failed', 'interrupted', 'unsaved'].includes(pair?.state ?? '')
    if (feedbackStatusFilter === 'pair-ready') return Boolean(pair?.ready)
    if (feedbackStatusFilter === 'attention') return feedbackPresentationNeedsAttention(pair?.state)
      || (persistenceBySession[item.session_id] ?? item.persistenceState) !== 'saved'
    return true
  })
  const eligibleBatchIds = sessions
    .filter(item => batchEligibility[item.session_id]?.eligible)
    .map(item => item.session_id)
  const eligibleFeedbackIds = sessions
    .filter(item => feedbackBatchEligibility[item.session_id]?.eligible)
    .map(item => item.session_id)
  const currentSessionIndex = session ? sessions.findIndex(item => item.session_id === session.session_id) : -1
  const previousSession = currentSessionIndex > 0 ? sessions[currentSessionIndex - 1] : undefined
  const nextSession = currentSessionIndex >= 0 ? sessions[currentSessionIndex + 1] : undefined
  const nextReadySession = currentSessionIndex >= 0
    ? [...sessions.slice(currentSessionIndex + 1), ...sessions.slice(0, currentSessionIndex)]
      .find(item => item.stage === 'analytics_review' && item.analyticsRequestState === 'succeeded')
    : undefined
  const generationStateLabel = (item: SessionSummary) => {
    if (generationProgress.queueSessionIds.includes(item.session_id)
      && !generationProgress.completed.includes(item.session_id)
      && item.session_id !== generationProgress.currentSessionId) return 'Wartend'
    if (item.session_id === generationProgress.currentSessionId && generationProgress.running) return 'Ausstehend'
    if (item.analyticsRequestState === 'succeeded'
      && !generationProgress.completed.includes(item.session_id)
      && (persistenceBySession[item.session_id] ?? item.persistenceState) !== 'saved') return 'Ergebnis noch nicht dauerhaft gespeichert'
    return requestStateLabels[item.analyticsRequestState]
  }
  const generationStateClass = (item: SessionSummary) => {
    const state = generationStateLabel(item)
    if (state === 'Wartend') return 'waiting'
    if (state === 'Ausstehend') return 'pending'
    if (state === 'Erfolgreich') return 'succeeded'
    if (state === 'Fehlgeschlagen' || state === 'Unterbrochen' || state.startsWith('Ergebnis noch')) return 'failed'
    return 'idle'
  }
  const feedbackGenerationStateLabel = (item: SessionSummary) => {
    return feedbackQueueTaskLabel(
      item.session_id,
      feedbackProgress,
      feedbackHasLiveQueue,
      feedbackRemainingTasks,
    ) ?? feedbackPresentations.get(item.session_id)?.status ?? 'Status wird geprüft.'
  }
  const feedbackGenerationStateClass = (item: SessionSummary) => {
    const label = feedbackGenerationStateLabel(item)
    if (label === 'Wartend' || label === 'Angehalten') return 'waiting'
    if (label === 'Anfrage läuft') return 'pending'
    const state = feedbackPresentations.get(item.session_id)?.state
    if (state === 'ready') return 'succeeded'
    if (state === 'pending') return 'pending'
    if (state === 'partial' || state === 'unsaved' || state === 'failed'
      || state === 'interrupted' || state === 'noncomparable') return 'failed'
    return 'idle'
  }
  const selectedSessionSummary = session
    ? sessions.find(item => item.session_id === session.session_id)
    : undefined
  const selectedIsQueued = Boolean(session
    && generationProgress.queueSessionIds.includes(session.session_id)
    && !generationProgress.completed.includes(session.session_id))
  const generationTaskSwitchBlocked = generationPreparing || workspace.current.generationActive
  const selectedFeedbackEligibility = session
    ? feedbackBatchEligibility[session.session_id]
    : undefined
  const selectedFeedbackPair = session
    ? feedbackPresentations.get(session.session_id)
    : undefined
  const selectedFeedbackIsQueued = Boolean(session
    && feedbackHasLiveQueue
    && !feedbackProgress.exclusions[session.session_id]
    && feedbackRemainingTasks.some(task => task.sessionId === session.session_id))
  const selectedActionReason = !session
    ? 'Wählen Sie eine Reflexion aus.'
    : selectedRequestState === 'pending'
      ? 'Die Anfrage ist ausstehend. Es wird keine automatische Wiederholung ausgelöst.'
      : selectedRequestState === 'succeeded'
        ? session.stage === 'analytics_review' ? 'Die Analyse steht zur Prüfung bereit.' : 'Die Reflexion ist abgeschlossen und schreibgeschützt.'
        : selectedIsQueued
          ? 'Diese Reflexion wartet in der aktuellen Warteschlange.'
          : workspace.current.generationActive
            ? 'Die aktuelle Warteschlange muss zuerst abgeschlossen oder ausdrücklich pausiert werden.'
            : hasCorrectionDraft
                ? 'Wenden Sie den Korrekturentwurf an oder verwerfen Sie ihn, bevor Sie eine Analyse starten.'
                : pendingFinalization
                  ? 'Schließen Sie zuerst die geöffnete Abschlussentscheidung ab oder brechen Sie sie ab.'
                  : !writable
                    ? 'Der Arbeitsbereich ist schreibgeschützt.'
                    : !externalAllowed
                      ? isDemoBuild ? 'Aktivieren Sie die simulierten Demo-Berechtigungen.' : 'Bestätigen Sie die Forschungsvoraussetzungen und die externe Verarbeitung.'
                      : selectedEligibility?.eligible
                        ? 'Analyse kann gestartet werden.'
                        : selectedEligibility?.reason ?? 'Startberechtigung wird geprüft.'
  const selectedFeedbackActionReason = !session
    ? 'Wählen Sie eine Reflexion aus.'
    : selectedFeedbackPair?.ready
      ? 'Beide vergleichbaren Originale sind dauerhaft gespeichert. Die Vergleichsbewertung ist ein nachgelagerter Schritt.'
      : selectedFeedbackPair?.state === 'noncomparable'
        ? 'Das vollständige Paar ist nicht vergleichbar. Es bleibt erhalten; erneute Generierung ist gesperrt.'
        : selectedFeedbackIsQueued
          ? 'Diese Reflexion wartet in der aktuellen Rückmeldungswarteschlange.'
          : workspace.current.generationActive
            ? 'Die aktuelle Generierungswarteschlange muss zuerst abgeschlossen oder ausdrücklich pausiert werden.'
            : hasCorrectionDraft
              ? 'Wenden Sie den Korrekturentwurf an oder verwerfen Sie ihn, bevor Sie Rückmeldungen generieren.'
              : pendingFinalization
                ? 'Schließen Sie zuerst die geöffnete Abschlussentscheidung ab oder brechen Sie sie ab.'
                : !writable
                  ? 'Der Arbeitsbereich ist schreibgeschützt.'
                  : !externalAllowed
                    ? isDemoBuild ? 'Aktivieren Sie die simulierten Demo-Berechtigungen.' : 'Bestätigen Sie die Forschungsvoraussetzungen und die externe Verarbeitung.'
                    : selectedFeedbackEligibility?.eligible
                        ? 'Die fehlenden Rückmeldungen können angefragt werden.'
                        : selectedFeedbackEligibility?.reason ?? 'Startberechtigung wird geprüft.'
  const batchActionReason = !writable
    ? 'Der Arbeitsbereich ist schreibgeschützt.'
    : !externalAllowed
      ? isDemoBuild ? 'Aktivieren Sie die simulierten Demo-Berechtigungen.' : 'Bestätigen Sie die Forschungsvoraussetzungen und die externe Verarbeitung.'
      : !batchSelection.length
        ? 'Wählen Sie mindestens eine analysierbare Reflexion aus.'
        : !batchSelection.some(id => eligibleBatchIds.includes(id))
          ? 'In der aktuellen Auswahl gibt es keine analysierbare Reflexion.'
          : workspace.current.generationActive
            ? 'Die aktuelle Warteschlange muss zuerst abgeschlossen oder ausdrücklich pausiert werden.'
            : hasCorrectionDraft
                ? 'Wenden Sie den Korrekturentwurf an oder verwerfen Sie ihn, bevor Sie eine Analyse starten.'
                : pendingFinalization
                  ? 'Schließen Sie zuerst die geöffnete Abschlussentscheidung ab oder brechen Sie sie ab.'
                  : ''
  const feedbackBatchActionReason = !writable
    ? 'Der Arbeitsbereich ist schreibgeschützt.'
    : !externalAllowed
      ? isDemoBuild ? 'Aktivieren Sie die simulierten Demo-Berechtigungen.' : 'Bestätigen Sie die Forschungsvoraussetzungen und die externe Verarbeitung.'
      : !feedbackBatchSelection.length
        ? 'Wählen Sie mindestens eine generierungsfähige Reflexion aus.'
        : !feedbackBatchSelection.some(id => eligibleFeedbackIds.includes(id))
          ? 'In der aktuellen Auswahl gibt es keine generierungsfähige Reflexion.'
          : workspace.current.generationActive
            ? 'Die aktuelle Warteschlange muss zuerst abgeschlossen oder ausdrücklich pausiert werden.'
            : hasCorrectionDraft
              ? 'Wenden Sie den Korrekturentwurf an oder verwerfen Sie ihn, bevor Sie Rückmeldungen generieren.'
              : pendingFinalization
                ? 'Schließen Sie zuerst die geöffnete Abschlussentscheidung ab oder brechen Sie sie ab.'
                : ''
  const generationRequestedCount = generationProgress.queueSessionIds.length + Object.keys(generationProgress.exclusions).length
  const affectedGenerationSessions = sessions.filter(item => currentGenerationOutcomeSessionIds.has(item.session_id)
    && (item.analyticsRequestState === 'failed' || item.analyticsRequestState === 'interrupted'))
  const feedbackSummarySessionIds = feedbackProgress.selectedSessionIds.length
    ? feedbackProgress.selectedSessionIds
    : feedbackBatchSelection
  const feedbackMissingConditionTasks = feedbackProgress.selectedSessionIds.length
    ? feedbackProgress.queueConditions.length
    : feedbackBatchSelection.reduce((total, id) => {
      const eligibility = feedbackBatchEligibility[id]
      return total + (eligibility?.eligible ? eligibility.conditions.length : 0)
    }, 0)
  const feedbackBatchSummary = createFeedbackBatchSummary(
    feedbackSummarySessionIds,
    feedbackMissingConditionTasks,
    feedbackProgress,
    persistedSessions,
  )
  const selectedFeedbackConditionTasks = countSelectedFeedbackConditionTasks(
    feedbackBatchSelection,
    feedbackBatchEligibility,
  )

  return <AppShell workflow="G1.1 workspace" onNavigate={handleAppNavigation}
    workspaceSection={workspaceSection === 'export' ? 'export' : 'analysis'} onWorkspaceSectionChange={section => {
      if (!pendingFinalization && section !== workspaceSection) requestDestination({ kind: 'workspace-section', section })
    }} demoSection={workspaceSection === 'analysis' ? generationTask === 'analytics' ? 'analysis' : 'feedback' : workspaceSection}
    onDemoSectionChange={section => {
      if (pendingFinalization) {
        setError('Schließen Sie zuerst die geöffnete Abschlussentscheidung ab oder brechen Sie sie ab.')
      } else if (section !== (workspaceSection === 'analysis' ? generationTask === 'analytics' ? 'analysis' : 'feedback' : workspaceSection)) {
        requestDestination({ kind: 'demo-section', section })
      }
    }}>
    <main className="g11-workspace">
      {isDemoBuild && <section aria-label="Demo-Hinweis" className="g11-demo-intro">
        <p>Sie arbeiten mit synthetischen Beispielen. Analyse und Feedback werden lokal simuliert.</p>
        <p><strong>Keine echten Reflexionen, personenbezogenen Daten oder Forschungsdaten eingeben.</strong></p>
        <details><summary>Kurzanleitung</summary>
          <p>Starten Sie die Demo, aktivieren Sie die simulierten Berechtigungen und wählen Sie eine Reflexion. Prüfen und bestätigen Sie die Analyse; anschließend können Sie Rückmeldungen vergleichen, bearbeiten und entscheiden.</p>
          <p>Es findet keine KI- oder Backend-Verarbeitung statt. Das allgemeine Beispiel-Feedback bezieht sich technisch auf das erste Segment und ist keine inhaltliche Bewertung. Rückmeldekanal und rechtliche Informationen sind noch nicht institutionell freigegeben. Diese Version ist nicht zur Veröffentlichung freigegeben. Der getrennte lokale Speicher ist keine Sicherheitsgrenze gegenüber anderen Anwendungen derselben Web-Origin.</p>
        </details>
      </section>}
      <header className="g11-page-heading">
        <h1>{isDemoBuild ? 'Reflexionsanalyse und Feedback' : workspaceSection === 'export' ? 'Export' : 'Reflexionsanalyse'}</h1>
        <p>Der Arbeitsbereich wird lokal in diesem Browser gespeichert. Lokale Daten sind keine externe Sicherung und können durch Browserdatenlöschung oder Geräteausfall verloren gehen.</p>
      </header>
      {!writable && (!isDemoBuild || demoReady || error) && <section className="g11-warning" role="status">
        <p>{error || 'Der Arbeitsbereich ist schreibgeschützt. Nur ein Fenster kann gleichzeitig bearbeiten.'}</p>
        <button onClick={() => void takeLock()}>Bearbeitung aktivieren</button>
      </section>}
      {metadata && (workspaceSaveState !== 'saved' || feedbackReviewWorkflow.current.hasPendingRecovery) && <section className="g11-warning" role="status">
        <p>Ein Arbeitsstand ist nicht dauerhaft gespeichert oder wartet auf Wiederherstellung. Der Notexport erhält den letzten wiederherstellbaren Stand; nicht gespeicherte Eingaben bleiben in der Prüfung.</p>
        <button type="button" disabled={busy} onClick={() => requestDestination({ kind: 'emergency-export' })}>Notexport zur Wiederherstellung</button>
      </section>}
      {isDemoBuild && !demoReady && !error && <p role="status">Demo-Arbeitsbereich wird geladen.</p>}
      {metadata === undefined && (!isDemoBuild || demoReady) && <section>
        <h2>Arbeitsbereich einrichten</h2>
        {!isDemoBuild && <label>Arbeitsbereichscode <input value={lecturerId} onChange={event => setLecturerId(event.target.value)} disabled={!writable} /></label>}
        <button disabled={!writable || busy || (!isDemoBuild && !lecturerId.trim())} onClick={() => void initialize()}>{isDemoBuild ? 'Demo starten' : 'Arbeitsbereich initialisieren'}</button>
      </section>}
      {isDemoBuild && workspaceSection === 'preparation' && <section aria-labelledby="demo-preparation-title">
        <h2 id="demo-preparation-title">Vorbereitung</h2>
        <p>Die folgenden vorbereiteten Reflexionen sind synthetische Beispiele. Eigene Dateien können in dieser Demo nicht importiert werden.</p>
        {demoBundle.reflections.map(reflection => <details key={reflection.reflection_id}>
          <summary>{reflection.reflection_label}</summary>
          <p>{reflection.prepared_text}</p>
        </details>)}
      </section>}
      {metadata && <>
        <section aria-label="Forschungsvoraussetzungen">
          <label className="g11-consent g11-research-consent">
            <input type="checkbox" checked={consent} onChange={event => changeConsent(event.target.checked)} />
            {isDemoBuild ? 'Ich aktiviere die simulierte Berechtigung für synthetische Demo-Daten.' : 'Ich bestätige für diese Anwendungssitzung, dass die Forschungsvoraussetzungen für die Verwendung dieser Daten erfüllt sind.'}
          </label>
          <p>{isDemoBuild ? 'Dies ist keine Forschungseinwilligung oder institutionelle Genehmigung.' : 'Diese Bestätigung ersetzt weder die Einwilligung der Teilnehmenden noch die institutionelle Genehmigung.'}</p>
        </section>
        <details className="g11-management">
          <summary>Arbeitsbereich verwalten</summary>
          <div className="g11-management-content">
            <p>Arbeitsbereichscode: <strong>{metadata.lecturer_id}</strong></p>
            <div className="g11-actions">
              {!isDemoBuild && <><button disabled={!writable || busy || Boolean(pendingFinalization) || workspace.current.generationActive} onClick={() => requestDestination({ kind: 'import' })}>Reflexionspaket importieren</button>
              <input ref={bundleInput} hidden type="file" accept="application/json,.json" onChange={event => void importBundle(event)} /></>}
              <button disabled={!writable || busy || Boolean(pendingFinalization)} onClick={() => requestDestination({ kind: 'export' })}>Arbeitsstand exportieren</button>
              <button disabled={!writable || busy || Boolean(pendingFinalization) || workspace.current.generationActive} onClick={() => requestDestination({ kind: 'restore' })}>Arbeitsstand wiederherstellen</button>
              <input ref={restoreInput} hidden type="file" accept="application/json,.json" onChange={event => void restoreWorkspace(event)} />
              {isDemoBuild && <button type="button" disabled={!writable || busy || generationPreparing || workspace.current.generationActive || Boolean(pendingFinalization) || Boolean(correctionDraft) || Boolean(evaluationDraft) || reviewWorkbenchOpen || feedbackReviewWorkflow.current.hasPendingRecovery || workspaceSaveState !== 'saved'} onClick={() => void resetDemo()}>Demo zurücksetzen</button>}
            </div>
            {isDemoBuild && reviewWorkbenchOpen && <p>Schließen Sie die Rückmeldungsprüfung über „Zur Generierung“, bevor Sie die Demo zurücksetzen.</p>}
            <p role="status">
              {changedSinceExport ? 'Export des aktuellen Stands empfohlen' : 'Export des aktuellen Stands initiiert'}
              {' · Letzter Export: '}{latestExport}. Eine externe oder sichere Aufbewahrung ist nicht bestätigt.
            </p>
            <p>Vor einem Austausch oder einer Wiederherstellung exportieren Sie bei Bedarf den aktuellen Stand. Ein heruntergeladener Export bestätigt keine externe sichere Aufbewahrung.</p>
            <FeedbackLetterEditor configuration={metadata.letter_configuration} disabled={!writable || busy || workspace.current.generationActive} onSave={saveLetterConfiguration} />
          </div>
        </details>

        <div hidden={workspaceSection !== 'export'}>
          <G11Export workspace={workspace.current} context={{
            currentLecturerId: () => metadataRef.current?.lecturer_id ?? null,
            hasResearchConsent: () => canDiscloseToStudents(authorizations()),
            hasPendingRecovery: () => feedbackReviewWorkflow.current.hasPendingRecovery,
            flushPendingAutosave: () => autosaver.current.flush(),
          }} sessions={appliedSessions} persistedSessions={persistedSessions} configuration={metadata.letter_configuration}
          writable={writable} consent={exportConsent} researchConsent={consent} busy={busy || Boolean(pendingFinalization)}
          changedSinceExport={changedSinceExport} latestExport={latestExport} saveState={stateLabels[workspaceSaveState]}
          onConsent={changeExportConsent} onResearchExport={() => requestDestination({ kind: 'export' })}
          onEmergencyExport={() => requestDestination({ kind: 'emergency-export' })} onSaveConfiguration={saveLetterConfiguration}
          getDisclosureEpoch={() => disclosureEpoch.current} />
        </div>
        <div hidden={workspaceSection !== 'analysis'}>
        {!isDemoBuild && <nav className="g11-generation-task-switch" aria-label="Generierungsaufgabe auswählen">
          <div role="group" aria-label="Generierungsaufgabe">
            <button
              type="button"
              aria-pressed={generationTask === 'analytics'}
              disabled={generationTaskSwitchBlocked && generationTask !== 'analytics'}
              onClick={() => selectGenerationTask('analytics')}
            >Analytik</button>
            <button
              type="button"
              aria-pressed={generationTask === 'feedback'}
              disabled={generationTaskSwitchBlocked && generationTask !== 'feedback'}
              onClick={() => selectGenerationTask('feedback')}
            >Rückmeldungen</button>
          </div>
          {generationTaskSwitchBlocked && <p role="status">Die Aufgabenwahl ist gesperrt, bis die aktive Warteschlange abgeschlossen oder ausdrücklich fortgesetzt wurde.</p>}
        </nav>}

        <div className="g11-workspace-grid">
          <aside className="g11-overview-column" aria-label="Reflexionsübersicht">
            <details className="g11-overview" open>
              <summary>Reflexionsübersicht ({sessions.length})</summary>
              {sessions.length ? <>
                <label>Statusfilter
                  <select
                    value={activeStatusFilter}
                    onChange={event => generationTask === 'analytics'
                      ? setAnalyticsStatusFilter(event.target.value as AnalyticsStatusFilter)
                      : setFeedbackStatusFilter(event.target.value as FeedbackStatusFilter)}
                  >
                    {generationTask === 'analytics' ? <>
                      <option value="all">Alle Reflexionen</option>
                      <option value="needs-analysis">Analyse ausstehend</option>
                      <option value="review">Prüfung bereit</option>
                      <option value="attention">Benötigt Aufmerksamkeit</option>
                      <option value="completed">Abgeschlossen</option>
                    </> : <>
                      <option value="all">Alle Reflexionen</option>
                      <option value="needs-feedback">Rückmeldungen ausstehend</option>
                      <option value="pair-progress">Paar in Arbeit</option>
                      <option value="pair-ready">Bereit zum Rückmeldungsvergleich</option>
                      <option value="attention">Benötigt Aufmerksamkeit</option>
                    </>}
                  </select>
                </label>
                <div className="g11-overview-selection-actions">
                  {generationTask === 'analytics' ? <>
                    <button type="button" disabled={!writable || busy || !eligibleBatchIds.length || Boolean(pendingFinalization)} onClick={toggleEligibleBatchSelection}>
                      {eligibleBatchIds.length && eligibleBatchIds.every(id => batchSelection.includes(id))
                        ? 'Auswahl analysierbarer Reflexionen aufheben'
                        : 'Alle analysierbaren auswählen'}
                    </button>
                    <button type="button" disabled={busy || !batchSelection.length} onClick={() => setBatchSelection([])}>Gesamte Auswahl aufheben</button>
                  </> : <>
                    <button type="button" disabled={!writable || busy || !eligibleFeedbackIds.length || Boolean(pendingFinalization)} onClick={toggleEligibleFeedbackSelection}>
                      {eligibleFeedbackIds.length && eligibleFeedbackIds.every(id => feedbackBatchSelection.includes(id))
                        ? 'Auswahl generierungsfähiger Reflexionen aufheben'
                        : 'Alle generierungsfähigen auswählen'}
                    </button>
                    <button type="button" disabled={busy || !feedbackBatchSelection.length} onClick={() => setFeedbackBatchSelection([])}>Gesamte Auswahl aufheben</button>
                  </>}
                </div>
                <p className="g11-overview-selection-count" aria-live="polite">
                  {generationTask === 'analytics'
                    ? `${batchSelection.length} für die sequenzielle Analyse ausgewählt. Die Filterung ändert diese Auswahl nicht.`
                    : `${feedbackBatchSelection.length} für die sequenzielle Rückmeldungsgenerierung ausgewählt. Die Filterung ändert diese Auswahl nicht.`}
                  {generationTask === 'feedback' && ` Aktuelle Auswahl: ${
                    selectedFeedbackConditionTasks === null
                      ? 'Fehlende Bedingungsanfragen werden ermittelt.'
                      : `${selectedFeedbackConditionTasks} fehlende Bedingungsanfragen.`
                  }`}
                </p>
                <ul className="g11-reflection-list">
                  {visibleSessions.map(item => {
                    const displayLabel = reflectionDisplayLabels.get(item.session_id) ?? item.reflection_label
                    const selected = session?.session_id === item.session_id
                    const persistence = persistenceBySession[item.session_id] ?? item.persistenceState
                    const eligibility = generationTask === 'analytics'
                      ? batchEligibility[item.session_id]
                      : feedbackBatchEligibility[item.session_id]
                    const isSelectedForTask = generationTask === 'analytics'
                      ? batchSelection.includes(item.session_id)
                      : feedbackBatchSelection.includes(item.session_id)
                    const rowState = generationTask === 'analytics'
                      ? generationStateLabel(item)
                      : feedbackGenerationStateLabel(item)
                    const rowStateClass = generationTask === 'analytics'
                      ? generationStateClass(item)
                      : feedbackGenerationStateClass(item)
                    const pair = feedbackPresentations.get(item.session_id)
                    return <li className={selected ? 'g11-reflection-row is-active' : 'g11-reflection-row'} key={item.session_id}>
                      <button
                        type="button"
                        className="g11-reflection-open"
                        aria-current={selected ? 'true' : undefined}
                        aria-label={`Reflexion ${displayLabel} öffnen`}
                        onClick={() => requestSessionSelection(item.session_id)}
                        disabled={!writable || busy || Boolean(pendingFinalization)}
                      >
                        <strong>{displayLabel}</strong>
                        <span className={`g11-status g11-status-${rowStateClass}`}>
                          <span aria-hidden="true">{rowStateClass === 'succeeded' ? '✓' : rowStateClass === 'failed' ? '!' : '●'}</span>
                          {generationTask === 'analytics' ? 'Analyse' : 'Rückmeldungen'} {rowState}
                        </span>
                        {generationTask === 'feedback' && pair && hasPairedFeedbackCounts(pair) && <span className="g11-row-persistence">
                          Dauerhafte Originale: {pair.durableOriginals}/2
                        </span>}
                        <span className="g11-row-persistence">{stateLabels[persistence]}</span>
                      </button>
                      <label className="g11-batch-choice">
                        <input
                          type="checkbox"
                          checked={isSelectedForTask}
                          onChange={() => generationTask === 'analytics'
                            ? toggleBatchSelection(item.session_id)
                            : toggleFeedbackBatchSelection(item.session_id)}
                          disabled={!writable || busy || Boolean(pendingFinalization) || !eligibility?.eligible}
                          aria-label={`${displayLabel} für ${generationTask === 'analytics' ? 'die Analyse' : 'die Rückmeldungen'} auswählen`}
                        />
                        <span>{generationTask === 'analytics' ? 'Für Analyse auswählen' : 'Für Rückmeldungen auswählen'}</span>
                      </label>
                      {!eligibility?.eligible && <small className="g11-disabled-reason">{eligibility?.reason ?? 'Auswahl wird geprüft.'}</small>}
                      {generationTask === 'analytics' && showGenerationFailureGuidance(item) && <small className="g11-row-error">{analyticsFailureGuidance(
                        item.analyticsErrorCategory,
                        item.analyticsRequestState === 'interrupted' ? 'interrupted' : 'failed',
                      )}</small>}
                      {generationTask === 'feedback' && !reviewWorkbenchOpen && pair?.conditions.length ? <details className="g11-feedback-technical-details">
                        <summary>Technische Bedingungen (G1/G1.1)</summary>
                        <ul>{pair.conditions.map(condition => <li key={condition.condition}>
                          <strong>{condition.condition}:</strong> {condition.status}
                          {condition.safeErrorCategory
                            && <p>{condition.currentAttempt ? '' : 'Letzter gespeicherter Ausgang. '}{feedbackFailureGuidance(condition.safeErrorCategory, condition.status.startsWith('Unterbrochen') ? 'interrupted' : 'failed')}</p>}
                        </li>)}</ul>
                      </details> : null}
                    </li>
                  })}
                </ul>
                {!visibleSessions.length && <p>Für diesen Filter gibt es keine Reflexionen.</p>}
              </> : <p>Noch keine vorbereiteten Reflexionen importiert.</p>}
            </details>
          </aside>

          <div className="g11-detail-column">
            {!session
              ? <section className="g11-empty-detail">
                <h2>Reflexion auswählen</h2>
                <p>Wählen Sie eine Reflexion aus der Übersicht, um ihren Status und die nächsten zulässigen Schritte zu sehen.</p>
              </section>
              : <>
                <header className="g11-selected-reflection">
                  <div>
                    <p className="g11-eyebrow">Aktive Reflexion</p>
                    <h2>{reflectionDisplayLabels.get(session.session_id) ?? session.reflection_label}</h2>
                    {isAnalyticsReviewReadOnly(session) && <p role="status">Die historische Analyse enthält geänderten Reflexionstext und ist schreibgeschützt.</p>}
                  </div>
                  <p className="g11-save-status" role="status">{stateLabels[saveState]}</p>
                </header>
                <nav className="g11-reflection-navigation" aria-label="Reflexionen durchgehen">
                  <button type="button" disabled={!previousSession || busy} onClick={() => previousSession && requestSessionSelection(previousSession.session_id)}>Vorherige Reflexion</button>
                  <button type="button" disabled={!nextSession || busy} onClick={() => nextSession && requestSessionSelection(nextSession.session_id)}>Nächste Reflexion</button>
                </nav>

                {generationTask === 'analytics' ? <section className="g11-generation" aria-labelledby="g11-generation-title">
                  <h2 id="g11-generation-title">Analyse starten</h2>
                  <p>{isDemoBuild ? 'Die Analyse wird ausschließlich lokal simuliert; es werden keine Reflexionen übertragen.' : 'Für die Analyse werden Reflexionskennung und vorbereiteter Text übertragen. Anfragen werden einzeln und nacheinander verarbeitet; nach einem Neustart erfolgt keine automatische Wiederholung.'}</p>
                  <label className="g11-consent">
                    <input type="checkbox" checked={externalConsent} onChange={event => changeExternalConsent(event.target.checked)} disabled={Boolean(pendingFinalization)} />
                    {isDemoBuild ? 'Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.' : 'Ich stimme der externen Verarbeitung der ausgewählten Reflexionen und ihrer bestätigten Analysen durch den Analyse- und Feedbackdienst zu. Diese Zustimmung gilt nur für diese Anwendungssitzung.'}
                  </label>
                  <p className="g11-selected-status">
                    Status: <strong>{selectedSessionSummary
                      ? generationStateLabel(selectedSessionSummary)
                      : requestStateLabels[selectedRequestState]}</strong>
                    {' · '}{selectedActionReason}
                  </p>
                  <div className="g11-generation-actions">
                    <button
                      type="button"
                      disabled={!writable || !externalAllowed || !batchSelection.length || !batchSelection.some(id => eligibleBatchIds.includes(id)) || generationPreparing || workspace.current.generationActive || Boolean(correctionDraft) || Boolean(pendingFinalization)}
                      onClick={() => void startBatchGeneration()}
                    >
                      Ausgewählte Reflexionen nacheinander analysieren ({batchSelection.length})
                    </button>
                    {selectedRequestState === 'idle' || selectedRequestState === 'failed' || selectedRequestState === 'interrupted'
                      ? <button
                        type="button"
                        disabled={!writable || !externalAllowed || !selectedEligibility?.eligible || generationPreparing || workspace.current.generationActive || Boolean(correctionDraft) || Boolean(pendingFinalization)}
                        onClick={() => void startIndividualGeneration(selectedRequestState === 'failed' || selectedRequestState === 'interrupted')}
                      >
                        {selectedRequestState === 'failed'
                          ? 'Fehlgeschlagene Analyse ausdrücklich erneut versuchen'
                          : selectedRequestState === 'interrupted'
                            ? 'Unterbrochene Analyse ausdrücklich erneut starten'
                            : 'Analyse für diese Reflexion starten'}
                      </button>
                      : selectedRequestState === 'succeeded' && session.stage === 'analytics_review'
                        ? reviewStep === 'completion' && <button
                          type="button"
                          className="g11-review-link"
                          onClick={() => requestDestination({ kind: 'review-step', step: 'review' })}
                        >Zur Analytikprüfung</button>
                        : selectedRequestState === 'pending'
                          ? <p role="status">Die Anfrage ist ausstehend. Es wird keine automatische Wiederholung ausgelöst.</p>
                          : <p role="status">Diese Reflexion ist abgeschlossen und schreibgeschützt.</p>}
                    {saveState === 'failed' && <button type="button" disabled={!writable || busy} onClick={() => void retrySessionSave(session.session_id)}>Exakten Stand erneut speichern</button>}
                  </div>
                  {batchActionReason && <p className="g11-disabled-reason" role="status">Stapelaktion nicht verfügbar: {batchActionReason}</p>}
                  {(selectedRequestState === 'idle' || selectedRequestState === 'failed' || selectedRequestState === 'interrupted')
                    && selectedActionReason !== 'Analyse kann gestartet werden.' && <p className="g11-disabled-reason" role="status">
                      Einzelaktion nicht verfügbar: {selectedActionReason}
                    </p>}
                  {(selectedRequestState === 'failed' || selectedRequestState === 'interrupted') && <p className="g11-row-error" role="alert">
                    {analyticsFailureGuidance(selectedErrorCategory, selectedRequestState)}
                  </p>}
                  {(generationProgress.running || generationProgress.paused || generationProgress.queueSessionIds.length > 0) && <div className="g11-generation-progress" role="status" aria-live="polite">
                    <ul className="g11-generation-counts" aria-label="Zusammenfassung der Analysewarteschlange">
                      <li>Für die Warteschlange ausgewählt: {generationRequestedCount}</li>
                      <li>Generierungsfähig: {generationOutcomeSummary.eligibleRequests}</li>
                      <li>Abgeschlossene Anfragen mit gespeichertem Ausgang: {generationOutcomeSummary.completedRequests}</li>
                      <li>Erfolgreiche Analysen dauerhaft gespeichert: {generationOutcomeSummary.durableSuccesses}</li>
                      <li>Fehlgeschlagene Anfragen: {generationOutcomeSummary.failedRequests}</li>
                      <li>Unterbrochen oder ungewiss: {generationOutcomeSummary.interruptedRequests}</li>
                    </ul>
                    <p>
                      {generationProgress.currentSessionId
                        ? ` · Aktiv: ${reflectionDisplayLabels.get(generationProgress.currentSessionId) ?? 'Reflexion'}`
                        : ''}
                      {generationProgress.paused ? ' · angehalten' : ''}
                    </p>
                    <p>{generationProgress.message}</p>
                    {generationProgress.running && <button disabled={Boolean(pendingFinalization)} onClick={() => coordinator.current.pause()}>Nach der aktiven Anfrage pausieren</button>}
                    {generationProgress.paused && workspace.current.generationActive && <button disabled={!writable || !externalAllowed || generationProgress.running || Boolean(correctionDraft) || Boolean(pendingFinalization)} onClick={() => void resumeGeneration()}>Warteschlange ausdrücklich fortsetzen</button>}
                    {affectedGenerationSessions.length > 0 && <div className="g11-generation-attention">
                      <h3>Betroffene Reflexionen</h3>
                      <ul>{affectedGenerationSessions.map(item => <li key={item.session_id}>
                        <button type="button" onClick={() => requestSessionSelection(item.session_id)}>
                          {reflectionDisplayLabels.get(item.session_id) ?? item.reflection_label} öffnen · {generationStateLabel(item)}
                        </button>
                        <p>{analyticsFailureGuidance(item.analyticsErrorCategory, item.analyticsRequestState)}</p>
                      </li>)}</ul>
                    </div>}
                  </div>}
                  {generationExclusions.length > 0 && <div className="g11-generation-exclusions" role="status">
                    <h3>Nicht gestartet</h3>
                    <ul>{generationExclusions.map(item => <li key={item.id}>{item.reflectionId}: {item.reason}</li>)}</ul>
                  </div>}
                </section> : reviewWorkbenchOpen && session?.feedback?.format === 'paired_document_generation'
                  ? <>
                    <FeedbackReviewWorkbench
                      key={session.session_id}
                      session={session}
                      workflow={feedbackReviewWorkflow.current}
                      writable={writable}
                      consent={reviewAllowed}
                      onClose={() => setReviewWorkbenchOpen(false)}
                      onEmergencyExport={() => requestDestination({ kind: 'emergency-export' })}
                      onRegisterFlush={registerReviewFlush}
                    />
                  </>
                  : <section className="g11-generation" aria-labelledby="g11-feedback-generation-title">
                  <h2 id="g11-feedback-generation-title">Rückmeldungen generieren</h2>
                  <p>Für jede Reflexion werden beide fehlenden Rückmeldungen nacheinander angefragt. Die erste berechtigte Anfrage sperrt die bestätigte Analyse dauerhaft; alle weiteren Anfragen verwenden exakt denselben gespeicherten Stand.</p>
                  <p>Ein vollständiges Paar ist nur dann für den nachgelagerten Rückmeldungsvergleich bereit, wenn beide vergleichbaren Originale dauerhaft gespeichert sind. Der nachgelagerte Review-Workbench öffnet sich erst nach ausdrücklichem Start.</p>
                  <label className="g11-consent">
                    <input type="checkbox" checked={externalConsent} onChange={event => changeExternalConsent(event.target.checked)} disabled={Boolean(pendingFinalization)} />
                    {isDemoBuild ? 'Ich aktiviere die simulierte lokale Generierung für diese Demo-Sitzung.' : 'Ich stimme der externen Verarbeitung der ausgewählten Reflexionen und ihrer bestätigten Analysen durch den Analyse- und Feedbackdienst zu. Diese Zustimmung gilt nur für diese Anwendungssitzung.'}
                  </label>
                  <p className="g11-selected-status">
                    Status: <strong>{selectedFeedbackPair?.status ?? 'Keine Reflexion ausgewählt.'}</strong>
                    {' · '}{selectedFeedbackActionReason}
                    {selectedFeedbackPair && hasPairedFeedbackCounts(selectedFeedbackPair)
                      && <> · Dauerhafte Originale: {selectedFeedbackPair.durableOriginals}/2</>}
                  </p>
                  <div className="g11-generation-actions">
                    <button
                      type="button"
                      disabled={!writable || !externalAllowed || !feedbackBatchSelection.length || !feedbackBatchSelection.some(id => eligibleFeedbackIds.includes(id)) || generationPreparing || workspace.current.generationActive || Boolean(correctionDraft) || Boolean(pendingFinalization)}
                      onClick={() => void startFeedbackBatch()}
                    >
                      Ausgewählte Reflexionen nacheinander bearbeiten ({feedbackBatchSelection.length})
                    </button>
                    {selectedFeedbackEligibility?.eligible && selectedFeedbackPair?.missingConditions.length
                      ? <button
                        type="button"
                        disabled={!writable || !externalAllowed || generationPreparing || workspace.current.generationActive || Boolean(correctionDraft) || Boolean(pendingFinalization)}
                        onClick={() => void startFeedbackIndividual()}
                      >
                        {selectedFeedbackPair.missingConditions.length === 2
                          && selectedFeedbackPair.currentOriginals === 0
                          && !(session.feedback?.format === 'paired_document_generation'
                            && Object.values(session.feedback.conditions).some(condition => condition.attempt_ids.length > 0))
                          ? 'Beide Rückmeldungen generieren'
                          : 'Fehlende Variante erneut anfragen'}
                      </button>
                      : selectedFeedbackEligibility && !selectedFeedbackEligibility.eligible
                        && selectedFeedbackPair?.state === 'noncomparable'
                        ? <p role="status">Das vollständige, nicht vergleichbare Paar bleibt unverändert erhalten. Eine erneute Generierung oder ein Vergleich ist gesperrt.</p>
                        : selectedFeedbackPair?.ready
                          ? <button type="button" disabled={!writable || !reviewAllowed || workspace.current.generationActive || saveState !== 'saved'}
                            onClick={() => setReviewWorkbenchOpen(true)}>Vergleich und Prüfung öffnen</button>
                          : null}
                    {saveState === 'failed' && <button type="button" disabled={!writable || busy} onClick={() => void retrySessionSave(session.session_id)}>Exakten Stand erneut speichern</button>}
                  </div>
                  {feedbackBatchActionReason && <p className="g11-disabled-reason" role="status">Stapelaktion nicht verfügbar: {feedbackBatchActionReason}</p>}
                  {selectedFeedbackEligibility && !selectedFeedbackEligibility.eligible
                    && selectedFeedbackActionReason !== 'Die fehlenden Rückmeldungen können angefragt werden.'
                    && <p className="g11-disabled-reason" role="status">Einzelaktion nicht verfügbar: {selectedFeedbackActionReason}</p>}
                  {selectedFeedbackPair?.state === 'unsaved' && <p className="g11-warning" role="status">
                    Ein oder mehrere Originale liegen nur im angewendeten Arbeitsstand vor. Wiederholen Sie zuerst exakt das Speichern; es wird dabei keine Generierung ausgelöst.
                  </p>}
                  {feedbackProgress.selectedSessionIds.length > 0 && <div className="g11-generation-progress" role="status" aria-live="polite">
                    <ul className="g11-generation-counts" aria-label="Zusammenfassung der Rückmeldungswarteschlange">
                      <li>Ausgewählte Reflexionen: {feedbackBatchSummary.selectedReflections}</li>
                      <li>Fehlende Bedingungsanfragen: {feedbackBatchSummary.missingConditionTasks}</li>
                      <li>Dauerhafte technische Endausgänge: {feedbackBatchSummary.persistedTerminalOutcomes}</li>
                      <li>Dauerhaft gespeicherte Originale: {feedbackBatchSummary.durableSuccessfulOriginals} / {feedbackBatchSummary.selectedReflections * 2}</li>
                      <li>Vergleichbare Paare: {feedbackBatchSummary.comparablePairs}</li>
                      <li>Nicht gestartet / ausgeschlossen: {feedbackBatchSummary.exclusions}</li>
                    </ul>
                    <p>
                      {feedbackProgress.currentSessionId
                        ? ` · Aktiv: ${displayLabelForId(feedbackProgress.currentSessionId)}`
                        : ''}
                      {feedbackProgress.paused ? ' · angehalten' : ''}
                      {feedbackProgress.currentCondition ? ' · aktive technische Bedingung ist in den Details aufgeführt' : ''}
                    </p>
                    <p>{feedbackProgress.message}</p>
                    {feedbackProgress.running && <button disabled={Boolean(pendingFinalization)} onClick={() => feedbackCoordinator.current.pause()}>Nach der aktiven Anfrage pausieren</button>}
                    {feedbackProgress.paused && workspace.current.generationActive && <button
                      disabled={!writable || !externalAllowed || feedbackProgress.running || Boolean(correctionDraft) || Boolean(pendingFinalization)}
                      onClick={() => void resumeFeedbackGeneration()}
                    >Warteschlange fortsetzen</button>}
                    {feedbackProgress.selectedSessionIds.map(sessionId => {
                      const item = sessions.find(candidate => candidate.session_id === sessionId)
                      const pair = feedbackPresentations.get(sessionId)
                      if (!item || !pair) return null
                      return <details className="g11-feedback-technical-details" key={sessionId}>
                        <summary>{displayLabelForId(sessionId)}: technische Bedingungen (G1/G1.1)</summary>
                        <ul>{pair.conditions.map(condition => <li key={condition.condition}>
                          <strong>{condition.condition}:</strong> {condition.status}
                          {condition.safeErrorCategory
                            && <p>{condition.currentAttempt ? '' : 'Letzter gespeicherter Ausgang. '}{feedbackFailureGuidance(condition.safeErrorCategory, condition.status.startsWith('Unterbrochen') ? 'interrupted' : 'failed')}</p>}
                        </li>)}</ul>
                      </details>
                    })}
                    {feedbackProgress.outcomes.some(outcome => outcome.state !== 'succeeded') && <div className="g11-generation-attention">
                      <h3>Betroffene Reflexionen</h3>
                      <ul>{[...new Set(feedbackProgress.outcomes
                        .filter(outcome => outcome.state !== 'succeeded')
                        .map(outcome => outcome.sessionId))]
                        .map(sessionId => {
                          const item = sessions.find(candidate => candidate.session_id === sessionId)
                          const outcome = [...feedbackProgress.outcomes].reverse().find(candidate => candidate.sessionId === sessionId && candidate.state !== 'succeeded')
                          if (!item || !outcome || outcome.state === 'succeeded') return null
                          return <li key={sessionId}>
                            <button type="button" onClick={() => requestSessionSelection(sessionId)}>
                              {displayLabelForId(sessionId)} öffnen · fehlende Variante
                            </button>
                            <p>{feedbackFailureGuidance(outcome.safeErrorCategory, outcome.state)}</p>
                          </li>
                        })}</ul>
                    </div>}
                  </div>}
                  {feedbackProgress.exclusions && Object.keys(feedbackProgress.exclusions).length > 0 && <div className="g11-generation-exclusions" role="status">
                    <h3>Nicht gestartet</h3>
                    <ul>{Object.entries(feedbackProgress.exclusions).map(([id, reason]) => {
                      const excluded = sessions.find(item => item.session_id === id)
                      return <li key={id}>
                      {excluded ? reflectionDisplayLabels.get(excluded.session_id) ?? excluded.reflection_label : 'Unbekannte Reflexion'}: {reason}
                      </li>
                    })}</ul>
                  </div>}
                  {selectedFeedbackPair?.conditions.length ? <details className="g11-feedback-technical-details">
                    <summary>Technische Bedingungen (G1/G1.1)</summary>
                    <ul>{selectedFeedbackPair.conditions.map(condition => <li key={condition.condition}>
                      <strong>{condition.condition}:</strong> {condition.status}
                      {condition.safeErrorCategory
                        && <p>{condition.currentAttempt ? '' : 'Letzter gespeicherter Ausgang. '}{feedbackFailureGuidance(condition.safeErrorCategory, condition.status.startsWith('Unterbrochen') ? 'interrupted' : 'failed')}</p>}
                    </li>)}</ul>
                  </details> : null}
                </section>}

                {workspaceSaveState !== 'saved' && <section className="g11-warning" role="status" aria-live="polite">
                  <h2>Speicherstatus des Arbeitsbereichs: {stateLabels[workspaceSaveState]}</h2>
                  <ul>
                    {sessions.filter(item => (persistenceBySession[item.session_id] ?? item.persistenceState) !== 'saved').map(item => {
                      const status = persistenceBySession[item.session_id] ?? item.persistenceState
                      return <li key={item.session_id}>
                        {reflectionDisplayLabels.get(item.session_id) ?? item.reflection_label}: {stateLabels[status]}
                        {status === 'failed' && <button onClick={() => void retrySessionSave(item.session_id)}>Exakten Stand erneut speichern</button>}
                      </li>
                    })}
                  </ul>
                  <p>Speichern und erneutes Generieren sind getrennte Aktionen. Eine Speicherwiederholung sendet keine Anfrage.</p>
                  <button disabled={busy} onClick={() => requestDestination({ kind: 'emergency-export' })}>Notexport aller betroffenen Arbeitsstände</button>
                </section>}

                {!(generationTask === 'feedback' && reviewWorkbenchOpen) && session && session.analytics_request?.state === 'succeeded' && <nav className="g11-review-steps" aria-label="Schritte der Analytikprüfung">
                  <button
                    type="button"
                    aria-current={reviewStep === 'review' ? 'step' : undefined}
                    disabled={busy || reviewStep === 'review' || Boolean(pendingFinalization)}
                    onClick={() => requestDestination({ kind: 'review-step', step: 'review' })}
                  >1. Analyse prüfen</button>
                  <button
                    type="button"
                    aria-current={reviewStep === 'completion' ? 'step' : undefined}
                    disabled={busy || reviewStep === 'completion' || Boolean(pendingFinalization)}
                    onClick={() => requestDestination({ kind: 'review-step', step: 'completion' })}
                  >2. Bewertung und Abschluss</button>
                </nav>}

                {!(generationTask === 'feedback' && reviewWorkbenchOpen) && session && reviewStep === 'review' && session.analytics_request?.state === 'succeeded' && <AnalyticsReviewPanel
                  session={session}
                  view={reviewView}
                  draft={correctionDraft}
                  writable={writable}
                  persistenceReady={workspaceSaveState === 'saved'}
                  busy={busy || resolvingDraftDestination || applyingCorrectionState}
                  onViewChange={requestReviewView}
                  onDraftChange={setCorrectionDraft}
                  onError={caught => setError(message(caught))}
                  onApply={applyCurrentCorrection}
                />}

                {!(generationTask === 'feedback' && reviewWorkbenchOpen) && reviewStep === 'completion' && session.stage === 'analytics_review' && session.analytics_request?.state === 'succeeded' && activeEvaluationDraft && <>
                  <section className="g11-evaluation" aria-labelledby="g11-evaluation-title">
                    <h2 id="g11-evaluation-title">Bewertung und Abschluss</h2>
                    <p>Die optionale Bewertung bezieht sich ausschließlich auf die ursprüngliche automatische Segmentierung und Klassifikation. Sie wird gemeinsam mit der endgültigen Entscheidung gespeichert.</p>
                    <p>Prüfen Sie die Originalanalyse oder Arbeitsversion im vorherigen Schritt. Wenn Sie keine Bewertung abgeben, wird sie als übersprungen gespeichert.</p>
                    {completedReviewEvaluations.length > 0 && <details className="g11-evaluation-history">
                      <summary>Vorhandene historische Bewertungen ({completedReviewEvaluations.length})</summary>
                      {completedReviewEvaluations.map((item, index) => <EvaluationSummary key={`${item.timestamp}-${index}`} evaluation={item} index={index} />)}
                    </details>}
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
                    <p>Bestätigen oder lehnen Sie nur nach Prüfung ab. Die Entscheidung ist endgültig. Bei möglichen Datenschutzproblemen stoppen Sie die weitere Verarbeitung und folgen Sie dem geltenden Verfahren.</p>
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
                    {workspaceSaveState !== 'saved' && <p role="status">Die Entscheidung ist gesperrt, bis alle Arbeitsstände gespeichert sind.</p>}
                  </section>
                </>}

                {!(generationTask === 'feedback' && reviewWorkbenchOpen) && reviewStep === 'completion' && reviewCompleted && <section className="g11-completed-review" aria-labelledby="g11-completed-review-title">
                  <h2 id="g11-completed-review-title" ref={completedReviewHeading} tabIndex={-1}>
                    Analytikprüfung {session.stage === 'analytics_confirmed' || session.stage === 'feedback_review' ? 'bestätigt' : 'abgelehnt'}
                  </h2>
                  <p>
                    {saveState === 'saved'
                      ? 'Der Abschluss ist lokal gespeichert.'
                      : 'Der vollständige Abschluss ist angewendet, aber noch nicht dauerhaft gespeichert.'}
                  </p>
                  {saveState === 'saved' && <p>
                    Zusammenfassung: {session.analytics?.reviewed ? 'Arbeitsversion' : 'Originalanalyse'} mit {analyticsForReview(session, 'working')?.segments.length ?? 0} Segmenten ·
                    {' '}Bewertung: {completedReviewEvaluations.at(-1)?.status === 'submitted'
                      ? 'eingereicht'
                      : completedReviewEvaluations.at(-1)?.status === 'skipped' ? 'übersprungen' : 'kein Bewertungseintrag'}.
                  </p>}
                  {saveState !== 'saved' && <button disabled={!writable || busy} onClick={() => void retrySessionSave(session.session_id)}>
                    Exakten vollständigen Abschluss erneut speichern
                  </button>}
                  <h3>Bewertung (schreibgeschützt)</h3>
                  {completedReviewEvaluations.length
                    ? completedReviewEvaluations.map((item, index) => <EvaluationSummary key={`${item.timestamp}-${index}`} evaluation={item} index={index} />)
                    : <p>Für diesen historischen Abschluss ist kein Bewertungseintrag vorhanden.</p>}
                  <div className="g11-completion-next">
                    {saveState === 'saved' && nextReadySession
                      ? <button type="button" onClick={() => requestSessionSelection(nextReadySession.session_id)}>
                        Nächste Reflexion prüfen: {reflectionDisplayLabels.get(nextReadySession.session_id) ?? nextReadySession.reflection_label}
                      </button>
                      : <button type="button" disabled={busy} onClick={() => requestSessionSelection('')}>Zur Reflexionsübersicht</button>}
                  </div>
                </section>}

                <details className="g11-research-record">
                  <summary>Vorbereiteter Text und Forschungsstand</summary>
                  <p>Diese Forschungsdaten werden schreibgeschützt angezeigt. Die Originalanalyse und Korrekturhistorie bleiben in der Analyseansicht zugänglich.</p>
                  <h3>Vorbereiteter Reflexionstext</h3>
                  <pre>{session.prepared_text}</pre>
                  {session.feedback?.format === 'paired_document_generation'
                    ? <div>
                      <h3>Gepaarter Rückmeldungsdatensatz (Prüfung im Review-Workbench)</h3>
                      <p>
                        {selectedFeedbackPair?.status ?? 'Der Paarstatus wird geprüft.'}
                        {selectedFeedbackPair && hasPairedFeedbackCounts(selectedFeedbackPair)
                          && <> · Dauerhafte Originale: {selectedFeedbackPair.durableOriginals}/2</>}
                      </p>
                    </div>
                    : session.feedback && <div>
                      <h3>{session.feedback.format === 'document_generation'
                        ? 'Historische Einzelgenerierung (schreibgeschützt)'
                        : 'Historischer Legacy-Datensatz (schreibgeschützt)'}</h3>
                      <pre>{typeof session.feedback.draft === 'string'
                        ? session.feedback.draft
                        : session.feedback.draft
                          ? JSON.stringify(session.feedback.draft, null, 2)
                          : typeof session.feedback.original === 'string'
                            ? session.feedback.original
                            : session.feedback.original
                              ? JSON.stringify(session.feedback.original, null, 2)
                              : 'Kein Feedback gespeichert.'}</pre>
                    </div>}
                </details>
              </>}
          </div>
        </div>
        </div>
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
              ? 'Die geprüfte Originalanalyse oder Arbeitsversion wird bestätigt. Die Entscheidung ist endgültig.'
              : 'Die Analytik wird abgelehnt; für diese Sitzung kann keine Feedbackgenerierung beginnen. Die Entscheidung ist endgültig.'}
          </p>
          <p>Die geprüfte Analytik und Bewertung werden lokal gespeichert. Danach endet die Bearbeitung. Bei einem Speicherfehler bleibt der vollständige Abschluss als ungespeicherter Arbeitsstand erhalten.</p>
          <div className="g11-draft-dialog-actions">
            <button ref={cancelFinalizationButton} type="button" disabled={finalizingState} onClick={cancelFinalization}>Abbrechen</button>
            <button type="button" disabled={finalizingState || busy} onClick={() => void confirmFinalization()}>
              {finalizingState ? 'Abschluss wird gespeichert …' : pendingFinalization.decision === 'confirm' ? 'Bestätigen und Abschluss speichern' : 'Ablehnen und Abschluss speichern'}
            </button>
          </div>
        </section>
      </div>}
      {exportSizeWarning && <p className="g11-error" role="alert">{exportSizeWarning}</p>}
      {notice && <p className="g11-notice" role="status">{notice}</p>}
      {error && <p className="g11-error" role="alert">{error}</p>}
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
    <p>Bezieht sich auf die Originalanalyse.</p>
  </section>
}

function downloadJson(value: WorkspaceExport) {
  const contents = isDemoBuild ? JSON.stringify(createDemoBackup(value), null, 2) : serializeWorkspaceExport(value)
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  const stamp = new Date().toISOString().replace('T', '_').replaceAll(':', '').replace(/\.\d{3}Z$/, 'Z')
  link.href = url
  link.download = isDemoBuild ? `DEMO-prebi_${stamp}.json` : `prebi-g1.1_${value.lecturer_id}_${stamp}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
