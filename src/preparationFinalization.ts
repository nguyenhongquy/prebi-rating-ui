import { deleteSession, readSession, writeSession } from './localSessions'
import { canCompleteFinalization, completeFinalization, markWorkspaceImportSucceeded, type PreparationDraft } from './preparationDraft'
import { PREPARATION_PREFIX } from './preparationPersistence'

const TRANSFER_RECEIPT_KEY = `${PREPARATION_PREFIX}transfer-completion`

export type WorkspaceTransferReceipt = {
  draft_id: string
  bundle_id: string
  completion_revision: number
}

type FinalizationStore = Pick<import('./preparationPersistence').PreparationStore, 'canEdit' | 'load' | 'save'>

export type TransferReceiptStorage = {
  read(): Promise<unknown>
  write(receipt: WorkspaceTransferReceipt): Promise<void>
  delete(): Promise<void>
}

export const localTransferReceiptStorage: TransferReceiptStorage = {
  read: () => readSession<unknown>(TRANSFER_RECEIPT_KEY),
  write: receipt => writeSession(TRANSFER_RECEIPT_KEY, receipt),
  delete: () => deleteSession(TRANSFER_RECEIPT_KEY),
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function requireEditingLock(store: FinalizationStore): void {
  requireThat(store.canEdit, 'Der Vorbereitungstand ist schreibgeschützt. Aktivieren Sie zuerst die Bearbeitung.')
}

function parseReceipt(value: unknown): WorkspaceTransferReceipt | undefined {
  if (value === undefined) return undefined
  requireThat(value !== null && typeof value === 'object', 'Der gespeicherte Übertragungsnachweis ist ungültig.')
  const record = value as Record<string, unknown>
  requireThat(typeof record.draft_id === 'string'
    && typeof record.bundle_id === 'string'
    && typeof record.completion_revision === 'number'
    && Number.isInteger(record.completion_revision), 'Der gespeicherte Übertragungsnachweis ist ungültig.')
  return {
    draft_id: record.draft_id,
    bundle_id: record.bundle_id,
    completion_revision: record.completion_revision,
  }
}

function verifyPendingTransfer(draft: PreparationDraft | undefined, draftId: string, bundleId: string): asserts draft is PreparationDraft {
  requireThat(draft && draft.draft_id === draftId, 'Der Vorbereitungstand hat sich seit der Übertragung geändert.')
  const pending = draft.pending_finalization
  requireThat(pending?.bundle.bundle_id === bundleId, 'Das eingefrorene Reflexionspaket stimmt nicht mit der Übertragung überein.')
  requireThat(pending.mapping_saved, 'Die sichere Aufbewahrung der Zuordnungsdatei ist nicht gespeichert.')
  requireThat(pending.workspace_imported, 'Die Paketübertragung ist noch nicht gespeichert.')
  requireThat(canCompleteFinalization(draft), 'Die gespeicherte Übertragung ist noch nicht abschließbar.')
}

function matchesReceipt(draft: PreparationDraft | undefined, receipt: WorkspaceTransferReceipt): boolean {
  return Boolean(draft
    && !draft.pending_finalization
    && draft.draft_id === receipt.draft_id
    && draft.revision === receipt.completion_revision)
}

export async function persistWorkspaceImportSucceeded(
  store: FinalizationStore,
  draftId: string,
  bundleId: string,
): Promise<PreparationDraft> {
  requireEditingLock(store)
  const current = await store.load()
  requireThat(current?.draft_id === draftId, 'Der Vorbereitungstand hat sich seit der Übertragung geändert.')
  const pending = current.pending_finalization
  requireThat(pending?.bundle.bundle_id === bundleId, 'Das eingefrorene Reflexionspaket stimmt nicht mit der Übertragung überein.')
  requireThat(pending.mapping_saved, 'Die sichere Aufbewahrung der Zuordnungsdatei ist nicht gespeichert.')

  if (!pending.workspace_imported) await store.save(markWorkspaceImportSucceeded(current))

  const persisted = await store.load()
  verifyPendingTransfer(persisted, draftId, bundleId)
  return persisted
}

export async function completePersistedWorkspaceTransfer(
  store: FinalizationStore,
  receiptStorage: TransferReceiptStorage,
  draftId: string,
  bundleId: string,
): Promise<{ draft: PreparationDraft; receipt: WorkspaceTransferReceipt }> {
  requireEditingLock(store)
  const current = await store.load()
  if (!current) throw new Error('Der Vorbereitungstand konnte nicht geladen werden.')

  if (!current.pending_finalization) {
    const receipt = parseReceipt(await receiptStorage.read())
    requireThat(receipt
      && receipt.draft_id === draftId
      && receipt.bundle_id === bundleId
      && matchesReceipt(current, receipt), 'Der direkte Abschluss ist nicht dauerhaft bestätigt.')
    return { draft: current, receipt }
  }

  verifyPendingTransfer(current, draftId, bundleId)
  const cleaned = completeFinalization(current)
  const receipt: WorkspaceTransferReceipt = {
    draft_id: draftId,
    bundle_id: bundleId,
    completion_revision: cleaned.revision,
  }
  await receiptStorage.write(receipt)
  await store.save(cleaned)

  const persisted = await store.load()
  requireThat(persisted && matchesReceipt(persisted, receipt), 'Die Bereinigung des übertragenen Pakets ist noch nicht gespeichert.')
  return { draft: persisted, receipt }
}

export async function recoverPersistedWorkspaceTransfer(
  store: FinalizationStore,
  receiptStorage: TransferReceiptStorage,
): Promise<{ draft: PreparationDraft; receipt: WorkspaceTransferReceipt } | undefined> {
  if (!store.canEdit) return undefined
  const current = await store.load()
  if (!current) return undefined

  const pending = current.pending_finalization
  const pendingBundleId = pending?.bundle.bundle_id
  if (pending?.workspace_imported) {
    return completePersistedWorkspaceTransfer(store, receiptStorage, current.draft_id, pending.bundle.bundle_id)
  }

  const receipt = parseReceipt(await receiptStorage.read())
  if (!receipt) return undefined
  if (matchesReceipt(current, receipt)) return { draft: current, receipt }

  if (receipt.draft_id !== current.draft_id || receipt.bundle_id !== pendingBundleId) {
    await receiptStorage.delete()
  }
  return undefined
}

export async function consumeWorkspaceTransferReceipt(
  store: Pick<import('./preparationPersistence').PreparationStore, 'load'>,
  receiptStorage: TransferReceiptStorage,
): Promise<WorkspaceTransferReceipt | undefined> {
  const receipt = parseReceipt(await receiptStorage.read())
  if (!receipt) return undefined
  const current = await store.load()
  if (!matchesReceipt(current, receipt)) {
    await receiptStorage.delete()
    return undefined
  }
  await receiptStorage.delete()
  return receipt
}

export async function completePersistedJsonFinalization(
  store: FinalizationStore,
  draftId: string,
  bundleId: string,
): Promise<PreparationDraft> {
  requireEditingLock(store)
  const current = await store.load()
  requireThat(current?.draft_id === draftId, 'Der Vorbereitungstand hat sich seit der Bestätigung geändert.')
  const pending = current.pending_finalization
  requireThat(pending?.bundle.bundle_id === bundleId
    && pending.bundle_saved
    && pending.mapping_saved
    && !pending.workspace_imported
    && canCompleteFinalization(current), 'Die gespeicherten Bestätigungen reichen für den JSON-Abschluss nicht aus.')

  const cleaned = completeFinalization(current)
  await store.save(cleaned)
  const persisted = await store.load()
  requireThat(persisted && matchesReceipt(persisted, {
    draft_id: draftId,
    bundle_id: bundleId,
    completion_revision: cleaned.revision,
  }), 'Der JSON-Abschluss ist noch nicht gespeichert.')
  return persisted
}
