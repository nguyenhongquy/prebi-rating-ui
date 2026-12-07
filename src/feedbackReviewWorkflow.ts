import { canonicalJson } from './ratingValidation'
import {
  checkpointSelectedFeedback,
  commitSelectedFeedbackDecision,
  discardPairedFeedbackEvaluationDraft,
  initializeFeedbackReview,
  recordEvaluation,
  recordSelectedFeedbackOutcome,
  resetSelectedFeedbackComponent,
  resolvePairedFeedbackEvaluation,
  selectFeedbackCandidate,
  skipPairedFeedbackEvaluation,
  updatePairedFeedbackEvaluationDraft,
  updateSelectedFeedbackDraft,
  type Evaluation,
  type PairedFeedbackDraft,
  type ResearchSession,
  type SelectedCheckpointTrigger,
  type SelectedFeedbackRef,
  type RejectionReasonCode,
} from './researchContracts'
import {
  selectBaselineDisclosure,
  selectComparisonDisclosure,
  selectInformedReviewDisclosure,
} from './feedbackReviewDisclosure'
import type { G11Workspace } from './g11Workspace'
import { previewSelectedStudentContent, resolveApprovedStudentContent } from './feedbackFinalization'

type WorkflowWorkspace = Pick<G11Workspace,
  | 'beginReviewCompletionOperation'
  | 'canEdit'
  | 'generationActive'
  | 'load'
  | 'persistenceState'
  | 'readDurableSession'
  | 'retry'
  | 'save'
  | 'flush'
>

export interface FeedbackReviewWorkflowContext {
  currentSessionId(): string | null
  currentLecturerId(): string | null
  hasResearchConsent(): boolean
  flushPendingAutosave(): Promise<void>
}

type PendingCandidate = { sessionId: string; predecessor: ResearchSession; candidate: ResearchSession }

