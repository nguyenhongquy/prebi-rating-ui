import { pairedFeedbackComparison, type ResearchSession } from './researchContracts'
import type { PersistenceState } from './g11Workspace'
import type { FeedbackEligibility, FeedbackGenerationProgress, FeedbackWorkItem } from './feedbackGeneration'
import type { FeedbackCondition } from './feedbackContracts'

const conditions: FeedbackCondition[] = ['G1', 'G1.1']

type PairedSession = ResearchSession & {
  feedback: Extract<NonNullable<ResearchSession['feedback']>, { format: 'paired_document_generation' }>
}

export type FeedbackPairState =
  | 'not_started'
  | 'pending'
  | 'partial'
  | 'failed'
  | 'interrupted'
  | 'unsaved'
  | 'noncomparable'
  | 'ready'
  | 'historical_legacy'
  | 'historical_single_generation'

export interface FeedbackConditionPresentation {
  condition: FeedbackCondition
  status: string
  currentAttempt: boolean
  safeErrorCategory: string | null
}

export interface FeedbackPairPresentation {
  state: FeedbackPairState
  status: string
  durableOriginals: number
  currentOriginals: number
  missingConditions: FeedbackCondition[]
  conditions: FeedbackConditionPresentation[]
  comparable: boolean
  ready: boolean
}

export interface FeedbackBatchSummary {
  selectedReflections: number
  missingConditionTasks: number
  persistedTerminalOutcomes: number
  durableSuccessfulOriginals: number
  comparablePairs: number
  exclusions: number
}

export function feedbackQueueTaskLabel(
  sessionId: string,
  progress: FeedbackGenerationProgress,
  hasLiveQueue: boolean,
  remainingTasks: readonly FeedbackWorkItem[],
): 'Anfrage läuft' | 'Angehalten' | 'Wartend' | null {
  if (!hasLiveQueue) return null
  if (progress.currentSessionId === sessionId && progress.running) return 'Anfrage läuft'
  if (progress.exclusions[sessionId]) return null
  if (!remainingTasks.some(task => task.sessionId === sessionId)) return null
  return progress.paused ? 'Angehalten' : 'Wartend'
}

export function hasPairedFeedbackCounts(presentation: FeedbackPairPresentation): boolean {
  return presentation.state !== 'historical_legacy'
    && presentation.state !== 'historical_single_generation'
}

export function feedbackPresentationNeedsAttention(state: FeedbackPairState | undefined): boolean {
  return state === 'partial' || state === 'noncomparable' || state === 'failed'
    || state === 'interrupted' || state === 'unsaved'
}

export function countSelectedFeedbackConditionTasks(
  selectedSessionIds: readonly string[],
  eligibilityBySession: Partial<Record<string, FeedbackEligibility>>,
): number | null {
  let total = 0
  for (const sessionId of selectedSessionIds) {
    const eligibility = eligibilityBySession[sessionId]
    if (!eligibility) return null
    if (eligibility.eligible) total += eligibility.conditions.length
  }
  return total
}

function isPaired(session: ResearchSession | undefined): session is PairedSession {
  return session?.feedback?.format === 'paired_document_generation'
}

function originalCount(session: ResearchSession | undefined): number {
  if (!isPaired(session)) return 0
  return conditions.filter(condition => session.feedback.conditions[condition].original !== null).length
}

export function createFeedbackPairPresentation(
  session: ResearchSession,
  persistedSession: ResearchSession | undefined,
  persistenceState: PersistenceState,
  progress: FeedbackGenerationProgress,
): FeedbackPairPresentation {
  if (session.feedback && !isPaired(session)) {
    const historicalState = session.feedback.format === 'document_generation'
      ? 'historical_single_generation'
      : 'historical_legacy'
    return {
      state: historicalState,
      status: historicalState === 'historical_single_generation'
        ? 'Historische Einzelgenerierung (schreibgeschützt)'
        : 'Historischer Legacy-Datensatz (schreibgeschützt)',
      durableOriginals: 0,
      currentOriginals: 0,
      missingConditions: [],
      conditions: [],
      comparable: false,
      ready: false,
    }
  }

  const currentPair = isPaired(session) ? session.feedback : undefined
  const persistedPair = isPaired(persistedSession) ? persistedSession.feedback : undefined
  const durableOriginals = originalCount(persistedSession)
  const currentOriginals = originalCount(session)
  const missingConditions = currentPair
    ? conditions.filter(condition => currentPair.conditions[condition].original === null
      && currentPair.conditions[condition].request.state !== 'pending')
    : [...conditions]
  const currentComparison = isPaired(session) ? pairedFeedbackComparison(session) : null
  const persistedComparison = isPaired(persistedSession) ? pairedFeedbackComparison(persistedSession) : null
  const ready = Boolean(
    persistenceState === 'saved'
      && persistedSession?.stage === 'feedback_review'
      && persistedComparison?.complete
      && persistedComparison.comparable,
  )

  let state: FeedbackPairState
  let status: string
  if (ready) {
    state = 'ready'
    status = 'Bereit zum Rückmeldungsvergleich'
  } else if (currentComparison?.complete && !currentComparison.comparable) {
    state = 'noncomparable'
    status = 'Vollständig, aber nicht vergleichbar'
  } else if (currentPair?.conditions.G1.request.state === 'pending'
    || currentPair?.conditions['G1.1'].request.state === 'pending') {
    state = 'pending'
    status = 'Anfrage läuft'
  } else if (currentComparison?.complete && currentComparison.comparable
    || currentOriginals > durableOriginals) {
    state = 'unsaved'
    status = 'Paarergebnis noch nicht dauerhaft gespeichert'
  } else if (currentOriginals > 0) {
    state = 'partial'
    status = 'Teilweise erfolgreich'
  } else if (currentPair && conditions.some(condition => currentPair.conditions[condition].request.state === 'interrupted')) {
    state = 'interrupted'
    status = 'Unterbrochen oder ungewiss'
  } else if (currentPair && conditions.some(condition => currentPair.conditions[condition].request.state === 'failed')) {
    state = 'failed'
    status = 'Fehlgeschlagen'
  } else {
    state = 'not_started'
    status = 'Nicht angefragt'
  }

  const outcomes = progress.outcomes.filter(outcome => outcome.sessionId === session.session_id)
  const conditionPresentations = currentPair
    ? conditions.map(condition => {
      const current = currentPair.conditions[condition]
      const persisted = persistedPair?.conditions[condition]
      const currentAttempt = outcomes.some(outcome =>
        outcome.condition === condition && outcome.attemptId === current.request.attempt_id)
      const safeErrorCategory = current.request.state === 'failed' || current.request.state === 'interrupted'
        ? current.request.safe_error_category
        : null
      const statusText = persisted?.original
        ? 'Erfolgreich (Original dauerhaft gespeichert)'
        : current.original
          ? 'Erfolgreich (Speicherung ausstehend)'
          : current.request.state === 'pending'
            ? 'Ausstehend'
            : current.request.state === 'failed'
              ? `Fehlgeschlagen${currentAttempt ? '' : ' (letzter Versuch)'}`
              : current.request.state === 'interrupted'
                ? `Unterbrochen${currentAttempt ? '' : ' (letzter Versuch)'}`
                : 'Nicht angefragt'
      return { condition, status: statusText, currentAttempt, safeErrorCategory }
    })
    : []

  return {
    state,
    status,
    durableOriginals,
    currentOriginals,
    missingConditions,
    conditions: conditionPresentations,
    comparable: Boolean(currentComparison?.complete && currentComparison.comparable),
    ready,
  }
}

