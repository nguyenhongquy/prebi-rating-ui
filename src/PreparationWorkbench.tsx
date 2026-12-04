import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react'
import { AppShell } from './AppShell'
import {
  addPreparationDocument,
  canCompleteFinalization,
  completeFinalization,
  createFinalizedPreparation,
  isDocumentConfirmationFresh,
  isDocumentSelectionFresh,
  mappingCsv,
  markBundleSaved,
  markMappingSaved,
  markWorkspaceImportSucceeded,
  recordExtraction,
  recordExtractionFailure,
  removePreparationDocument,
  setBatchPageSelection,
  setDocumentDeferred,
  setDocumentPageSelection,
  updatePreparedText,
  type PageSelection,
  type PreparationDocument,
  type PreparationDraft,
} from './preparationDraft'
import { canConfirmReview, confirmReviewAndFindNext, retryReviewSave, type ConfirmationRetry } from './preparationReview'
import { PreparationStore, type PreparationPersistenceState } from './preparationPersistence'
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

function modeFor(selection: PageSelection | null): string {
  return selection?.mode ?? 'batch'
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

function documentStatus(draft: PreparationDraft, document: PreparationDocument): string {
  if (document.deferred) return 'Zurückgestellt'
  if (document.extraction_error) return 'Extraktion fehlgeschlagen'
  if (!document.extracted_pages) return 'PDF noch nicht extrahiert'
  if (!isDocumentSelectionFresh(draft, document)) return 'Seitenauswahl geändert · erneute Extraktion erforderlich'
  if (isDocumentConfirmationFresh(draft, document)) return 'Bestätigt'
  if (!document.pseudonymized) return 'Textprüfung und Pseudonymisierung bestätigen'
  return 'Prüfung ausstehend'
}

export default function PreparationWorkbench() {
  const [draft, setDraft] = useState<PreparationDraft | null>(null)
  const draftRef = useRef<PreparationDraft | null>(null)
  const confirmationRetryRef = useRef<ConfirmationRetry | null>(null)
  const storeRef = useRef<PreparationStore | null>(null)
  const saveTimer = useRef<number | undefined>(undefined)
  const fileInput = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const previewGeneration = useRef(0)
  const [files, setFiles] = useState<Map<string, File>>(new Map())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selectedIdRef = useRef<string | null>(null)
  const [writable, setWritable] = useState(false)
  const [persistence, setPersistence] = useState<PreparationPersistenceState>('saved')
  const [busy, setBusy] = useState(false)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [unpersistedConfirmationId, setUnpersistedConfirmationId] = useState<string | null>(null)
  const [previewPage, setPreviewPage] = useState(1)
  const [previewState, setPreviewState] = useState('')
  const [lecturerId, setLecturerId] = useState('')
  const [bundleDownloadStarted, setBundleDownloadStarted] = useState(false)
  const [bundleAcknowledged, setBundleAcknowledged] = useState(false)
  const [mappingDownloadStarted, setMappingDownloadStarted] = useState(false)
  const [mappingAcknowledged, setMappingAcknowledged] = useState(false)

  if (!storeRef.current) {
    storeRef.current = new PreparationStore(undefined, (state, failure) => {
      setPersistence(state)
      if (state === 'saved') {
        setUnpersistedConfirmationId(null)
        confirmationRetryRef.current = null
      }
      if (failure) setError(`Lokaler Speicherfehler: ${message(failure)}`)
    })
  }
  const store = storeRef.current
  const selected = draft?.documents.find(document => document.reflection_id === selectedId) ?? null
  const pending = draft?.pending_finalization ?? null

  function showDraft(next: PreparationDraft): void {
    if (draftRef.current?.draft_id !== next.draft_id || draftRef.current.revision !== next.revision) {
      confirmationRetryRef.current = null
    }
    draftRef.current = next
    setDraft(next)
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
      void store.save(next).catch(failure => setError(`Speichern fehlgeschlagen: ${message(failure)}`))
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
    setError('')
    let acquired = false
    try {
      acquired = await store.acquireEditing()
      if (!acquired) {
        setNotice('Eine andere Registerkarte bearbeitet diese Vorbereitung. Schließen Sie sie, bevor Sie hier fortfahren.')
        return
      }
      await loadDraft()
      setWritable(true)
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
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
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

  async function extractFile(reflectionId: string, file: File, overwriteEditedText = false): Promise<void> {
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
    try {
      const pdf = await import('./pdfPreparation')
      const selection = document.page_selection_override ?? current.batch_page_selection
      result = await pdf.extractPdfText(file, selection)
    } catch (failure) {
      const pageCount = failure && typeof failure === 'object' && 'pageCount' in failure
        && typeof failure.pageCount === 'number' ? failure.pageCount : null
      const failed = recordExtractionFailure(
        draftRef.current!,
        reflectionId,
        message(failure),
        pageCount,
      )
      await commitNow(failed)
      setError(`${document.reflection_label}: ${message(failure)}`)
      return
    }
    const next = recordExtraction(draftRef.current!, reflectionId, result.pageCount, result.pages, result.text, overwriteEditedText)
    await commitNow(next)
    setError('')
  }

  async function addFiles(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const selectedFiles = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!selectedFiles.length || !draftRef.current) return
    setBusy(true)
    setError('')
    const failures: string[] = []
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
          failures.push(`${file.name}: ${message(failure)}`)
        }
      }
      if (failures.length) setError(failures.join('\n'))
      else setNotice(`${selectedFiles.length} PDF-Datei(en) verarbeitet. Prüfen Sie jeden Text und korrigieren Sie ihn bei Bedarf.`)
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
    setError('')
    try {
      const pdf = await import('./pdfPreparation')
      const hash = await pdf.sha256File(file)
      if (hash !== document.content_sha256) {
        throw new Error('Die ausgewählte Datei stimmt nicht mit dem gespeicherten SHA-256-Prüfwert überein. Sie wurde nicht zugeordnet.')
      }
      setFiles(previous => new Map(previous).set(reflectionId, file))
      setNotice(`${document.reflection_label}: PDF-Prüfwert stimmt überein; die Datei ist nur lokal verfügbar.`)
    } catch (failure) {
      setError(`${document.reflection_label}: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function setBatchMode(mode: string): Promise<void> {
    if (!draftRef.current) return
    const current = draftRef.current.batch_page_selection
    const selection = selectionFromMode(mode, current, null)
    if (!selection) return
    try { await commitNow(setBatchPageSelection(draftRef.current, selection)) }
    catch (failure) { setError(message(failure)) }
  }

  async function setDocumentMode(mode: string): Promise<void> {
    if (!draftRef.current || !selected) return
    const current = selected.page_selection_override ?? draftRef.current.batch_page_selection
    const selection = selectionFromMode(mode, current, selected.page_count)
    try { await commitNow(setDocumentPageSelection(draftRef.current, selected.reflection_id, selection)) }
    catch (failure) { setError(message(failure)) }
  }

  async function setRange(selection: PageSelection, which: 'start' | 'end', value: number, isBatch: boolean): Promise<void> {
    if (selection.mode !== 'range' || !draftRef.current || !Number.isSafeInteger(value) || value < 1) return
    const nextSelection: PageSelection = which === 'start'
      ? { mode: 'range', start: value, end: Math.max(value, selection.end) }
      : { mode: 'range', start: Math.min(selection.start, value), end: value }
    try {
      const next = isBatch
        ? setBatchPageSelection(draftRef.current, nextSelection)
        : selected ? setDocumentPageSelection(draftRef.current, selected.reflection_id, nextSelection) : draftRef.current
      if (next !== draftRef.current) await commitNow(next)
    } catch (failure) { setError(message(failure)) }
  }

  async function changeText(value: string): Promise<void> {
    if (!draftRef.current || !selected) return
    try { updateDraft(updatePreparedText(draftRef.current, selected.reflection_id, value)) }
    catch (failure) { setError(message(failure)) }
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
    if (selected.manually_edited && !window.confirm('Die erneute Extraktion ersetzt den manuell korrigierten Text. Möchten Sie fortfahren?')) return
    setBusy(true)
    try { await extractFile(selected.reflection_id, file, selected.manually_edited) }
    catch (failure) { setError(message(failure)) }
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
        await commitNow(nextDraft)
      })
      setUnpersistedConfirmationId(null)
      setError(previous => previous.startsWith(`${confirmedDocument.reflection_label}:`) ? '' : previous)
      advanceAfterConfirmation(confirmedDocument, next)
    } catch (failure) {
      if (saveIntent) {
        confirmationRetryRef.current = saveIntent
        setUnpersistedConfirmationId(confirmedDocument.reflection_id)
      }
      setError(`${confirmedDocument.reflection_label}: ${message(failure)}`)
    }
    finally { setBusy(false) }
  }

  function advanceAfterConfirmation(confirmed: PreparationDocument, next: PreparationDocument | null): void {
    if (!next) return
    selectDocument(next.reflection_id)
    setNotice(next.extraction_error
      ? `${confirmed.reflection_label} bestätigt. ${next.reflection_label} benötigt Hilfe bei der Extraktion; prüfen Sie die Hinweise bei diesem Dokument.`
      : `${confirmed.reflection_label} bestätigt. Weiter mit ${next.reflection_label}.`)
  }

  async function prepareFinalization(): Promise<void> {
    if (!draftRef.current) return
    try {
      const next = createFinalizedPreparation(draftRef.current)
      await commitNow(next)
      setBundleDownloadStarted(false)
      setBundleAcknowledged(false)
      setMappingDownloadStarted(false)
      setMappingAcknowledged(false)
      setNotice('Der Abschlussstand wurde lokal eingefroren. Speichern Sie die vertrauliche Zuordnung und wählen Sie danach den Workspace-Import oder die sichere Speicherung des JSON-Pakets.')
    } catch (failure) { setError(message(failure)) }
  }

  function downloadBundle(): void {
    const snapshot = draftRef.current?.pending_finalization
    if (!snapshot) return
    downloadFile(`prebi-reflexionspaket_${safeDate()}.json`, JSON.stringify(snapshot.bundle, null, 2), 'application/json;charset=utf-8')
    setBundleDownloadStarted(true)
  }

  async function acknowledgeBundle(): Promise<void> {
    if (!draftRef.current || !bundleDownloadStarted || !bundleAcknowledged) return
    try {
      await commitNow(markBundleSaved(draftRef.current))
      setNotice('Die sichere Speicherung des JSON-Reflexionspakets wurde bestätigt.')
    } catch (failure) { setError(message(failure)) }
  }

  async function acknowledgeMapping(): Promise<void> {
    if (!draftRef.current || !mappingDownloadStarted || !mappingAcknowledged) return
    try {
      await commitNow(markMappingSaved(draftRef.current))
      setNotice('Die Zuordnung wurde als sicher gespeichert bestätigt.')
    } catch (failure) { setError(message(failure)) }
  }

  async function importToWorkspace(): Promise<void> {
    const snapshot = draftRef.current?.pending_finalization
    if (!snapshot) return
    setBusy(true)
    setError('')
    let importFailure: unknown
    let imported = false
    try {
      await store.flush()
      await store.releaseEditing()
      setWritable(false)
      const workspace = new G11Workspace()
      try {
        const acquired = await workspace.acquireEditing()
        if (!acquired) throw new Error('Der G1.1-Arbeitsbereich ist in einer anderen Registerkarte geöffnet. Schließen Sie sie und versuchen Sie es erneut.')
        await workspace.recover()
        const metadata = await workspace.metadata()
        if (!metadata && !lecturerId.trim()) throw new Error('Geben Sie das Dozierendenpseudonym ein, um den G1.1-Arbeitsbereich zu initialisieren.')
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

      const reacquired = await store.acquireEditing()
      if (!reacquired) {
        setNotice(imported
          ? 'Das Paket wurde übertragen. Eine andere Registerkarte hat inzwischen die Vorbereitungssperre übernommen; die Übertragung ist idempotent und kann dort sicher wiederholt werden.'
          : 'Eine andere Registerkarte bearbeitet die Vorbereitung. Der eingefrorene Abschlussstand bleibt erhalten.')
        return
      }
      setWritable(true)
      if (importFailure) throw importFailure
      if (!imported) throw new Error('Der Import in den G1.1-Arbeitsbereich wurde nicht bestätigt.')
      await commitNow(markWorkspaceImportSucceeded(draftRef.current!))
      setNotice('Paket in den G1.1-Arbeitsbereich übertragen. Bei einem Wiederholungsversuch verhindern dieselben Reflexionskennungen Duplikate.')
    } catch (failure) {
      setError(message(failure))
      if (!store.canEdit) setWritable(false)
    } finally {
      setBusy(false)
    }
  }

  async function finishFinalization(): Promise<void> {
    if (!draftRef.current) return
    try {
      const next = completeFinalization(draftRef.current)
      await commitNow(next)
      selectDocument(next.documents[0]?.reflection_id ?? null)
      setBundleDownloadStarted(false)
      setBundleAcknowledged(false)
      setMappingDownloadStarted(false)
      setMappingAcknowledged(false)
      setNotice('Abgeschlossene Dokumente und ihre Zuordnung wurden aus dem aktiven Vorbereitungstand entfernt. Zurückgestellte Dokumente bleiben erhalten.')
    } catch (failure) { setError(message(failure)) }
  }

  async function retrySave(): Promise<void> {
    setError('')
    setBusy(true)
    try {
      const continuation = await retryReviewSave(() => store.retry(), () => draftRef.current, () => selectedIdRef.current, confirmationRetryRef.current)
      if (continuation) advanceAfterConfirmation(continuation.confirmed, continuation.next)
    }
    catch (failure) { setError(`Speichern fehlgeschlagen: ${message(failure)}`) }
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
    } catch (failure) { setError(message(failure)) }
  }

  async function toggleDeferred(reflectionId: string, deferred: boolean): Promise<void> {
    if (!draftRef.current) return
    try { await commitNow(setDocumentDeferred(draftRef.current, reflectionId, deferred)) }
    catch (failure) { setError(message(failure)) }
  }

  const batchSelection = draft?.batch_page_selection ?? { mode: 'all' as const }
  const selectedSelection = selected?.page_selection_override ?? batchSelection
  const statusText = persistence === 'saved' ? 'Lokal gespeichert' : persistence === 'saving' ? 'Speichern läuft …' : 'Speichern fehlgeschlagen'
  const currentPagesFresh = Boolean(draft && selected && isDocumentSelectionFresh(draft, selected))
  const activeDocuments = draft?.documents.filter(document => !document.deferred) ?? []
  const reviewComplete = activeDocuments.length > 0 && activeDocuments.every(document =>
    document.pseudonymized && !document.extraction_error && Boolean(document.prepared_text.trim())
    && draft && isDocumentConfirmationFresh(draft, document))

  return <AppShell workflow="G1.1 preparation">
    <main className="preparation-workbench">
      <header className="preparation-heading">
        <h1>Reflexionen vorbereiten</h1>
        <p>PDFs werden ausschließlich im Browser verarbeitet. Prüfen Sie den extrahierten Text und korrigieren Sie ihn bei Bedarf. Pseudonymisieren Sie identifizierende Angaben manuell und bestätigen Sie die aktuelle Seitenauswahl. Es gibt keine automatische Erkennung oder Entfernung personenbezogener Angaben.</p>
        <p className="preparation-privacy">PDF-Dateien, Dateinamen, Prüfsummen, Texte und Zuordnungen werden nicht an einen Server übertragen. Sie bleiben lokal in diesem Browser, bis Sie Dateien selbst herunterladen.</p>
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
          {batchSelection.mode === 'range' && <div className="page-range">
            <label>Von Seite <input type="number" min="1" value={batchSelection.start} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(batchSelection, 'start', Number(event.target.value), true)} /></label>
            <label>Bis Seite <input type="number" min={batchSelection.start} value={batchSelection.end} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(batchSelection, 'end', Number(event.target.value), true)} /></label>
          </div>}
          <p className="preparation-save-state" role="status">{statusText}</p>
          {draft.documents.length > 0
            ? <ul className="preparation-document-list">
              {draft.documents.map(document => <li key={document.reflection_id} className={document.reflection_id === selectedId ? 'selected' : ''}>
                <button className="document-select" disabled={busy} onClick={() => { if (selectedIdRef.current !== document.reflection_id) confirmationRetryRef.current = null; selectDocument(document.reflection_id); setNotice('') }}>
                  <strong>{document.reflection_label}</strong><span>{document.original_filename}</span><small>{document.confirmed && document.reflection_id === unpersistedConfirmationId && persistence !== 'saved' ? 'Bestätigung noch nicht gespeichert' : documentStatus(draft, document)}</small>
                </button>
                <button className="text-button" disabled={!writable || busy || Boolean(pending)} onClick={() => void toggleDeferred(document.reflection_id, !document.deferred)}>{document.deferred ? 'Wieder aufnehmen' : 'Zurückstellen'}</button>
                <button className="text-button danger-text" disabled={!writable || busy || Boolean(pending)} onClick={() => void removeDocument(document.reflection_id)}>Entfernen</button>
              </li>)}
            </ul>
            : <p>Noch keine PDF-Dateien hinzugefügt.</p>}
        </section>

        {selected && <section className="preparation-section">
          <div className="preparation-section-heading">
            <div><h2>2. {selected.reflection_label} prüfen</h2><p>{selected.original_filename} · {selected.page_count === null ? 'Seitenzahl unbekannt' : `${selected.page_count} Seiten`}</p></div>
            <label className="reselect-file">PDF erneut auswählen
              <input type="file" accept="application/pdf,.pdf" disabled={!writable || busy || Boolean(pending)} onChange={event => void reselectPdf(selected.reflection_id, event)} />
            </label>
          </div>
          {!files.has(selected.reflection_id) && <p className="preparation-hint">PDF-Inhalt wird nach dem Laden nicht dauerhaft gespeichert. Wählen Sie dieselbe Datei erneut aus; ihre SHA-256-Prüfsumme wird vor der Zuordnung geprüft.</p>}
          <label className="page-selection-field">Seitenauswahl für {selected.reflection_label}
            <select disabled={!writable || busy || Boolean(pending)} value={modeFor(selected.page_selection_override)} onChange={event => void setDocumentMode(event.target.value)}>
              <option value="batch">Wie neue PDFs</option>
              <option value="all">Alle Seiten</option>
              <option value="skip_first">Deckblatt überspringen</option>
              <option value="range">Seitenbereich</option>
            </select>
          </label>
          {selectedSelection.mode === 'range' && <div className="page-range">
            <label>Von Seite <input type="number" min="1" value={selectedSelection.start} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(selectedSelection, 'start', Number(event.target.value), false)} /></label>
            <label>Bis Seite <input type="number" min={selectedSelection.start} value={selectedSelection.end} disabled={!writable || busy || Boolean(pending)} onChange={event => void setRange(selectedSelection, 'end', Number(event.target.value), false)} /></label>
          </div>}

          <div className="preparation-document-actions">
            <button disabled={!writable || busy || Boolean(pending) || !files.has(selected.reflection_id)} onClick={() => void reextractSelected()}>Seiten erneut extrahieren</button>
            {selected.extraction_error && <p className="preparation-error" role="alert">{selected.extraction_error}</p>}
            {selected.extraction_error && <p className="preparation-hint">Prüfen Sie die Seitenauswahl und extrahieren Sie den Text erneut. Falls das PDF nicht verfügbar ist, wählen Sie es zuerst erneut aus. Sie können das Dokument auch zurückstellen.</p>}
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
          {!selected.prepared_text.trim() && <p className="preparation-hint">Der vorbereitete Text darf für die Bestätigung nicht leer sein.</p>}
          <div className="preparation-document-actions">
            <button disabled={!writable || busy || Boolean(pending) || !draft || !canConfirmReview(draft, selected)} onClick={() => void confirmText()}>
              Textprüfung und Pseudonymisierung bestätigen
            </button>
            {isDocumentConfirmationFresh(draft, selected) && <span className="confirmed-state" role="status">{selected.reflection_id === unpersistedConfirmationId && persistence !== 'saved' ? 'Bestätigung noch nicht gespeichert' : 'Für die aktuellen Seiten bestätigt'}</span>}
          </div>
        </section>}

        {draft.documents.length > 0 && <section className="preparation-section">
          <h2>3. Paket abschließen</h2>
          <p>Zurückgestellte Reflexionen werden ausgelassen. Reflexionskennungen bleiben über Wiederholungsversuche hinweg stabil.</p>
          {reviewComplete && persistence === 'saved' && !pending && <p role="status">Alle aktiven Reflexionen sind geprüft. Sie können das Paket nun unter Beachtung der Abschlussvoraussetzungen abschließen.</p>}
          {!pending
            ? <button disabled={!writable || busy || !draft.documents.some(document => !document.deferred)} onClick={() => void prepareFinalization()}>Bestätigte Reflexionen einfrieren</button>
            : <div className="finalization-panel">
              <p>Abschlussstand {pending.bundle.bundle_id} ist eingefroren. Änderungen an Text und Seitenauswahl sind bis zum Abschluss gesperrt. Speichern Sie die vertrauliche Zuordnung und wählen Sie mindestens einen Abschlussweg: Workspace-Import oder JSON-Speicherung.</p>
              <button disabled={busy} onClick={downloadBundle}>Reflexionspaket als JSON herunterladen</button>
              <label className="preparation-check">
                <input type="checkbox" checked={bundleAcknowledged} disabled={!writable || !bundleDownloadStarted || pending.bundle_saved} onChange={event => setBundleAcknowledged(event.target.checked)} />
                Ich habe das JSON-Reflexionspaket sicher gespeichert.
              </label>
              {!pending.bundle_saved && <button disabled={!writable || busy || !bundleAcknowledged} onClick={() => void acknowledgeBundle()}>JSON-Speicherung bestätigen</button>}
              <button disabled={busy} onClick={() => {
                downloadFile(`prebi-zuordnung_${safeDate()}.csv`, mappingCsv(pending), 'text/csv;charset=utf-8')
                setMappingDownloadStarted(true)
              }}>Vertrauliche Zuordnung herunterladen</button>
              <label className="preparation-check">
                <input type="checkbox" checked={mappingAcknowledged} disabled={!writable || !mappingDownloadStarted || pending.mapping_saved} onChange={event => setMappingAcknowledged(event.target.checked)} />
                Ich habe die Zuordnungsdatei sicher gespeichert.
              </label>
              {!pending.mapping_saved && <button disabled={!writable || busy || !mappingAcknowledged} onClick={() => void acknowledgeMapping()}>Speicherung der Zuordnung bestätigen</button>}
              <div className="workspace-transfer">
                <label>Dozierendenpseudonym (nur erforderlich, wenn noch kein G1.1-Arbeitsbereich eingerichtet ist)
                  <input value={lecturerId} onChange={event => setLecturerId(event.target.value)} disabled={busy || pending.workspace_imported} autoComplete="off" />
                </label>
                {!pending.workspace_imported
                  ? <button disabled={!writable || busy} onClick={() => void importToWorkspace()}>In G1.1-Arbeitsbereich übertragen</button>
                  : <p className="confirmed-state" role="status">Paketübertragung gespeichert.</p>}
              </div>
              <button disabled={!writable || busy || !canCompleteFinalization(draft)} onClick={() => void finishFinalization()}>Abschluss bestätigen und abgeschlossene Daten bereinigen</button>
            </div>}
        </section>}
      </>}

      {notice && <p className="preparation-notice" role="status">{notice}</p>}
      {error && <p className="preparation-error" role="alert">{error}</p>}
      {writable && persistence === 'failed' && <button disabled={busy} onClick={() => void retrySave()}>Speichern erneut versuchen</button>}
      {writable && <p className="preparation-save-state" role="status">{statusText}</p>}
    </main>
  </AppShell>
}
