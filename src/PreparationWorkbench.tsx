import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'
import { AlertCircle, CheckCircle2, Clock, FileText, PauseCircle, RefreshCw, Save } from 'lucide-react'
import { AppShell } from './AppShell'
import {
  addPreparationDocument,
  createFinalizedPreparation,
  documentFinalizationError,
  isDocumentSelectionFresh,
  mappingCsv,
  markBundleSaved,
  markMappingSaved,
  isLegacyPageSelectionFailure,
  pageSelectionError,
  preparationFinalizationError,
  preparedTextError,
  recordExtraction,
  recordExtractionFailure,
  recordPageSelectionFailure,
  removePreparationDocument,
  resolvePageSelection,
  setBatchPageSelection,
  setDocumentDeferred,
  setDocumentPageSelection,
  updatePreparedText,
  type PageSelection,
  type PreparationDocument,
  type PreparationDraft,
} from './preparationDraft'
import { canAutoExtract, canConfirmReview, confirmReviewAndFindNext, extractionFailureKind, findNextReview, retryReviewSave, reviewProgress, reviewStatus, unresolvedReviewErrors, type ConfirmationRetry, type ReviewStatus } from './preparationReview'
import { PreparationStore, type PreparationPersistenceState } from './preparationPersistence'
import {
  completePersistedJsonFinalization,
  completePersistedWorkspaceTransfer,
  localTransferReceiptStorage,
  persistWorkspaceImportSucceeded,
  recoverPersistedWorkspaceTransfer,
  type WorkspaceTransferReceipt,
} from './preparationFinalization'
import { G11Workspace } from './g11Workspace'
import './PreparationWorkbench.css'

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Die Aktion ist fehlgeschlagen.'
}

function selectionFromMode(mode: string, current: PageSelection, pageCount: number | null): PageSelection | null {
  if (mode === 'batch') return null
  if (mode === 'all') return { mode: 'all' }
  if (mode === 'skip_first') return { mode: 'skip_first' }
  if (mode === 'range') {
    return current.mode === 'range'
      ? current
      : { mode: 'range', start: 1, end: Math.max(1, pageCount ?? 1) }
  }
  return null
}