export function createFeedbackBatchSummary(
  selectedSessionIds: string[],
  missingConditionTasks: number,
  progress: FeedbackGenerationProgress,
  persistedSessions: ResearchSession[],
): FeedbackBatchSummary {
  const selectedIds = [...new Set(selectedSessionIds)]
  const persistedById = new Map<string, ResearchSession>(persistedSessions.map(session => [session.session_id, session]))
  const persistedTerminalOutcomes = progress.outcomes.filter(outcome => {
    const persistedSession = persistedById.get(outcome.sessionId)
    if (!isPaired(persistedSession)) return false
    const condition = persistedSession.feedback.conditions[outcome.condition]
    return condition.request.attempt_id === outcome.attemptId
      && condition.request.state === outcome.state
      && (outcome.state !== 'succeeded' || condition.original !== null)
  }).length
  const selectedPersisted = selectedIds
    .map(sessionId => persistedById.get(sessionId))
    .filter((session): session is ResearchSession => session !== undefined)
  const durableSuccessfulOriginals = selectedPersisted.reduce((total, session) => total + originalCount(session), 0)
  const comparablePairs = selectedPersisted.filter(session => {
    const comparison = isPaired(session) ? pairedFeedbackComparison(session) : null
    return Boolean(comparison?.complete && comparison.comparable)
  }).length

  return {
    selectedReflections: selectedIds.length,
    missingConditionTasks,
    persistedTerminalOutcomes,
    durableSuccessfulOriginals,
    comparablePairs,
    exclusions: Object.keys(progress.exclusions).length,
  }
}

export function feedbackFailureGuidance(category: string | null, state: 'failed' | 'interrupted'): string {
  if (state === 'interrupted' || category === 'timeout' || category === 'transport_uncertain'
    || category === 'response_body_transport_uncertain') {
    return 'Der Ausgang ist ungewiss. Prüfen Sie den gespeicherten Stand; eine ausdrückliche Wiederholung kann die externe Verarbeitung erneut auslösen.'
  }
  const guidance: Record<string, string> = {
    invalid_request: 'Die Anfrage wurde vom Feedbackdienst abgelehnt. Prüfen Sie den bestätigten Arbeitsstand, bevor Sie die fehlende Variante erneut anfragen.',
    invalid_feedback: 'Die erzeugte Rückmeldung war ungültig. Die erfolgreiche Gegenvariante bleibt erhalten; die fehlende Variante kann ausdrücklich erneut angefragt werden.',
    provider_failure: 'Der Feedbackdienst ist vorübergehend nicht verfügbar. Prüfen Sie den Dienststatus und fragen Sie die fehlende Variante bei Bedarf ausdrücklich erneut an.',
    credentials_unavailable: 'Die Zugangsdaten des Feedbackdienstes sind nicht verfügbar. Wenden Sie sich an die zuständige Administration.',
    tracing_configuration_error: 'Die Datenschutzkonfiguration des Feedbackdienstes verhindert die Anfrage. Wenden Sie sich an die zuständige Administration.',
    limiter_unavailable: 'Die Anfragesteuerung des Feedbackdienstes ist nicht verfügbar. Prüfen Sie den Dienststatus, bevor Sie fortfahren.',
    provenance_unavailable: 'Die Backend-Version konnte nicht verifiziert werden. Fragen Sie erst nach Klärung erneut an.',
    internal_error: 'Im Feedbackdienst ist ein interner Fehler aufgetreten. Prüfen Sie den Dienststatus, bevor Sie fortfahren.',
    unknown_error: 'Ein unerwarteter Fehler hat die Feedbackanfrage angehalten. Prüfen Sie den gespeicherten Stand.',
  }
  return guidance[category ?? 'unknown_error'] ?? 'Die Feedbackanfrage ist fehlgeschlagen. Prüfen Sie den gespeicherten Stand, bevor Sie die fehlende Variante ausdrücklich erneut anfragen.'
}
