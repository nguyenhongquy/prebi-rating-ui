import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import FeedbackReviewWorkbench from '../../src/FeedbackReviewWorkbench'
import { createFeedbackReviewWorkflow } from '../../src/feedbackReviewWorkflow'
import { G11Workspace } from '../../src/g11Workspace'
import type { ResearchSession } from '../../src/researchContracts'

declare global {
  interface Window {
    wp6Seed: ResearchSession
    wp6Harness: {
      arm(mode: 'delay' | 'fail' | 'delay-fail'): void
      release(): void
      reached: boolean
      failedCandidate: unknown
      exported: unknown
      destinationReached: boolean
      releaseDestination(): void
      durable(): Promise<ResearchSession | undefined>
    }
  }
}

const values = new Map<string, unknown>()
let mode: 'delay' | 'fail' | 'delay-fail' | null = null
let releaseWrite: (() => void) | undefined
let releaseDestination: (() => void) | undefined

const controls: Window['wp6Harness'] = window.wp6Harness = {
  arm(next) {
    if (mode || releaseWrite) throw new Error('A persistence fault is already armed.')
    controls.reached = false
    controls.failedCandidate = undefined
    mode = next
  },
  release() {
    if (!releaseWrite) throw new Error('No delayed persistence write is waiting.')
    const release = releaseWrite
    releaseWrite = undefined
    release()
  },
  reached: false,
  failedCandidate: undefined,
  exported: undefined,
  destinationReached: false,
  releaseDestination() {
    if (!releaseDestination) throw new Error('No destination is waiting.')
    const release = releaseDestination
    releaseDestination = undefined
    release()
  },
  durable: () => workspace.readDurableSession(window.wp6Seed.session_id),
}

const storage = {
  async readSession<T>(key: string): Promise<T | undefined> {
    return structuredClone(values.get(key)) as T | undefined
  },
  async writeSession<T>(key: string, value: T): Promise<void> {
    if (key.startsWith('g1.1::session::') && mode) {
      const current = mode
      mode = null
      controls.reached = true
      controls.failedCandidate = structuredClone(value)
      if (current !== 'fail') await new Promise<void>(resolve => { releaseWrite = resolve })
      if (current !== 'delay') throw new Error('Synthetic persistence failure')
    }
    values.set(key, structuredClone(value))
  },
  async listSessions<T>(prefix: string): Promise<Array<{ key: string; value: T }>> {
    return [...values].filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => ({ key, value: structuredClone(value) as T }))
  },
  async replaceSessions<T>(prefix: string, entries: Array<{ key: string; value: T }>): Promise<void> {
    for (const key of values.keys()) if (key.startsWith(prefix)) values.delete(key)
    for (const entry of entries) values.set(entry.key, structuredClone(entry.value))
  },
  async writeSessionsAtomically<T>(entries: Array<{ key: string; value: T }>): Promise<void> {
    for (const entry of entries) values.set(entry.key, structuredClone(entry.value))
  },
}

const workspace = new G11Workspace(storage)
const seed = window.wp6Seed
if (!(await workspace.acquireEditing())) throw new Error('Could not acquire synthetic workspace lock.')
await workspace.initialize(seed.lecturer_id)
await workspace.save(seed)
await workspace.select(seed.session_id)
const workflow = createFeedbackReviewWorkflow(workspace, {
  currentSessionId: () => seed.session_id,
  currentLecturerId: () => seed.lecturer_id,
  hasResearchConsent: () => true,
  flushPendingAutosave: async () => {},
})

let flush = async (action: () => Promise<void>) => action()
const registerFlush = (callback: (action: () => Promise<void>) => Promise<void>) => { flush = callback }
function Harness() {
  const [notice, setNotice] = useState('')
  return <>
    <button type="button" onClick={() => {
      void flush(async () => {
        controls.destinationReached = true
        await new Promise<void>(resolve => { releaseDestination = resolve })
        setNotice('Destination completed')
      }).catch(error => setNotice(error instanceof Error ? error.message : String(error)))
    }}>Synthetic navigation</button>
    <p role="status">{notice}</p>
    <FeedbackReviewWorkbench session={seed} workflow={workflow} writable consent
      onClose={() => setNotice('Review closed')}
      onEmergencyExport={() => {
        void workspace.exportWorkspace([], true).then(value => {
          controls.exported = value
          setNotice('Emergency export complete')
        }).catch(error => setNotice(error instanceof Error ? error.message : String(error)))
      }}
      onRegisterFlush={registerFlush} />
  </>
}

createRoot(document.getElementById('root')!).render(<Harness />)
