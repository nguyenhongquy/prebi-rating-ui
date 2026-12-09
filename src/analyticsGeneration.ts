import { beginAnalyticsRequest, finishAnalyticsRequest, orderResearchSessions, type ResearchSession } from './researchContracts'
import { AnalyticsApiError, generateAnalytics, validateAnalyticsPayload, type AnalyticsGenerationResult } from './analyticsApi'
import {
  type AnalyticsRequestContext,
  type GenerationLease,
  G11Workspace,
  type PersistenceState,
} from './g11Workspace'
import { canonicalJson } from './ratingValidation'
import { isDemoBuild } from './demoMode'
import {
  checkPendingGenerationSnapshot,
  persistGenerationSnapshot,
  SharedGenerationQueueCoordinator,
  type GenerationQueueDecision,
  type GenerationQueueResult,
} from './generationLifecycle'

export type AnalyticsEligibility = { eligible: true } | { eligible: false; reason: string }

export function analyticsEligibility(
  session: ResearchSession,
  consent: boolean,
  writable: boolean,
  persistenceState: PersistenceState,
  allowPending = false,
): AnalyticsEligibility {
  if (!writable) return { eligible: false, reason: 'Der Arbeitsbereich ist schreibgeschützt.' }
  if (!consent) return { eligible: false, reason: isDemoBuild ? 'Die simulierte Demo-Berechtigung fehlt.' : 'Die Zustimmung zur externen Verarbeitung fehlt.' }
  if (persistenceState !== 'saved') return { eligible: false, reason: 'Der aktuelle Arbeitsstand ist nicht vollständig gespeichert.' }
  if (!['prepared', 'analytics_review'].includes(session.stage)) return { eligible: false, reason: 'Die Reflexion befindet sich nicht in einer freigegebenen Vorbereitungsphase.' }
  if (session.analytics) return { eligible: false, reason: 'Für diese Reflexion liegt bereits eine erfolgreiche Analyse vor.' }
  const allowedRequestStates = allowPending ? ['idle', 'failed', 'interrupted', 'pending'] : ['idle', 'failed', 'interrupted']
  if (!allowedRequestStates.includes(session.analytics_request?.state ?? 'idle')) {
    return { eligible: false, reason: 'Der aktuelle Anfragezustand erlaubt keine neue Generierung.' }
  }
  try {
    validateAnalyticsPayload(session.reflection_id, session.prepared_text)
  } catch (error) {
    return { eligible: false, reason: error instanceof Error ? error.message : 'Die Anfrage überschreitet die zulässigen Grenzen.' }
  }
  return { eligible: true }
}

export type GenerationProgress = {
  running: boolean
  paused: boolean
  queueSessionIds: string[]
  currentSessionId: string | null
  completed: string[]
  exclusions: Record<string, string>
  message: string
}

type GenerationFunction = (id: string, text: string) => Promise<AnalyticsGenerationResult>

type CoordinatorOptions = {
  generate?: GenerationFunction
  hasConsent: () => boolean
  onChange?: (progress: GenerationProgress) => void
}

const initialProgress = (): GenerationProgress => ({
  running: false,
  paused: false,
  queueSessionIds: [],
  currentSessionId: null,
  completed: [],
  exclusions: {},
  message: '',
})

export class AnalyticsGenerationCoordinator {
  private readonly generate: GenerationFunction
  private progress = initialProgress()
  private readonly lifecycle: SharedGenerationQueueCoordinator<string>
  private requestContext: AnalyticsRequestContext | undefined
  private dispatchPending = false
  private outcomePending = false
  private pendingSnapshot: ResearchSession | undefined
  private outcomeSnapshot: ResearchSession | undefined
  private retainedOutcomePause = false
  private retainedOutcomeMessage = ''

