import { useEffect, useMemo, useRef, useState } from 'react'
import { BatchExportController, type BatchProgress } from './batchExport'
import { createSyntheticBatchWorkspace } from './batchFixtures'
import { deriveBatchFilenames, type M5Identity } from './batchFilenames.js'
import { createExportSnapshot, type ExportMode, type SnapshotItem } from './batchSnapshot'
import { feedbackFixtures } from './fixtures'
import { generateFeedbackPdf } from './generateFeedbackPdf'
import { buildPdfArchive } from './zipExport'

type PerformanceWithMemory = Performance & { memory?: { usedJSHeapSize: number } }
type BenchmarkResult = { count: number; durationMs: number; bytes: number; heapDeltaMiB?: number }
type BatchMetrics = { pdfMs: number; zipMs: number; totalMs: number; archiveBytes: number; heapDeltaMiB?: number }

function downloadBlob(blob: Blob, filename: string, urls: Set<string>) {
  const url = URL.createObjectURL(blob)
  urls.add(url)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => {
    URL.revokeObjectURL(url)
    urls.delete(url)
  }, 1000)
}

function statusLabel(status: BatchProgress['items'][number]['status']): string {
  return {
    pending: 'Pending',
    processing: 'Processing',
    succeeded: 'Succeeded',
    failed: 'Failed',
  }[status]
}

