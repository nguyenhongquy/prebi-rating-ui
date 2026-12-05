import { getQuestionnaireDefinition, type Evaluation, type ResearchSession } from './researchContracts'

type ScaleQuestion = {
  id: 'segmentation_quality' | 'classification_quality'
  label: string
  type: 'scale'
  scale: { min: number; max: number; labels: Record<string, string> }
}

type CommentQuestion = {
  id: 'comment'
  label: string
  type: 'text'
}

interface AnalyticsReviewQuestionnaire {
  items: Array<ScaleQuestion | CommentQuestion>
}

export interface AnalyticsReviewEvaluationSummary {
  status: Evaluation['status']
  timestamp: string
  scaleItems: Array<{ label: string; value: string }>
  commentLabel: string
  comment: string | null
}

export interface GenerationOutcomeSummary {
  eligibleRequests: number
  completedRequests: number
  durableSuccesses: number
  failedRequests: number
  interruptedRequests: number
}

type ReflectionLabelSource = Pick<ResearchSession,
  'session_id' | 'reflection_id' | 'bundle_position' | 'reflection_label' | 'bundle_id' | 'created_at'>
type GenerationOutcomeSource = {
  session_id: string
  analyticsRequestState: NonNullable<ResearchSession['analytics_request']>['state']
  analyticsAttemptId?: string | null
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export function createReflectionDisplayLabels(sessions: ReflectionLabelSource[]): Map<string, string> {
  const grouped = new Map<string, ReflectionLabelSource[]>()
  for (const session of sessions) {
    grouped.set(session.reflection_label, [...(grouped.get(session.reflection_label) ?? []), session])
  }

  const labels = new Map<string, string>()
  for (const [reflectionLabel, collisions] of grouped) {
    if (collisions.length === 1) {
      labels.set(collisions[0].session_id, reflectionLabel)
      continue
    }

    const renderedCollisions = new Map<string, ReflectionLabelSource[]>()
    for (const session of collisions) {
      const importedAt = new Date(session.created_at).toLocaleString('de-DE', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Berlin',
      })
      const baseLabel = `${reflectionLabel} · importiert ${importedAt}`
      renderedCollisions.set(baseLabel, [...(renderedCollisions.get(baseLabel) ?? []), session])
    }

    for (const [baseLabel, sameRenderedLabel] of renderedCollisions) {
      const suffixes = new Map<string, string>()
      if (sameRenderedLabel.length > 1) {
        const bundleIds = new Set(sameRenderedLabel.map(item => item.bundle_id))
        if (bundleIds.size === sameRenderedLabel.length) {
          for (const session of sameRenderedLabel) {
            suffixes.set(session.session_id, ` · Paketkennung ${uniqueBundlePrefix(session.bundle_id, sameRenderedLabel)}`)
          }
        } else {
          const positions = sameRenderedLabel.map(item => item.bundle_position)
          const uniqueKnownPositions = positions.every((position): position is number =>
            typeof position === 'number' && Number.isSafeInteger(position))
            && new Set(positions).size === sameRenderedLabel.length
          const orderedCollisions = [...sameRenderedLabel].sort((a, b) => {
            if (uniqueKnownPositions) return a.bundle_position! - b.bundle_position!
            return lexical(a.bundle_id, b.bundle_id)
              || lexical(String(a.bundle_position ?? ''), String(b.bundle_position ?? ''))
              || lexical(a.reflection_id, b.reflection_id)
              || lexical(a.session_id, b.session_id)
          })
          orderedCollisions.forEach((session, index) => {
            const suffix = uniqueKnownPositions
              ? ` · Position ${session.bundle_position! + 1}`
              : ` · Eintrag ${index + 1} von ${orderedCollisions.length}`
            suffixes.set(session.session_id, suffix)
          })
        }
      }

      for (const session of sameRenderedLabel) {
        labels.set(session.session_id, `${baseLabel}${suffixes.get(session.session_id) ?? ''}`)
      }
    }
  }
  return labels
}

