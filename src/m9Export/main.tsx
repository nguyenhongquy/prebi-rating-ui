import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BatchHarness } from './BatchHarness'
import { FeedbackHarness } from './FeedbackHarness'
import './harness.css'

if (!import.meta.env.DEV) {
  throw new Error('The M9-WP1 PDF feasibility harness is available only in development.')
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Missing PDF feasibility harness root element.')

function M9HarnessApp() {
  const [activeView, setActiveView] = useState<'wp1' | 'wp2'>('wp1')
  return (
    <>
      <nav className="m9-tabs" aria-label="M9 feasibility work packages">
        <button type="button" aria-pressed={activeView === 'wp1'} onClick={() => setActiveView('wp1')}>WP1 PDF</button>
        <button type="button" aria-pressed={activeView === 'wp2'} onClick={() => setActiveView('wp2')}>WP2 batch ZIP</button>
      </nav>
      {activeView === 'wp1' ? <FeedbackHarness /> : <BatchHarness />}
    </>
  )
}

createRoot(rootElement).render(<M9HarnessApp />)
