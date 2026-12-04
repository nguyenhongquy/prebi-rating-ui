import {
  confirmPreparedText,
  documentFinalizationError,
  isDocumentConfirmationFresh,
  isDocumentSelectionFresh,
  preparedTextError,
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
  return !preparedTextError(document)
    && isDocumentSelectionFresh(draft, document)
    && !document.extraction_error
}

export function unresolvedReviewErrors(draft: PreparationDraft, errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([id]) => {
    const document = draft.documents.find(item => item.reflection_id === id)
    return document && !canConfirmReview(draft, document)
  }))
}

export type ReviewStatus = 'confirmed' | 'deferred' | 'unsaved' | 'failed' | 'not-extracted' | 'outdated' | 'outstanding'

export function reviewStatus(draft: PreparationDraft, document: PreparationDocument, unsaved: ReadonlySet<string>): ReviewStatus {
  if (document.deferred) return 'deferred'
  if (document.extraction_error) return 'failed'
  if (!document.extracted_pages) return 'not-extracted'
  if (!isDocumentSelectionFresh(draft, document)) return 'outdated'
  if (documentFinalizationError(draft, document)) return 'outstanding'
  if (unsaved.has(document.reflection_id)) return 'unsaved'
  return 'confirmed'
}

export function reviewProgress(draft: PreparationDraft, unsaved: ReadonlySet<string>) {
  const counts = { confirmed: 0, deferred: 0, outstanding: 0, total: draft.documents.length }
  for (const document of draft.documents) {
    const status = reviewStatus(draft, document, unsaved)
    if (status === 'confirmed') counts.confirmed++
    else if (status === 'deferred') counts.deferred++
    else counts.outstanding++
  }
  return counts
}

export function findNextReview(draft: PreparationDraft, reflectionId: string | null, unsaved: ReadonlySet<string> = new Set()): PreparationDocument | null {
  const index = draft.documents.findIndex(document => document.reflection_id === reflectionId)
  const ordered = [...draft.documents.slice(index + 1), ...draft.documents.slice(0, index + 1)]
  return ordered.find(document => {
    const status = reviewStatus(draft, document, unsaved)
    return status !== 'deferred' && status !== 'confirmed'
  }) ?? null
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
