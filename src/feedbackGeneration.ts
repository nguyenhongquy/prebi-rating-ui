import { createFeedbackGenerationRequest, FeedbackApiError, generateFeedback, type FeedbackGenerationResult } from './feedbackApi'
import {
  beginPairedFeedbackRequest,
  finishPairedFeedbackRequest,
  isAnalyticsReviewReadOnly,
  orderResearchSessions,
  pairedFeedbackComparison,
  type ResearchSession,
} from './researchContracts'
import {
  type FeedbackRequestContext,
  type GenerationLease,
  G11Workspace,
  type PersistenceState,
} from './g11Workspace'
import {
  checkPendingGenerationSnapshot,
  persistGenerationSnapshot,
  SharedGenerationQueueCoordinator,
  type GenerationQueueDecision,
  type GenerationQueueResult,
} from './generationLifecycle'
import { canonicalJson } from './ratingValidation'
import type { FeedbackCondition } from './feedbackContracts'
import { isDemoBuild } from './demoMode'

export type FeedbackEligibility =
  | { eligible: true; conditions: FeedbackCondition[] }
  | { eligible: false; reason: string }

export interface FeedbackWorkItem {
  sessionId: string
  condition: FeedbackCondition
}

export interface FeedbackOutcomeSummary {
  sessionId: string
  condition: FeedbackCondition
  attemptId: string
  state: 'succeeded' | 'failed' | 'interrupted'
  safeErrorCategory: string | null
}

export interface FeedbackGenerationProgress {
  running: boolean
  paused: boolean
  selectedSessionIds: string[]
  queueSessionIds: string[]
  queueConditions: FeedbackWorkItem[]
  currentSessionId: string | null
  currentCondition: FeedbackCondition | null
  outcomes: FeedbackOutcomeSummary[]
  exclusions: Record<string, string>
  message: string
}

type GenerationFunction = (
  condition: FeedbackCondition,
  analytics: Record<string, unknown>,
  reference: { type: 'analytics'; revision: 0; state: 'confirmed'; confirmed_at: string },
) => Promise<FeedbackGenerationResult>

type CoordinatorOptions = {
  generate?: GenerationFunction
  hasConsent: () => boolean
  onChange?: (progress: FeedbackGenerationProgress) => void
}

