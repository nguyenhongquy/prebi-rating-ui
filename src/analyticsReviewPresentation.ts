import { getQuestionnaireDefinition, type Evaluation } from './researchContracts'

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

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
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
