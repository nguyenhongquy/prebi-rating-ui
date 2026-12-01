import { confirmAnalytics, parseResearchSession, recordEvaluation, rejectAnalytics, type Evaluation, type ResearchSession } from './researchContracts'
import type { PersistenceState } from './g11Workspace'

export type AnalyticsReviewDecision = 'confirm' | 'reject'

export interface AnalyticsReviewEvaluationInput {
  segmentationQuality: number | null
  classificationQuality: number | null
  comment: string
}

interface ReviewCompletionWorkspace {
  beginReviewCompletionOperation(): { isCurrent: () => boolean; release: () => void }
  listApplied(): Promise<ResearchSession[]>
  workspacePersistenceState(sessionIds: string[]): PersistenceState
  load(sessionId: string): Promise<ResearchSession | undefined>
  isAnalyticsRequestActive(sessionId: string): boolean
  markUnsaved(sessionId: string, snapshot: ResearchSession): void
  persistenceBarrier(snapshot: ResearchSession): Promise<void>
}

interface ReviewCompletionRequest {
  sessionId: string
  expectedRevision: number
  decision: AnalyticsReviewDecision
  evaluation: AnalyticsReviewEvaluationInput
  timestamp: string
  isContextCurrent: () => boolean
}

interface AutosaverBarrier {
  flush(): Promise<void>
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export function createAnalyticsReviewEvaluation(
  input: AnalyticsReviewEvaluationInput,
  timestamp = new Date().toISOString(),
): Evaluation {
  for (const [name, value] of [
    ['segmentation', input.segmentationQuality],
    ['classification', input.classificationQuality],
  ] as const) {
    requireThat(value === null || (Number.isInteger(value) && value >= 1 && value <= 5),
      `The ${name} rating must be an integer from 1 to 5.`)
  }
  requireThat(typeof input.comment === 'string', 'The evaluation comment must be text.')
  requireThat(Array.from(input.comment).length <= 5000, 'The evaluation comment exceeds 5000 Unicode code points.')

  const comment = input.comment.trim() ? input.comment : null
  const submitted = input.segmentationQuality !== null
    || input.classificationQuality !== null
    || comment !== null

  return {
    questionnaire_id: 'analytics_review',
    questionnaire_version: '1.1.0',
    status: submitted ? 'submitted' : 'skipped',
    artifact: { type: 'analytics', revision: 0 },
    timestamp,
    responses: {
      segmentation_quality: input.segmentationQuality,
      classification_quality: input.classificationQuality,
      comment,
    },
  }
}

function assertReviewCompletionSource(session: ResearchSession): void {
  requireThat(session.stage === 'analytics_review', 'Only an analytics review can be completed.')
  requireThat(session.analytics_request?.state === 'succeeded', 'Analytics must have succeeded before review completion.')
  requireThat(isRecord(session.analytics), 'Analytics are required before review completion.')
  requireThat(session.analytics.locked_at == null, 'Locked analytics cannot be completed.')
  requireThat(session.analytics.confirmed_at == null, 'Analytics are already confirmed.')
  requireThat(session.analytics.rejection == null, 'Rejected analytics cannot be completed again.')
  requireThat(isRecord(session.analytics.original) && session.analytics.original.state === 'original',
    'The original analytics artifact is invalid.')
  requireThat(session.analytics.reviewed == null
    || (isRecord(session.analytics.reviewed) && session.analytics.reviewed.state === 'working'),
  'The reviewed analytics artifact is invalid.')
}

export async function completeAnalyticsReview(
  workspace: ReviewCompletionWorkspace,
  autosaver: AutosaverBarrier,
  request: ReviewCompletionRequest,
): Promise<ResearchSession> {
  const operation = workspace.beginReviewCompletionOperation()
  try {
    const assertCurrent = () => {
      requireThat(operation.isCurrent(), 'The workspace changed during review completion.')
      requireThat(request.isContextCurrent(), 'The selected review context changed during completion.')
    }

    assertCurrent()
    await autosaver.flush()
    const applied = await workspace.listApplied()
    const workspaceSessionIds = applied.map(session => session.session_id)
    requireThat(workspace.workspacePersistenceState(workspaceSessionIds) === 'saved',
      'All workspace snapshots must be saved before review completion.')
    assertCurrent()

    const latest = await workspace.load(request.sessionId)
    requireThat(latest, 'The selected session no longer exists.')
    requireThat(latest.session_id === request.sessionId, 'The loaded session identity changed.')
    requireThat(latest.revision === request.expectedRevision, 'The latest applied session revision changed. Review it again before completing.')
    requireThat(!workspace.isAnalyticsRequestActive(request.sessionId), 'An analytics request is still active for this session.')
    assertReviewCompletionSource(latest)
    assertCurrent()

    const evaluation = createAnalyticsReviewEvaluation(request.evaluation, request.timestamp)
    const evaluated = recordEvaluation(
      latest,
      evaluation,
      request.timestamp,
      evaluation.status === 'skipped' ? 'skipped' : 'submitted',
      { preserveHistory: true },
    )
    const completed = parseResearchSession(request.decision === 'confirm'
      ? confirmAnalytics(evaluated, request.timestamp)
      : rejectAnalytics(evaluated, request.timestamp))

    const beforeApply = await workspace.load(request.sessionId)
    requireThat(beforeApply?.session_id === request.sessionId
      && beforeApply.revision === request.expectedRevision,
    'The latest applied session changed before completion could be applied.')
    requireThat(!workspace.isAnalyticsRequestActive(request.sessionId), 'An analytics request became active during completion.')
    assertCurrent()
    requireThat(workspace.workspacePersistenceState(workspaceSessionIds) === 'saved',
      'All workspace snapshots must remain saved before review completion is applied.')

    workspace.markUnsaved(request.sessionId, completed)
    await workspace.persistenceBarrier(completed)
    return completed
  } finally {
    operation.release()
  }
}