const initialProgress = (): FeedbackGenerationProgress => ({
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

const conditions: FeedbackCondition[] = ['G1', 'G1.1']
const unexpectedFeedbackQueueError = 'Ein unerwarteter Fehler hat die Feedbackwarteschlange angehalten. Prüfen Sie den Speicherstatus, bevor Sie sie ausdrücklich fortsetzen.'
const controlledFeedbackQueueErrors = new Set([
  'Eine Generierungswarteschlange läuft bereits.',
  'Der Arbeitsbereich ist schreibgeschützt.',
  'Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände im Arbeitsbereich.',
  'Die Generierungswarteschlange wird bereits fortgesetzt.',
  'Die unterbrochene Warteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.',
  'Speichern Sie zuerst den exakten Feedbackausgang, bevor Sie die Warteschlange fortsetzen.',
  'Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.',
  'Der ausstehende Feedbackversuch gehört nicht mehr zum aktuellen Arbeitsbereich.',
  'Der ausstehende Feedbackversuch konnte nicht sicher fortgesetzt werden.',
  'Die unterbrochene Feedbackwarteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.',
])

function safeFeedbackQueueError(error: unknown): string {
  if (error instanceof FeedbackApiError) return error.message
  if (error instanceof Error && controlledFeedbackQueueErrors.has(error.message)) return error.message
  return unexpectedFeedbackQueueError
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function evaluateFeedbackEligibility(
  session: ResearchSession,
  consent: boolean,
  writable: boolean,
  persistenceState: PersistenceState,
): FeedbackEligibility {
  if (!writable) return { eligible: false, reason: 'Der Arbeitsbereich ist schreibgeschützt.' }
  if (!consent) return { eligible: false, reason: isDemoBuild ? 'Die simulierte Demo-Berechtigung fehlt.' : 'Die Zustimmung zur externen Verarbeitung fehlt.' }
  if (persistenceState !== 'saved') return { eligible: false, reason: 'Der aktuelle Arbeitsstand ist nicht vollständig gespeichert.' }
  if (session.stage !== 'analytics_confirmed') return { eligible: false, reason: 'Erforderlich sind bestätigte und noch nicht abgelehnte Analysen.' }
  const analytics = session.analytics
  if (!analytics?.confirmed_at || analytics.rejection || !isRecord(analytics.reviewed)) {
    return { eligible: false, reason: 'Es liegt keine gültige bestätigte Analyse vor.' }
  }
  if (session.analytics_request?.state !== 'succeeded'
    || !session.analytics_attempt_ids?.includes(session.analytics_request.attempt_id ?? '')
    || !session.events.some(event => event.type === 'analytics_succeeded'
      && isRecord(event.details)
      && event.details.attempt_id === session.analytics_request?.attempt_id)
    || !session.events.some(event => event.type === 'analytics_confirmed')) {
    return { eligible: false, reason: 'Der erfolgreiche Analyseverlauf oder die Bestätigung ist unvollständig.' }
  }
  if (isAnalyticsReviewReadOnly(session)) return { eligible: false, reason: 'Text-korrigierte historische Analysen sind nicht für die Generierung zugelassen.' }
  const reviewed = analytics.reviewed
  const metadata = reviewed.metadata
  if (reviewed.state !== 'confirmed'
    || reviewed.document_id !== session.reflection_id
    || reviewed.original_text !== session.prepared_text
    || reviewed.document_text !== session.prepared_text
    || !isRecord(metadata)
    || metadata.schema_version !== '1.0.0'
    || metadata.codebook_version !== '0.1.0'
    || Array.from(session.prepared_text).length > 15_000
    || !session.prepared_text.trim()) {
    return { eligible: false, reason: 'Die bestätigte Analyse oder der vorbereitete Text ist nicht unterstützt oder stimmt nicht überein.' }
  }
  if (!analytics.locked_at && (session.feedback !== null
    || session.feedback_request?.state !== 'idle'
    || (session.feedback_attempt_ids?.length ?? 0) > 0)) {
    return { eligible: false, reason: 'Sitzungsverlauf und dauerhafte Analysesperre stimmen nicht überein.' }
  }
  const confirmedAnalyticsReference = {
    type: 'analytics' as const,
    revision: 0 as const,
    state: 'confirmed' as const,
    confirmed_at: analytics.confirmed_at,
  }
  const preflight = (conditionsToCheck: FeedbackCondition[]) => {
    try {
      for (const condition of conditionsToCheck) {
        createFeedbackGenerationRequest(condition, reviewed, confirmedAnalyticsReference)
      }
      return null
    } catch (error) {
      return error instanceof FeedbackApiError
        ? error.message
        : 'Die Feedbackanfrage konnte nicht sicher vorbereitet werden. Prüfen Sie die bestätigte Analyse.'
    }
  }
  if (session.feedback === null) {
    if (analytics.locked_at) return { eligible: false, reason: 'Eine vorhandene Sperre ohne Paired-Feedback-Verlauf ist inkonsistent.' }
    const preflightReason = preflight(conditions)
    if (preflightReason) return { eligible: false, reason: preflightReason }
    return { eligible: true, conditions: [...conditions] }
  }
  if (session.feedback.format !== 'paired_document_generation') {
    return { eligible: false, reason: 'Historische Feedbackdatensätze sind nicht für Paired-Generierung zugelassen.' }
  }
  if (!analytics.locked_at) return { eligible: false, reason: 'Paired-Feedback-Verlauf fehlt die permanente Analysesperre.' }
  const missing = conditions.filter(condition => {
    const state = session.feedback?.format === 'paired_document_generation'
      ? session.feedback.conditions[condition]
      : undefined
    return Boolean(state
      && !state.original
      && ['idle', 'failed', 'interrupted'].includes(state.request.state))
  })
  if (!missing.length) {
    const comparison = pairedFeedbackComparison(session)
    return { eligible: false, reason: comparison.complete
      ? 'Das Feedbackpaar ist vollständig; inkompatible Paare werden nicht erneut generiert.'
      : 'Für diese Reflexion gibt es derzeit keine fehlende Feedbackbedingung.' }
  }
  const preflightReason = preflight(missing)
  if (preflightReason) return { eligible: false, reason: preflightReason }
  return { eligible: true, conditions: missing }
}

export function feedbackEligibility(
  session: ResearchSession,
  consent: boolean,
  writable: boolean,
  persistenceState: PersistenceState,
): FeedbackEligibility {
  try {
    return evaluateFeedbackEligibility(session, consent, writable, persistenceState)
  } catch {
    return {
      eligible: false,
      reason: 'Die Feedbackberechtigung konnte nicht sicher geprüft werden. Prüfen Sie die bestätigte Analyse.',
    }
  }
}

export class PairedFeedbackGenerationCoordinator {
  private readonly generate: GenerationFunction
  private progress = initialProgress()
  private queueActionOwner: { errorHandled: boolean; handledError: unknown } | undefined
  private readonly lifecycle: SharedGenerationQueueCoordinator<FeedbackWorkItem>
  private requestContext: FeedbackRequestContext | undefined
  private dispatchPending = false
  private outcomePending = false
  private pendingSnapshot: ResearchSession | undefined
  private outcomeSnapshot: ResearchSession | undefined

  constructor(
    private readonly workspace: G11Workspace,
    private readonly options: CoordinatorOptions,
  ) {
    this.generate = options.generate ?? generateFeedback
    this.lifecycle = new SharedGenerationQueueCoordinator(workspace, {
      hasConsent: options.hasConsent,
      isRunning: () => this.progress.running,
      isPaused: () => this.progress.paused,
      hasPendingAttempt: () => this.dispatchPending || this.outcomePending,
      setRunning: running => this.update({ running, ...(running ? { paused: false } : {}) }),
      setPaused: message => this.pauseQueue(message),
      onSkip: (item, reason) => this.update({ exclusions: { ...this.progress.exclusions, [item.sessionId]: reason } }),
      checkTask: (item, lease) => this.checkQueueTask(item, lease),
      processTask: (item, lease) => this.processQueueTask(item, lease),
      resumeAttempt: lease => this.resumePendingAttempt(lease),
      validateResume: lease => this.validateResume(lease),
      onComplete: () => this.update({
        running: false,
        paused: false,
        currentSessionId: null,
        currentCondition: null,
        message: 'Die Paired-Feedbackwarteschlange wurde abgeschlossen.',
      }),
      onError: error => {
        if (this.queueActionOwner) {
          this.queueActionOwner.errorHandled = true
          this.queueActionOwner.handledError = error
        }
        this.handleQueueError(error)
      },
    })
  }

  snapshot(): FeedbackGenerationProgress {
    return structuredClone(this.progress)
  }

  get hasLiveQueue(): boolean {
    return this.lifecycle.hasLiveQueue
  }

  get remainingTasks(): readonly FeedbackWorkItem[] {
    return this.lifecycle.remainingTasks
  }

  get currentAttemptId(): string | null {
    return this.requestContext?.attemptId ?? null
  }

  private update(patch: Partial<FeedbackGenerationProgress>) {
    this.progress = { ...this.progress, ...patch }
    this.options.onChange?.(this.snapshot())
  }

  private async workspacePersistenceState(): Promise<PersistenceState> {
    const sessions = await this.workspace.listApplied()
    return this.workspace.workspacePersistenceState(sessions.map(session => session.session_id))
  }

  private contextCurrent(context = this.requestContext): context is FeedbackRequestContext {
    return Boolean(context && this.workspace.isFeedbackRequestContextCurrent(context))
  }

  async eligibility(sessionId: string): Promise<FeedbackEligibility> {
    const workspaceState = await this.workspacePersistenceState()
    if (workspaceState !== 'saved') {
      return { eligible: false, reason: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen.' }
    }
    const session = await this.workspace.load(sessionId)
    if (!session) return { eligible: false, reason: 'Die Sitzung ist nicht mehr vorhanden.' }
    return feedbackEligibility(session, this.options.hasConsent(), this.workspace.canEdit, workspaceState)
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
    await this.runQueueAction(() => this.lifecycle.resume(), 'resume')
  }

  private async startQueue(sessionIds: string[]): Promise<void> {
    await this.runQueueAction(() => this.lifecycle.startQueue(async () => {
      const uniqueIds = [...new Set(sessionIds)]
      const selected = new Set(uniqueIds)
      const ordered = orderResearchSessions(await this.workspace.listApplied()).filter(session => selected.has(session.session_id))
      const exclusions: Record<string, string> = {}
      const queueConditions: FeedbackWorkItem[] = []
      for (const session of ordered) {
        const eligibility = await this.eligibility(session.session_id)
        if (eligibility.eligible) {
          for (const condition of eligibility.conditions) queueConditions.push({ sessionId: session.session_id, condition })
        } else {
          exclusions[session.session_id] = eligibility.reason
        }
      }
      for (const sessionId of uniqueIds) {
        if (!ordered.some(session => session.session_id === sessionId)) {
          exclusions[sessionId] = 'Die Sitzung ist nicht mehr vorhanden.'
        }
      }
      this.update({
        ...initialProgress(),
        selectedSessionIds: uniqueIds,
        queueSessionIds: [...new Set(queueConditions.map(item => item.sessionId))],
        queueConditions,
        exclusions,
        message: queueConditions.length ? '' : 'Keine ausgewählten Reflexionen sind derzeit für Paired-Feedback generierungsfähig.',
      })
      return queueConditions
    }), 'start')
  }

  private async runQueueAction(action: () => Promise<void>, kind: 'start' | 'resume'): Promise<void> {
    if (this.queueActionOwner) {
      throw new Error('Eine Feedbackaktion läuft bereits. Warten Sie, bis die aktive Aktion abgeschlossen ist.')
    }
    if (kind === 'start' && this.lifecycle.hasLiveQueue) {
      throw new Error('Die Paired-Feedbackwarteschlange besteht bereits. Setzen Sie sie ausdrücklich fort.')
    }
    if (kind === 'start' && this.workspace.generationActive) {
      throw new Error('Eine andere Generierungswarteschlange ist aktiv. Warten Sie, bis diese abgeschlossen ist.')
    }
    if (kind === 'resume' && !this.lifecycle.hasLiveQueue) {
      throw new Error('Es gibt keine angehaltene Paired-Feedbackwarteschlange, die fortgesetzt werden kann.')
    }
    const owner = { errorHandled: false, handledError: undefined as unknown }
    this.queueActionOwner = owner
    try {
      await action()
    } catch (error) {
      if (!owner.errorHandled || owner.handledError !== error) this.handleQueueError(error)
      throw new Error(this.progress.message || safeFeedbackQueueError(error))
    } finally {
      if (this.queueActionOwner === owner) this.queueActionOwner = undefined
    }
  }

  private async checkQueueTask(item: FeedbackWorkItem, lease: GenerationLease): Promise<GenerationQueueDecision> {
    if (!this.workspace.isGenerationLeaseCurrent(lease)) {
      return { action: 'stale', reason: 'Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Bedingungen wurden nicht übersprungen.' }
    }
    if (!this.options.hasConsent()) {
      return { action: 'pause', reason: 'Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.' }
    }
    const workspaceState = await this.workspacePersistenceState()
    if (workspaceState !== 'saved') {
      return { action: 'pause', reason: 'Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Speichern Sie diese, bevor die Warteschlange fortgesetzt wird.' }
    }
    const session = await this.workspace.load(item.sessionId)
    if (!session) return { action: 'skip', reason: 'Die Sitzung ist nicht mehr vorhanden.' }
    const eligibility = feedbackEligibility(
      session,
      this.options.hasConsent(),
      this.workspace.canEdit && this.workspace.isGenerationLeaseCurrent(lease),
      this.workspace.persistenceState(item.sessionId),
    )
    if (eligibility.eligible && eligibility.conditions.includes(item.condition)) return { action: 'process' }
    if (!this.workspace.isGenerationLeaseCurrent(lease)) {
      return { action: 'stale', reason: 'Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Bedingungen wurden nicht übersprungen.' }
    }
    if (!this.options.hasConsent()) {
      return { action: 'pause', reason: 'Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.' }
    }
    return {
      action: 'skip',
      reason: eligibility.eligible
        ? `Die Bedingung ${item.condition} ist inzwischen nicht mehr fehlend.`
        : eligibility.reason,
    }
  }

  private async processQueueTask(item: FeedbackWorkItem, lease: GenerationLease): Promise<GenerationQueueResult> {
    const session = await this.workspace.load(item.sessionId)
    if (!session) return 'completed'
    if (!this.workspace.isGenerationLeaseCurrent(lease)) return 'stale'
    return this.processCondition(session, item, lease)
  }

  private async validateResume(lease: GenerationLease): Promise<void> {
    if (this.outcomePending) {
      const context = this.requestContext
      const outcome = this.outcomeSnapshot
      const current = context ? await this.workspace.load(context.sessionId) : undefined
      if (!context || !outcome || !current || !this.contextCurrent(context)
        || (canonicalJson(current) !== canonicalJson(outcome)
          && canonicalJson(current) !== canonicalJson(this.pendingSnapshot))
        || this.workspace.persistenceState(context.sessionId) !== 'saved') {
        throw new Error('Speichern Sie zuerst den exakten Feedbackausgang, bevor Sie die Warteschlange fortsetzen.')
      }
    }
    if (!this.dispatchPending && !this.outcomePending && this.lifecycle.hasRemainingTasks && !this.options.hasConsent()) {
      throw new Error('Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.')
    }
    if (this.dispatchPending && this.options.hasConsent()) {
      const context = this.requestContext
      const snapshot = this.pendingSnapshot
      if (!context || !snapshot || !this.contextCurrent(context)) {
        throw new Error('Der ausstehende Feedbackversuch gehört nicht mehr zum aktuellen Arbeitsbereich.')
      }
      const check = await this.checkPending(snapshot, context)
      if (check !== 'current') throw new Error('Der ausstehende Feedbackversuch konnte nicht sicher fortgesetzt werden.')
    }
    if (!this.workspace.isGenerationLeaseCurrent(lease)) {
      throw new Error('Die unterbrochene Feedbackwarteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
  }

  private async resumePendingAttempt(lease: GenerationLease): Promise<GenerationQueueResult> {
    if (this.outcomePending) {
      try {
        await this.persistRetainedOutcome()
      } catch {
          this.pauseQueue('Speichern Sie den exakten Feedbackausgang erneut, bevor Sie die Warteschlange ausdrücklich fortsetzen.')
        return 'pause'
      }
      this.completePersistedOutcome()
      return this.progress.paused ? 'completed_paused' : 'completed'
    }
    const context = this.requestContext
    const pending = this.pendingSnapshot
    if (!context || !pending || !this.contextCurrent(context)
      || !this.workspace.isGenerationLeaseCurrent(lease)) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Der ausstehende Feedbackversuch konnte nicht sicher wiederhergestellt werden.')
      return 'stale'
    }
    if (!this.options.hasConsent()) {
      return this.persistInterruptedBeforeDispatch(pending, context, 'consent_withdrawn')
    }
    return this.dispatchPendingRequest(pending, context)
  }

  private handleQueueError(error: unknown): void {
    if (this.outcomePending) {
      this.pauseQueue('Speichern Sie den exakten Feedbackausgang erneut, bevor Sie die Warteschlange ausdrücklich fortsetzen.')
      return
    }
    if (this.dispatchPending) {
      this.pauseQueue('Der aktuelle Feedbackversuch bleibt für eine ausdrückliche Wiederaufnahme erhalten.')
      return
    }
    if (this.requestContext) this.workspace.finishFeedbackRequestContext(this.requestContext)
    this.requestContext = undefined
    this.update({
      paused: false,
      currentSessionId: null,
      currentCondition: null,
      message: safeFeedbackQueueError(error),
    })
  }

  private invalidateRequestContext(context?: FeedbackRequestContext): void {
    if (context) this.workspace.finishFeedbackRequestContext(context)
    if (context && this.requestContext?.token !== context.token) return
    this.requestContext = undefined
    this.dispatchPending = false
    this.outcomePending = false
    this.pendingSnapshot = undefined
    this.outcomeSnapshot = undefined
  }

  private async checkPending(snapshot: ResearchSession, context: FeedbackRequestContext) {
    return checkPendingGenerationSnapshot({
      workspace: this.workspace,
      sessionId: context.sessionId,
      attemptId: context.attemptId,
      expected: snapshot,
      isContextCurrent: () => this.workspace.isFeedbackRequestContextCurrent(context),
      pendingAttempt: session => session.feedback?.format === 'paired_document_generation'
        && session.feedback.conditions[context.condition].request.state === 'pending'
        ? session.feedback.conditions[context.condition].request.attempt_id
        : null,
      hasConsent: this.options.hasConsent,
    })
  }

  private async processCondition(
    session: ResearchSession,
    item: FeedbackWorkItem,
    lease: GenerationLease,
  ): Promise<GenerationQueueResult> {
    const attemptId = crypto.randomUUID()
    const context = this.workspace.beginFeedbackRequestContext(lease, session.session_id, attemptId, item.condition)
    this.requestContext = context
    this.dispatchPending = true
    let pending: ResearchSession
    try {
      this.update({
        currentSessionId: session.session_id,
        currentCondition: item.condition,
        message: `Feedbackbedingung ${item.condition} für ${session.reflection_label} wird vorbereitet.`,
      })
      pending = beginPairedFeedbackRequest(session, item.condition, attemptId)
    } catch (error) {
      this.invalidateRequestContext(context)
      throw error
    }
    this.pendingSnapshot = pending
    try {
      await persistGenerationSnapshot(this.workspace, pending)
    } catch {
      this.pauseAfterPersistenceFailure(session.session_id, item.condition,
        'Die ausstehende Feedbackanfrage konnte nicht gespeichert werden. Es wurde keine externe Anfrage gesendet.')
      return 'pause'
    }
    return this.dispatchPendingRequest(pending, context)
  }

  private async dispatchPendingRequest(
    pending: ResearchSession,
    context: FeedbackRequestContext,
  ): Promise<GenerationQueueResult> {
    const check = await this.checkPending(pending, context)
    if (check === 'consent_withdrawn') {
      return this.persistInterruptedBeforeDispatch(pending, context, 'consent_withdrawn')
    }
    if (check === 'unsaved') {
      this.pauseQueue('Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.')
      return 'pause'
    }
    if (check !== 'current') {
      this.invalidateRequestContext(context)
      this.pauseQueue('Der gespeicherte Feedbackversuch gehört nicht mehr zum aktuellen Anfragekontext. Es wurde nichts gesendet.')
      return 'stale'
    }
    const source = pending.analytics?.reviewed
    const confirmedAt = pending.analytics?.confirmed_at
    if (!isRecord(source) || !confirmedAt || source.document_text !== pending.prepared_text) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Die bestätigte Analyse stimmt nicht mit dem gesperrten Anfragekontext überein.')
      return 'stale'
    }

    this.dispatchPending = false
    let outcome: ResearchSession
    let pauseAfterOutcome = false
    let outcomeMessage = ''
    try {
      const result = await this.generate(context.condition, source, {
        type: 'analytics',
        revision: 0,
        state: 'confirmed',
        confirmed_at: confirmedAt,
      })
      const latest = await this.workspace.load(context.sessionId)
      if (!latest || !this.workspace.isFeedbackRequestContextCurrent(context)
        || latest.feedback?.format !== 'paired_document_generation'
        || latest.feedback.conditions[context.condition].request.attempt_id !== context.attemptId
        || latest.feedback.conditions[context.condition].request.state !== 'pending'
        || canonicalJson(latest) !== canonicalJson(pending)) {
        this.invalidateRequestContext(context)
        this.pauseQueue('Der Feedbackausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
        return 'stale'
      }
      if (!this.options.hasConsent()) {
        outcome = finishPairedFeedbackRequest(
          latest, context.condition, context.attemptId, 'interrupted', new Date().toISOString(),
          undefined, 'consent_withdrawn',
        )
        pauseAfterOutcome = true
        outcomeMessage = 'Die Zustimmung wurde während der Anfrage widerrufen. Das Ergebnis wurde verworfen.'
      } else {
        outcome = finishPairedFeedbackRequest(
          latest,
          context.condition,
          context.attemptId,
          'succeeded',
          new Date().toISOString(),
          result.artifact,
          undefined,
          result.generationBackendCommit,
        )
        outcomeMessage = `Feedbackbedingung ${context.condition} für ${latest.reflection_label} wurde gespeichert.`
      }
    } catch (error) {
      if (!this.workspace.isFeedbackRequestContextCurrent(context)) {
        this.invalidateRequestContext(context)
        this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Der Feedbackausgang wurde nicht angewendet.')
        return 'stale'
      }
      const apiError = error instanceof FeedbackApiError
        ? error
        : new FeedbackApiError('unknown_error', 'pause', 'Ein unerwarteter Fehler hat die Feedbackwarteschlange angehalten.')
      const latest = await this.workspace.load(context.sessionId)
      if (!latest || latest.feedback?.format !== 'paired_document_generation'
        || latest.feedback.conditions[context.condition].request.attempt_id !== context.attemptId
        || latest.feedback.conditions[context.condition].request.state !== 'pending'
        || canonicalJson(latest) !== canonicalJson(pending)) {
        this.invalidateRequestContext(context)
        this.pauseQueue('Der Feedbackausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
        return 'stale'
      }
      outcome = finishPairedFeedbackRequest(
        latest,
        context.condition,
        context.attemptId,
        apiError.disposition === 'interrupted' ? 'interrupted' : 'failed',
        new Date().toISOString(),
        undefined,
        apiError.category,
      )
      pauseAfterOutcome = apiError.disposition !== 'continue'
      outcomeMessage = apiError.message
    }

    this.outcomePending = true
    this.outcomeSnapshot = outcome
    try {
      await persistGenerationSnapshot(this.workspace, outcome)
    } catch {
      this.pauseAfterPersistenceFailure(context.sessionId, context.condition,
        'Das vollständige Feedbackergebnis konnte nicht gespeichert werden. Die Anfrage wird nicht wiederholt.')
      return 'pause'
    }
    this.finishPersistedRequest(context, outcome)
    if (pauseAfterOutcome) {
      this.update({ paused: true, message: outcomeMessage, currentSessionId: null, currentCondition: null })
      return 'completed_paused'
    } else {
      this.update({ message: outcomeMessage })
    }
    return 'completed'
  }

  private async persistInterruptedBeforeDispatch(
    pending: ResearchSession,
    context: FeedbackRequestContext,
    category: string,
  ): Promise<GenerationQueueResult> {
    if (!this.workspace.isFeedbackRequestContextCurrent(context)) {
      this.invalidateRequestContext(context)
      this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Es wurde nichts gesendet.')
      return 'stale'
    }
    const outcome = finishPairedFeedbackRequest(
      pending, context.condition, context.attemptId, 'interrupted', new Date().toISOString(), undefined, category,
    )
    this.dispatchPending = false
    this.outcomePending = true
    this.outcomeSnapshot = outcome
    try {
      await persistGenerationSnapshot(this.workspace, outcome)
    } catch {
      this.pauseAfterPersistenceFailure(context.sessionId, context.condition,
        'Die nicht gesendete Feedbackanfrage konnte nicht als unterbrochen gespeichert werden.')
      return 'pause'
    }
    this.finishPersistedRequest(context, outcome)
    this.update({
      paused: true,
      currentSessionId: null,
      currentCondition: null,
      message: 'Die Zustimmung wurde widerrufen. Es wurde keine externe Anfrage gesendet.',
    })
    return 'completed_paused'
  }

  private async persistRetainedOutcome(): Promise<void> {
    const context = this.requestContext
    const outcome = this.outcomeSnapshot
    if (!context || !outcome || !this.contextCurrent(context)) {
      throw new Error('Das gespeicherte Feedbackergebnis gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
    const current = await this.workspace.load(context.sessionId)
    const persistence = this.workspace.persistenceState(context.sessionId)
    if (!current || (canonicalJson(current) !== canonicalJson(outcome)
      && canonicalJson(current) !== canonicalJson(this.pendingSnapshot))
      || persistence !== 'saved') {
      throw new Error('Speichern Sie zuerst den exakten Feedbackausgang, bevor Sie die Warteschlange fortsetzen.')
    }
    if (canonicalJson(current) !== canonicalJson(outcome)) {
      await persistGenerationSnapshot(this.workspace, outcome)
    }
  }

  private finishPersistedRequest(context: FeedbackRequestContext, outcome: ResearchSession): void {
    this.workspace.finishFeedbackRequestContext(context)
    this.requestContext = undefined
    this.dispatchPending = false
    this.pendingSnapshot = undefined
    this.outcomePending = false
    this.outcomeSnapshot = undefined
    const feedback = outcome.feedback
    const result = feedback?.format === 'paired_document_generation'
      ? feedback.conditions[context.condition].request
      : undefined
    this.update({
      outcomes: [
        ...this.progress.outcomes,
        {
          sessionId: context.sessionId,
          condition: context.condition,
          attemptId: context.attemptId,
          state: result?.state === 'succeeded' || result?.state === 'failed' || result?.state === 'interrupted'
            ? result.state
            : 'interrupted',
          safeErrorCategory: result?.safe_error_category ?? null,
        },
      ],
      currentSessionId: null,
      currentCondition: null,
    })
  }

  private completePersistedOutcome(): void {
    const context = this.requestContext
    const snapshot = this.outcomeSnapshot
    if (!context || !snapshot) return
    this.finishPersistedRequest(context, snapshot)
  }

  private pauseQueue(message: string): void {
    this.update({ paused: true, message, currentSessionId: null, currentCondition: null })
  }

  private pauseAfterPersistenceFailure(
    sessionId: string,
    condition: FeedbackCondition,
    detail: string,
  ): void {
    this.update({
      paused: true,
      currentSessionId: sessionId,
      currentCondition: condition,
      message: `${detail} Speichern Sie exakt diesen Stand erneut und setzen Sie die Warteschlange danach ausdrücklich fort.`,
    })
  }
}
