import { useEffect, useState } from 'react'
import { feedbackFixtures, type FixtureName } from './fixtures'
import { generateFeedbackPdf } from './generateFeedbackPdf'

type PerformanceWithMemory = Performance & { memory?: { usedJSHeapSize: number } }
type GeneratedPdf = { url: string; filename: string }

function isFixtureName(value: string): value is FixtureName {
  return Object.hasOwn(feedbackFixtures, value)
}

export function FeedbackHarness() {
  const [fixture, setFixture] = useState<FixtureName>('short')
  const [isGenerating, setIsGenerating] = useState(false)
  const [result, setResult] = useState('Noch kein PDF generiert.')
  const [error, setError] = useState('')
  const [generatedPdf, setGeneratedPdf] = useState<GeneratedPdf | null>(null)

  useEffect(() => () => {
    if (generatedPdf) URL.revokeObjectURL(generatedPdf.url)
  }, [generatedPdf])

  async function generatePdf() {
    setIsGenerating(true)
    setError('')
    const memoryBefore = (performance as PerformanceWithMemory).memory?.usedJSHeapSize
    const startedAt = performance.now()
    try {
      const blob = await generateFeedbackPdf(feedbackFixtures[fixture])
      const duration = performance.now() - startedAt
      const memoryAfter = (performance as PerformanceWithMemory).memory?.usedJSHeapSize
      const objectUrl = URL.createObjectURL(blob)
      const filename = `m9-wp1-${fixture}.pdf`
      setGeneratedPdf({ url: objectUrl, filename })
      const memoryDelta = memoryBefore !== undefined && memoryAfter !== undefined
        ? `; Heap delta ${((memoryAfter - memoryBefore) / 1024 / 1024).toFixed(1)} MiB`
        : '; Heap metrics unavailable'
      setResult(`${fixture}: ${(duration / 1000).toFixed(2)} s; ${(blob.size / 1024).toFixed(1)} KiB${memoryDelta}`)
    } catch (generationError) {
      const message = generationError instanceof Error ? generationError.message : String(generationError)
      setError(`PDF generation failed: ${message}`)
      setResult('PDF was not generated.')
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <main className="m9-harness">
      <p className="eyebrow">M9-WP1 · Technical feasibility</p>
      <h1>Browser-side feedback PDF</h1>
      <p className="description">
        Development-only harness. The selected fixtures are synthetic and rendered locally in this browser.
        No research data, backend service, or external PDF service is used.
      </p>
      <label htmlFor="fixture">Synthetic fixture</label>
      <select
        id="fixture"
        value={fixture}
        onChange={event => {
          if (isFixtureName(event.target.value)) setFixture(event.target.value)
        }}
      >
        <option value="short">Short letter</option>
        <option value="long">Long multi-page letter</option>
        <option value="edge">German and Unicode edge cases</option>
        <option value="annotated">Annotated reflection and internal references</option>
      </select>
      <button type="button" disabled={isGenerating} onClick={generatePdf}>
        {isGenerating ? 'Generating PDF…' : 'Generate PDF'}
      </button>
      <p role="status">{result}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {generatedPdf && (
        <a className="download-link" href={generatedPdf.url} download={generatedPdf.filename}>
          Download generated PDF
        </a>
      )}
      <p className="note">
        Preview assets: locally served PReBi and PH Ludwigsburg logos, AP4 onion, and Figtree fonts.
        This is a feasibility prototype, not approved institutional branding.
      </p>
    </main>
  )
}
