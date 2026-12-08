import type {
  StudentPdfExportSnapshot,
  StudentPdfExportMode,
  StudentPdfSnapshotItem,
} from './studentPdfBatchSnapshot'
import { assertPdfBlob, buildStudentPdfArchive } from './studentPdfZip'

export type StudentPdfItemStatus = 'pending' | 'processing' | 'succeeded' | 'failed'
export type StudentPdfExportPhase = 'idle' | 'running' | 'complete' | 'partial' | 'failed'
  | 'zip-failed' | 'partial-zip-failed' | 'invalidated'

export type StudentPdfProgressItem = {
  sessionId: string
  reflectionLabel: string
  filename: string
  status: StudentPdfItemStatus
  error?: string
}

export type StudentPdfProgress = {
  mode?: StudentPdfExportMode
  phase: StudentPdfExportPhase
  items: StudentPdfProgressItem[]
  zipStatus: 'idle' | 'assembling' | 'ready' | 'failed'
  zipError?: string
}

export type StudentPdfResult = {
  progress: StudentPdfProgress
  individual?: { filename: string; blob: Blob }
}

export type StudentPdfGenerator = (item: StudentPdfSnapshotItem) => Promise<Blob>
export type StudentPdfProgressListener = (progress: StudentPdfProgress) => void
export type StudentPdfContextGuard = () => boolean
export type StudentPdfZipBuilder = (entries: Array<{ filename: string; blob: Blob }>) => Promise<Blob>

class ContextInvalidatedError extends Error {}
class ProgressListenerError extends Error {}

let activeController: StudentPdfBatchExportController | undefined

function safeGenerationError(error: unknown): string {
  return error instanceof TypeError && error.message === 'PDF_BINARY_INVALID'
    ? 'Die erzeugte Datei ist kein gültiges PDF.'
    : 'Das PDF konnte nicht erzeugt werden. Prüfen Sie Freigabe und Arbeitsbereich.'
}

export class StudentPdfBatchExportController {
  private active = false
  private snapshot: StudentPdfExportSnapshot | undefined
  private contextIsCurrent: StudentPdfContextGuard | undefined
  private readonly generated = new Map<string, Blob>()
  private archive: Blob | undefined
  private individual: { filename: string; blob: Blob } | undefined
  private progress: StudentPdfProgress = { phase: 'idle', items: [], zipStatus: 'idle' }
  private invalidated = false

  constructor(private readonly zipBuilder: StudentPdfZipBuilder = buildStudentPdfArchive) {}

  get isBusy(): boolean { return this.active }

  getProgress(): StudentPdfProgress {
    if (!this.isCurrent()) return this.invalidate()
    return structuredClone(this.progress)
  }

  getArchive(): Blob | undefined {
    if (!this.isCurrent()) this.invalidate()
    return this.archive
  }

  getIndividualPdf(): { filename: string; blob: Blob } | undefined {
    if (!this.isCurrent()) this.invalidate()
    return this.individual
  }

  clear(): void {
    if (this.active) throw new Error('Ein laufender PDF-Export kann nicht gelöscht werden.')
    this.snapshot = undefined
    this.contextIsCurrent = undefined
    this.generated.clear()
    this.archive = undefined
    this.individual = undefined
    this.invalidated = false
    this.progress = { phase: 'idle', items: [], zipStatus: 'idle' }
  }

  async run(
    snapshot: StudentPdfExportSnapshot,
    generatePdf: StudentPdfGenerator,
    contextIsCurrent: StudentPdfContextGuard,
    onProgress?: StudentPdfProgressListener,
  ): Promise<StudentPdfResult> {
    this.acquire()
    try {
      this.snapshot = undefined
      this.contextIsCurrent = undefined
      this.generated.clear()
      this.archive = undefined
      this.individual = undefined
      this.progress = { phase: 'idle', items: [], zipStatus: 'idle' }
      this.invalidated = false
      this.validateSnapshot(snapshot)
      this.snapshot = snapshot
      this.contextIsCurrent = contextIsCurrent
      this.invalidated = false
      this.generated.clear()
      this.archive = undefined
      this.individual = undefined
      this.progress = {
        mode: snapshot.mode,
        phase: 'running',
        items: snapshot.items.map(item => ({
          sessionId: item.identity.sessionId,
          reflectionLabel: item.identity.reflectionLabel,
          filename: item.filename,
          status: 'pending',
        })),
        zipStatus: 'idle',
      }
      this.assertContext()
      this.emit(onProgress)
      await this.processItems(snapshot.items, generatePdf, onProgress)
      this.assertContext()

      if (snapshot.mode === 'individual') {
        const item = snapshot.items[0]
        const blob = this.generated.get(item.identity.sessionId)
        if (!blob) {
          this.progress.phase = 'failed'
          return { progress: this.getProgress() }
        }
        this.individual = { filename: item.filename, blob }
        this.progress.phase = 'complete'
        this.emit(onProgress)
        return { progress: this.getProgress(), individual: this.getIndividualPdf() }
      }

      return { progress: await this.assemble(onProgress) }
    } catch (error) {
      if (error instanceof ContextInvalidatedError) throw new Error('Der Arbeitsbereichskontext wurde geändert; Exportergebnisse wurden verworfen.')
      if (error instanceof ProgressListenerError) {
        this.generated.clear()
        this.archive = undefined
        this.individual = undefined
        this.progress = { mode: this.snapshot?.mode, phase: 'failed', items: [], zipStatus: 'idle' }
        throw new Error('Die Fortschrittsanzeige ist fehlgeschlagen; der PDF-Export wurde sicher beendet.')
      }
      throw error
    } finally {
      this.release()
    }
  }

