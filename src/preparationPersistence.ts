import { deleteSession, readSession, writeSession } from './localSessions'
import { isDemoBuild } from './demoMode'
import { createPreparationDraft, parsePreparationDraft, type PreparationDraft } from './preparationDraft'

export const PREPARATION_PREFIX = 'g1.1-preparation::'
const DRAFT_KEY = `${PREPARATION_PREFIX}draft`
const LOCK_NAME = isDemoBuild ? 'prebi:demo-v0.1:g1.1:preparation' : 'prebi:g1.1:preparation'

export type PreparationPersistenceState = 'saved' | 'saving' | 'failed'
type Storage = Pick<typeof import('./localSessions'), 'readSession' | 'writeSession' | 'deleteSession'>

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export class PreparationStore {
  private writable = false
  private closing = false
  private releaseLock: (() => void) | undefined
  private lockPromise: Promise<void> | undefined
  private pending: PreparationDraft | undefined
  private queue: Promise<void> = Promise.resolve()

  constructor(
    private readonly storage: Storage = { readSession, writeSession, deleteSession },
    private readonly changed: (state: PreparationPersistenceState, error?: unknown) => void = () => {},
  ) {}

  get canEdit(): boolean {
    return this.writable && !this.closing
  }

  async load(): Promise<PreparationDraft | undefined> {
    const saved = await this.storage.readSession<unknown>(DRAFT_KEY)
    return saved === undefined ? undefined : parsePreparationDraft(saved)
  }

  async acquireEditing(): Promise<boolean> {
    if (!globalThis.navigator?.locks) {
      throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Bearbeitung. Der Vorbereitungstand bleibt schreibgeschützt.')
    }
    if (this.lockPromise) return false
    let acquired!: (value: boolean) => void
    const ready = new Promise<boolean>(resolve => { acquired = resolve })
    const lockPromise = navigator.locks.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, async lock => {
      if (!lock) {
        acquired(false)
        return
      }
      this.closing = false
      this.writable = true
      acquired(true)
      await new Promise<void>(resolve => { this.releaseLock = resolve })
      this.writable = false
    }).then(() => {}, error => {
      this.writable = false
      acquired(false)
      throw error
    })
    this.lockPromise = lockPromise
    const acquiredValue = await ready
    if (!acquiredValue) {
      try { await lockPromise }
      finally {
        if (this.lockPromise === lockPromise) this.lockPromise = undefined
      }
    }
    return acquiredValue
  }

  async initialize(): Promise<PreparationDraft> {
    this.assertWritable()
    const existing = await this.load()
    if (existing) return existing
    const draft = createPreparationDraft()
    await this.save(draft)
    return draft
  }

  save(value: PreparationDraft): Promise<void> {
    this.assertWritable()
    return this.enqueueSave(parsePreparationDraft(value))
  }

  async flush(): Promise<void> {
    await this.queue
    if (this.pending) {
      this.assertWritable(true)
      await this.enqueueSave(this.pending)
    }
    await this.queue
  }

  async retry(): Promise<void> {
    if (!this.pending) return
    await this.save(this.pending)
  }

  async deleteDraft(): Promise<void> {
    this.assertWritable()
    await this.flush()
    await this.storage.deleteSession(DRAFT_KEY)
  }

  async releaseEditing(): Promise<void> {
    if (!this.writable) return
    this.closing = true
    let failure: unknown
    try { await this.flush() }
    catch (error) { failure = error }
    finally {
      this.writable = false
      this.releaseLock?.()
      this.releaseLock = undefined
      const lockPromise = this.lockPromise
      if (lockPromise) await lockPromise
      if (this.lockPromise === lockPromise) this.lockPromise = undefined
      this.closing = false
    }
    if (failure) throw failure
  }

  private enqueueSave(draft: PreparationDraft): Promise<void> {
    if (this.pending && draft.revision < this.pending.revision) {
      throw new Error('Ein älterer Vorbereitungstand kann den neueren Stand nicht überschreiben.')
    }
    this.pending = draft
    this.changed('saving')
    const operation = this.queue.then(async () => {
      this.assertWritable(true)
      const current = this.pending
      if (!current) return
      await this.storage.writeSession(DRAFT_KEY, current)
      if (this.pending === current) this.pending = undefined
    })
    this.queue = operation.catch(() => {})
    return operation.then(() => {
      if (!this.pending) this.changed('saved')
    }, error => {
      this.changed('failed', error)
      throw error
    })
  }

  private assertWritable(allowClosing = false): void {
    requireThat(this.writable && (allowClosing || !this.closing), 'Der Vorbereitungstand ist schreibgeschützt. Aktivieren Sie zuerst die Bearbeitung.')
  }
}
