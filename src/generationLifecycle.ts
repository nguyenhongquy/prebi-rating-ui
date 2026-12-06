import { canonicalJson } from './ratingValidation'
import type { G11Workspace, GenerationLease } from './g11Workspace'
import type { ResearchSession } from './researchContracts'

export type PendingSnapshotCheck =
  | 'current'
  | 'missing'
  | 'stale_context'
  | 'stale_snapshot'
  | 'unsaved'
  | 'consent_withdrawn'

export async function checkPendingGenerationSnapshot(options: {
  workspace: G11Workspace
  sessionId: string
  attemptId: string
  expected: ResearchSession
  isContextCurrent: () => boolean
  pendingAttempt: (session: ResearchSession) => string | null | undefined
  hasConsent: () => boolean
}): Promise<PendingSnapshotCheck> {
  if (!options.isContextCurrent()) return 'stale_context'
  const latest = await options.workspace.load(options.sessionId)
  if (!latest) return 'missing'
  if (options.pendingAttempt(latest) !== options.attemptId
    || options.pendingAttempt(options.expected) !== options.attemptId
    || canonicalJson(latest) !== canonicalJson(options.expected)) return 'stale_snapshot'
  const sessions = await options.workspace.listApplied()
  const persistence = options.workspace.workspacePersistenceState(sessions.map(session => session.session_id))
  if (persistence !== 'saved') return 'unsaved'
  if (!options.hasConsent()) return 'consent_withdrawn'
  if (!options.isContextCurrent()) return 'stale_context'
  return 'current'
}

export async function persistGenerationSnapshot(workspace: G11Workspace, snapshot: ResearchSession): Promise<void> {
  await workspace.persistenceBarrier(snapshot)
}

export type GenerationQueueDecision =
  | { action: 'process' }
  | { action: 'skip'; reason: string }
  | { action: 'pause'; reason: string }
  | { action: 'stale'; reason: string }

export type GenerationQueueResult = 'completed' | 'completed_paused' | 'pause' | 'stale'

export interface SharedGenerationQueueHooks<TTask> {
  hasConsent: () => boolean
  isRunning: () => boolean
  isPaused: () => boolean
  hasPendingAttempt: () => boolean
  setRunning: (running: boolean) => void
  setPaused: (message: string) => void
  onSkip: (task: TTask, reason: string) => void
  checkTask: (task: TTask, lease: GenerationLease) => Promise<GenerationQueueDecision>
  processTask: (task: TTask, lease: GenerationLease) => Promise<GenerationQueueResult>
  resumeAttempt: (lease: GenerationLease) => Promise<GenerationQueueResult>
  validateResume: (lease: GenerationLease) => Promise<void>
  onComplete: () => void
  onError: (error: unknown, lease: GenerationLease) => void
}

export class SharedGenerationQueueCoordinator<TTask> {
  private lease: GenerationLease | undefined
  private tasks: TTask[] = []
  private nextIndex = 0
  private starting = false
  private resuming = false
  private pauseRequested = false

  constructor(
    private readonly workspace: G11Workspace,
    private readonly hooks: SharedGenerationQueueHooks<TTask>,
  ) {}

  get hasRemainingTasks(): boolean {
    return this.nextIndex < this.tasks.length
  }

  get hasLiveQueue(): boolean {
    return Boolean(this.lease && this.workspace.isGenerationLeaseCurrent(this.lease))
  }

  get remainingTasks(): readonly TTask[] {
    return this.hasLiveQueue ? this.tasks.slice(this.nextIndex) : []
  }

  pause(): void {
    if (!this.lease) return
    this.pauseRequested = true
    if (!this.hooks.isRunning()) {
      this.hooks.setPaused('Die Warteschlange ist angehalten. Die aktive Anfrage wird zuerst abgeschlossen.')
    }
  }

  async startQueue(prepare: (lease: GenerationLease) => Promise<TTask[]>): Promise<void> {
    if (this.starting || this.lease || this.hooks.isRunning()) throw new Error('Eine Generierungswarteschlange läuft bereits.')
    this.starting = true
    let lease: GenerationLease | undefined
    let enteredRunQueue = false
    try {
      if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
      lease = this.workspace.beginGenerationLease()
      this.lease = lease
      await this.assertWorkspaceSaved()
      this.tasks = await prepare(lease)
      this.nextIndex = 0
      if (!this.tasks.length) {
        this.workspace.finishGenerationLease(lease)
        this.clearQueue()
        return
      }
      await this.assertWorkspaceSaved()
      this.pauseRequested = false
      enteredRunQueue = true
      await this.runQueue()
    } catch (error) {
      if (lease && this.lease === lease && !enteredRunQueue) this.finishQueue(lease)
      throw error
    } finally {
      this.starting = false
    }
  }

