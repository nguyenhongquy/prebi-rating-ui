import {
  pairwiseStageComplete,
  readinessStageComplete,
  referenceStageComplete,
  referenceStageConfirmed,
  type AdjudicationSession,
  type AdjudicationStage,
  type ExpertRole,
  type JudgmentKind,
} from './adjudication'

export type ReflectionCompletion = { complete: number; total: number }
export type ReferenceConfirmationStatus = 'current' | 'missing' | 'stale'

export type ReflectionProgress = {
  reference: ReflectionCompletion
  readiness: ReflectionCompletion
  pairwise: ReflectionCompletion
  confirmations: Record<ExpertRole, ReferenceConfirmationStatus>
  referenceConfirmed: boolean
  judgmentsComplete: boolean
  complete: boolean
}

export type ReflectionTarget = { caseIndex: number; caseId: string; stage: AdjudicationStage }

function completionFor(
  session: AdjudicationSession,
  caseId: string,
  kind: JudgmentKind,
): ReflectionCompletion {
  const records = session.records.filter(record => record.case_id === caseId && record.judgment_type === kind)
  return {
    complete: records.filter(record => record.status !== 'pending').length,
    total: records.length,
  }
}

export function reflectionProgress(session: AdjudicationSession, caseId: string): ReflectionProgress {
  if (!session.input_bundle.cases.some(item => item.case_id === caseId)) {
    throw new Error('Unbekannte Evaluationsreflexion.')
  }

  const referenceComplete = referenceStageComplete(session, caseId)
  const readinessComplete = readinessStageComplete(session, caseId)
  const pairwiseComplete = pairwiseStageComplete(session, caseId)
  const referenceConfirmed = referenceStageConfirmed(session, caseId)
  const confirmations: Record<ExpertRole, ReferenceConfirmationStatus> = { E01: 'missing', E02: 'missing' }

  for (const role of ['E01', 'E02'] as const) {
    const confirmation = session.reference_confirmations[caseId]?.[role]
    if (!confirmation) {
      confirmations[role] = 'missing'
    } else if (referenceComplete && confirmation.decision_version === session.reference_revisions[caseId]) {
      confirmations[role] = 'current'
    } else {
      confirmations[role] = 'stale'
    }
  }

  const judgmentsComplete = referenceComplete && readinessComplete && pairwiseComplete
  return {
    reference: completionFor(session, caseId, 'reference_score'),
    readiness: completionFor(session, caseId, 'release_readiness'),
    pairwise: completionFor(session, caseId, 'pairwise_preference'),
    confirmations,
    referenceConfirmed,
    judgmentsComplete,
    complete: judgmentsComplete && referenceConfirmed,
  }
}

export function nextUnfinishedReflection(
  session: AdjudicationSession,
  selectedIndex: number,
): ReflectionTarget | null {
  const cases = session.input_bundle.cases
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= cases.length) {
    throw new Error('Die ausgewählte Reflexion ist ungültig.')
  }

  for (let offset = 1; offset <= cases.length; offset += 1) {
    const caseIndex = (selectedIndex + offset) % cases.length
    const caseId = cases[caseIndex].case_id
    const progress = reflectionProgress(session, caseId)
    if (progress.complete) continue

    const stage: AdjudicationStage = !progress.referenceConfirmed
      ? 'reference'
      : !readinessStageComplete(session, caseId)
        ? 'readiness'
        : 'pairwise'
    return { caseIndex, caseId, stage }
  }

  return null
}
