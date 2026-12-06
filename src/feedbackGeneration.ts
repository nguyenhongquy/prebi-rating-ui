import { FeedbackApiError, generateFeedback, type FeedbackGenerationResult } from './feedbackApi'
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
import { checkPendingGenerationSnapshot, persistGenerationSnapshot } from './generationLifecycle'
import { canonicalJson } from './ratingValidation'
import type { FeedbackCondition } from './feedbackContracts'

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
  queueSessionIds: [],
  queueConditions: [],
  currentSessionId: null,
  currentCondition: null,
  outcomes: [],
  exclusions: {},
  message: '',
})

const conditions: FeedbackCondition[] = ['G1', 'G1.1']

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function feedbackEligibility(
  session: ResearchSession,
  consent: boolean,
  writable: boolean,
  persistenceState: PersistenceState,
): FeedbackEligibility {
  if (!writable) return { eligible: false, reason: 'Der Arbeitsbereich ist schreibgeschützt.' }
  if (!consent) return { eligible: false, reason: 'Die Zustimmung zur externen Verarbeitung fehlt.' }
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
  if (session.feedback === null) {
    if (analytics.locked_at) return { eligible: false, reason: 'Eine vorhandene Sperre ohne Paired-Feedback-Verlauf ist inkonsistent.' }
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
  return { eligible: true, conditions: missing }
}

export class PairedFeedbackGenerationCoordinator {
  private readonly generate: GenerationFunction
  private progress = initialProgress()
  private lease: GenerationLease | undefined
  private requestContext: FeedbackRequestContext | undefined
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
    this.generate = options.generate ?? generateFeedback
  }

  snapshot(): FeedbackGenerationProgress {
    return structuredClone(this.progress)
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
    if (!this.lease) return
    this.pauseRequested = true
    if (!this.progress.running) {
      this.update({ paused: true, message: 'Die Warteschlange ist angehalten. Die aktive Anfrage wird zuerst abgeschlossen.' })
    }
  }

  async resume(): Promise<void> {
    if (this.resuming) throw new Error('Die Feedbackwarteschlange wird bereits fortgesetzt.')
    const lease = this.lease
    if (!lease || !this.workspace.isGenerationLeaseCurrent(lease)) {
      throw new Error('Die unterbrochene Feedbackwarteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
    if (this.progress.running) return
    this.resuming = true
    try {
      if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
      const workspaceState = await this.workspacePersistenceState()
      if (workspaceState !== 'saved') throw new Error('Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände im Arbeitsbereich.')
      if (this.outcomePending) {
        await this.persistRetainedOutcome()
        this.completePersistedOutcome()
      }
      if (this.dispatchPending && !this.options.hasConsent()) {
        const context = this.requestContext
        const snapshot = this.pendingSnapshot
        if (!context || !snapshot) throw new Error('Der ausstehende Feedbackversuch konnte nicht sicher unterbrochen werden.')
        await this.persistInterruptedBeforeDispatch(snapshot, context, 'consent_withdrawn')
        return
      }
      if (this.nextIndex < this.progress.queueConditions.length && !this.options.hasConsent()) {
        throw new Error('Erteilen Sie vor dem Fortsetzen erneut Ihre Zustimmung zur externen Verarbeitung.')
      }
      if (this.dispatchPending) {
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
      this.pauseRequested = false
      this.update({ paused: false, message: '' })
      await this.runQueue()
    } finally {
      this.resuming = false
    }
  }

  private async startQueue(sessionIds: string[]): Promise<void> {
    if (this.starting || this.lease || this.progress.running) throw new Error('Eine Generierungswarteschlange läuft bereits.')
    this.starting = true
    let lease: GenerationLease | undefined
    let enteredRunQueue = false
    try {
      if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
      lease = this.workspace.beginGenerationLease()
      this.lease = lease
      if (await this.workspacePersistenceState() !== 'saved') {
        throw new Error('Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände im Arbeitsbereich.')
      }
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
        queueSessionIds: [...new Set(queueConditions.map(item => item.sessionId))],
        queueConditions,
        exclusions,
        message: queueConditions.length ? '' : 'Keine ausgewählten Reflexionen sind derzeit für Paired-Feedback generierungsfähig.',
      })
      if (!queueConditions.length) {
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
    try {
      this.update({ running: true, paused: false })
      if (this.dispatchPending) {
        const context = this.requestContext
        const pending = this.pendingSnapshot
        if (!context || !pending || !this.contextCurrent(context)) {
          this.blockedAttempt = true
          this.pauseQueue('Der ausstehende Feedbackversuch konnte nicht sicher wiederhergestellt werden.')
          return
        }
        const result = await this.dispatchPendingRequest(pending, context)
        if (!result) return
        this.nextIndex++
        if (this.progress.paused) return
      }
      while (this.nextIndex < this.progress.queueConditions.length) {
        if (this.pauseRequested) {
          this.pauseQueue('Die Warteschlange wurde angehalten. Zum Fortsetzen ist eine ausdrückliche Aktion erforderlich.')
          return
        }
        if (!this.workspace.isGenerationLeaseCurrent(lease)) {
          this.blockedAttempt = true
          this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Bedingungen wurden nicht übersprungen.')
          return
        }
        if (!this.options.hasConsent()) {
          this.pauseQueue('Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.')
          return
        }
        if (await this.workspacePersistenceState() !== 'saved') {
          this.pauseQueue('Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Speichern Sie diese, bevor die Warteschlange fortgesetzt wird.')
          return
        }
        const item = this.progress.queueConditions[this.nextIndex]
        const session = await this.workspace.load(item.sessionId)
        if (!session) {
          this.update({ exclusions: { ...this.progress.exclusions, [item.sessionId]: 'Die Sitzung ist nicht mehr vorhanden.' } })
          this.nextIndex++
          continue
        }
        const eligibility = feedbackEligibility(
          session,
          this.options.hasConsent(),
          this.workspace.canEdit && this.workspace.isGenerationLeaseCurrent(lease),
          this.workspace.persistenceState(item.sessionId),
        )
        if (!eligibility.eligible || !eligibility.conditions.includes(item.condition)) {
          if (!this.options.hasConsent()) {
            this.pauseQueue('Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.')
            return
          }
          if (!this.workspace.isGenerationLeaseCurrent(lease)) {
            this.blockedAttempt = true
            this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Bedingungen wurden nicht übersprungen.')
            return
          }
          this.update({
            exclusions: {
              ...this.progress.exclusions,
              [item.sessionId]: eligibility.eligible
                ? `Die Bedingung ${item.condition} ist inzwischen nicht mehr fehlend.`
                : eligibility.reason,
            },
          })
          this.nextIndex++
          continue
        }
        const completed = await this.processCondition(session, item, lease)
        if (!completed || this.blockedAttempt || !this.workspace.isGenerationLeaseCurrent(lease)) return
        this.nextIndex++
        if (this.progress.paused) return
      }
      this.workspace.finishGenerationLease(lease)
      this.lease = undefined
      this.update({
        running: false,
        paused: false,
        currentSessionId: null,
        currentCondition: null,
        message: 'Die Paired-Feedbackwarteschlange wurde abgeschlossen.',
      })
    } catch (error) {
      if (this.dispatchPending || this.outcomePending) {
        this.pauseQueue('Der aktuelle Feedbackversuch bleibt für eine ausdrückliche Wiederaufnahme erhalten.')
      } else {
        if (this.requestContext) this.workspace.finishFeedbackRequestContext(this.requestContext)
        this.requestContext = undefined
        this.workspace.finishGenerationLease(lease)
        this.lease = undefined
        this.update({ paused: false, currentSessionId: null, currentCondition: null })
      }
      throw error
    } finally {
      if (this.progress.running) this.update({ running: false })
    }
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
  ): Promise<boolean> {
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
      this.workspace.finishFeedbackRequestContext(context)
      this.requestContext = undefined
      this.dispatchPending = false
      throw error
    }
    this.pendingSnapshot = pending
    try {
      await persistGenerationSnapshot(this.workspace, pending)
    } catch (error) {
      this.pauseAfterPersistenceFailure(session.session_id, item.condition, error,
        'Die ausstehende Feedbackanfrage konnte nicht gespeichert werden. Es wurde keine externe Anfrage gesendet.')
      return false
    }
    return this.dispatchPendingRequest(pending, context)
  }

  private async dispatchPendingRequest(
    pending: ResearchSession,
    context: FeedbackRequestContext,
  ): Promise<boolean> {
    const check = await this.checkPending(pending, context)
    if (check === 'consent_withdrawn') {
      return this.persistInterruptedBeforeDispatch(pending, context, 'consent_withdrawn')
    }
    if (check === 'unsaved') {
      this.pauseQueue('Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Es wurde keine externe Anfrage gesendet.')
      return false
    }
    if (check !== 'current') {
      this.blockedAttempt = true
      this.pauseQueue('Der gespeicherte Feedbackversuch gehört nicht mehr zum aktuellen Anfragekontext. Es wurde nichts gesendet.')
      return false
    }
    const source = pending.analytics?.reviewed
    const confirmedAt = pending.analytics?.confirmed_at
    if (!isRecord(source) || !confirmedAt || source.document_text !== pending.prepared_text) {
      this.blockedAttempt = true
      this.pauseQueue('Die bestätigte Analyse stimmt nicht mit dem gesperrten Anfragekontext überein.')
      return false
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
        this.blockedAttempt = true
        this.pauseQueue('Der Feedbackausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
        return false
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
      if (!this.workspace.isFeedbackRequestContextCurrent(context)) return false
      const apiError = error instanceof FeedbackApiError
        ? error
        : new FeedbackApiError('unknown_error', 'pause', 'Ein unerwarteter Fehler hat die Feedbackwarteschlange angehalten.')
      const latest = await this.workspace.load(context.sessionId)
      if (!latest || latest.feedback?.format !== 'paired_document_generation'
        || latest.feedback.conditions[context.condition].request.attempt_id !== context.attemptId
        || latest.feedback.conditions[context.condition].request.state !== 'pending'
        || canonicalJson(latest) !== canonicalJson(pending)) {
        this.blockedAttempt = true
        this.pauseQueue('Der Feedbackausgang gehört nicht mehr zum aktuellen Versuch und wurde nicht angewendet.')
        return false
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
    if (await this.workspacePersistenceState() !== 'saved') {
      this.pauseAfterPersistenceFailure(context.sessionId, context.condition, new Error('Workspace persistence is not ready.'),
        'Das Feedbackergebnis wurde sicher im Arbeitsspeicher behalten und wartet auf die Speicherung.')
      return false
    }
    try {
      await persistGenerationSnapshot(this.workspace, outcome)
    } catch (error) {
      this.pauseAfterPersistenceFailure(context.sessionId, context.condition, error,
        'Das vollständige Feedbackergebnis konnte nicht gespeichert werden. Die Anfrage wird nicht wiederholt.')
      return false
    }
    this.finishPersistedRequest(context, outcome)
    if (pauseAfterOutcome) {
      this.pauseRequested = true
      this.update({ paused: true, message: outcomeMessage, currentSessionId: null, currentCondition: null })
    } else {
      this.update({ message: outcomeMessage })
    }
    return true
  }

  private async persistInterruptedBeforeDispatch(
    pending: ResearchSession,
    context: FeedbackRequestContext,
    category: string,
  ): Promise<boolean> {
    if (!this.workspace.isFeedbackRequestContextCurrent(context)) {
      this.blockedAttempt = true
      this.pauseQueue('Die Arbeitsbereichsberechtigung wurde geändert. Es wurde nichts gesendet.')
      return false
    }
    const outcome = finishPairedFeedbackRequest(
      pending, context.condition, context.attemptId, 'interrupted', new Date().toISOString(), undefined, category,
    )
    this.dispatchPending = false
    this.outcomePending = true
    this.outcomeSnapshot = outcome
    try {
      await persistGenerationSnapshot(this.workspace, outcome)
    } catch (error) {
      this.pauseAfterPersistenceFailure(context.sessionId, context.condition, error,
        'Die nicht gesendete Feedbackanfrage konnte nicht als unterbrochen gespeichert werden.')
      return false
    }
    this.finishPersistedRequest(context, outcome)
    this.pauseRequested = true
    this.update({
      paused: true,
      currentSessionId: null,
      currentCondition: null,
      message: 'Die Zustimmung wurde widerrufen. Es wurde keine externe Anfrage gesendet.',
    })
    return true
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
    this.nextIndex++
  }

  private pauseQueue(message: string): void {
    this.pauseRequested = true
    this.update({ paused: true, message, currentSessionId: null, currentCondition: null })
  }

  private pauseAfterPersistenceFailure(
    sessionId: string,
    condition: FeedbackCondition,
    error: unknown,
    detail: string,
  ): void {
    this.pauseRequested = true
    this.update({
      paused: true,
      currentSessionId: sessionId,
      currentCondition: condition,
      message: `${detail} ${error instanceof Error ? error.message : 'Speichern fehlgeschlagen.'}`,
    })
  }
}