  constructor(
    private readonly workspace: G11Workspace,
    private readonly options: CoordinatorOptions,
  ) {
    this.generate = options.generate ?? generateAnalytics
    this.lifecycle = new SharedGenerationQueueCoordinator(workspace, {
      hasConsent: options.hasConsent,
      isRunning: () => this.progress.running,
      isPaused: () => this.progress.paused,
      hasPendingAttempt: () => this.dispatchPending || this.outcomePending,
      setRunning: running => this.update({ running, ...(running ? { paused: false } : {}) }),
      setPaused: message => this.pauseQueue(message),
      onSkip: (sessionId, reason) => this.update({ exclusions: { ...this.progress.exclusions, [sessionId]: reason } }),
      checkTask: (sessionId, lease) => this.checkQueueTask(sessionId, lease),
      processTask: (sessionId, lease) => this.processQueueTask(sessionId, lease),
      resumeAttempt: lease => this.resumePendingAttempt(lease),
      validateResume: lease => this.validateResume(lease),
      onComplete: () => this.update({
        running: false,
        paused: false,
        currentSessionId: null,
        message: 'Die Warteschlange wurde abgeschlossen.',
      }),
      onError: error => this.handleQueueError(error),
    })
  }

  snapshot(): GenerationProgress {
    return structuredClone(this.progress)
  }

  get currentAttemptId(): string | null {
    return this.requestContext?.attemptId ?? null
  }

  private update(patch: Partial<GenerationProgress>) {
    this.progress = { ...this.progress, ...patch }
    this.options.onChange?.(this.snapshot())
  }

  private async workspacePersistenceState(): Promise<PersistenceState> {
    const sessions = await this.workspace.listApplied()
    return this.workspace.workspacePersistenceState(sessions.map(session => session.session_id))
  }

  private completePersistedOutcome(sessionId: string): void {
    if (this.requestContext) this.workspace.finishAnalyticsRequestContext(this.requestContext)
    this.requestContext = undefined
    this.outcomePending = false
    this.outcomeSnapshot = undefined
    const paused = this.retainedOutcomePause
    const message = this.retainedOutcomeMessage
    this.retainedOutcomePause = false
    this.retainedOutcomeMessage = ''
    if (!this.progress.completed.includes(sessionId)) {
      this.update({
        completed: [...this.progress.completed, sessionId],
        paused,
        message: paused ? message : this.progress.message,
        currentSessionId: null,
      })
    } else {
      this.update({ paused, message: paused ? message : this.progress.message, currentSessionId: null })
    }
  }

