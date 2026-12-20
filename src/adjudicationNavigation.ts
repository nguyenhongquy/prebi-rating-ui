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
import type { CandidateLabel } from './pairwiseEvaluationTypes'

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

export type ReflectionTarget = { caseIndex: number; caseId: string; stage: Exclude<AdjudicationStage, 'confirmation'> }

export type UnsavedDraftItem = { id: string; label: string; outcome: boolean; ambiguity: boolean }

export function stageForSelectedReflection(
  session: AdjudicationSession,
  caseId: string,
  currentStage: ReflectionTarget['stage'],
): ReflectionTarget['stage'] {
  return referenceStageConfirmed(session, caseId) ? currentStage : 'reference'
}

export function adjudicationEditorId(unitId: string): string {
  return `adjudication-decision-${encodeURIComponent(unitId)}`
}

export function unsavedDraftItems(session: AdjudicationSession, caseId: string, dirtyEditors: ReadonlySet<string>): UnsavedDraftItem[] {
  const evaluationCase = session.input_bundle.cases.find(item => item.case_id === caseId)
  if (!evaluationCase) throw new Error('Unbekannte Evaluationsreflexion.')
  return session.records.filter(record => record.case_id === caseId).flatMap(record => {
    const outcome = dirtyEditors.has(`${record.unit_id}:outcome`)
    const ambiguity = dirtyEditors.has(`${record.unit_id}:ambiguity`)
    if (!outcome && !ambiguity) return []
    const dimension = session.input_bundle.reference_scoring.dimensions.find(item => item.dimension_id === record.dimension_id)
    const candidate = (['A', 'B', 'C'] as const).find(label => evaluationCase.display_order[label] === record.candidate_id)
    const label = record.judgment_type === 'reference_score'
      ? dimension ? `${dimension.dimension_id} · ${dimension.name}` : 'Reflexionsbewertung'
      : record.judgment_type === 'release_readiness'
        ? candidate ? `Feedback ${candidate}` : 'Freigabeurteil'
        : record.pair_key ? `Paar ${record.pair_key.replace('-', '–')}` : 'Paarpräferenz'
    return [{ id: adjudicationEditorId(record.unit_id), label, outcome, ambiguity }]
  })
}

export function pendingReadinessLabels(session: AdjudicationSession, caseId: string): CandidateLabel[] {
  const evaluationCase = session.input_bundle.cases.find(item => item.case_id === caseId)
  if (!evaluationCase) throw new Error('Unbekannte Evaluationsreflexion.')
  return (['A', 'B', 'C'] as const).filter(label => session.records.some(record =>
    record.case_id === caseId && record.judgment_type === 'release_readiness'
    && record.candidate_id === evaluationCase.display_order[label] && record.status === 'pending'))
}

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

    const stage: ReflectionTarget['stage'] = !progress.referenceConfirmed
      ? 'reference'
      : !readinessStageComplete(session, caseId)
        ? 'readiness'
        : 'pairwise'
    return { caseIndex, caseId, stage }
  }

  return null
}