  async retryFailed(
    generatePdf: StudentPdfGenerator,
    contextIsCurrent: StudentPdfContextGuard,
    onProgress?: StudentPdfProgressListener,
  ): Promise<StudentPdfProgress> {
    this.acquire()
    this.archive = undefined
    try {
      if (!this.snapshot || this.snapshot.mode === 'individual') throw new Error('Für diesen Export ist keine Stapelwiederholung verfügbar.')
      this.contextIsCurrent = contextIsCurrent
      this.assertContext()
      const failed = this.progress.items.filter(item => item.status === 'failed')
      const zipOnly = failed.length === 0 && this.progress.zipStatus === 'failed'
      if (failed.length === 0 && !zipOnly) throw new Error('Es gibt keine fehlgeschlagenen PDFs oder ZIP-Erstellung zum Wiederholen.')
      if (failed.length) {
        this.progress.phase = 'running'
        this.progress.zipError = undefined
        for (const item of failed) {
          item.status = 'pending'
          delete item.error
        }
        this.emit(onProgress)
        const failedIds = new Set(failed.map(item => item.sessionId))
        await this.processItems(
          this.snapshot.items.filter(item => failedIds.has(item.identity.sessionId)),
          generatePdf,
          onProgress,
        )
      }
      this.assertContext()
      return await this.assemble(onProgress)
    } catch (error) {
      if (error instanceof ContextInvalidatedError) throw new Error('Der Arbeitsbereichskontext wurde geändert; Exportergebnisse wurden verworfen.')
      if (error instanceof ProgressListenerError) {
        this.generated.clear()
        this.archive = undefined
        this.progress = { mode: this.snapshot?.mode, phase: 'failed', items: [], zipStatus: 'idle' }
        throw new Error('Die Fortschrittsanzeige ist fehlgeschlagen; der PDF-Export wurde sicher beendet.')
      }
      throw error
    } finally {
      this.release()
    }
  }

  private validateSnapshot(snapshot: StudentPdfExportSnapshot): void {
    if (!snapshot || !['individual', 'selected-approved', 'all-approved'].includes(snapshot.mode)
      || !Array.isArray(snapshot.items) || snapshot.items.length === 0 || snapshot.items.length > 10
      || (snapshot.mode === 'individual' && snapshot.items.length !== 1)) {
      throw new Error('Der PDF-Export enthält keinen gültigen, eindeutigen Snapshot innerhalb der nachgewiesenen Stapelgrenze.')
    }
    const sessionIds = new Set<string>()
    const reflectionIds = new Set<string>()
    for (const item of snapshot.items) {
      if (!item || typeof item !== 'object') {
        throw new Error('Der PDF-Export enthält keinen gültigen, eindeutigen Snapshot innerhalb der nachgewiesenen Stapelgrenze.')
      }
      const identity = item.identity
      const sessionId = identity?.sessionId
      const reflectionId = identity?.reflectionId
      const label = identity?.reflectionLabel
      const compactId = typeof reflectionId === 'string' ? reflectionId.replaceAll('-', '').toLowerCase() : ''
      const prefix = typeof item.filename === 'string'
        ? item.filename.match(/^R[0-9]{3,}_([a-f0-9]{8,32})_Rueckmeldung\.pdf(?![\s\S])/)?.[1]
        : undefined
      if (typeof sessionId !== 'string'
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/i.test(sessionId)
        || typeof reflectionId !== 'string'
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/i.test(reflectionId)
        || typeof label !== 'string' || !/^R[0-9]{3,}(?![\s\S])/.test(label)
        || !Number.isSafeInteger(item.revision) || item.revision < 0
        || !prefix || !item.filename.startsWith(`${label}_`) || !compactId.startsWith(prefix)
        || sessionIds.has(sessionId.toLowerCase()) || reflectionIds.has(reflectionId.toLowerCase())) {
        throw new Error('Der PDF-Export enthält keinen gültigen, eindeutigen Snapshot innerhalb der nachgewiesenen Stapelgrenze.')
      }
      sessionIds.add(sessionId.toLowerCase())
      reflectionIds.add(reflectionId.toLowerCase())
    }
  }

