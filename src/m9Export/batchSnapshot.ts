import { deriveBatchFilenames, type M5Identity } from './batchFilenames.js'
import type { FeedbackLetter } from './feedback'

export type SyntheticExportCandidate = {
  identity: M5Identity
  approved: boolean
  letter: FeedbackLetter
}

export type ExportMode = 'individual' | 'selected-approved' | 'all-approved'

export type SnapshotItem = {
  identity: M5Identity
  filename: string
  letter: FeedbackLetter
}

export type ExportSnapshot = {
  mode: ExportMode
  items: SnapshotItem[]
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

export function createExportSnapshot(
  candidates: SyntheticExportCandidate[],
  mode: ExportMode,
  selectedReflectionIds: string[] = [],
): ExportSnapshot {
  if (candidates.length === 0) throw new RangeError('The workspace has no exportable reflections.')
  const identities = candidates.map(candidate => candidate.identity)
  const filenames = deriveBatchFilenames(identities)
  const byId = new Map(candidates.map(candidate => [candidate.identity.reflection_id, candidate]))
  if (byId.size !== candidates.length) throw new RangeError('Workspace contains duplicate reflection identities.')

  let selected: SyntheticExportCandidate[]
  if (mode === 'individual') {
    if (selectedReflectionIds.length !== 1) throw new RangeError('Individual export requires exactly one reflection.')
    selected = selectedReflectionIds.map(getEligibleCandidate)
  } else if (mode === 'selected-approved') {
    if (selectedReflectionIds.length === 0) throw new RangeError('Select at least one approved reflection.')
    selected = selectedReflectionIds.map(getEligibleCandidate)
  } else {
    if (selectedReflectionIds.length !== 0) throw new RangeError('All-approved export does not accept a selection.')
    selected = candidates.filter(candidate => candidate.approved)
  }

  if (selected.length === 0) throw new RangeError('No approved reflections are available for export.')

  return deepFreeze({
    mode,
    items: selected.map(candidate => ({
      identity: { ...candidate.identity },
      filename: filenames.get(candidate.identity.reflection_id)!,
      letter: structuredClone(candidate.letter),
    })),
  })

  function getEligibleCandidate(reflectionId: string): SyntheticExportCandidate {
    const candidate = byId.get(reflectionId)
    if (!candidate) throw new RangeError('Selection contains an unknown reflection identity.')
    if (!candidate.approved) throw new RangeError('Selection contains a reflection that is not approved.')
    return candidate
  }
}