export function BatchHarness() {
  const [workspaceSize, setWorkspaceSize] = useState(10)
  const workspace = useMemo(() => createSyntheticBatchWorkspace(workspaceSize), [workspaceSize])
  const workspaceFilenames = useMemo(
    () => deriveBatchFilenames(workspace.candidates.map(item => item.identity)),
    [workspace],
  )
  const [selectedIds, setSelectedIds] = useState<string[]>(() => workspace.candidates.slice(0, 2).map(item => item.identity.reflection_id))
  const [mode, setMode] = useState<ExportMode>('selected-approved')
  const [failureId, setFailureId] = useState('')
  const [failNextZip, setFailNextZip] = useState(false)
  const [progress, setProgress] = useState<BatchProgress>({ phase: 'idle', items: [], zipStatus: 'idle' })
  const [isBusy, setIsBusy] = useState(false)
  const [individualId, setIndividualId] = useState(workspace.candidates[0].identity.reflection_id)
  const [error, setError] = useState('')
  const [measurement, setMeasurement] = useState('')
  const [batchMetrics, setBatchMetrics] = useState<BatchMetrics | null>(null)
  const [benchmarks, setBenchmarks] = useState<BenchmarkResult[]>([])
  const [archiveUrl, setArchiveUrl] = useState('')
  const failZipRef = useRef(false)
  const zipTimeRef = useRef(0)
  const controller = useRef<BatchExportController | null>(null)
  const objectUrls = useRef(new Set<string>())
  if (!controller.current) {
    controller.current = new BatchExportController(async entries => {
      const startedAt = performance.now()
      try {
        if (failZipRef.current) {
          failZipRef.current = false
          setFailNextZip(false)
          throw new Error('Synthetic ZIP assembly failure.')
        }
        return await buildPdfArchive(entries)
      } finally {
        zipTimeRef.current += performance.now() - startedAt
      }
    })
  }

  useEffect(() => () => {
    objectUrls.current.forEach(url => URL.revokeObjectURL(url))
    objectUrls.current.clear()
  }, [])

  useEffect(() => {
    if (!workspace.candidates.some(item => item.identity.reflection_id === individualId)) {
      setIndividualId(workspace.candidates[0].identity.reflection_id)
    }
    setSelectedIds(current => current.filter(id => workspace.candidates.some(item => item.identity.reflection_id === id)))
  }, [workspace, individualId])

  function rememberProgress(next: BatchProgress) {
    setProgress(next)
  }

  function createSnapshot() {
    return createExportSnapshot(workspace.candidates, mode, mode === 'all-approved' ? [] : selectedIds)
  }

  function createGenerator(injectedFailureId: string) {
    return async (item: SnapshotItem) => {
      if (injectedFailureId === item.identity.reflection_id) throw new Error('Synthetic PDF failure.')
      return generateFeedbackPdf(item.letter)
    }
  }

  async function generateMeasured(item: SnapshotItem, injectedFailureId: string, pdfTime: { current: number }) {
    if (injectedFailureId === item.identity.reflection_id) throw new Error('Synthetic PDF failure.')
    const startedAt = performance.now()
    try {
      return await generateFeedbackPdf(item.letter)
    } finally {
      pdfTime.current += performance.now() - startedAt
    }
  }

  async function runBatch() {
    setError('')
    setMeasurement('')
    setBatchMetrics(null)
    setIsBusy(true)
    failZipRef.current = failNextZip
    const startedAt = performance.now()
    const memoryBefore = (performance as PerformanceWithMemory).memory?.usedJSHeapSize
    const pdfTime = { current: 0 }
    zipTimeRef.current = 0
    try {
      controller.current!.clear()
      setProgress(controller.current!.getProgress())
      const snapshot = createSnapshot()
      const generator = (item: SnapshotItem) => generateMeasured(item, failureId, pdfTime)
      const runner = controller.current!
      const result = await runner.run(snapshot, generator, rememberProgress)
      setProgress(result)
      const memoryAfter = (performance as PerformanceWithMemory).memory?.usedJSHeapSize
      setBatchMetrics({
        pdfMs: pdfTime.current,
        zipMs: zipTimeRef.current,
        totalMs: performance.now() - startedAt,
        archiveBytes: runner.getArchive()?.size ?? 0,
        heapDeltaMiB: memoryBefore !== undefined && memoryAfter !== undefined
          ? (memoryAfter - memoryBefore) / 1024 / 1024
          : undefined,
      })
    } catch (batchError) {
      setError(batchError instanceof Error ? batchError.message : String(batchError))
    } finally {
      setIsBusy(controller.current?.isBusy ?? false)
    }
  }

  async function retry() {
    setError('')
    setIsBusy(true)
    failZipRef.current = failNextZip
    const startedAt = performance.now()
    const pdfTime = { current: 0 }
    const zipBefore = zipTimeRef.current
    try {
      const result = await controller.current!.retryFailed(
        item => generateMeasured(item, failureId, pdfTime),
        rememberProgress,
      )
      setProgress(result)
      const archive = controller.current!.getArchive()
      setBatchMetrics(current => current ? {
        ...current,
        pdfMs: current.pdfMs + pdfTime.current,
        zipMs: current.zipMs + zipTimeRef.current - zipBefore,
        totalMs: current.totalMs + performance.now() - startedAt,
        archiveBytes: archive?.size ?? 0,
      } : {
        pdfMs: pdfTime.current,
        zipMs: zipTimeRef.current - zipBefore,
        totalMs: performance.now() - startedAt,
        archiveBytes: archive?.size ?? 0,
      })
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : String(retryError))
    } finally {
      setIsBusy(controller.current?.isBusy ?? false)
    }
  }

  async function exportOne() {
    setError('')
    setIsBusy(true)
    try {
      controller.current!.clear()
      setProgress(controller.current!.getProgress())
      const snapshot = createExportSnapshot(workspace.candidates, 'individual', [individualId])
      const item = snapshot.items[0]
      const output = await controller.current!.exportIndividual(item, createGenerator(failureId))
      downloadBlob(output.blob, output.filename, objectUrls.current)
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : String(exportError))
    } finally {
      setIsBusy(controller.current?.isBusy ?? false)
    }
  }

  async function benchmarkBinaries() {
    setError('')
    setBenchmarks([])
    setIsBusy(true)
    try {
      await controller.current!.runExclusive(async () => {
        const baseline = await generateFeedbackPdf(feedbackFixtures.short)
        const identities: M5Identity[] = createSyntheticBatchWorkspace(100).candidates.map(item => item.identity)
        const filenames = deriveBatchFilenames(identities)
        const results: BenchmarkResult[] = []
        for (const count of [1, 10, 30, 100]) {
          const memoryBefore = (performance as PerformanceWithMemory).memory?.usedJSHeapSize
          const startedAt = performance.now()
          const entries = identities.slice(0, count).map(identity => ({
            filename: filenames.get(identity.reflection_id)!,
            blob: baseline,
          }))
          const archive = await buildPdfArchive(entries)
          const memoryAfter = (performance as PerformanceWithMemory).memory?.usedJSHeapSize
          results.push({
            count,
            durationMs: performance.now() - startedAt,
            bytes: archive.size,
            heapDeltaMiB: memoryBefore !== undefined && memoryAfter !== undefined
              ? (memoryAfter - memoryBefore) / 1024 / 1024
              : undefined,
          })
          setBenchmarks([...results])
        }
        setMeasurement('Pre-generated-binary ZIP assembly only. One locally generated short WP1 PDF was reused; no batch PDF render occurred.')
      })
    } catch (benchmarkError) {
      setError(benchmarkError instanceof Error ? benchmarkError.message : String(benchmarkError))
    } finally {
      setIsBusy(controller.current?.isBusy ?? false)
    }
  }

  const archive = controller.current!.getArchive()
  useEffect(() => {
    if (!archive) {
      setArchiveUrl('')
      return
    }
    const url = URL.createObjectURL(archive)
    setArchiveUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [archive])

  return (
    <main className="m9-harness m9-batch">
      <p className="eyebrow">M9-WP2 · Technical feasibility</p>
      <h1>Browser-side batch PDF export</h1>
      <p className="description">
        Development-only synthetic workspace. PDF rendering and STORE ZIP assembly stay in this browser.
        No backend, confidential mapping, research metadata or external service is used.
      </p>

      <section className="batch-controls" aria-labelledby="selection-heading">
        <h2 id="selection-heading">Synthetic workspace and eligibility</h2>
        <label htmlFor="workspace-size">Workspace size</label>
        <select id="workspace-size" value={workspaceSize} onChange={event => {
          const nextSize = Number(event.target.value)
          setWorkspaceSize(nextSize)
          setSelectedIds([])
        }}>
          {[1, 10, 30, 100].map(size => <option key={size} value={size}>{size} reflections</option>)}
        </select>
        <label htmlFor="export-mode">Export mode</label>
        <select id="export-mode" value={mode} onChange={event => setMode(event.target.value as ExportMode)}>
          <option value="individual">Individual PDF</option>
          <option value="selected-approved">Selected approved ZIP</option>
          <option value="all-approved">All approved ZIP</option>
        </select>
        <label htmlFor="individual-item">Individual item</label>
        <select id="individual-item" value={individualId} onChange={event => setIndividualId(event.target.value)}>
          {workspace.candidates.filter(item => item.approved).map(item => (
            <option key={item.identity.reflection_id} value={item.identity.reflection_id}>
              {workspaceFilenames.get(item.identity.reflection_id)}
            </option>
          ))}
        </select>
        <fieldset className="batch-selection">
          <legend>Selected approved items</legend>
          {workspace.candidates.map(item => (
            <label key={item.identity.reflection_id} className="batch-choice">
              <input
                type="checkbox"
                checked={selectedIds.includes(item.identity.reflection_id)}
                disabled={!item.approved}
                onChange={event => setSelectedIds(current => event.target.checked
                  ? [...current, item.identity.reflection_id]
                  : current.filter(id => id !== item.identity.reflection_id))}
              />
              {workspaceFilenames.get(item.identity.reflection_id)}
              {!item.approved && ' (not approved)'}
            </label>
          ))}
        </fieldset>
        <button type="button" disabled={isBusy} onClick={mode === 'individual' ? exportOne : runBatch}>
          {isBusy ? 'Processing…' : mode === 'individual' ? 'Generate individual PDF' : 'Start ZIP export'}
        </button>
      </section>

      <section className="batch-controls" aria-labelledby="failure-heading">
        <h2 id="failure-heading">Failure injection and recovery</h2>
        <label htmlFor="failure-item">Fail this item's PDF generation</label>
        <select id="failure-item" value={failureId} onChange={event => setFailureId(event.target.value)}>
          <option value="">No injected PDF failure</option>
          {workspace.candidates.map(item => (
            <option key={item.identity.reflection_id} value={item.identity.reflection_id}>
              {workspaceFilenames.get(item.identity.reflection_id)}
            </option>
          ))}
        </select>
        <label className="batch-choice">
          <input type="checkbox" checked={failNextZip} onChange={event => setFailNextZip(event.target.checked)} />
          Fail next ZIP assembly (one-shot)
        </label>
        <button type="button" disabled={isBusy || !progress.items.some(item => item.status === 'failed') && progress.zipStatus !== 'failed'} onClick={retry}>
          Retry failed items / ZIP assembly
        </button>
      </section>

      <section className="batch-controls" aria-labelledby="benchmark-heading">
        <h2 id="benchmark-heading">Pre-generated PDF binary benchmark</h2>
        <p>Assemble ZIPs with 1, 10, 30 and 100 entries from a single locally generated WP1 PDF Blob.</p>
        <button type="button" disabled={isBusy} onClick={benchmarkBinaries}>Measure binary ZIP batches</button>
        {measurement && <p>{measurement}</p>}
        {benchmarks.length > 0 && (
          <ul>
            {benchmarks.map(result => (
              <li key={result.count}>
                {result.count}: {result.durationMs.toFixed(1)} ms, {result.bytes.toLocaleString()} bytes
                {result.heapDeltaMiB === undefined ? '; heap metrics unavailable' : `; heap delta ${result.heapDeltaMiB.toFixed(1)} MiB`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="progress-heading">
        <h2 id="progress-heading">Batch progress</h2>
        <p role="status" aria-live="polite">
          {progress.phase === 'idle' ? 'No batch started.' : `${progress.phase}: ${progress.items.filter(item => item.status === 'succeeded').length} succeeded, ${progress.items.filter(item => item.status === 'failed').length} failed, ${progress.items.filter(item => item.status === 'pending').length} pending.`}
        </p>
        {progress.zipError && <p className="error" role="alert">ZIP assembly failed; generated PDFs are retained for retry. {progress.zipError}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <ul className="batch-progress-list">
          {progress.items.map(item => (
            <li key={item.identity.reflection_id}>
              {item.identity.reflection_label} · {item.filename}: {statusLabel(item.status)}
              {item.error && <span className="error"> — {item.error}</span>}
            </li>
          ))}
        </ul>
        {archive && archiveUrl && !isBusy && (progress.phase === 'partial' || progress.phase === 'complete') && (
          <a className="download-link" href={archiveUrl} download={`m9-wp2-${progress.mode}-${progress.phase}.zip`}>
            Download {progress.phase === 'partial' ? 'partial' : 'complete'} ZIP
          </a>
        )}
        {batchMetrics && (
          <p>
            Sequential PDF generation {batchMetrics.pdfMs.toFixed(1)} ms; ZIP assembly {batchMetrics.zipMs.toFixed(1)} ms;
            total {batchMetrics.totalMs.toFixed(1)} ms; archive {batchMetrics.archiveBytes.toLocaleString()} bytes
            {batchMetrics.heapDeltaMiB === undefined ? '; heap metrics unavailable' : `; heap delta ${batchMetrics.heapDeltaMiB.toFixed(1)} MiB`}
          </p>
        )}
      </section>

      <p className="note">
        Filename matching uses only synthetic reflection labels and UUIDs. The synthetic M5 mapping rows are not imported.
        This feasibility harness does not create persistent export state.
      </p>
    </main>
  )
}
