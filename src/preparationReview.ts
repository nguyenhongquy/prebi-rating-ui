import {
  confirmPreparedText,
  setDocumentPseudonymized,
  type PreparationDocument,
  type PreparationDraft,
} from './preparationDraft'

export async function confirmReviewAndFindNext(
  draft: PreparationDraft,
  reflectionId: string,
  save: (draft: PreparationDraft) => Promise<void>,
): Promise<PreparationDocument | null> {
  const acknowledged = setDocumentPseudonymized(draft, reflectionId, true)
  const confirmed = confirmPreparedText(acknowledged, reflectionId)
  await save(confirmed)

  const index = confirmed.documents.findIndex(document => document.reflection_id === reflectionId)
  const ordered = [...confirmed.documents.slice(index + 1), ...confirmed.documents.slice(0, index)]
  return ordered.find(document => !document.confirmed && !document.deferred) ?? null
}
