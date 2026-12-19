import {
  readinessStageComplete,
  referenceStageConfirmed,
  type AdjudicationRecord,
  type AdjudicationSession,
  type PrimaryReason,
  type RubricAmbiguityCategory,
} from './adjudication'
import { canonicalEvaluationJson } from './pairwiseEvaluationValidation'

export type OutcomeDraft = { baseline: string; selected: string; rationale: string; primaryReason: PrimaryReason | '' }
export type AmbiguityDraft = { baseline: string; categories: RubricAmbiguityCategory[]; explanation: string }
export type EditorDraft = { outcome?: OutcomeDraft; ambiguity?: AmbiguityDraft }
export type AdjudicationDrafts = {
  version: 1
  caseId: string
  stage: 'reference' | 'readiness' | 'pairwise'
  entries: Record<string, EditorDraft>
}

export function outcomeBaseline(record: AdjudicationRecord): string {
  return canonicalEvaluationJson({
    status: record.status,
    consensus_value: record.consensus_value ?? null,
    rationale: record.rationale ?? null,
    primary_reason: record.primary_reason ?? null,
  })
}

export function ambiguityBaseline(record: AdjudicationRecord): string {
  return canonicalEvaluationJson(record.rubric_ambiguity ?? null)
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function keysOnly(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key))
}

export function validateAdjudicationDrafts(value: unknown, session: AdjudicationSession): AdjudicationDrafts | undefined {
  if (value === undefined) return undefined
  const invalid = () => { throw new Error('Der lokale Entwurf ist ungültig oder passt nicht mehr zum Sitzungsstand. Er wurde nicht verändert.') }
  if (!object(value) || !keysOnly(value, ['version', 'caseId', 'stage', 'entries']) || value.version !== 1 || typeof value.caseId !== 'string'
    || (value.stage !== 'reference' && value.stage !== 'readiness' && value.stage !== 'pairwise') || !object(value.entries)
    || !session.input_bundle.cases.some(item => item.case_id === value.caseId) || session.finalized_at) return invalid()
  const stage = value.stage
  const caseId = value.caseId
  if ((stage === 'readiness' || stage === 'pairwise') && !referenceStageConfirmed(session, caseId)) return invalid()
  if (stage === 'pairwise' && !readinessStageComplete(session, caseId)) return invalid()
  const entries: Record<string, EditorDraft> = {}
  for (const [unitId, item] of Object.entries(value.entries)) {
    const record = session.records.find(record => record.unit_id === unitId && record.case_id === caseId)
    const kind = stage === 'reference' ? 'reference_score' : stage === 'readiness' ? 'release_readiness' : 'pairwise_preference'
    if (!record || record.judgment_type !== kind || !object(item) || !keysOnly(item, ['outcome', 'ambiguity']) || (!item.outcome && !item.ambiguity)) return invalid()
    const entry: EditorDraft = {}
    if (item.outcome !== undefined) {
      const draft = item.outcome
      const selections = kind === 'reference_score' ? ['', '0', '0.5', '1', '1.5', '2', '2.5', '3']
        : kind === 'release_readiness' ? ['', 'ready', 'edit', 'reject'] : ['', 'first', 'second', 'tie']
      const reasons = kind === 'reference_score' ? ['']
        : kind === 'release_readiness' ? ['', 'assessment_accuracy', 'improvement_guidance', 'clarity_completeness', 'other']
          : ['', 'reflection_fit', 'improvement_guidance', 'clarity_structure', 'other']
      if (!object(draft) || !keysOnly(draft, ['baseline', 'selected', 'rationale', 'primaryReason'])
        || record.status === 'agreed_without_adjudication' || draft.baseline !== outcomeBaseline(record)
        || typeof draft.selected !== 'string' || !selections.includes(draft.selected)
        || typeof draft.rationale !== 'string' || typeof draft.primaryReason !== 'string' || !reasons.includes(draft.primaryReason)
        || (!draft.selected && draft.primaryReason !== '')) return invalid()
      entry.outcome = {
        baseline: draft.baseline,
        selected: draft.selected,
        rationale: draft.rationale,
        primaryReason: draft.primaryReason as PrimaryReason | '',
      }
    }
    if (item.ambiguity !== undefined) {
      const draft = item.ambiguity
      if (kind !== 'reference_score' || !object(draft) || !keysOnly(draft, ['baseline', 'categories', 'explanation']) || draft.baseline !== ambiguityBaseline(record)
        || !Array.isArray(draft.categories) || draft.categories.some(category => !['unclear', 'incorrect', 'illogical'].includes(category))
        || new Set(draft.categories).size !== draft.categories.length || typeof draft.explanation !== 'string') return invalid()
      entry.ambiguity = { baseline: draft.baseline, categories: draft.categories, explanation: draft.explanation }
    }
    entries[unitId] = entry
  }
  if (!Object.keys(entries).length) return invalid()
  return { version: 1, caseId, stage, entries }
}