  private async processItems(
    items: readonly StudentPdfSnapshotItem[],
    generatePdf: StudentPdfGenerator,
    onProgress?: StudentPdfProgressListener,
  ): Promise<void> {
    for (const item of items) {
      this.assertContext()
      const state = this.progress.items.find(candidate => candidate.sessionId === item.identity.sessionId)
      if (!state) throw new Error('Eine PDF-Auswahl fehlt im eingefrorenen Exportstatus.')
      state.status = 'processing'
      delete state.error
      this.emit(onProgress)
      try {
        const blob = await generatePdf(item)
        this.assertContext()
        await assertPdfBlob(blob)
        this.generated.set(item.identity.sessionId, blob)
        state.status = 'succeeded'
      } catch (error) {
        if (error instanceof ContextInvalidatedError || error instanceof ProgressListenerError) throw error
        state.status = 'failed'
        state.error = safeGenerationError(error)
      }
      this.emit(onProgress)
    }
  }

  private async assemble(onProgress?: StudentPdfProgressListener): Promise<StudentPdfProgress> {
    this.assertContext()
    const snapshot = this.snapshot
    if (!snapshot) throw new Error('Der eingefrorene PDF-Export fehlt.')
    const entries = snapshot.items.flatMap(item => {
      const blob = this.generated.get(item.identity.sessionId)
      return blob ? [{ filename: item.filename, blob }] : []
    })
    if (entries.length === 0) {
      this.archive = undefined
      this.progress.zipStatus = 'idle'
      this.progress.phase = 'failed'
      this.emit(onProgress)
      return this.getProgress()
    }

    this.archive = undefined
    this.progress.zipStatus = 'assembling'
    this.progress.zipError = undefined
    this.emit(onProgress)
    try {
      const archive = await this.zipBuilder(entries)
      this.assertContext()
      if (!(archive instanceof Blob) || archive.type !== 'application/zip' || archive.size === 0) {
        throw new TypeError('ZIP_BINARY_INVALID')
      }
      this.archive = archive
      this.progress.zipStatus = 'ready'
      this.progress.phase = this.progress.items.some(item => item.status === 'failed') ? 'partial' : 'complete'
    } catch (error) {
      if (error instanceof ContextInvalidatedError || error instanceof ProgressListenerError) throw error
      this.archive = undefined
      this.progress.zipStatus = 'failed'
      this.progress.zipError = 'Das ZIP-Archiv konnte nicht erstellt werden.'
      this.progress.phase = this.progress.items.some(item => item.status === 'failed') ? 'partial-zip-failed' : 'zip-failed'
    }
    this.emit(onProgress)
    return this.getProgress()
  }

  private isCurrent(): boolean {
    return !this.invalidated && (!this.snapshot || !this.contextIsCurrent || this.contextIsCurrent())
  }

  private assertContext(): void {
    if (!this.isCurrent()) {
      this.invalidate()
      throw new ContextInvalidatedError()
    }
  }

  private invalidate(): StudentPdfProgress {
    this.generated.clear()
    this.archive = undefined
    this.individual = undefined
    this.snapshot = undefined
    this.contextIsCurrent = undefined
    this.invalidated = true
    this.progress = { phase: 'invalidated', items: [], zipStatus: 'idle' }
    return structuredClone(this.progress)
  }

  private acquire(): void {
    if (activeController) throw new Error('Ein anderer PDF-Export oder Wiederholungsversuch läuft bereits.')
    activeController = this
    this.active = true
  }

  private release(): void {
    this.active = false
    if (activeController === this) activeController = undefined
  }

  private emit(listener?: StudentPdfProgressListener): void {
    if (!listener) return
    try { listener(this.getProgress()) }
    catch { throw new ProgressListenerError() }
  }
}
