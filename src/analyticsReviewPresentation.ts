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

type ReflectionLabelSource = Pick<ResearchSession, 'session_id' | 'reflection_label' | 'bundle_id' | 'created_at'>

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

    const sameImportTime = new Set(collisions.map(item => item.created_at)).size < collisions.length
    for (const session of collisions) {
      const importedAt = new Date(session.created_at).toLocaleString('de-DE', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Berlin',
      })
      const suffix = sameImportTime
        ? ` · Paketkennung ${uniqueBundlePrefix(session.bundle_id, collisions)}`
        : ` · importiert ${importedAt}`
      labels.set(session.session_id, `${reflectionLabel}${suffix}`)
    }
  }
  return labels
}

function uniqueBundlePrefix(bundleId: string, collisions: ReflectionLabelSource[]): string {
  let length = 6
  while (length < bundleId.length
    && collisions.some(item => item.bundle_id !== bundleId && item.bundle_id.slice(0, length) === bundleId.slice(0, length))) {
    length++
  }
  return bundleId.slice(0, length)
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