function lexical(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function createCurrentGenerationOutcomeSessionIds(
  queueSessionIds: string[],
  completedSessionIds: string[],
  currentSessionId: string | null = null,
  currentAttemptId: string | null = null,
  sessions: GenerationOutcomeSource[] = [],
): Set<string> {
  const queue = new Set(queueSessionIds)
  const currentSession = sessions.find(session => session.session_id === currentSessionId)
  const currentFailure = currentSessionId
    && currentAttemptId
    && queue.has(currentSessionId)
    && currentSession?.analyticsAttemptId === currentAttemptId
    && (currentSession.analyticsRequestState === 'failed' || currentSession.analyticsRequestState === 'interrupted')
    ? [currentSessionId]
    : []
  return new Set([
    ...completedSessionIds.filter(sessionId => queue.has(sessionId)),
    ...currentFailure,
  ])
}

function uniqueBundlePrefix(bundleId: string, collisions: ReflectionLabelSource[]): string {
  requireThat(
    collisions.filter(item => item.bundle_id === bundleId).length === 1,
    'Colliding reflection labels cannot be distinguished by their stored bundle metadata.',
  )
  let length = 6
  while (length < bundleId.length
    && collisions.some(item => item.bundle_id !== bundleId && item.bundle_id.slice(0, length) === bundleId.slice(0, length))) {
    length++
  }
  return bundleId.slice(0, length)
}

export function createGenerationOutcomeSummary(
  queueSessionIds: string[],
  completedSessionIds: string[],
  sessions: GenerationOutcomeSource[],
  currentSessionId: string | null = null,
  currentAttemptId: string | null = null,
): GenerationOutcomeSummary {
  const queue = new Set(queueSessionIds)
  const completed = new Set(completedSessionIds.filter(sessionId => queue.has(sessionId)))
  const currentOutcomes = createCurrentGenerationOutcomeSessionIds(
    queueSessionIds,
    completedSessionIds,
    currentSessionId,
    currentAttemptId,
    sessions,
  )
  const outcomes = sessions.filter(session => queue.has(session.session_id))
  return {
    eligibleRequests: queue.size,
    completedRequests: completed.size,
    durableSuccesses: outcomes.filter(session => completed.has(session.session_id)
      && session.analyticsRequestState === 'succeeded').length,
    failedRequests: outcomes.filter(session => currentOutcomes.has(session.session_id)
      && session.analyticsRequestState === 'failed').length,
    interruptedRequests: outcomes.filter(session => currentOutcomes.has(session.session_id)
      && session.analyticsRequestState === 'interrupted').length,
  }
}

export function analyticsFailureGuidance(
  category: string | null,
  state: NonNullable<ResearchSession['analytics_request']>['state'],
): string {
  if (state === 'interrupted') {
    if (category === 'dispatch_guard_failed') {
      return 'Die Sicherheitsprüfung vor dem Versand wurde nicht abgeschlossen; diese Anfrage wurde nicht gesendet. Beheben Sie zuerst die angezeigte Voraussetzung.'
    }
    return 'Der Ausgang des letzten Versuchs ist ungewiss. Es erfolgte keine automatische Wiederholung; eine manuelle Wiederholung kann die externe Verarbeitung erneut auslösen.'
  }

  const guidance: Record<string, string> = {
    invalid_request: 'Die Anfrage erfüllte die zulässigen Eingabebedingungen nicht. Prüfen Sie den vorbereiteten Text und die Reflexion, bevor Sie erneut starten.',
    invalid_analytics: 'Die erzeugte Analyse konnte nicht übernommen werden. Prüfen Sie den Status und starten Sie nur nach eigener Prüfung ausdrücklich erneut.',
    provider_failure: 'Der Analysedienst war vorübergehend nicht verfügbar. Prüfen Sie den Dienststatus und starten Sie den Versuch bei Bedarf ausdrücklich erneut.',
    credentials_unavailable: 'Die Zugangsdaten des Analysedienstes sind nicht verfügbar. Wenden Sie sich an die zuständige Administration; starten Sie bis zur Klärung nicht erneut.',
    limiter_unavailable: 'Die Anfragesteuerung des Analysedienstes ist nicht verfügbar. Wenden Sie sich an die zuständige Administration, bevor Sie fortfahren.',
    tracing_configuration_error: 'Die Datenschutzkonfiguration verhindert die Anfrage. Stoppen Sie die Verarbeitung und klären Sie die Konfiguration, bevor Sie fortfahren.',
    provenance_unavailable: 'Die Backend-Version konnte nicht verifiziert werden. Es wurde keine Analyse übernommen. Klären Sie die Version, bevor Sie erneut starten.',
    internal_error: 'Im Analysedienst ist ein interner Fehler aufgetreten. Prüfen Sie den Dienststatus und starten Sie nur nach eigener Prüfung ausdrücklich erneut.',
    malformed_success: 'Die Antwort entsprach nicht dem erwarteten Analyseschema. Es wurde kein Ergebnis übernommen; klären Sie den Fehler, bevor Sie erneut starten.',
    malformed_error_response: 'Die Fehlerantwort des Analysedienstes war ungültig. Die Ursache ist nicht sicher bestimmbar; klären Sie den Dienststatus, bevor Sie erneut starten.',
    transport_uncertain: 'Die Verbindung wurde unterbrochen; der Ausgang ist ungewiss. Eine manuelle Wiederholung kann die externe Verarbeitung erneut auslösen.',
    response_body_transport_uncertain: 'Die Antwortübertragung wurde unterbrochen; der Ausgang ist ungewiss. Eine manuelle Wiederholung kann die externe Verarbeitung erneut auslösen.',
    timeout: 'Die Antwort traf nicht rechtzeitig ein; der Ausgang ist ungewiss. Eine manuelle Wiederholung kann die externe Verarbeitung erneut auslösen.',
    unknown_backend_error: 'Der Analysedienst meldete einen nicht unterstützten Fehler. Die Ursache ist nicht sicher bestimmbar; klären Sie den Dienststatus, bevor Sie erneut starten.',
    unknown_error: 'Die Anfrage ist fehlgeschlagen; die Ursache ist nicht sicher bestimmbar. Prüfen Sie den gespeicherten Stand, bevor Sie ausdrücklich erneut starten.',
  }
  return guidance[category ?? ''] ?? 'Die Anfrage ist fehlgeschlagen; die Ursache ist nicht sicher bestimmbar. Prüfen Sie den gespeicherten Stand, bevor Sie ausdrücklich erneut starten.'
}

export function createAnalyticsReviewEvaluationSummary(evaluation: Evaluation): AnalyticsReviewEvaluationSummary {
  requireThat(evaluation.questionnaire_id === 'analytics_review',
    'Only analytics_review evaluations can be displayed in the analytics review summary.')
  const questionnaire = getQuestionnaireDefinition(
    evaluation.questionnaire_id,
    evaluation.questionnaire_version,
  ) as AnalyticsReviewQuestionnaire
  const scaleQuestions = questionnaire.items.filter((item): item is ScaleQuestion => item.type === 'scale')
  const commentQuestion = questionnaire.items.find((item): item is CommentQuestion => item.type === 'text')
  requireThat(scaleQuestions.length === 2 && commentQuestion,
    'The recorded analytics review questionnaire definition is incomplete.')

  return {
    status: evaluation.status,
    timestamp: evaluation.timestamp,
    scaleItems: scaleQuestions.map(question => {
      const value = evaluation.responses?.[question.id]
      return {
        label: question.label,
        value: typeof value === 'number'
          ? `${value} · ${question.scale.labels[String(value)] ?? value}`
          : 'Keine Angabe',
      }
    }),
    commentLabel: commentQuestion.label,
    comment: evaluation.responses?.comment ?? null,
  }
}
