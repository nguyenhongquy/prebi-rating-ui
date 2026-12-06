import { canonicalJson } from './ratingValidation'
import type { G11Workspace } from './g11Workspace'
import type { ResearchSession } from './researchContracts'

export type PendingSnapshotCheck =
  | 'current'
  | 'missing'
  | 'stale_context'
  | 'stale_snapshot'
  | 'unsaved'
  | 'consent_withdrawn'

export async function checkPendingGenerationSnapshot(options: {
  workspace: G11Workspace
  sessionId: string
  attemptId: string
  expected: ResearchSession
  isContextCurrent: () => boolean
  pendingAttempt: (session: ResearchSession) => string | null | undefined
  hasConsent: () => boolean
}): Promise<PendingSnapshotCheck> {
  if (!options.isContextCurrent()) return 'stale_context'
  const latest = await options.workspace.load(options.sessionId)
  if (!latest) return 'missing'
  if (options.pendingAttempt(latest) !== options.attemptId
    || options.pendingAttempt(options.expected) !== options.attemptId
    || canonicalJson(latest) !== canonicalJson(options.expected)) return 'stale_snapshot'
  const sessions = await options.workspace.listApplied()
  const persistence = options.workspace.workspacePersistenceState(sessions.map(session => session.session_id))
  if (persistence !== 'saved') return 'unsaved'
  if (!options.hasConsent()) return 'consent_withdrawn'
  if (!options.isContextCurrent()) return 'stale_context'
  return 'current'
}

export async function persistGenerationSnapshot(workspace: G11Workspace, snapshot: ResearchSession): Promise<void> {
  await workspace.persistenceBarrier(snapshot)
}
