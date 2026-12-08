import type { M5Identity } from './batchFilenames.js'
import type { ExportSnapshot, SnapshotItem } from './batchSnapshot'
import { buildPdfArchive, type PdfArchiveEntry } from './zipExport.js'

export type BatchItemStatus = 'pending' | 'processing' | 'succeeded' | 'failed'
export type BatchPhase = 'idle' | 'running' | 'complete' | 'partial' | 'failed' | 'zip-failed' | 'partial-zip-failed'

export type BatchProgressItem = {
  identity: M5Identity
  filename: string
  status: BatchItemStatus
  error?: string
}

export type BatchProgress = {
  mode?: ExportSnapshot['mode']
  phase: BatchPhase
  items: BatchProgressItem[]
  zipStatus: 'idle' | 'assembling' | 'ready' | 'failed'
  zipError?: string
}

export type GeneratedPdf = {
  filename: string
  blob: Blob
}

export type PdfGenerator = (item: SnapshotItem) => Promise<Blob>
export type ZipBuilder = (entries: PdfArchiveEntry[]) => Promise<Blob>
export type ProgressListener = (progress: BatchProgress) => void

export class BatchExportController {
  private active = false
  private snapshot: ExportSnapshot | undefined
  private readonly generated = new Map<string, Blob>()
  private archive: Blob | undefined
  private progress: BatchProgress = { phase: 'idle', items: [], zipStatus: 'idle' }

  constructor(private readonly zipBuilder: ZipBuilder = buildPdfArchive) {}

  get isBusy(): boolean {
    return this.active
  }

  getProgress(): BatchProgress {
    return structuredClone(this.progress)
  }

  getArchive(): Blob | undefined {
    return this.archive
  }

  clear(): void {
    if (this.active) throw new Error('Cannot clear an export operation while it is in progress.')
    this.snapshot = undefined
    this.generated.clear()
    this.archive = undefined
    this.progress = { phase: 'idle', items: [], zipStatus: 'idle' }
  }

  async runExclusive<T>(operation: () => Promise<T>): Promise<T> {
    this.acquire()
    try {
      return await operation()
    } finally {
      this.release()
    }
  }

  async exportIndividual(item: SnapshotItem, generatePdf: PdfGenerator): Promise<GeneratedPdf> {
    this.acquire()
    try {
      return { filename: item.filename, blob: await generatePdf(item) }
    } finally {
      this.release()
    }
  }

  async run(snapshot: ExportSnapshot, generatePdf: PdfGenerator, onProgress?: ProgressListener): Promise<BatchProgress> {
    this.acquire()
    this.snapshot = snapshot
    this.generated.clear()
    this.archive = undefined
    this.progress = {
      mode: snapshot.mode,
      phase: 'running',
      items: snapshot.items.map(item => ({ identity: { ...item.identity }, filename: item.filename, status: 'pending' })),
      zipStatus: 'idle',
    }
    this.emit(onProgress)
    try {
      await this.processItems(snapshot.items, generatePdf, onProgress)
      return await this.assemble(onProgress)
    } finally {
      this.release()
    }
  }

  async retryFailed(generatePdf: PdfGenerator, onProgress?: ProgressListener): Promise<BatchProgress> {
    this.acquire()
    try {
      if (!this.snapshot) throw new Error('No export batch is available to retry.')
      const failedItems = this.progress.items.filter(item => item.status === 'failed')
      if (failedItems.length > 0) {
        this.progress.phase = 'running'
        this.progress.items.forEach(item => {
          if (item.status === 'failed') {
            item.status = 'pending'
            delete item.error
          }
        })
        this.progress.zipError = undefined
        this.emit(onProgress)
        const failedIds = new Set(failedItems.map(item => item.identity.reflection_id))
        await this.processItems(
          this.snapshot.items.filter(item => failedIds.has(item.identity.reflection_id)),
          generatePdf,
          onProgress,
        )
      } else if (this.progress.zipStatus !== 'failed') {
        throw new Error('There are no failed PDF items or ZIP assembly to retry.')
      }
      return await this.assemble(onProgress)
    } finally {
      this.release()
    }
  }

  private async processItems(items: SnapshotItem[], generatePdf: PdfGenerator, onProgress?: ProgressListener): Promise<void> {
    for (const item of items) {
      const state = this.progress.items.find(candidate => candidate.identity.reflection_id === item.identity.reflection_id)
      if (!state) throw new Error('Export item is missing from the frozen batch snapshot.')
      state.status = 'processing'
      delete state.error
      this.emit(onProgress)
      try {
        const blob = await generatePdf(item)
        if (!(blob instanceof Blob) || blob.size < 5) throw new TypeError('PDF generator returned an invalid binary.')
        const header = new Uint8Array(await blob.slice(0, 5).arrayBuffer())
        if (String.fromCharCode(...header) !== '%PDF-') throw new TypeError('PDF generator returned non-PDF bytes.')
        this.generated.set(item.identity.reflection_id, blob)
        state.status = 'succeeded'
      } catch (error) {
        state.status = 'failed'
        state.error = error instanceof Error ? error.message : String(error)
      }
      this.emit(onProgress)
    }
  }

  private async assemble(onProgress?: ProgressListener): Promise<BatchProgress> {
    const snapshot = this.snapshot
    if (!snapshot) throw new Error('No frozen export batch is available.')
    const entries = snapshot.items.flatMap(item => {
      const blob = this.generated.get(item.identity.reflection_id)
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
      if (!(archive instanceof Blob) || archive.size === 0) throw new TypeError('ZIP builder returned an invalid archive.')
      this.archive = archive
      this.progress.zipStatus = 'ready'
      this.progress.phase = this.progress.items.some(item => item.status === 'failed') ? 'partial' : 'complete'
    } catch (error) {
      this.progress.zipStatus = 'failed'
      this.progress.zipError = error instanceof Error ? error.message : String(error)
      this.progress.phase = this.progress.items.some(item => item.status === 'failed') ? 'partial-zip-failed' : 'zip-failed'
    }
    this.emit(onProgress)
    return this.getProgress()
  }

  private acquire(): void {
    if (this.active) throw new Error('An export operation is already in progress.')
    this.active = true
  }

  private release(): void {
    this.active = false
  }

  private emit(listener?: ProgressListener): void {
    listener?.(this.getProgress())
  }
}