export function createFeedbackReviewWorkflow(
  workspace: WorkflowWorkspace,
  context: FeedbackReviewWorkflowContext,
) {
  let pendingCandidate: PendingCandidate | undefined

  function assertCurrent(
    sessionId: string,
    lecturerId: string,
    operation: ReturnType<WorkflowWorkspace['beginReviewCompletionOperation']>,
  ) {
    if (!operation.isCurrent()
      || !workspace.canEdit
      || workspace.generationActive
      || !context.hasResearchConsent()
      || context.currentSessionId() !== sessionId
      || context.currentLecturerId() !== lecturerId) {
      throw new Error('Research review operation context, consent, ownership, or generation state is no longer current.')
    }
  }

  async function durablePredecessor(
    sessionId: string,
    expectedRevision: number,
    operation: ReturnType<WorkflowWorkspace['beginReviewCompletionOperation']>,
  ): Promise<ResearchSession> {
    const durable = await exactDurableSnapshot(sessionId, operation)
    if (durable.revision !== expectedRevision) {
      throw new Error('The durable research-session revision does not match the caller expectation.')
    }
    return durable
  }

  async function exactDurableSnapshot(
    sessionId: string,
    operation: ReturnType<WorkflowWorkspace['beginReviewCompletionOperation']>,
  ): Promise<ResearchSession> {
    await context.flushPendingAutosave()
    await workspace.flush()
    const durable = await workspace.readDurableSession(sessionId)
    if (!durable) throw new Error('The exact durable research-session predecessor is missing.')
    assertCurrent(sessionId, durable.lecturer_id, operation)
    const applied = await workspace.load(sessionId)
    if (!applied || canonicalJson(applied) !== canonicalJson(durable)) {
      throw new Error('An applied or queued overlay cannot satisfy the exact durable predecessor gate.')
    }
    if (workspace.persistenceState(sessionId) !== 'saved') {
      throw new Error('The research-session predecessor is not in the saved persistence state.')
    }
    return durable
  }

  async function apply(
    sessionId: string,
    expectedRevision: number,
    transition: (durable: ResearchSession) => ResearchSession,
  ): Promise<ResearchSession> {
    if (pendingCandidate) {
      throw new Error('An exact failed candidate must be retried before another dependent operation.')
    }
    const operation = workspace.beginReviewCompletionOperation()
    try {
      if (!context.hasResearchConsent()
        || context.currentSessionId() !== sessionId
        || !context.currentLecturerId()) {
        throw new Error('Research consent and the matching lecturer/session context are required.')
      }
      const predecessor = await durablePredecessor(sessionId, expectedRevision, operation)
      const candidate = transition(predecessor)
      if (candidate.session_id !== predecessor.session_id
        || candidate.lecturer_id !== predecessor.lecturer_id) {
        throw new Error('The candidate changed research-session identity.')
      }
      if (canonicalJson(candidate) === canonicalJson(predecessor)) return predecessor
      if (candidate.revision !== predecessor.revision + 1) {
        throw new Error('A workflow transition must advance exactly one research-session revision.')
      }
      assertCurrent(sessionId, predecessor.lecturer_id, operation)
      pendingCandidate = { sessionId, predecessor, candidate }
      await workspace.save(candidate)
      const stored = await workspace.readDurableSession(sessionId)
      if (!stored || canonicalJson(stored) !== canonicalJson(candidate)) {
        throw new Error('The exact complete candidate was not verified in durable storage.')
      }
      assertCurrent(sessionId, predecessor.lecturer_id, operation)
      pendingCandidate = undefined
      return stored
    } finally {
      operation.release()
    }
  }

  async function retry(): Promise<ResearchSession | undefined> {
    if (!pendingCandidate) return undefined
    const pending = pendingCandidate
    const operation = workspace.beginReviewCompletionOperation()
    try {
      if (!context.hasResearchConsent()
        || context.currentSessionId() !== pending.sessionId
        || !context.currentLecturerId()
        || context.currentLecturerId() !== pending.candidate.lecturer_id
        || !operation.isCurrent()
        || !workspace.canEdit
        || workspace.generationActive) {
        throw new Error('The exact pending candidate cannot be retried in the current research context.')
      }
      await workspace.retry(pending.sessionId)
      let stored = await workspace.readDurableSession(pending.sessionId)
      if (stored
        && canonicalJson(stored) === canonicalJson(pending.predecessor)) {
        await workspace.save(pending.candidate)
        stored = await workspace.readDurableSession(pending.sessionId)
      }
      if (!stored || canonicalJson(stored) !== canonicalJson(pending.candidate)) {
        throw new Error('Exact retry did not establish the pending candidate in durable storage.')
      }
      pendingCandidate = undefined
      assertCurrent(pending.sessionId, pending.candidate.lecturer_id, operation)
      return stored
    } finally {
      operation.release()
    }
  }

  async function durableDisclosure<T>(
    sessionId: string,
    select: (session: ResearchSession) => T,
  ): Promise<T> {
    if (pendingCandidate) {
      throw new Error('Disclosure is blocked while an exact candidate awaits durable recovery.')
    }
    const operation = workspace.beginReviewCompletionOperation()
    try {
      const currentLecturerId = context.currentLecturerId()
      if (!context.hasResearchConsent()
        || context.currentSessionId() !== sessionId
        || !currentLecturerId) {
        throw new Error('Disclosure requires current research consent and matching lecturer/session context.')
      }
      const durable = await exactDurableSnapshot(sessionId, operation)
      assertCurrent(sessionId, currentLecturerId, operation)
      return select(durable)
    } finally {
      operation.release()
    }
  }

  return {
    retry,
    assign(sessionId: string, revision: number, timestamp?: string) {
      return apply(sessionId, revision, session => initializeFeedbackReview(session, timestamp))
    },
    updatePairedDraft(sessionId: string, revision: number, draft: PairedFeedbackDraft, timestamp?: string) {
      return apply(sessionId, revision, session => updatePairedFeedbackEvaluationDraft(session, draft, timestamp))
    },
    resolvePaired(sessionId: string, revision: number, timestamp?: string) {
      return apply(sessionId, revision, session => resolvePairedFeedbackEvaluation(session, timestamp))
    },
    skipPaired(sessionId: string, revision: number, timestamp?: string) {
      return apply(sessionId, revision, session => skipPairedFeedbackEvaluation(session, timestamp))
    },
    discardPairedDraft(sessionId: string, revision: number, explicitlyConfirmed: boolean, timestamp?: string) {
      return apply(sessionId, revision, session =>
        discardPairedFeedbackEvaluationDraft(session, explicitlyConfirmed, timestamp))
    },
    select(sessionId: string, revision: number, label: 'A' | 'B', timestamp?: string) {
      return apply(sessionId, revision, session => selectFeedbackCandidate(session, label, timestamp))
    },
    recordQuestionnaire(
      sessionId: string,
      revision: number,
      evaluation: Evaluation,
      timestamp?: string,
      status?: 'draft' | 'submitted' | 'updated' | 'skipped',
    ) {
      return apply(sessionId, revision, session =>
        recordEvaluation(session, evaluation, timestamp, status))
    },
    recordOutcome(
      sessionId: string,
      revision: number,
      kind: 'assessment' | 'feedback',
      outcome: 'agree' | 'time_constraint' | 'other' | null,
      explanation?: string | null,
      timestamp?: string,
    ) {
      return apply(sessionId, revision, session =>
        recordSelectedFeedbackOutcome(session, kind, outcome, explanation, timestamp))
    },
    updateSelectedDraft(sessionId: string, revision: number, content: Parameters<typeof updateSelectedFeedbackDraft>[1], timestamp?: string) {
      return apply(sessionId, revision, session => updateSelectedFeedbackDraft(session, content, timestamp))
    },
    checkpoint(sessionId: string, revision: number, trigger?: SelectedCheckpointTrigger, timestamp?: string) {
      return apply(sessionId, revision, session => checkpointSelectedFeedback(session, trigger, timestamp))
    },
    resetSelectedComponent(sessionId: string, revision: number, component: 'assessment' | 'feedback', timestamp?: string) {
      return apply(sessionId, revision, session => resetSelectedFeedbackComponent(session, component, timestamp))
    },
    prepareFinalization(sessionId: string, revision: number, timestamp?: string) {
      return apply(sessionId, revision, session => checkpointSelectedFeedback(session, 'finalization_prepared', timestamp))
    },
    commitDecision(
      sessionId: string,
      revision: number,
      artifact: SelectedFeedbackRef,
      decision: { status: 'approved' } | { status: 'rejected'; reasons: RejectionReasonCode[]; explanation?: string | null },
      timestamp?: string,
    ) {
      return apply(sessionId, revision, session => commitSelectedFeedbackDecision(session, artifact, decision, timestamp))
    },
    previewFinalization(sessionId: string) {
      return durableDisclosure(sessionId, previewSelectedStudentContent)
    },
    approvedStudentContent(sessionId: string) {
      return durableDisclosure(sessionId, resolveApprovedStudentContent)
    },
    comparisonDisclosure(sessionId: string) {
      return durableDisclosure(sessionId, selectComparisonDisclosure)
    },
    baselineDisclosure(sessionId: string) {
      return durableDisclosure(sessionId, selectBaselineDisclosure)
    },
    informedReviewDisclosure(sessionId: string) {
      return durableDisclosure(sessionId, selectInformedReviewDisclosure)
    },
    get hasPendingRecovery() {
      return pendingCandidate !== undefined
    },
  }
}
