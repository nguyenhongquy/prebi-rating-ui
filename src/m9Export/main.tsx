import { createRoot } from 'react-dom/client'
import { FeedbackHarness } from './FeedbackHarness'
import './harness.css'

if (!import.meta.env.DEV) {
  throw new Error('The M9-WP1 PDF feasibility harness is available only in development.')
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Missing PDF feasibility harness root element.')

createRoot(rootElement).render(<FeedbackHarness />)