  async resume(): Promise<void> {
    if (this.resuming) throw new Error('Die Generierungswarteschlange wird bereits fortgesetzt.')
    const lease = this.lease
    if (!lease || !this.workspace.isGenerationLeaseCurrent(lease)) {
      throw new Error('Die unterbrochene Warteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
    }
    if (this.hooks.isRunning()) return
    this.resuming = true
    try {
      if (!this.workspace.canEdit) throw new Error('Der Arbeitsbereich ist schreibgeschützt.')
      await this.assertWorkspaceSaved()
      await this.hooks.validateResume(lease)
      if (!this.workspace.isGenerationLeaseCurrent(lease)) {
        throw new Error('Die unterbrochene Warteschlange gehört nicht mehr zum aktuellen Arbeitsbereich.')
      }
      this.pauseRequested = false
      await this.runQueue()
    } finally {
      this.resuming = false
    }
  }

  private async assertWorkspaceSaved(): Promise<void> {
    if (!await this.isWorkspaceSaved()) {
      throw new Error('Speichern Sie zuerst alle nicht gespeicherten Arbeitsstände im Arbeitsbereich.')
    }
  }

  private async isWorkspaceSaved(): Promise<boolean> {
    const sessions = await this.workspace.listApplied()
    return this.workspace.workspacePersistenceState(sessions.map(session => session.session_id)) === 'saved'
  }

  private async runQueue(): Promise<void> {
    if (!this.lease || this.hooks.isRunning()) return
    const lease = this.lease
    try {
      this.hooks.setRunning(true)
      if (this.hooks.hasPendingAttempt()) {
        const result = await this.hooks.resumeAttempt(lease)
        if (result === 'completed' || result === 'completed_paused') this.nextIndex++
        if (result === 'stale') {
          this.finishQueue(lease)
          return
        }
        if (result === 'pause' || result === 'completed_paused') return
      }
      while (this.nextIndex < this.tasks.length) {
        if (this.pauseRequested) {
          this.hooks.setPaused('Die Warteschlange wurde angehalten. Zum Fortsetzen ist eine ausdrückliche Aktion erforderlich.')
          return
        }
        if (!this.workspace.isGenerationLeaseCurrent(lease)) {
          this.hooks.setPaused('Die Arbeitsbereichsberechtigung wurde geändert. Die wartenden Aufgaben wurden nicht übersprungen.')
          this.finishQueue(lease)
          return
        }
        if (!this.hooks.hasConsent()) {
          this.hooks.setPaused('Die Zustimmung wurde widerrufen. Vor weiteren Anfragen ist eine ausdrückliche Fortsetzung erforderlich.')
          return
        }
        if (!await this.isWorkspaceSaved()) {
          this.hooks.setPaused('Der Arbeitsbereich enthält nicht gespeicherte Änderungen. Speichern Sie diese, bevor die Warteschlange fortgesetzt wird.')
          return
        }
        const task = this.tasks[this.nextIndex]
        const decision = await this.hooks.checkTask(task, lease)
        if (decision.action === 'skip') {
          this.hooks.onSkip(task, decision.reason)
          this.nextIndex++
          continue
        }
        if (decision.action === 'pause' || decision.action === 'stale') {
          this.hooks.setPaused(decision.reason)
          if (decision.action === 'stale') this.finishQueue(lease)
          return
        }
        const result = await this.hooks.processTask(task, lease)
        if (result === 'stale') {
          this.finishQueue(lease)
          return
        }
        if (result === 'pause') return
        this.nextIndex++
        if (result === 'completed_paused' || this.pauseRequested) {
          if (!this.hooks.isPaused()) {
            this.hooks.setPaused('Die Warteschlange wurde angehalten. Zum Fortsetzen ist eine ausdrückliche Aktion erforderlich.')
          }
          return
        }
      }
      this.finishQueue(lease)
      this.hooks.onComplete()
    } catch (error) {
      try {
        this.hooks.onError(error, lease)
      } finally {
        if (!this.hooks.hasPendingAttempt()) this.finishQueue(lease)
      }
      throw error
    } finally {
      this.hooks.setRunning(false)
    }
  }

  private finishQueue(lease: GenerationLease): void {
    this.workspace.finishGenerationLease(lease)
    this.clearQueue()
  }

  private clearQueue(): void {
    this.lease = undefined
    this.tasks = []
    this.nextIndex = 0
    this.pauseRequested = false
  }
}