  async eligibility(sessionId: string): Promise<AnalyticsEligibility> {
    const workspaceState = await this.workspacePersistenceState()
    if (workspaceState !== 'saved') {
      return { eligible: false, reason: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen.' }
    }
    const session = await this.workspace.load(sessionId)
    if (!session) return { eligible: false, reason: 'Die Sitzung ist nicht mehr vorhanden.' }
    return analyticsEligibility(
      session,
      this.options.hasConsent(),
      this.workspace.canEdit,
      workspaceState,
    )
  }

  async startIndividual(sessionId: string): Promise<void> {
    await this.startQueue([sessionId])
  }

  async startBatch(sessionIds: string[]): Promise<void> {
    await this.startQueue(sessionIds)
  }

  async retryGeneration(sessionId: string): Promise<void> {
    await this.startQueue([sessionId])
  }

  pause(): void {
    this.lifecycle.pause()
  }

  async resume(): Promise<void> {
    await this.lifecycle.resume()
  }

  private async startQueue(sessionIds: string[]): Promise<void> {
    await this.lifecycle.startQueue(async () => {
      const uniqueIds = [...new Set(sessionIds)]
      const selected = new Set(uniqueIds)
      const ordered = orderResearchSessions(await this.workspace.listApplied()).filter(session => selected.has(session.session_id))
      const exclusions: Record<string, string> = {}
      const eligible: string[] = []
      for (const session of ordered) {
        const state = await this.eligibility(session.session_id)
        if (state.eligible) eligible.push(session.session_id)
        else exclusions[session.session_id] = state.reason
      }
      for (const id of uniqueIds) {
        if (!ordered.some(session => session.session_id === id)) exclusions[id] = 'Die Sitzung ist nicht mehr vorhanden.'
      }
      this.update({
        ...initialProgress(),
        queueSessionIds: eligible,
        exclusions,
        paused: false,
        message: eligible.length ? '' : 'Keine ausgewählten Reflexionen sind derzeit generierungsfähig.',
      })
      return eligible
    })
  }

  private pauseQueue(message: string): void {
    this.update({ paused: true, message, currentSessionId: null })
  }

  private async checkQueueTask(sessionId: string, lease: GenerationLease): Promise<GenerationQueueDecision> {
    if (!this.workspace.isGenerationLeaseCurrent(lease)) {
      return { action: 'stale', reason: 'Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Reflexionen wurden nicht übersprungen.' }
    }
    if (!this.options.hasConsent()) {
      return { action: 'pause', reason: 'Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.' }
    }
    const workspaceState = await this.workspacePersistenceState()
    if (workspaceState !== 'saved') {
      return { action: 'pause', reason: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Speichern Sie diese, bevor die Warteschlange fortgesetzt wird.' }
    }
    const session = await this.workspace.load(sessionId)
    if (!session) return { action: 'skip', reason: 'Die Sitzung ist nicht mehr vorhanden.' }
    if (session.analytics_request?.state === 'pending') {
      return { action: 'pause', reason: 'Für eine wartende Reflexion ist bereits ein nicht abgeschlossener Versuch gespeichert. Die Warteschlange wurde nicht fortgesetzt.' }
    }
    const eligibility = analyticsEligibility(
      session,
      this.options.hasConsent(),
      this.workspace.canEdit && this.workspace.isGenerationLeaseCurrent(lease),
      workspaceState,
    )
    if (eligibility.eligible) return { action: 'process' }
    if (!this.workspace.isGenerationLeaseCurrent(lease)) {
      return { action: 'stale', reason: 'Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Reflexionen wurden nicht übersprungen.' }
    }
    if (!this.options.hasConsent()) {
      return { action: 'pause', reason: 'Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.' }
    }
    return { action: 'skip', reason: eligibility.reason }
  }

  private async processQueueTask(sessionId: string, lease: GenerationLease): Promise<GenerationQueueResult> {
    const session = await this.workspace.load(sessionId)
    if (!session) return 'completed'
    if (!this.workspace.isGenerationLeaseCurrent(lease)) return 'stale'
    return this.processSession(session, lease)
  }

  private async validateResume(lease: GenerationLease): Promise<void> {
    const workspaceSessions = await this.workspace.listApplied()
    const workspaceSessionIds = workspaceSessions.map(session => session.session_id)
    if (this.outcomePending) {
      const context = this.requestContext
      const snapshot = this.outcomeSnapshot
      const sessionId = context?.sessionId
      const current = sessionId ? await this.workspace.load(sessionId) : undefined
      if (!context || !snapshot || !sessionId || !current
        || !this.workspace.isAnalyticsRequestContextCurrent(context)
        || current.analytics_request?.attempt_id !== context.attemptId
        || current.analytics_request.state !== snapshot.analytics_request?.state
        || current.analytics_request.state === 'pending'
        || canonicalJson(current) !== canonicalJson(snapshot)
        || this.workspace.persistenceState(sessionId) !== 'saved'
        || this.workspace.workspacePersistenceState(workspaceSessionIds) !== 'saved') {
        throw new Error('Speichern Sie zuerst den exakten Analyseausgang, bevor Sie die Warteschlange fortsetzen.')
      }
    }
    if ((this.dispatchPending || (this.lifecycle.hasRemainingTasks && !this.outcomePending))
      && !this.options.hasConsent()) {
      throw new Error('Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.')
    }
    if (this.dispatchPending) {
      const context = this.requestContext
      const snapshot = this.pendingSnapshot
      const current = context ? await this.workspace.load(context.sessionId) : undefined
      if (!context || !snapshot || !current
        || !this.workspace.isAnalyticsRequestContextCurrent(context)
        || current.analytics_request?.attempt_id !== context.attemptId
        || current.analytics_request.state !== 'pending'
        || snapshot.analytics_request?.attempt_id !== context.attemptId
        || snapshot.analytics_request.state !== 'pending'
        || this.workspace.persistenceState(context.sessionId) !== 'saved'
        || this.workspace.workspacePersistenceState(workspaceSessionIds) !== 'saved') {
        throw new Error('Der ausstehende Versuch konnte nicht sicher fortgesetzt werden. Prüfen Sie den gespeicherten Arbeitsstand.')
      }
    }
    if (!this.workspace.isGenerationLeaseCurrent(lease)) {
      throw new Error('Die unterbrochene Warteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
  }

  private async resumePendingAttempt(lease: GenerationLease): Promise<GenerationQueueResult> {
    if (this.outcomePending) {
      const context = this.requestContext
      const snapshot = this.outcomeSnapshot
      if (!context || !snapshot || !this.workspace.isAnalyticsRequestContextCurrent(context)) return 'stale'
      try {
        await persistGenerationSnapshot(this.workspace, snapshot)
      } catch (error) {
        this.pauseAfterPersistenceFailure(context.sessionId, error, 'Das exakte Analyseergebnis konnte nicht erneut gespeichert werden.')
        return 'pause'
      }
      this.completePersistedOutcome(context.sessionId)
      return this.progress.paused ? 'completed_paused' : 'completed'
    }
    const context = this.requestContext
    const pending = this.pendingSnapshot ?? (context ? await this.workspace.load(context.sessionId) : undefined)
    if (!context || !pending || pending.analytics_request?.attempt_id !== context.attemptId
      || pending.analytics_request.state !== 'pending') {
      if (context) this.invalidateRequestContext(context)
      this.pauseQueue('Der ungesendete Anfragezustand konnte nicht sicher wiederhergestellt werden.')
      return 'stale'
    }
    if (!this.workspace.isAnalyticsRequestContextCurrent(context)
      || !this.workspace.isGenerationLeaseCurrent(lease)) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Der Anfragekontext gehört nicht mehr zum aktuellen Arbeitsbereich.')
      return 'stale'
    }
    if (!this.options.hasConsent()) {
      this.pauseQueue('Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.')
      return 'pause'
    }
    const result = await this.dispatchPendingRequest(pending, context)
    if (this.dispatchPending || this.outcomePending) return 'pause'
    if (!this.workspace.isGenerationLeaseCurrent(lease)) return 'stale'
    return result
  }

  private handleQueueError(error: unknown): void {
    if (this.dispatchPending || this.outcomePending) {
      this.pauseQueue('Der aktuelle Analyseversuch bleibt für eine ausdrückliche Wiederaufnahme erhalten.')
      return
    }
    if (this.requestContext) this.workspace.finishAnalyticsRequestContext(this.requestContext)
    this.requestContext = undefined
    this.update({ paused: false, currentSessionId: null })
    if (error instanceof Error) this.update({ message: error.message })
  }

  private invalidateRequestContext(context: AnalyticsRequestContext): void {
    this.workspace.finishAnalyticsRequestContext(context)
    if (this.requestContext?.token !== context.token) return
    this.requestContext = undefined
    this.dispatchPending = false
    this.outcomePending = false
    this.pendingSnapshot = undefined
    this.outcomeSnapshot = undefined
    this.retainedOutcomePause = false
    this.retainedOutcomeMessage = ''
  }

  private async processSession(
    session: ResearchSession,
    lease: GenerationLease,
  ): Promise<GenerationQueueResult> {
    const attemptId = crypto.randomUUID()
    const context = this.workspace.beginAnalyticsRequestContext(lease, session.session_id, attemptId)
    this.requestContext = context
    this.dispatchPending = true
    this.update({ currentSessionId: session.session_id, message: `Reflexion ${session.reflection_label} wird vorbereitet.` })
    let pending: ResearchSession
    try {
      pending = beginAnalyticsRequest(session, attemptId)
    } catch (error) {
      this.invalidateRequestContext(context)
      throw error
    }
    this.pendingSnapshot = pending
    try {
      await persistGenerationSnapshot(this.workspace, pending)
    } catch (error) {
      this.pauseAfterPersistenceFailure(session.session_id, error, 'Die ausstehende Anfrage konnte nicht gespeichert werden. Es wurde keine externe Anfrage gesendet.')
      return 'pause'
    }

    return this.dispatchPendingRequest(pending, context)
  }

  private async dispatchPendingRequest(
    pending: ResearchSession,
    context: AnalyticsRequestContext,
  ): Promise<GenerationQueueResult> {
    const sessionId = context.sessionId
    const workspaceSessions = await this.workspace.listApplied()
    const workspaceSessionIds = workspaceSessions.map(session => session.session_id)
    const workspaceState = this.workspace.workspacePersistenceState(workspaceSessionIds)
    if (workspaceState !== 'saved') {
      this.update({
        paused: true,
        message: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.',
        currentSessionId: sessionId,
      })
      return 'pause'
    }
    const session = await this.workspace.load(sessionId)
    if (!session || !this.workspace.isAnalyticsRequestContextCurrent(context)) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Der Anfragekontext gehört nicht mehr zum aktuellen Arbeitsbereich.')
      return 'stale'
    }
    if (session.analytics_request?.attempt_id !== context.attemptId
      || session.analytics_request.state !== 'pending'
      || pending.analytics_request?.attempt_id !== context.attemptId
      || pending.analytics_request.state !== 'pending'
      || canonicalJson(session) !== canonicalJson(pending)) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Der gespeicherte Versuch stimmt nicht mit dem aktuellen Anfragekontext überein. Es wurde nichts gesendet.')
      return 'stale'
    }
    if (this.workspace.workspacePersistenceState(workspaceSessionIds) !== 'saved') {
      this.update({
        paused: true,
        message: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.',
        currentSessionId: sessionId,
      })
      return 'pause'
    }
    const dispatchEligibility = analyticsEligibility(
      session,
      this.options.hasConsent(),
      this.workspace.canEdit,
      this.workspace.workspacePersistenceState(workspaceSessionIds),
      true,
    )
    if (!dispatchEligibility.eligible) {
      if (!this.workspace.isAnalyticsRequestContextCurrent(context)) {
        this.invalidateRequestContext(context)
        this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Es wurde nichts gesendet.')
        return 'stale'
      }
      const interrupted = finishAnalyticsRequest(session, context.attemptId, 'interrupted', new Date().toISOString(), undefined, 'dispatch_guard_failed')
      this.dispatchPending = false
      this.pendingSnapshot = undefined
      this.outcomeSnapshot = interrupted
      this.outcomePending = true
      try {
        await persistGenerationSnapshot(this.workspace, interrupted)
        this.workspace.finishAnalyticsRequestContext(context)
        this.requestContext = undefined
        this.outcomePending = false
        this.outcomeSnapshot = undefined
        this.retainedOutcomePause = false
        this.retainedOutcomeMessage = ''
        this.update({
          completed: this.progress.completed.includes(sessionId) ? this.progress.completed : [...this.progress.completed, sessionId],
          message: `${dispatchEligibility.reason} Die wartenden Reflexionen bleiben für eine ausdrückliche Fortsetzung in der Warteschlange.`,
          currentSessionId: null,
          paused: true,
        })
        return 'completed_paused'
      } catch (error) {
        this.pauseAfterPersistenceFailure(sessionId, error, 'Die nicht gesendete Anfrage konnte nicht als unterbrochen gespeichert werden.')
        return 'pause'
      }
    }

    const sharedSnapshotCheck = await checkPendingGenerationSnapshot({
      workspace: this.workspace,
      sessionId,
      attemptId: context.attemptId,
      expected: session,
      isContextCurrent: () => this.workspace.isAnalyticsRequestContextCurrent(context),
      pendingAttempt: current => current.analytics_request?.state === 'pending'
        ? current.analytics_request.attempt_id
        : null,
      hasConsent: this.options.hasConsent,
    })
    if (sharedSnapshotCheck !== 'current') {
      const message = sharedSnapshotCheck === 'unsaved'
        ? 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.'
        : sharedSnapshotCheck === 'consent_withdrawn'
          ? 'Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.'
          : 'Der gespeicherte Analyseversuch ist nicht mehr aktuell. Es wurde nichts gesendet.'
      if (sharedSnapshotCheck === 'stale_context' || sharedSnapshotCheck === 'missing' || sharedSnapshotCheck === 'stale_snapshot') {
        this.invalidateRequestContext(context)
      }
      this.pauseQueue(message)
      return sharedSnapshotCheck === 'stale_context' || sharedSnapshotCheck === 'missing' || sharedSnapshotCheck === 'stale_snapshot'
        ? 'stale'
        : 'pause'
    }

    this.dispatchPending = false
    this.pendingSnapshot = undefined
    let outcome: ResearchSession
    let pauseAfterOutcome = false
    let outcomeMessage = ''
    try {
      const result = await this.generate(session.reflection_id, session.prepared_text)
      const latest = await this.workspace.load(sessionId)
      if (!latest || !this.workspace.isAnalyticsRequestContextCurrent(context)
        || latest.analytics_request?.attempt_id !== context.attemptId
        || latest.analytics_request.state !== 'pending'
        || canonicalJson(latest) !== canonicalJson(session)) {
        this.invalidateRequestContext(context)
        this.pauseQueue('Der Analyseausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
        return 'stale'
      }
      const metadata = result.artifact.metadata as Record<string, unknown>
      const analytics = {
        original: result.artifact,
        reviewed: null,
        confirmed_at: null,
        locked_at: null,
        rejection: null,
        source_schema_version: metadata.schema_version as string,
        source_model_version: metadata.model_identifier as string,
        source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
        generation_backend_commit: result.generationBackendCommit,
      }
      outcome = finishAnalyticsRequest(session, context.attemptId, 'succeeded', new Date().toISOString(), analytics)
      outcomeMessage = `Analyse für Reflexion ${session.reflection_label} gespeichert.`
    } catch (error) {
      if (!this.workspace.isAnalyticsRequestContextCurrent(context)) {
        this.invalidateRequestContext(context)
        this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Der Analyseausgang wurde nicht angewendet.')
        return 'stale'
      }
      const apiError = error instanceof AnalyticsApiError
        ? error
        : new AnalyticsApiError('unknown_error', 'pause', 'Ein unerwarteter Fehler hat die Warteschlange angehalten.')
      outcome = finishAnalyticsRequest(
        session,
        context.attemptId,
        apiError.disposition === 'interrupted' ? 'interrupted' : 'failed',
        new Date().toISOString(),
        undefined,
        apiError.category,
      )
      pauseAfterOutcome = apiError.disposition !== 'continue'
      outcomeMessage = apiError.message
    }

    const latest = await this.workspace.load(sessionId)
    if (!latest || !this.workspace.isAnalyticsRequestContextCurrent(context)
      || latest.analytics_request?.attempt_id !== context.attemptId
      || latest.analytics_request.state !== 'pending'
      || canonicalJson(latest) !== canonicalJson(session)) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Der Analyseausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
      return 'stale'
    }

    this.retainedOutcomePause = pauseAfterOutcome
    this.retainedOutcomeMessage = pauseAfterOutcome ? outcomeMessage : ''
    try {
      await persistGenerationSnapshot(this.workspace, outcome)
    } catch (error) {
      this.outcomePending = true
      this.outcomeSnapshot = outcome
      this.pauseAfterPersistenceFailure(sessionId, error, 'Das Ergebnis ist vollständig im Arbeitsspeicher, konnte aber nicht gespeichert werden. Die Warteschlange ist angehalten.')
      return 'pause'
    }
    this.workspace.finishAnalyticsRequestContext(context)
    this.requestContext = undefined
    this.outcomePending = false
    this.outcomeSnapshot = undefined
    this.update({
      completed: this.progress.completed.includes(sessionId) ? this.progress.completed : [...this.progress.completed, sessionId],
      currentSessionId: pauseAfterOutcome ? null : this.progress.currentSessionId,
      message: outcomeMessage,
      ...(pauseAfterOutcome ? { paused: true } : {}),
    })
    return pauseAfterOutcome ? 'completed_paused' : 'completed'
  }

  private pauseAfterPersistenceFailure(sessionId: string, error: unknown, detail: string): void {
    this.update({
      paused: true,
      message: `${detail} ${error instanceof Error ? error.message : 'Speichern fehlgeschlagen.'}`,
      currentSessionId: sessionId,
    })
  }
}