function downloadFile(filename: string, contents: string, type: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function safeDate(): string {
  return new Date().toISOString().replaceAll(':', '').replace(/\.\d{3}Z$/, 'Z')
}

const statusDetails: Record<ReviewStatus, { label: string; icon: typeof Clock }> = {
  confirmed: { label: 'Bestätigt', icon: CheckCircle2 },
  deferred: { label: 'Zurückgestellt', icon: PauseCircle },
  unsaved: { label: 'Bestätigung noch nicht gespeichert', icon: Save },
  failed: { label: 'Extraktion fehlgeschlagen', icon: AlertCircle },
  'invalid-selection': { label: 'Seitenauswahl prüfen', icon: AlertCircle },
  'not-extracted': { label: 'Extraktion ausstehend', icon: FileText },
  outdated: { label: 'Erneute Extraktion erforderlich', icon: RefreshCw },
  outstanding: { label: 'Prüfung ausstehend', icon: Clock },
}

type FinalizationRetry =
  | { kind: 'workspace-transfer'; draftId: string; bundleId: string }
  | { kind: 'mapping-ack'; draftId: string; bundleId: string }
  | { kind: 'json-ack'; draftId: string; bundleId: string }
  | { kind: 'json-cleanup'; draftId: string; bundleId: string; completionRevision: number }

export default function PreparationWorkbench() {
  const [draft, setDraft] = useState<PreparationDraft | null>(null)
  const draftRef = useRef<PreparationDraft | null>(null)
  const confirmationRetryRef = useRef<ConfirmationRetry | null>(null)
  const persistenceFailureRef = useRef<unknown>(null)
  const storeRef = useRef<PreparationStore | null>(null)
  const saveTimer = useRef<number | undefined>(undefined)
  const beforeUnloadWarning = useRef<((event: BeforeUnloadEvent) => void) | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const previewGeneration = useRef(0)
  const emptyFailureSelections = useRef<Map<string, string>>(new Map())
  const [files, setFiles] = useState<Map<string, File>>(new Map())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedIdRef = useRef<string | null>(null)
  const [writable, setWritable] = useState(false)
  const [persistence, setPersistence] = useState<PreparationPersistenceState>('saved')
  const [busy, setBusy] = useState(false)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [error, setError] = useState('')
  const [batchPageError, setBatchPageError] = useState('')
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({})
  const [persistenceError, setPersistenceError] = useState('')
  const [reviewErrors, setReviewErrors] = useState<Record<string, string>>({})
  const [documentErrors, setDocumentErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  const [unpersistedConfirmations, setUnpersistedConfirmations] = useState<Set<string>>(new Set())
  const [previewPage, setPreviewPage] = useState(1)
  const [previewState, setPreviewState] = useState('')
  const [lecturerId, setLecturerId] = useState('')
  const [workspaceLecturerId, setWorkspaceLecturerId] = useState<string | null | undefined>(undefined)
  const [workspaceCheckError, setWorkspaceCheckError] = useState('')
  const finalizationRetryRef = useRef<FinalizationRetry | null>(null)
  const finalizationBusyRef = useRef(false)
  const workspaceCheckGeneration = useRef(0)
  const [bundleDownloadStarted, setBundleDownloadStarted] = useState(false)
  const [mappingDownloadStarted, setMappingDownloadStarted] = useState(false)

  if (!storeRef.current) {
    storeRef.current = new PreparationStore(undefined, (state, failure) => {
      setPersistence(state)
      if (state === 'saved') {
        setUnpersistedConfirmations(new Set())
        setPersistenceError('')
        persistenceFailureRef.current = null
        confirmationRetryRef.current = null
      }
      if (failure) {
        persistenceFailureRef.current = failure
        setPersistenceError(`Lokaler Speicherfehler: ${message(failure)}`)
      }
    })
  }
  const store = storeRef.current
  const selected = draft?.documents.find(document => document.reflection_id === selectedId) ?? null
  const pending = draft?.pending_finalization ?? null

  const refreshWorkspaceIdentity = useCallback(async (): Promise<void> => {
    const request = ++workspaceCheckGeneration.current
    try {
      const metadata = await new G11Workspace().metadata()
      if (request !== workspaceCheckGeneration.current) return
      setWorkspaceLecturerId(metadata?.lecturer_id ?? null)
      setWorkspaceCheckError('')
    } catch (failure) {
      if (request !== workspaceCheckGeneration.current) return
      setWorkspaceCheckError(message(failure))
    }
  }, [])

  useEffect(() => {
    if (pending) void refreshWorkspaceIdentity()
    else {
      workspaceCheckGeneration.current++
      setWorkspaceLecturerId(undefined)
      setWorkspaceCheckError('')
    }
  }, [pending?.bundle.bundle_id, refreshWorkspaceIdentity])

  function selectionKey(current: PreparationDraft, document: PreparationDocument): string {
    const selection = document.page_selection_override ?? current.batch_page_selection
    return JSON.stringify(document.page_count !== null && !pageSelectionError(current, document)
      ? resolvePageSelection(selection, document.page_count)
      : selection)
  }

  function canRetryEmpty(current: PreparationDraft, document: PreparationDocument): boolean {
    const failedSelection = emptyFailureSelections.current.get(document.reflection_id)
    return failedSelection !== undefined && failedSelection !== selectionKey(current, document)
  }

  function showDraft(next: PreparationDraft): void {
    if (draftRef.current?.draft_id !== next.draft_id || draftRef.current.revision !== next.revision) {
      confirmationRetryRef.current = null
    }
    draftRef.current = next
    for (const document of next.documents) {
      if (extractionFailureKind(document) === 'empty') {
        if (!emptyFailureSelections.current.has(document.reflection_id)) {
          emptyFailureSelections.current.set(document.reflection_id, selectionKey(next, document))
        }
      } else emptyFailureSelections.current.delete(document.reflection_id)
    }
    setDraft(next)
    setNotice('')
    setReviewErrors(previous => {
      const remaining = unresolvedReviewErrors(next, previous)
      return Object.keys(remaining).length === Object.keys(previous).length ? previous : remaining
    })
  }

  function setDocumentError(reflectionId: string, action: string, value: string): void {
    const key = `${reflectionId}:${action}`
    setDocumentErrors(previous => {
      if (value) return { ...previous, [key]: value }
      if (!(key in previous)) return previous
      const next = { ...previous }
      delete next[key]
      return next
    })
  }

  function setActionError(action: string, value: string): void {
    setActionErrors(previous => {
      if (value) return { ...previous, [action]: value }
      if (!(action in previous)) return previous
      const next = { ...previous }
      delete next[action]
      return next
    })
  }

  function reportFailure(failure: unknown, action: string, reflectionId?: string): void {
    if (failure === persistenceFailureRef.current && persistenceFailureRef.current !== null) return
    if (reflectionId) setDocumentError(reflectionId, action, message(failure))
    else setActionError(action, message(failure))
  }

  function selectDocument(reflectionId: string | null): void {
    selectedIdRef.current = reflectionId
    setSelectedId(reflectionId)
  }

  function clearSaveTimer(): void {
    if (saveTimer.current !== undefined) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = undefined
    }
  }

  function scheduleSave(next: PreparationDraft): void {
    clearSaveTimer()
    setPersistence('saving')
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined
      void store.save(next).catch(failure => setPersistenceError(`Speichern fehlgeschlagen: ${message(failure)}`))
    }, 350)
  }

  async function commitNow(next: PreparationDraft): Promise<void> {
    clearSaveTimer()
    showDraft(next)
    await store.save(next)
  }

  function updateDraft(next: PreparationDraft): void {
    showDraft(next)
    scheduleSave(next)
  }

  async function loadDraft(): Promise<void> {
    const saved = await store.load()
    if (saved) {
      showDraft(saved)
      selectDocument(saved.documents[0]?.reflection_id ?? null)
    } else if (store.canEdit) {
      const created = await store.initialize()
      showDraft(created)
    }

  }

  async function enableEditing(): Promise<void> {
    let acquired = false
    try {
      acquired = await store.acquireEditing()
      if (!acquired) {
        setNotice('Eine andere Registerkarte bearbeitet diese Vorbereitung. Schließen Sie sie, bevor Sie hier fortfahren.')
        return
      }
      await loadDraft()
      if (acquired && await resumePersistedTransfer()) return
      setWritable(true)
      setError('')
      setNotice('')
    } catch (failure) {
      setWritable(false)
      if (acquired) {
        try { await store.releaseEditing() }
        catch (releaseFailure) { setError(`${message(failure)} ${message(releaseFailure)}`); return }
      }
      setError(message(failure))
    }
  }

  useEffect(() => {
    let active = true
    let acquired = false
    void (async () => {
      try {
        try { acquired = await store.acquireEditing() }
        catch (failure) { if (active) setError(message(failure)) }
        if (!active) {
          if (acquired) await store.releaseEditing()
          return
        }
        await loadDraft()
        if (!active) {
          if (acquired) await store.releaseEditing()
          return
        }
        if (acquired && await resumePersistedTransfer()) return
        setWritable(acquired)
        if (!acquired) setNotice('Der Vorbereitungstand ist in einer anderen Registerkarte geöffnet und daher schreibgeschützt.')
      } catch (failure) {
        if (active) setError(message(failure))
        if (acquired) {
          try { await store.releaseEditing() }
          catch (releaseFailure) {
            if (active) setError(`${message(failure)} ${message(releaseFailure)}`)
          }
        }
      }
    })()
    return () => {
      active = false
      previewGeneration.current += 1
      clearSaveTimer()
      const latest = draftRef.current
      void (async () => {
        try {
          if (store.canEdit && latest) await store.save(latest)
          await store.releaseEditing()
        } catch {
          setPersistence('failed')
        }
      })()
    }
  }, [])

  useEffect(() => {
    if (persistence === 'saved') return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    beforeUnloadWarning.current = warn
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (beforeUnloadWarning.current === warn) beforeUnloadWarning.current = null
    }
  }, [persistence])

  useLayoutEffect(() => {
    previewGeneration.current += 1
    setPreviewPage(1)
    setPreviewState('')
    setPreviewBusy(false)
    if (canvas.current) {
      canvas.current.width = 0
      canvas.current.height = 0
    }
  }, [selectedId])

  useLayoutEffect(() => {
    previewGeneration.current += 1
    setPreviewState('')
    setPreviewBusy(false)
    if (canvas.current) {
      canvas.current.width = 0
      canvas.current.height = 0
    }
  }, [previewPage])

  async function extractFile(reflectionId: string, file: File, overwritePreparedText = false): Promise<void> {
    const current = draftRef.current
    if (!current) throw new Error('Der Vorbereitungstand wurde noch nicht geladen.')
    const document = current.documents.find(item => item.reflection_id === reflectionId)
    if (!document) throw new Error('Das Dokument ist nicht vorhanden.')
    if (selectedId === reflectionId) {
      previewGeneration.current += 1
      setPreviewState('')
      setPreviewBusy(false)
      if (canvas.current) {
        canvas.current.width = 0
        canvas.current.height = 0
      }
    }
    let result: { pageCount: number; pages: number[]; text: string }
    const pdf = await import('./pdfPreparation')
    try {
      const selection = document.page_selection_override ?? current.batch_page_selection
      result = await pdf.extractPdfText(file, selection)
    } catch (failure) {
      const pageCount = failure instanceof pdf.PdfPreparationError ? failure.pageCount : null
      const failed = failure instanceof pdf.PdfPreparationError && failure.code === 'range' && pageCount !== null
        ? recordPageSelectionFailure(draftRef.current!, reflectionId, pageCount)
        : recordExtractionFailure(draftRef.current!, reflectionId, message(failure), pageCount)
      const failedDocument = failed.documents.find(item => item.reflection_id === reflectionId)
      if (failedDocument && extractionFailureKind(failedDocument) === 'empty') {
        emptyFailureSelections.current.set(reflectionId, selectionKey(failed, failedDocument))
      }
      await commitNow(failed)
      return
    }
    const next = recordExtraction(draftRef.current!, reflectionId, result.pageCount, result.pages, result.text, overwritePreparedText)
    await commitNow(next)
  }

  async function addFiles(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const selectedFiles = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!selectedFiles.length || !draftRef.current) return
    setBusy(true)
    const failures: string[] = []
    let storageFailed = false
    try {
      for (const file of selectedFiles) {
        try {
          if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') throw new Error('Nur PDF-Dateien können hinzugefügt werden.')
          const pdf = await import('./pdfPreparation')
          const hash = await pdf.sha256File(file)
          if (draftRef.current!.documents.some(document => document.content_sha256 === hash)) {
            throw new Error('Dieses PDF ist bereits im Vorbereitungstand enthalten.')
          }
          const added = addPreparationDocument(draftRef.current!, file.name, hash)
          await commitNow(added.draft)
          setFiles(previous => new Map(previous).set(added.document.reflection_id, file))
          selectDocument(added.document.reflection_id)
          await extractFile(added.document.reflection_id, file)
        } catch (failure) {
          if (failure === persistenceFailureRef.current && persistenceFailureRef.current !== null) {
            storageFailed = true
            break
          }
          failures.push(`${file.name}: ${message(failure)}`)
        }
      }
      if (failures.length) setActionError('add', failures.join('\n'))
      else if (!storageFailed) {
        setActionError('add', '')
        setNotice(`${selectedFiles.length} PDF-Datei(en) verarbeitet. Prüfen Sie jeden Text und korrigieren Sie ihn bei Bedarf.`)
      }
    } finally {
      setBusy(false)
    }
  }

  async function reselectPdf(reflectionId: string, event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0]
    event.target.value = ''
    const document = draftRef.current?.documents.find(item => item.reflection_id === reflectionId)
    if (!file || !document) return
    setBusy(true)
    try {
      const pdf = await import('./pdfPreparation')
      const hash = await pdf.sha256File(file)
      if (hash !== document.content_sha256) {
        throw new Error('Diese Datei stimmt nicht mit der ursprünglich ausgewählten PDF-Datei überein. Bitte wählen Sie die ursprüngliche Datei aus.')
      }
      setFiles(previous => new Map(previous).set(reflectionId, file))
      setDocumentError(reflectionId, 'file', '')
      const current = draftRef.current
      const latest = current?.documents.find(item => item.reflection_id === reflectionId)
      if (current && latest && canAutoExtract(current, latest, canRetryEmpty(current, latest))) {
        await extractFile(reflectionId, file)
      } else {
        setNotice(`${document.reflection_label}: Die ursprüngliche PDF-Datei ist lokal verfügbar.`)
      }
    } catch (failure) {
      reportFailure(failure, 'file', reflectionId)
    } finally {
      setBusy(false)
    }
  }

  async function setBatchMode(mode: string): Promise<void> {
    if (!draftRef.current) return
    const current = draftRef.current.batch_page_selection
    const selection = selectionFromMode(mode, current, null)
    if (!selection) return
    try {
      const next = setBatchPageSelection(draftRef.current, selection)
      setBatchPageError('')
      await commitNow(next)
    } catch (failure) {
      if (failure !== persistenceFailureRef.current || persistenceFailureRef.current === null) setBatchPageError(message(failure))
    }
  }

  async function setDocumentMode(mode: string): Promise<void> {
    if (!draftRef.current || !selected) return
    const current = selected.page_selection_override ?? draftRef.current.batch_page_selection
    const selection = selectionFromMode(mode, current, selected.page_count)
    try {
      await commitNow(setDocumentPageSelection(draftRef.current, selected.reflection_id, selection))
      setDocumentError(selected.reflection_id, 'pages', '')
    } catch (failure) { reportFailure(failure, 'pages', selected.reflection_id) }
  }

  async function setRange(selection: PageSelection, which: 'start' | 'end', value: number, isBatch: boolean): Promise<void> {
    if (selection.mode !== 'range' || !draftRef.current) return
    if (!Number.isSafeInteger(value) || value < 1) {
      if (isBatch) setBatchPageError('Geben Sie einen gültigen Seitenbereich an.')
      else if (selected) setDocumentError(selected.reflection_id, 'pages', 'Geben Sie einen gültigen Seitenbereich an.')
      return
    }
    const nextSelection: PageSelection = which === 'start'
      ? { mode: 'range', start: value, end: Math.max(value, selection.end) }
      : { mode: 'range', start: Math.min(selection.start, value), end: value }
    try {
      const next = isBatch
        ? setBatchPageSelection(draftRef.current, nextSelection)
        : selected ? setDocumentPageSelection(draftRef.current, selected.reflection_id, nextSelection) : draftRef.current
      if (isBatch) setBatchPageError('')
      else if (selected) setDocumentError(selected.reflection_id, 'pages', '')
      if (next !== draftRef.current) await commitNow(next)
    } catch (failure) {
      if (!isBatch && selected) reportFailure(failure, 'pages', selected.reflection_id)
      else if (failure !== persistenceFailureRef.current || persistenceFailureRef.current === null) setBatchPageError(message(failure))
    }
  }

  async function changeText(value: string): Promise<void> {
    if (!draftRef.current || !selected) return
    try {
      updateDraft(updatePreparedText(draftRef.current, selected.reflection_id, value))
      setDocumentError(selected.reflection_id, 'text', '')
    }
    catch (failure) { reportFailure(failure, 'text', selected.reflection_id) }
  }

  async function runPreview(): Promise<void> {
    if (!selected) return
    const file = files.get(selected.reflection_id)
    if (!file) {
      setPreviewState('Wählen Sie das passende PDF erneut aus, um die Vorschau zu aktivieren.')
      return
    }
    const targetCanvas = canvas.current
    if (!targetCanvas) return
    const generation = ++previewGeneration.current
    const reflectionId = selected.reflection_id
    const pageNumber = previewPage
    const maxWidth = targetCanvas.parentElement?.clientWidth ?? 800
    setPreviewState('Vorschau wird gerendert …')
    setPreviewBusy(true)
    try {
      const pdf = await import('./pdfPreparation')
      const rendered = await pdf.renderPdfPage(file, pageNumber, maxWidth)
      if (generation !== previewGeneration.current || selectedId !== reflectionId || previewPage !== pageNumber) return
      targetCanvas.width = rendered.width
      targetCanvas.height = rendered.height
      const context = targetCanvas.getContext('2d')
      if (!context) throw new Error('Die PDF-Vorschau konnte nicht angezeigt werden.')
      context.drawImage(rendered, 0, 0)
      setPreviewState('')
    } catch (failure) {
      if (generation === previewGeneration.current) setPreviewState(message(failure))
    } finally {
      if (generation === previewGeneration.current) setPreviewBusy(false)
    }
  }

  async function reextractSelected(): Promise<void> {
    if (!selected) return
    const file = files.get(selected.reflection_id)
    if (!file) return
    const hasPreparedText = selected.prepared_text !== '' || selected.manually_edited || selected.confirmed || selected.pseudonymized
    if (hasPreparedText && !window.confirm('Die erneute Extraktion ersetzt den vorbereiteten Text und hebt die Bestätigung auf. Möchten Sie fortfahren?')) return
    setBusy(true)
    try {
      await extractFile(selected.reflection_id, file, hasPreparedText)
      setDocumentError(selected.reflection_id, 'extract', '')
    }
    catch (failure) { reportFailure(failure, 'extract', selected.reflection_id) }
    finally { setBusy(false) }
  }

  async function confirmText(): Promise<void> {
    if (!draftRef.current || !selected) return
    const confirmedDocument = selected
    let saveIntent: ConfirmationRetry | null = null
    setBusy(true)
    setNotice('')
    try {
      const next = await confirmReviewAndFindNext(draftRef.current, confirmedDocument.reflection_id, async nextDraft => {
        saveIntent = { draftId: nextDraft.draft_id, revision: nextDraft.revision, reflectionId: confirmedDocument.reflection_id }
        setUnpersistedConfirmations(previous => new Set(previous).add(confirmedDocument.reflection_id))
        await commitNow(nextDraft)
      })
      advanceAfterConfirmation(next)
    } catch (failure) {
      if (saveIntent) {
        confirmationRetryRef.current = saveIntent
      } else setReviewErrors(previous => ({ ...previous, [confirmedDocument.reflection_id]: message(failure) }))
    }
    finally { setBusy(false) }
  }

  function advanceAfterConfirmation(next: PreparationDocument | null): void {
    if (!next) return
    selectDocument(next.reflection_id)
    setNotice(next.extraction_error
      ? `${next.reflection_label} benötigt Hilfe bei der Extraktion; prüfen Sie die Hinweise bei diesem Dokument.`
      : `Weiter mit ${next.reflection_label}.`)
  }

  async function prepareFinalization(): Promise<void> {
    if (!draftRef.current || busy || finalizationBusyRef.current) return
    finalizationBusyRef.current = true
    setBusy(true)
    try {
      const next = createFinalizedPreparation(draftRef.current)
      setActionError('prepare-finalization', '')
      await commitNow(next)
      setBundleDownloadStarted(false)
      setMappingDownloadStarted(false)
      setNotice('')
    } catch (failure) {
      if (message(failure) !== preparationFinalizationError(draftRef.current!)) reportFailure(failure, 'prepare-finalization')
    } finally {
      finalizationBusyRef.current = false
      setBusy(false)
    }
  }

  function downloadBundle(): void {
    const snapshot = draftRef.current?.pending_finalization
    if (!snapshot) return
    downloadFile(`prebi-reflexionspaket_${safeDate()}.json`, JSON.stringify(snapshot.bundle, null, 2), 'application/json;charset=utf-8')
    setBundleDownloadStarted(true)
  }

  async function resumePersistedTransfer(): Promise<boolean> {
    const recovered = await recoverPersistedWorkspaceTransfer(store, localTransferReceiptStorage)
    if (!recovered) return false
    showDraft(recovered.draft)
    await store.flush()
    await store.releaseEditing()
    setWritable(false)
    navigateToAnalytics(recovered.receipt)
    return true
  }

  async function acknowledgeBundle(): Promise<void> {
    const current = draftRef.current
    const pending = current?.pending_finalization
    if (!current || !pending?.mapping_saved || !bundleDownloadStarted || busy || finalizationBusyRef.current || persistence !== 'saved') return
    finalizationBusyRef.current = true
    setBusy(true)
    try {
      finalizationRetryRef.current = { kind: 'json-ack', draftId: current.draft_id, bundleId: pending.bundle.bundle_id }
      await persistFinalizationStep(markBundleSaved(current))
      setActionError('bundle', '')
      await completeJsonCleanup(current.draft_id, pending.bundle.bundle_id)
    } catch (failure) { reportFailure(failure, 'bundle') }
    finally {
      finalizationBusyRef.current = false
      setBusy(false)
    }
  }

  async function acknowledgeMapping(): Promise<void> {
    const current = draftRef.current
    const pending = current?.pending_finalization
    if (!current || !pending || !mappingDownloadStarted || busy || finalizationBusyRef.current || persistence !== 'saved') return
    finalizationBusyRef.current = true
    setBusy(true)
    try {
      finalizationRetryRef.current = { kind: 'mapping-ack', draftId: current.draft_id, bundleId: pending.bundle.bundle_id }
      const persisted = await persistFinalizationStep(markMappingSaved(current))
      setActionError('mapping', '')
      if (persisted.pending_finalization?.bundle_saved) {
        await completeJsonCleanup(current.draft_id, pending.bundle.bundle_id)
      } else {
        finalizationRetryRef.current = null
        setNotice('Die Zuordnung wurde als sicher gespeichert bestätigt.')
      }
    } catch (failure) {
      reportFailure(failure, draftRef.current?.pending_finalization?.mapping_saved ? 'bundle' : 'mapping')
    }
    finally {
      finalizationBusyRef.current = false
      setBusy(false)
    }
  }

  function navigateToAnalytics(receipt: WorkspaceTransferReceipt): void {
    if (draftRef.current?.pending_finalization
      || draftRef.current?.draft_id !== receipt.draft_id
      || draftRef.current.revision !== receipt.completion_revision) return
    if (beforeUnloadWarning.current) {
      window.removeEventListener('beforeunload', beforeUnloadWarning.current)
      beforeUnloadWarning.current = null
    }
    window.location.assign('?workflow=g1.1&preparationComplete=1')
  }

  async function persistFinalizationStep(next: PreparationDraft): Promise<PreparationDraft> {
    clearSaveTimer()
    await store.save(next)
    const persisted = await store.load()
    if (!persisted || persisted.draft_id !== next.draft_id || persisted.revision !== next.revision) {
      throw new Error('Der neue Vorbereitungstand wurde nicht dauerhaft bestätigt.')
    }
    showDraft(persisted)
    return persisted
  }

  async function completeJsonCleanup(draftId: string, bundleId: string): Promise<void> {
    const persistedBeforeCleanup = await store.load()
    if (persistedBeforeCleanup?.draft_id === draftId
      && persistedBeforeCleanup.pending_finalization?.bundle.bundle_id === bundleId) {
      finalizationRetryRef.current = {
        kind: 'json-cleanup',
        draftId,
        bundleId,
        completionRevision: persistedBeforeCleanup.revision + 1,
      }
    }
    try {
      const completed = await completePersistedJsonFinalization(store, draftId, bundleId)
      showDraft(completed)
    } catch (failure) {
      throw failure
    }
    finalizationRetryRef.current = null
    setActionError('bundle', '')
    selectDocument(draftRef.current?.documents[0]?.reflection_id ?? null)
    setBundleDownloadStarted(false)
    setMappingDownloadStarted(false)
    setNotice('Das Reflexionspaket wurde als sicher gespeichert bestätigt. Abgeschlossene Reflexionen wurden aus der aktiven Vorbereitung entfernt; zurückgestellte Reflexionen bleiben verfügbar.')
  }

  async function finishJsonFinalization(): Promise<void> {
    if (busy || finalizationBusyRef.current) return
    const pending = draftRef.current?.pending_finalization
    const draftId = draftRef.current?.draft_id
    if (!pending || !draftId) return
    finalizationBusyRef.current = true
    setBusy(true)
    try { await completeJsonCleanup(draftId, pending.bundle.bundle_id) }
    catch (failure) { reportFailure(failure, 'bundle') }
    finally {
      finalizationBusyRef.current = false
      setBusy(false)
    }
  }

  async function importToWorkspace(): Promise<void> {
    const initialDraft = draftRef.current
    const snapshot = initialDraft?.pending_finalization
    if (!initialDraft || !snapshot || busy || finalizationBusyRef.current || persistence !== 'saved' || !snapshot.mapping_saved) return
    const draftId = initialDraft.draft_id
    const bundleId = snapshot.bundle.bundle_id
    if (workspaceLecturerId === undefined) {
      await refreshWorkspaceIdentity()
      return
    }
    if (workspaceLecturerId === null && !lecturerId.trim()) {
      setNotice('Richten Sie den Analysearbeitsbereich mit einem Pseudonym ein, bevor Sie fortfahren.')
      return
    }
    finalizationBusyRef.current = true
    setBusy(true)
    let importFailure: unknown
    let imported = false
    try {
      await store.flush()
      await store.releaseEditing()
      setWritable(false)
      const workspace = new G11Workspace()
      if (!snapshot.workspace_imported) {
        try {
          const acquired = await workspace.acquireEditing()
          if (!acquired) throw new Error('Der G1.1-Arbeitsbereich ist in einer anderen Registerkarte geöffnet. Schließen Sie sie und versuchen Sie es erneut.')
          await workspace.recover()
          const metadata = await workspace.metadata()
          if (!metadata && !lecturerId.trim()) throw new Error('Geben Sie Ihr Pseudonym als Lehrperson ein, um den Analysearbeitsbereich einzurichten.')
          if (!metadata) await workspace.initialize(lecturerId.trim())
          await workspace.importBundle(snapshot.bundle, crypto.randomUUID())
          imported = true
        } catch (failure) {
          importFailure = failure
        } finally {
          if (workspace.canEdit) {
            try { await workspace.releaseEditing() }
            catch (failure) { importFailure ??= failure }
          }
        }
      }

      const reacquired = await store.acquireEditing()
      if (!reacquired) {
        setNotice(imported
          ? 'Das Paket wurde übertragen. Eine andere Registerkarte hat inzwischen die Vorbereitungssperre übernommen; die Übertragung ist idempotent und kann dort sicher wiederholt werden.'
          : 'Eine andere Registerkarte bearbeitet die Vorbereitung. Der eingefrorene Abschlussstand bleibt erhalten.')
        return
      }
      setWritable(true)
      if (importFailure) throw importFailure
      if (!snapshot.workspace_imported && !imported) throw new Error('Der Import in den G1.1-Arbeitsbereich wurde nicht bestätigt.')
      const current = await store.load()
      if (current?.draft_id !== draftId
        || current.pending_finalization?.bundle.bundle_id !== bundleId
        || !current.pending_finalization.mapping_saved) {
        throw new Error('Die gespeicherte Zuordnungsbestätigung ist nicht mehr verfügbar. Der eingefrorene Vorbereitungstand bleibt erhalten.')
      }
      finalizationRetryRef.current = { kind: 'workspace-transfer', draftId, bundleId }
      try {
        await persistWorkspaceImportSucceeded(store, draftId, bundleId)
      } catch (failure) {
        throw failure
      }
      const completed = await completePersistedWorkspaceTransfer(store, localTransferReceiptStorage, draftId, bundleId)
      showDraft(completed.draft)
      finalizationRetryRef.current = null
      setActionError('import', '')
      await store.flush()
      await store.releaseEditing()
      setWritable(false)
      navigateToAnalytics(completed.receipt)
    } catch (failure) {
      reportFailure(failure, 'import')
      if (!store.canEdit) setWritable(false)
    } finally {
      finalizationBusyRef.current = false
      setBusy(false)
    }
  }

  async function retrySave(): Promise<void> {
    setBusy(true)
    try {
      const finalizationRetry = finalizationRetryRef.current
      const continuation = await retryReviewSave(() => store.retry(), () => draftRef.current, () => selectedIdRef.current, confirmationRetryRef.current)
      const priorDraft = draftRef.current
      const persisted = await store.load()
      if (persisted) showDraft(persisted)
      if (persisted?.pending_finalization?.mapping_saved) setActionError('mapping', '')
      if (persisted?.pending_finalization?.bundle_saved || (priorDraft?.pending_finalization?.bundle_saved && !persisted?.pending_finalization)) setActionError('bundle', '')
      if (persisted?.pending_finalization?.workspace_imported || (priorDraft?.pending_finalization?.workspace_imported && !persisted?.pending_finalization)) setActionError('import', '')
      if (finalizationRetry) {
        if (!persisted) throw new Error('Der gespeicherte Vorbereitungstand konnte nach dem Wiederholungsversuch nicht geladen werden.')
        const matchesPending = persisted.draft_id === finalizationRetry.draftId
          && persisted.pending_finalization?.bundle.bundle_id === finalizationRetry.bundleId
        if (finalizationRetry.kind === 'workspace-transfer') {
          if (matchesPending && persisted.pending_finalization?.mapping_saved && persisted.pending_finalization.workspace_imported) {
            const completed = await completePersistedWorkspaceTransfer(
              store,
              localTransferReceiptStorage,
              finalizationRetry.draftId,
              finalizationRetry.bundleId,
            )
            showDraft(completed.draft)
            finalizationRetryRef.current = null
            await store.flush()
            await store.releaseEditing()
            setWritable(false)
            navigateToAnalytics(completed.receipt)
          } else {
            finalizationRetryRef.current = null
          }
        } else if (finalizationRetry.kind === 'json-cleanup') {
          if (persisted.draft_id === finalizationRetry.draftId
            && !persisted.pending_finalization
            && persisted.revision === finalizationRetry.completionRevision) {
            finalizationRetryRef.current = null
            setActionError('bundle', '')
            selectDocument(persisted.documents[0]?.reflection_id ?? null)
            setBundleDownloadStarted(false)
            setMappingDownloadStarted(false)
            setNotice('Das Reflexionspaket wurde als sicher gespeichert bestätigt. Abgeschlossene Reflexionen wurden aus der aktiven Vorbereitung entfernt; zurückgestellte Reflexionen bleiben verfügbar.')
          } else {
            finalizationRetryRef.current = null
          }
        } else if (matchesPending
          && persisted.pending_finalization?.mapping_saved
          && !persisted.pending_finalization.workspace_imported) {
          if (persisted.pending_finalization.bundle_saved) {
            await completeJsonCleanup(finalizationRetry.draftId, finalizationRetry.bundleId)
          } else {
            finalizationRetryRef.current = null
            if (finalizationRetry.kind === 'mapping-ack') {
              setNotice('Die Zuordnung wurde als sicher gespeichert bestätigt.')
            }
          }
        } else {
          finalizationRetryRef.current = null
        }
      }
      if (continuation) advanceAfterConfirmation(continuation.next)
    }
    catch (failure) { setPersistenceError(`Speichern fehlgeschlagen: ${message(failure)}`) }
    finally { setBusy(false) }
  }

  async function removeDocument(reflectionId: string): Promise<void> {
    if (!draftRef.current) return
    if (!window.confirm('Dieses PDF und seinen vorbereiteten Text aus dem lokalen Vorbereitungstand entfernen?')) return
    try {
      const next = removePreparationDocument(draftRef.current, reflectionId)
      await commitNow(next)
      setFiles(previous => {
        const updated = new Map(previous)
        updated.delete(reflectionId)
        return updated
      })
      if (selectedId === reflectionId) selectDocument(next.documents[0]?.reflection_id ?? null)
      setDocumentErrors(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(`${reflectionId}:`))))
    } catch (failure) { reportFailure(failure, 'remove', reflectionId) }
  }

  async function toggleDeferred(reflectionId: string, deferred: boolean): Promise<void> {
    if (!draftRef.current) return
    try {
      const next = setDocumentDeferred(draftRef.current, reflectionId, deferred)
      setDocumentError(reflectionId, 'defer', '')
      await commitNow(next)
    } catch (failure) { reportFailure(failure, 'defer', reflectionId) }
  }

  const batchSelection = draft?.batch_page_selection ?? { mode: 'all' as const }
  const selectedSelection = selected?.page_selection_override ?? batchSelection
  const statusText = persistence === 'saved' ? 'Lokal gespeichert' : persistence === 'saving' ? 'Speichern läuft …' : 'Speichern fehlgeschlagen'
  const currentPagesFresh = Boolean(draft && selected && isDocumentSelectionFresh(draft, selected))
  const progress = draft ? reviewProgress(draft, unpersistedConfirmations) : null
  const finalizationError = draft ? preparationFinalizationError(draft) : null
  const nextOutstanding = draft ? findNextReview(draft, selectedId, unpersistedConfirmations) : null
  const selectedStatus = draft && selected ? reviewStatus(draft, selected, unpersistedConfirmations) : null
  const selectedValidationError = draft && selected?.confirmed ? documentFinalizationError(draft, selected) : null
  const selectedTextError = selected ? preparedTextError(selected) : null
  const selectedPageError = draft && selected ? pageSelectionError(draft, selected) : null
  const inheritedPageError = draft && selected ? pageSelectionError(draft, { ...selected, page_selection_override: null }) : null
  const selectedFailure = selected ? extractionFailureKind(selected) : null
  const singlePageInvalid = selected?.page_count === 1 && Boolean(selectedPageError)
  const hasSelectedFile = Boolean(selected && files.has(selected.reflection_id))
  const initialRecovery = selected && selected.prepared_text === '' && !selected.manually_edited
    && !selected.pseudonymized && !selected.confirmed && !selected.extracted_pages
  const retryEmpty = Boolean(draft && selected && canRetryEmpty(draft, selected))
  const autoExtraction = Boolean(draft && selected && canAutoExtract(draft, selected, retryEmpty))

  return <AppShell workflow="G1.1 preparation">
    <main className="preparation-workbench">
      <header className="preparation-heading">
        <h1>Reflexionen vorbereiten</h1>
        <p>PDFs werden ausschließlich im Browser verarbeitet. Prüfen Sie den extrahierten Text und korrigieren Sie ihn bei Bedarf. Pseudonymisieren Sie identifizierende Angaben manuell und bestätigen Sie die aktuelle Seitenauswahl. Es gibt keine automatische Erkennung oder Entfernung personenbezogener Angaben.</p>
        <p className="preparation-privacy">PDF-Dateien, Dateiinformationen, Texte und Zuordnungen werden nicht an einen Server übertragen. Sie bleiben lokal in diesem Browser, bis Sie Dateien selbst herunterladen.</p>
      </header>

      {!writable && <section className="preparation-lock" role="status">
        <p>{notice || error || 'Der Vorbereitungstand ist schreibgeschützt.'}</p>
        <button disabled={busy} onClick={() => void enableEditing()}>Bearbeitung aktivieren</button>
      </section>}

      {draft && <>
        <section className="preparation-section">
          <div className="preparation-section-heading">
            <div><h2>1. PDFs hinzufügen</h2><p>Unterstützt werden PDFs mit Textebene. Gescannte Bilder benötigen externe OCR und werden hier nicht verarbeitet.</p></div>
            <button disabled={!writable || busy || Boolean(pending)} onClick={() => fileInput.current?.click()}>PDFs auswählen</button>
            <input ref={fileInput} hidden multiple type="file" accept="application/pdf,.pdf" onChange={event => void addFiles(event)} />
          </div>
          <label className="page-selection-field">Seitenauswahl für neue PDFs
            <select disabled={!writable || busy || Boolean(pending)} value={batchSelection.mode} onChange={event => void setBatchMode(event.target.value)}>
              <option value="all">Alle Seiten</option>
              <option value="skip_first">Deckblatt überspringen</option>
              <option value="range">Seitenbereich</option>
            </select>
          </label>
          <p className="preparation-hint">Änderungen gelten auch für vorhandene Reflexionen, sofern dort keine eigene Seitenauswahl gewählt wurde.</p>
          {batchSelection.mode === 'range' && <div className="page-range">
            <label>Von Seite <input type="number" min="1" value={batchSelection.start} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(batchSelection, 'start', Number(event.target.value), true)} /></label>
            <label>Bis Seite <input type="number" min={batchSelection.start} value={batchSelection.end} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(batchSelection, 'end', Number(event.target.value), true)} /></label>
          </div>}
          {batchPageError && <p className="preparation-error" role="alert">{batchPageError}</p>}
          <p className="preparation-save-state" role="status">{statusText}</p>
          {progress && progress.total > 0 && <div className="preparation-progress" aria-label="Vorbereitungsfortschritt">
            <strong>{progress.confirmed} {progress.confirmed === 1 ? 'Reflexion' : 'Reflexionen'} bestätigt</strong>
            <span>Für die Analyse vorbereitet</span>
            <p>Bearbeitungsfortschritt: {progress.confirmed + progress.deferred} / {progress.total}</p>
            <div className="preparation-progress-bar" aria-hidden="true">
              <span className="progress-confirmed" style={{ flex: progress.confirmed }} />
              <span className="progress-deferred" style={{ flex: progress.deferred }} />
              <span className="progress-outstanding" style={{ flex: progress.outstanding }} />
            </div>
            <p>{progress.confirmed} bestätigt · {progress.deferred} zurückgestellt · {progress.outstanding} offen</p>
          </div>}
          {draft.documents.length > 0
            ? <ul className="preparation-document-list">
              {draft.documents.map(document => {
                const status = reviewStatus(draft, document, unpersistedConfirmations)
                const { label, icon: Icon } = statusDetails[status]
                return <li key={document.reflection_id} className={`${document.reflection_id === selectedId ? 'selected ' : ''}status-${status}`}>
                <button className="document-select" disabled={busy} onClick={() => { if (selectedIdRef.current !== document.reflection_id) confirmationRetryRef.current = null; selectDocument(document.reflection_id); setNotice('') }}>
                  <strong>{document.reflection_label}</strong><span>{document.original_filename}</span><small><Icon size={15} aria-hidden="true" /> {label}</small>
                  {(reviewErrors[document.reflection_id] || Object.keys(documentErrors).some(key => key.startsWith(`${document.reflection_id}:`))) && <small className="preparation-error">Weitere Hinweise verfügbar</small>}
                </button>
                <button className="text-button" disabled={!writable || busy || Boolean(pending)} onClick={() => void toggleDeferred(document.reflection_id, !document.deferred)}>{document.deferred ? 'Wieder aufnehmen' : 'Zurückstellen'}</button>
                <button className="text-button danger-text" disabled={!writable || busy || Boolean(pending)} onClick={() => void removeDocument(document.reflection_id)}>Entfernen</button>
              </li>})}
            </ul>
            : <p>Noch keine PDF-Dateien hinzugefügt.</p>}
        </section>

        {selected && <section className="preparation-section">
          <div className="preparation-section-heading">
            <div><h2>2. {selected.reflection_label} prüfen</h2><p>{selected.original_filename} · {selected.page_count === null ? 'Seitenzahl unbekannt' : `${selected.page_count} Seiten`}</p></div>
            <label className="reselect-file">{!hasSelectedFile && autoExtraction ? 'PDF auswählen und Text extrahieren' : 'PDF erneut auswählen'}
              <input type="file" accept="application/pdf,.pdf" disabled={!writable || busy || Boolean(pending)} onChange={event => void reselectPdf(selected.reflection_id, event)} />
            </label>
          </div>
          {!hasSelectedFile && <p className="preparation-hint">{initialRecovery
            ? 'PDF-Dateien werden nicht dauerhaft gespeichert. Wählen Sie dieselbe PDF-Datei erneut aus, damit der Text extrahiert werden kann.'
            : 'PDF-Dateien werden nicht dauerhaft gespeichert. Wählen Sie dieselbe PDF-Datei für Vorschau oder erneute Extraktion aus.'}</p>}
          {Object.entries(documentErrors).filter(([key]) => key.startsWith(`${selected.reflection_id}:`)).map(([key, value]) => <p key={key} className="preparation-error" role="alert">{value}</p>)}
          <label className="page-selection-field">Welche Seiten sollen für diese Reflexion verwendet werden?
            <select disabled={!writable || busy || Boolean(pending)} value={singlePageInvalid ? 'invalid' : selected.page_count === 1 ? 'all' : selectedSelection.mode} onChange={event => void setDocumentMode(event.target.value)}>
              {singlePageInvalid && <option value="invalid" disabled>Seitenauswahl nicht verwendbar</option>}
              <option value="all">Alle Seiten</option>
              {selected.page_count !== 1 && <option value="skip_first">Deckblatt überspringen</option>}
              {selected.page_count !== 1 && <option value="range">Seitenbereich</option>}
            </select>
          </label>
          {selected.page_selection_override && <button disabled={!writable || busy || Boolean(pending) || Boolean(inheritedPageError)} onClick={() => void setDocumentMode('batch')}>Seitenauswahl für neue PDFs übernehmen</button>}
          {selectedSelection.mode === 'range' && selected.page_count !== 1 && <div className="page-range">
            <label>Von Seite <input type="number" min="1" max={selected.page_count ?? undefined} value={selectedSelection.start} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(selectedSelection, 'start', Number(event.target.value), false)} /></label>
            <label>Bis Seite <input type="number" min={selectedSelection.start} max={selected.page_count ?? undefined} value={selectedSelection.end} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(selectedSelection, 'end', Number(event.target.value), false)} /></label>
          </div>}

          <div className="preparation-document-actions">
            {selectedPageError && <p className="preparation-error" role="alert">{selectedPageError}</p>}
            {singlePageInvalid && <button disabled={!writable || busy || Boolean(pending)} onClick={() => void setDocumentMode('all')}>Alle Seiten verwenden</button>}
            <button disabled={!writable || busy || Boolean(pending) || !hasSelectedFile || Boolean(selectedPageError) || selectedFailure === 'password' || selectedFailure === 'invalid' || (selectedFailure === 'empty' && !retryEmpty)} onClick={() => void reextractSelected()}>{initialRecovery ? 'Text extrahieren' : 'Seiten erneut extrahieren'}</button>
            {selectedFailure === 'password' && <p className="preparation-error" role="alert">Dieses PDF ist passwortgeschützt und kann hier derzeit nicht verarbeitet werden.</p>}
            {selectedFailure === 'empty' && <p className="preparation-error" role="alert">Dieses PDF enthält auf den ausgewählten Seiten keinen auslesbaren Text. Gescannte Dokumente ohne Textebene können derzeit nicht verarbeitet werden. Falls andere Seiten Text enthalten, wählen Sie diese für einen erneuten Versuch aus.</p>}
            {selectedFailure === 'invalid' && <p className="preparation-error" role="alert">Die PDF-Datei ist beschädigt oder ungültig.</p>}
            {selectedFailure === 'other' && <p className="preparation-error" role="alert">{selected.extraction_error}</p>}
            {(selectedFailure === 'password' || selectedFailure === 'empty' || selectedFailure === 'invalid') && <p className="preparation-hint">Beschaffen Sie eine unterstützte PDF-Version oder stellen Sie diese Reflexion zurück. Eine andere Datei muss als neues Dokument hinzugefügt werden.</p>}
            {selectedFailure === 'other' && <p className="preparation-hint">Prüfen Sie die PDF-Datei und die Seitenauswahl oder stellen Sie diese Reflexion zurück.</p>}
            {selectedFailure && <p className="preparation-hint">Wenn Sie diese Reflexion zurückstellen, wird sie nicht in das aktuelle Analysepaket aufgenommen. Sie können mit den übrigen Reflexionen fortfahren.</p>}
            {!selectedPageError && !selectedFailure && !selected.extracted_pages && <p className="preparation-hint">{hasSelectedFile ? 'Die Seitenauswahl ist gültig. Extrahieren Sie den Text.' : 'Die Seitenauswahl ist gültig. Wählen Sie die ursprüngliche PDF-Datei aus, um den Text zu extrahieren.'}</p>}
            {!selectedPageError && isLegacyPageSelectionFailure(selected) && selected.extracted_pages && <p className="preparation-hint">{hasSelectedFile ? 'Die Seitenauswahl ist gültig. Extrahieren Sie den Text erneut.' : 'Wählen Sie die ursprüngliche PDF-Datei aus und extrahieren Sie den Text erneut.'}</p>}
            {!currentPagesFresh && selected.extracted_pages && <p className="preparation-error" role="alert">Die Seitenauswahl hat sich geändert. Bestätigung bleibt gesperrt, bis der Text für die neuen Seiten erneut extrahiert wurde.</p>}
          </div>

          <div className="preparation-preview">
            <h3>PDF-Vorschau (optional)</h3>
            <p>Die Vorschau wird bei Bedarf gerendert und ersetzt nicht die Prüfung des extrahierten Texts.</p>
            <div className="preview-controls">
              <label>Seite <input type="number" min="1" max={selected.page_count ?? undefined} value={previewPage} onChange={event => setPreviewPage(Math.max(1, Number(event.target.value)))} /></label>
              <button disabled={busy || previewBusy || !files.has(selected.reflection_id)} onClick={() => void runPreview()}>Vorschau anzeigen</button>
              {previewState && <span role="status">{previewState}</span>}
            </div>
            <canvas ref={canvas} className="pdf-preview-canvas" aria-label={`PDF-Vorschau für ${selected.reflection_label}`} />
          </div>

          <label className="prepared-text-label">Extrahierter und vorbereiteter Reflexionstext
            <textarea
              value={selected.prepared_text}
              disabled={!writable || busy || Boolean(pending)}
              onChange={event => void changeText(event.target.value)}
              placeholder="Nach erfolgreicher Extraktion erscheint der Text hier. Korrigieren Sie Reihenfolge, Absätze und Extraktionsfehler manuell."
              spellCheck
            />
          </label>
          <p className="preparation-hint">Prüfen Sie den extrahierten Text auf Vollständigkeit, Reihenfolge und personenbezogene Angaben. Korrigieren Sie Extraktionsfehler und pseudonymisieren Sie identifizierende Angaben bei Bedarf manuell; unveränderter Text kann nach der Prüfung bestätigt werden. Layouts und Absätze werden nicht zuverlässig rekonstruiert.</p>
          {selectedTextError && <p className="preparation-hint">{selectedTextError}</p>}
          {reviewErrors[selected.reflection_id] && <p className="preparation-error" role="alert">{reviewErrors[selected.reflection_id]}</p>}
          {selectedValidationError && selectedValidationError !== selectedTextError && <p className="preparation-error" role="alert">{selectedValidationError}</p>}
          <div className="preparation-document-actions">
            <button disabled={!writable || busy || Boolean(pending) || !draft || !canConfirmReview(draft, selected)} onClick={() => void confirmText()}>
              Textprüfung und Pseudonymisierung bestätigen
            </button>
            {(selectedStatus === 'confirmed' || selectedStatus === 'unsaved') && <span className="confirmed-state" role="status">{selectedStatus === 'unsaved' ? 'Bestätigung noch nicht gespeichert' : 'Für die aktuellen Seiten bestätigt'}</span>}
          </div>
        </section>}

        {draft.documents.length > 0 && <section className="preparation-section">
          <h2>3. Vorbereitung abschließen</h2>
          {!pending && progress && <>
            <p><strong>{progress.confirmed} {progress.confirmed === 1 ? 'Reflexion bestätigt' : 'Reflexionen bestätigt'}</strong></p>
            <p>{progress.deferred} {progress.deferred === 1 ? 'Reflexion zurückgestellt' : 'Reflexionen zurückgestellt'}</p>
            {progress.deferred > 0 && <p>Zurückgestellte Reflexionen werden nicht in das aktuelle Analysepaket aufgenommen und können später weiterbearbeitet werden.</p>}
            {progress.outstanding > 0 && <p>Noch {progress.outstanding} {progress.outstanding === 1 ? 'Reflexion muss' : 'Reflexionen müssen'} bearbeitet oder zurückgestellt werden.</p>}
            {finalizationError && <p>{finalizationError}</p>}
            {persistence !== 'saved' && <p>Der aktuelle Vorbereitungstand muss zuerst lokal gespeichert werden.</p>}
            {nextOutstanding && <button disabled={busy} onClick={() => { confirmationRetryRef.current = null; selectDocument(nextOutstanding.reflection_id); setNotice('') }}>Nächste offene Reflexion bearbeiten</button>}
          </>}
          {!pending && <button disabled={!writable || busy || Boolean(finalizationError) || persistence !== 'saved' || Boolean(progress?.outstanding)} onClick={() => void prepareFinalization()}>Vorbereitung abschließen</button>}
          {pending && <div className="finalization-panel">
            <p className="finalization-summary"><strong>{pending.bundle.reflections.length} {pending.bundle.reflections.length === 1 ? 'Reflexion wird' : 'Reflexionen werden'} in das Analysepaket übertragen</strong></p>
            <p>{draft.documents.filter(document => document.deferred).length} {draft.documents.filter(document => document.deferred).length === 1 ? 'Reflexion bleibt zurückgestellt' : 'Reflexionen bleiben zurückgestellt'}</p>
            {draft.documents.some(document => document.deferred) && <p>Zurückgestellte Reflexionen werden nicht in das aktuelle Analysepaket aufgenommen und können später weiterbearbeitet werden.</p>}
            <p>Die Vorbereitung ist für Änderungen gesperrt, bis der Abschluss abgeschlossen ist.</p>

            <section className="finalization-step">
              <h3>Vertrauliche Zuordnungsdatei</h3>
              <p>Die Zuordnungsdatei verbindet ursprüngliche Dateinamen mit pseudonymisierten Reflexionskennungen. Bewahren Sie diese Datei geschützt und getrennt von den Analysedaten auf.</p>
              <button disabled={busy} onClick={() => {
                downloadFile(`prebi-zuordnung_${safeDate()}.csv`, mappingCsv(pending), 'text/csv;charset=utf-8')
                setMappingDownloadStarted(true)
              }}>Zuordnungsdatei herunterladen</button>
              {pending.mapping_saved
                ? <p className="confirmed-state" role="status">Sichere Aufbewahrung der Zuordnungsdatei bestätigt.</p>
                : <button disabled={!writable || busy || persistence !== 'saved' || !mappingDownloadStarted} onClick={() => void acknowledgeMapping()}>Sichere Aufbewahrung bestätigen</button>}
              {!pending.mapping_saved && !mappingDownloadStarted && <p className="preparation-hint">Laden Sie zuerst die Zuordnungsdatei herunter. Der Download allein bestätigt nicht, dass die Datei sicher aufbewahrt wird.</p>}
              {!pending.mapping_saved && persistence !== 'saved' && <p className="preparation-hint">Speichern Sie den aktuellen Vorbereitungstand erfolgreich, bevor Sie die Aufbewahrung bestätigen.</p>}
            </section>

            <section className="finalization-step finalization-primary">
              <h3>Mit der Analyse fortfahren</h3>
              <p>Die bestätigten Reflexionen werden in den Analysearbeitsbereich übertragen. Nach erfolgreicher Übertragung werden diese Reflexionen und ihre Zuordnung aus der aktiven Vorbereitung entfernt. Zurückgestellte Reflexionen bleiben hier verfügbar.</p>
              {workspaceLecturerId === undefined && !workspaceCheckError && <p role="status">Analysearbeitsbereich wird geprüft …</p>}
              {workspaceCheckError && <div>
                <p className="preparation-error" role="alert">Der Analysearbeitsbereich konnte nicht geprüft werden: {workspaceCheckError}</p>
                <button disabled={busy} onClick={() => void refreshWorkspaceIdentity()}>Arbeitsbereich erneut prüfen</button>
              </div>}
              {workspaceLecturerId === null && <label className="page-selection-field">Ihr Pseudonym als Lehrperson
                <input value={lecturerId} onChange={event => setLecturerId(event.target.value)} disabled={busy} placeholder="LP017" autoComplete="off" />
                <span>Dieses Pseudonym ordnet die Forschungsdaten Ihnen zu. Verwenden Sie keinen echten Namen.</span>
              </label>}
              {workspaceLecturerId && <p>Der bereits eingerichtete Analysearbeitsbereich wird mit seiner bestehenden Identität verwendet.</p>}
              <button className="finalization-primary-action" disabled={!writable || busy || persistence !== 'saved' || !pending.mapping_saved || workspaceLecturerId === undefined || Boolean(workspaceCheckError) || (workspaceLecturerId === null && !lecturerId.trim())} onClick={() => void importToWorkspace()}>{pending.workspace_imported ? 'Abschluss fertigstellen und zur Analyse' : 'Übertragen und zur Analyse'}</button>
              {!pending.mapping_saved && <p className="preparation-hint">Bestätigen Sie zuerst die sichere Aufbewahrung der Zuordnungsdatei.</p>}
              {pending.workspace_imported && <p className="preparation-hint">Die Übertragung ist bereits gespeichert. Wiederholen Sie den Abschluss, um die Bereinigung fertigzustellen; erneute Übertragungen erzeugen keine Duplikate.</p>}
            </section>

            <details className="finalization-step finalization-secondary">
              <summary>Alternativ: Reflexionspaket als Datei speichern</summary>
              <p>Damit können Sie das Paket für eine spätere Analyse aufbewahren. Die Anwendung bestätigt nicht, an welchem Ort oder wie sicher die Datei gespeichert wurde.</p>
              <button disabled={busy} onClick={downloadBundle}>Reflexionspaket herunterladen</button>
              {pending.bundle_saved
                ? <p className="confirmed-state" role="status">Sichere Aufbewahrung des Reflexionspakets bestätigt.</p>
                : <button disabled={!writable || busy || persistence !== 'saved' || !pending.mapping_saved || !bundleDownloadStarted} onClick={() => void acknowledgeBundle()}>Sichere Aufbewahrung bestätigen und abschließen</button>}
              {!pending.bundle_saved && !bundleDownloadStarted && <p className="preparation-hint">Laden Sie zuerst das Reflexionspaket herunter. Der Download allein bestätigt nicht, dass die Datei sicher aufbewahrt wird.</p>}
              {!pending.mapping_saved && <p className="preparation-hint">Bestätigen Sie auch die sichere Aufbewahrung der Zuordnungsdatei, bevor der Abschluss erfolgen kann.</p>}
              {persistence !== 'saved' && <p className="preparation-hint">Speichern Sie den aktuellen Vorbereitungstand erfolgreich, bevor Sie den Abschluss bestätigen.</p>}
            </details>

            {pending.mapping_saved && !pending.workspace_imported && !pending.bundle_saved && <p className="preparation-hint">Wählen Sie die direkte Übertragung oder speichern Sie das JSON-Paket als Alternative.</p>}
            {pending.bundle_saved && pending.mapping_saved && !pending.workspace_imported && <>
              <p className="preparation-hint">Die sichere Aufbewahrung beider Dateien ist bereits bestätigt. Stellen Sie den JSON-Abschluss fertig.</p>
              <button disabled={!writable || busy || persistence !== 'saved'} onClick={() => void finishJsonFinalization()}>JSON-Abschluss fertigstellen</button>
            </>}
          </div>}
        </section>}
      </>}

      {notice && <p className="preparation-notice" role="status">{notice}</p>}
      {error && <p className="preparation-error" role="alert">{error}</p>}
      {Object.entries(actionErrors).map(([action, value]) => <p key={action} className="preparation-error" role="alert">{value}</p>)}
      {persistenceError && <p className="preparation-error" role="alert">{persistenceError}</p>}
      {writable && persistence === 'failed' && <button disabled={busy} onClick={() => void retrySave()}>Speichern erneut versuchen</button>}
      {writable && <p className="preparation-save-state" role="status">{statusText}</p>}
    </main>
  </AppShell>
}
