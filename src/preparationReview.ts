import {
  confirmPreparedText,
  isDocumentConfirmationFresh,
  isDocumentSelectionFresh,
  setDocumentPseudonymized,
  type PreparationDocument,
  type PreparationDraft,
} from './preparationDraft'

export type ConfirmationRetry = {
  draftId: string
  revision: number
  reflectionId: string
}

export function canConfirmReview(draft: PreparationDraft, document: PreparationDocument): boolean {
  return Boolean(document.prepared_text.trim())
    && isDocumentSelectionFresh(draft, document)
    && !document.extraction_error
}

function findNextReview(draft: PreparationDraft, reflectionId: string): PreparationDocument | null {
  const index = draft.documents.findIndex(document => document.reflection_id === reflectionId)
  const ordered = [...draft.documents.slice(index + 1), ...draft.documents.slice(0, index)]
  return ordered.find(document => !document.deferred && (
    !isDocumentConfirmationFresh(draft, document) || !document.pseudonymized || !canConfirmReview(draft, document)
  )) ?? null
}

export async function confirmReviewAndFindNext(
  draft: PreparationDraft,
  reflectionId: string,
  save: (draft: PreparationDraft) => Promise<void>,
): Promise<PreparationDocument | null> {
  const acknowledged = setDocumentPseudonymized(draft, reflectionId, true)
  const confirmed = confirmPreparedText(acknowledged, reflectionId)
  await save(confirmed)

  return findNextReview(confirmed, reflectionId)
}

export async function retryReviewSave(
  retry: () => Promise<void>,
  currentDraft: () => PreparationDraft | null,
  selectedId: () => string | null,
  intent: ConfirmationRetry | null,
): Promise<{ confirmed: PreparationDocument; next: PreparationDocument | null } | null> {
  await retry()
  const draft = currentDraft()
  if (!intent || !draft || draft.draft_id !== intent.draftId || draft.revision !== intent.revision
    || selectedId() !== intent.reflectionId || draft.pending_finalization) return null
  const confirmed = draft.documents.find(document => document.reflection_id === intent.reflectionId)
  if (!confirmed || !confirmed.pseudonymized || !canConfirmReview(draft, confirmed)
    || !isDocumentConfirmationFresh(draft, confirmed)) return null
  return { confirmed, next: findNextReview(draft, confirmed.reflection_id) }
}
