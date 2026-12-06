import { beginAnalyticsRequest, finishAnalyticsRequest, orderResearchSessions, type ResearchSession } from './researchContracts'
import { AnalyticsApiError, generateAnalytics, validateAnalyticsPayload, type AnalyticsGenerationResult } from './analyticsApi'
import {
  type AnalyticsRequestContext,
  type GenerationLease,
  G11Workspace,
  type PersistenceState,
} from './g11Workspace'
import { canonicalJson } from './ratingValidation'
import { checkPendingGenerationSnapshot, persistGenerationSnapshot } from './generationLifecycle'

export type AnalyticsEligibility = { eligible: true } | { eligible: false; reason: string }

export function analyticsEligibility(
  session: ResearchSession,
  consent: boolean,
  writable: boolean,
  persistenceState: PersistenceState,
  allowPending = false,
): AnalyticsEligibility {
  if (!writable) return { eligible: false, reason: 'Der Arbeitsbereich ist schreibgeschützt.' }
  if (!consent) return { eligible: false, reason: 'Die Zustimmung zur externen Verarbeitung fehlt.' }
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
  private lease: GenerationLease | undefined
  private requestContext: AnalyticsRequestContext | undefined
  private dispatchPending = false
  private outcomePending = false
  private pendingSnapshot: ResearchSession | undefined
  private outcomeSnapshot: ResearchSession | undefined
  private pauseRequested = false
  private starting = false
  private resuming = false
  private blockedAttempt = false
  private nextIndex = 0

  constructor(
    private readonly workspace: G11Workspace,
    private readonly options: CoordinatorOptions,
  ) {
    this.generate = options.generate ?? generateAnalytics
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
    if (!this.progress.completed.includes(sessionId)) {
      this.update({ completed: [...this.progress.completed, sessionId] })
    }
    this.nextIndex++
    this.update({ currentSessionId: null })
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
    if (!this.lease) return
    this.pauseRequested = true
    if (!this.progress.running) this.update({ paused: true, message: 'Die Warteschlange ist angehalten. Die aktive Anfrage wird zuerst abgeschlossen.' })
  }

  async resume(): Promise<void> {
    if (this.resuming) throw new Error('Die Analysewarteschlange wird bereits fortgesetzt.')
    const lease = this.lease
    if (!lease || !this.workspace.isGenerationLeaseCurrent(lease)) {
      throw new Error('Die unterbrochene Warteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
    if (this.progress.running) return
    this.resuming = true
    try {
      if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
      const workspaceSessions = await this.workspace.listApplied()
      const workspaceSessionIds = workspaceSessions.map(session => session.session_id)
      const workspaceState = this.workspace.workspacePersistenceState(workspaceSessionIds)
      if (workspaceState !== 'saved') {
        throw new Error('Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände im Arbeitsbereich.')
      }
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
        this.completePersistedOutcome(sessionId)
      }
      const hasPendingDispatch = this.dispatchPending
      const hasRemainingItems = this.nextIndex < this.progress.queueSessionIds.length
      if ((hasPendingDispatch || hasRemainingItems) && !this.options.hasConsent()) {
        throw new Error('Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.')
      }
      if (hasPendingDispatch) {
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
      this.pauseRequested = false
      this.update({ paused: false, message: '' })
      await this.runQueue()
    } finally {
      this.resuming = false
    }
  }

  private async startQueue(sessionIds: string[]): Promise<void> {
    if (this.starting || this.lease || this.progress.running) throw new Error('Eine Analysewarteschlange läuft bereits.')
    this.starting = true
    let lease: GenerationLease | undefined
    let enteredRunQueue = false
    try {
      if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
      lease = this.workspace.beginGenerationLease()
      this.lease = lease
      const workspaceState = await this.workspacePersistenceState()
      if (workspaceState !== 'saved') {
        throw new Error('Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände im Arbeitsbereich.')
      }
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
      if (!eligible.length) {
        this.workspace.finishGenerationLease(lease)
        this.lease = undefined
        return
      }
      if (await this.workspacePersistenceState() !== 'saved') {
        throw new Error('Der Arbeitsbereich enthält nicht gespeicherte Änderungen.')
      }
      this.nextIndex = 0
      this.pauseRequested = false
      enteredRunQueue = true
      await this.runQueue()
    } catch (error) {
      if (lease && this.lease === lease && !enteredRunQueue) {
        this.workspace.finishGenerationLease(lease)
        this.lease = undefined
      }
      throw error
    } finally {
      this.starting = false
    }
  }

  private async runQueue(): Promise<void> {
    if (!this.lease || this.progress.running) return
    const lease = this.lease
    this.blockedAttempt = false
    this.update({ running: true, paused: false })
    try {
      if (this.dispatchPending) {
        const context = this.requestContext
        const pending = this.pendingSnapshot ?? (context ? await this.workspace.load(context.sessionId) : undefined)
        if (!context || !pending || pending.analytics_request?.attempt_id !== context.attemptId
          || pending.analytics_request.state !== 'pending') {
          this.blockedAttempt = true
          this.pauseQueue('Der ungesendete Anfragezustand konnte nicht sicher wiederhergestellt werden.')
          return
        }
        if (!this.workspace.isAnalyticsRequestContextCurrent(context)) {
          this.blockedAttempt = true
          this.pauseQueue('Der Anfragekontext gehört nicht mehr zum aktuellen Arbeitsbereich.')
          return
        }
        if (await this.workspacePersistenceState() !== 'saved') {
          this.pauseQueue('Speichern Sie zuerst den ausstehenden Arbeitsbereich. Es wurde keine externe Anfrage gesendet.')
          return
        }
        if (!this.options.hasConsent()) {
          this.pauseQueue('Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.')
          return
        }
        await this.dispatchPendingRequest(pending, context)
        if (this.outcomePending || this.dispatchPending || this.blockedAttempt) return
        if (!this.workspace.isGenerationLeaseCurrent(lease)) return
        this.nextIndex++
        if (this.progress.paused) return
      }
      while (this.nextIndex < this.progress.queueSessionIds.length) {
        if (this.pauseRequested) {
          this.pauseQueue('Die Warteschlange wurde angehalten. Zum Fortsetzen ist eine ausdrückliche Aktion erforderlich.')
          return
        }
        if (!this.workspace.isGenerationLeaseCurrent(lease)) {
          this.blockedAttempt = true
          this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Reflexionen wurden nicht übersprungen.')
          return
        }
        if (!this.options.hasConsent()) {
          this.pauseQueue('Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.')
          return
        }
        const workspaceState = await this.workspacePersistenceState()
        if (workspaceState !== 'saved') {
          this.pauseQueue('Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Speichern Sie diese, bevor die Warteschlange fortgesetzt wird.')
          return
        }
        const sessionId = this.progress.queueSessionIds[this.nextIndex]
        const session = await this.workspace.load(sessionId)
        if (!session) {
          this.update({ exclusions: { ...this.progress.exclusions, [sessionId]: 'Die Sitzung ist nicht mehr vorhanden.' } })
          this.nextIndex++
          continue
        }
        if (session.analytics_request?.state === 'pending') {
          this.pauseQueue('Für eine wartende Reflexion ist bereits ein nicht abgeschlossener Versuch gespeichert. Die Warteschlange wurde nicht fortgesetzt.')
          return
        }
        const eligibility = analyticsEligibility(
          session,
          this.options.hasConsent(),
          this.workspace.canEdit && this.workspace.isGenerationLeaseCurrent(lease),
          workspaceState,
        )
        if (!eligibility.eligible) {
          if (!this.options.hasConsent()) {
            this.pauseQueue('Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.')
            return
          }
          if (!this.workspace.isGenerationLeaseCurrent(lease)) {
            this.blockedAttempt = true
            this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Reflexionen wurden nicht übersprungen.')
            return
          }
          if (await this.workspacePersistenceState() !== 'saved') {
            this.pauseQueue('Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Speichern Sie diese, bevor die Warteschlange fortgesetzt wird.')
            return
          }
          this.update({ exclusions: { ...this.progress.exclusions, [sessionId]: eligibility.reason } })
          this.nextIndex++
          continue
        }
        await this.processSession(session, lease)
        if (this.dispatchPending || this.outcomePending || this.blockedAttempt
          || !this.workspace.isGenerationLeaseCurrent(lease)) return
        this.nextIndex++
        if (this.progress.paused) return
      }
      this.workspace.finishGenerationLease(lease)
      this.lease = undefined
      this.update({ running: false, paused: false, currentSessionId: null, message: 'Die Warteschlange wurde abgeschlossen.' })
    } finally {
      if (this.progress.running) this.update({ running: false })
    }
  }

  private pauseQueue(message: string): void {
    this.pauseRequested = true
    this.update({ paused: true, message, currentSessionId: null })
  }

  private async processSession(session: ResearchSession, lease: GenerationLease): Promise<void> {
    const attemptId = crypto.randomUUID()
    const context = this.workspace.beginAnalyticsRequestContext(lease, session.session_id, attemptId)
    this.requestContext = context
    this.dispatchPending = true
    this.update({ currentSessionId: session.session_id, message: `Reflexion ${session.reflection_label} wird vorbereitet.` })
    let pending = beginAnalyticsRequest(session, attemptId)
    this.pendingSnapshot = pending
    try {
      await persistGenerationSnapshot(this.workspace, pending)
    } catch (error) {
      this.pauseAfterPersistenceFailure(session.session_id, error, 'Die ausstehende Anfrage konnte nicht gespeichert werden. Es wurde keine externe Anfrage gesendet.')
      return
    }

    await this.dispatchPendingRequest(pending, context)
  }

  private async dispatchPendingRequest(pending: ResearchSession, context: AnalyticsRequestContext): Promise<void> {
    const sessionId = context.sessionId
    const workspaceSessions = await this.workspace.listApplied()
    const workspaceSessionIds = workspaceSessions.map(session => session.session_id)
    const workspaceState = this.workspace.workspacePersistenceState(workspaceSessionIds)
    if (workspaceState !== 'saved') {
      this.pauseRequested = true
      this.update({
        paused: true,
        message: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.',
        currentSessionId: sessionId,
      })
      return
    }
    const session = await this.workspace.load(sessionId)
    if (!session || !this.workspace.isAnalyticsRequestContextCurrent(context)) {
      this.blockedAttempt = true
      this.pauseQueue('Der Anfragekontext gehört nicht mehr zum aktuellen Arbeitsbereich.')
      return
    }
    if (session.analytics_request?.attempt_id !== context.attemptId
      || session.analytics_request.state !== 'pending'
      || pending.analytics_request?.attempt_id !== context.attemptId
      || pending.analytics_request.state !== 'pending'
      || canonicalJson(session) !== canonicalJson(pending)) {
      this.blockedAttempt = true
      this.pauseQueue('Der gespeicherte Versuch stimmt nicht mit dem aktuellen Anfragekontext überein. Es wurde nichts gesendet.')
      return
    }
    if (this.workspace.workspacePersistenceState(workspaceSessionIds) !== 'saved') {
      this.pauseRequested = true
      this.update({
        paused: true,
        message: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.',
        currentSessionId: sessionId,
      })
      return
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
        this.blockedAttempt = true
        this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Es wurde nichts gesendet.')
        return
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
        this.pauseRequested = true
        this.update({
          completed: this.progress.completed.includes(sessionId) ? this.progress.completed : [...this.progress.completed, sessionId],
          message: `${dispatchEligibility.reason} Die wartenden Reflexionen bleiben für eine ausdrückliche Fortsetzung in der Warteschlange.`,
          currentSessionId: null,
          paused: true,
        })
      } catch (error) {
        this.pauseAfterPersistenceFailure(sessionId, error, 'Die nicht gesendete Anfrage konnte nicht als unterbrochen gespeichert werden.')
      }
      return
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
      this.blockedAttempt = sharedSnapshotCheck !== 'unsaved' && sharedSnapshotCheck !== 'consent_withdrawn'
      const message = sharedSnapshotCheck === 'unsaved'
        ? 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.'
        : sharedSnapshotCheck === 'consent_withdrawn'
          ? 'Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.'
          : 'Der gespeicherte Analyseversuch ist nicht mehr aktuell. Es wurde nichts gesendet.'
      this.pauseQueue(message)
      return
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
        this.blockedAttempt = true
        this.pauseQueue('Der Analyseausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
        return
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
      if (!this.workspace.isAnalyticsRequestContextCurrent(context)) return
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
      this.blockedAttempt = true
      this.pauseQueue('Der Analyseausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
      return
    }

    try {
      await persistGenerationSnapshot(this.workspace, outcome)
    } catch (error) {
      this.outcomePending = true
      this.outcomeSnapshot = outcome
      this.pauseAfterPersistenceFailure(sessionId, error, 'Das Ergebnis ist vollständig im Arbeitsspeicher, konnte aber nicht gespeichert werden. Die Warteschlange ist angehalten.')
      return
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
    if (pauseAfterOutcome) {
      this.update({ message: `${outcomeMessage} ${this.progress.queueSessionIds.length - this.nextIndex - 1} weitere Reflexion(en) warten.` })
    }
  }

  private pauseAfterPersistenceFailure(sessionId: string, error: unknown, detail: string): void {
    this.pauseRequested = true
    this.update({
      paused: true,
      message: `${detail} ${error instanceof Error ? error.message : 'Speichern fehlgeschlagen.'}`,
      currentSessionId: sessionId,
    })
  }
}
