import { beginAnalyticsRequest, finishAnalyticsRequest, orderResearchSessions, type ResearchSession } from './researchContracts'
import { AnalyticsApiError, generateAnalytics, validateAnalyticsPayload, type AnalyticsGenerationResult } from './analyticsApi'
import {
  type AnalyticsRequestContext,
  type GenerationLease,
  G11Workspace,
  type PersistenceState,
} from './g11Workspace'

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
  private pauseRequested = false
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

  private update(patch: Partial<GenerationProgress>) {
    this.progress = { ...this.progress, ...patch }
    this.options.onChange?.(this.snapshot())
  }

  async eligibility(sessionId: string): Promise<AnalyticsEligibility> {
    const session = await this.workspace.load(sessionId)
    if (!session) return { eligible: false, reason: 'Die Sitzung ist nicht mehr vorhanden.' }
    return analyticsEligibility(
      session,
      this.options.hasConsent(),
      this.workspace.canEdit,
      this.workspace.persistenceState(sessionId),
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
    if (!this.lease || !this.workspace.isGenerationLeaseCurrent(this.lease)) {
      throw new Error('Die unterbrochene Warteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
    if (this.progress.running) return
    this.pauseRequested = false
    this.update({ paused: false, message: '' })
    if (this.outcomePending) {
      const sessionId = this.requestContext?.sessionId
      if (!sessionId || this.workspace.persistenceState(sessionId) !== 'saved') {
        throw new Error('Speichern Sie zuerst den exakten Analyseausgang, bevor Sie die Warteschlange fortsetzen.')
      }
      if (this.requestContext) this.workspace.finishAnalyticsRequestContext(this.requestContext)
      this.requestContext = undefined
      this.outcomePending = false
      this.nextIndex++
    }
    await this.runQueue()
  }

  private async startQueue(sessionIds: string[]): Promise<void> {
    if (this.lease || this.progress.running) throw new Error('Eine Analysewarteschlange läuft bereits.')
    if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
    const uniqueIds = [...new Set(sessionIds)]
    const selected = new Set(uniqueIds)
    const ordered = orderResearchSessions(await this.workspace.list()).filter(session => selected.has(session.session_id))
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
    if (!eligible.length) return
    this.lease = this.workspace.beginGenerationLease()
    this.nextIndex = 0
    this.pauseRequested = false
    await this.runQueue()
  }

  private async runQueue(): Promise<void> {
    if (!this.lease || this.progress.running) return
    const lease = this.lease
    this.update({ running: true, paused: false })
    try {
      if (this.dispatchPending) {
        const context = this.requestContext
        const pending = this.pendingSnapshot ?? (context ? await this.workspace.load(context.sessionId) : undefined)
        if (!context || !pending || pending.analytics_request?.attempt_id !== context.attemptId
          || pending.analytics_request.state !== 'pending') {
          this.pauseRequested = true
          this.update({ paused: true, message: 'Der ungesendete Anfragezustand konnte nicht sicher wiederhergestellt werden.' })
          return
        }
        if (this.workspace.persistenceState(context.sessionId) !== 'saved') {
          this.pauseRequested = true
          this.update({ paused: true, message: 'Speichern Sie zuerst den ausstehenden Anfragezustand. Es wurde keine externe Anfrage gesendet.' })
          return
        }
        await this.dispatchPendingRequest(pending, context)
        if (this.outcomePending) return
        if (!this.workspace.isGenerationLeaseCurrent(lease)) return
        if (this.progress.paused) {
          this.nextIndex++
          return
        }
        this.nextIndex++
      }
      while (this.nextIndex < this.progress.queueSessionIds.length) {
        if (this.pauseRequested) {
          this.update({ paused: true, message: 'Die Warteschlange wurde angehalten. Zum Fortsetzen ist eine ausdrückliche Aktion erforderlich.' })
          return
        }
        const sessionId = this.progress.queueSessionIds[this.nextIndex]
        const session = await this.workspace.load(sessionId)
        if (!session) {
          this.update({ exclusions: { ...this.progress.exclusions, [sessionId]: 'Die Sitzung ist nicht mehr vorhanden.' } })
          this.nextIndex++
          continue
        }
        const eligibility = analyticsEligibility(
          session,
          this.options.hasConsent(),
          this.workspace.canEdit && this.workspace.isGenerationLeaseCurrent(lease),
          this.workspace.persistenceState(sessionId),
        )
        if (!eligibility.eligible) {
          this.update({ exclusions: { ...this.progress.exclusions, [sessionId]: eligibility.reason } })
          this.nextIndex++
          if (!this.options.hasConsent()) {
            this.update({ paused: true, message: 'Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.' })
            return
          }
          continue
        }
        await this.processSession(session, lease)
        if (this.dispatchPending || this.outcomePending || !this.workspace.isGenerationLeaseCurrent(lease)) return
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

  private async processSession(session: ResearchSession, lease: GenerationLease): Promise<void> {
    const attemptId = crypto.randomUUID()
    const context = this.workspace.beginAnalyticsRequestContext(lease, session.session_id, attemptId)
    this.requestContext = context
    this.dispatchPending = true
    this.update({ currentSessionId: session.session_id, message: `Reflexion ${session.reflection_label} wird vorbereitet.` })
    let pending = beginAnalyticsRequest(session, attemptId)
    this.pendingSnapshot = pending
    try {
      await this.workspace.persistenceBarrier(pending)
    } catch (error) {
      this.pauseAfterPersistenceFailure(session.session_id, error, 'Die ausstehende Anfrage konnte nicht gespeichert werden. Es wurde keine externe Anfrage gesendet.')
      return
    }

    await this.dispatchPendingRequest(pending, context)
  }

  private async dispatchPendingRequest(pending: ResearchSession, context: AnalyticsRequestContext): Promise<void> {
    const sessionId = context.sessionId
    const session = await this.workspace.load(sessionId)
    if (!session || !this.workspace.isAnalyticsRequestContextCurrent(context)) return
    const dispatchEligibility = analyticsEligibility(
      session,
      this.options.hasConsent(),
      this.workspace.canEdit,
      this.workspace.persistenceState(sessionId),
      true,
    )
    if (!dispatchEligibility.eligible) {
      const interrupted = finishAnalyticsRequest(pending, context.attemptId, 'interrupted', new Date().toISOString(), undefined, 'dispatch_guard_failed')
      try {
        await this.workspace.persistenceBarrier(interrupted)
        this.workspace.finishAnalyticsRequestContext(context)
        this.requestContext = undefined
        this.dispatchPending = false
        this.pendingSnapshot = undefined
        this.update({ completed: [...this.progress.completed, sessionId], message: dispatchEligibility.reason })
      } catch (error) {
        this.pauseAfterPersistenceFailure(sessionId, error, 'Die nicht gesendete Anfrage konnte nicht als unterbrochen gespeichert werden.')
      }
      return
    }

    this.dispatchPending = false
    this.pendingSnapshot = undefined
    let outcome: ResearchSession
    let pauseAfterOutcome = false
    let outcomeMessage = ''
    try {
      const result = await this.generate(session.reflection_id, session.prepared_text)
      if (!this.workspace.isAnalyticsRequestContextCurrent(context)) return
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
      outcome = finishAnalyticsRequest(pending, context.attemptId, 'succeeded', new Date().toISOString(), analytics)
      outcomeMessage = `Analyse für Reflexion ${session.reflection_label} gespeichert.`
    } catch (error) {
      if (!this.workspace.isAnalyticsRequestContextCurrent(context)) return
      const apiError = error instanceof AnalyticsApiError
        ? error
        : new AnalyticsApiError('unknown_error', 'pause', 'Ein unerwarteter Fehler hat die Warteschlange angehalten.')
      outcome = finishAnalyticsRequest(
        pending,
        context.attemptId,
        apiError.disposition === 'interrupted' ? 'interrupted' : 'failed',
        new Date().toISOString(),
        undefined,
        apiError.category,
      )
      pauseAfterOutcome = apiError.disposition !== 'continue'
      outcomeMessage = apiError.message
    }

    try {
      await this.workspace.persistenceBarrier(outcome)
    } catch (error) {
      this.outcomePending = true
      this.pauseAfterPersistenceFailure(sessionId, error, 'Das Ergebnis ist vollständig im Arbeitsspeicher, konnte aber nicht gespeichert werden. Die Warteschlange ist angehalten.')
      return
    }
    this.workspace.finishAnalyticsRequestContext(context)
    this.requestContext = undefined
    this.outcomePending = false
    this.update({
      completed: [...this.progress.completed, sessionId],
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
