import { readSession, writeSession, writeSessionPair } from './localSessions'
import { canonicalEvaluationJson } from './pairwiseEvaluationValidation'

const orphanedDraftError = 'Ein lokaler Entwurf ohne zugehörigen Sitzungsstand wurde gefunden und nicht verändert.'

export class AdjudicationPersistence {
  private expected: string | undefined
  private expectedDraft: string | undefined
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly key: string) {
    if (!key.startsWith('adjudication::')) throw new Error('Der Adjudikationsspeicher benötigt einen eigenen Namensraum.')
  }

  async load(): Promise<unknown | undefined> {
    const read = async () => {
      const stored = await readSession<unknown>(this.key)
      const draft = await readSession<unknown>(`adjudication-draft::${this.key}`)
      if (stored === undefined && draft !== undefined) throw new Error(orphanedDraftError)
      this.expected = stored === undefined ? undefined : canonicalEvaluationJson(stored)
      this.expectedDraft = draft === undefined ? undefined : canonicalEvaluationJson(draft)
      return stored
    }
    return navigator.locks ? navigator.locks.request(`prebi:${this.key}`, read) : read()
  }

  resume<T>(validate: (value: unknown) => Promise<T>): Promise<{ session: T; draft: unknown | undefined }> {
    const operation = this.queue.catch(() => undefined).then(async () => {
      if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Speicherung. Exportieren Sie eine Sitzungssicherung.')
      return navigator.locks.request(`prebi:${this.key}`, async () => {
        const stored = await readSession<unknown>(this.key)
        const draft = await readSession<unknown>(`adjudication-draft::${this.key}`)
        if (stored === undefined && draft !== undefined) throw new Error(orphanedDraftError)
        if (stored === undefined) throw new Error('Die gespeicherte Sitzung wurde nicht gefunden.')
        const session = await validate(stored)
        this.expected = canonicalEvaluationJson(stored)
        this.expectedDraft = draft === undefined ? undefined : canonicalEvaluationJson(draft)
        return { session, draft }
      })
    })
    this.queue = operation.then(() => undefined, () => undefined)
    return operation
  }

  restoreBackup<T>(
    backup: T,
    validate: (value: unknown) => Promise<T>,
  ): Promise<{ session: T; shouldPersist: boolean; draft: unknown | undefined }> {
    const operation = this.queue.catch(() => undefined).then(async () => {
      if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Speicherung. Exportieren Sie eine Sitzungssicherung.')
      return navigator.locks.request(`prebi:${this.key}`, async () => {
        const stored = await readSession<unknown>(this.key)
        const draft = await readSession<unknown>(`adjudication-draft::${this.key}`)
        if (stored === undefined) {
          if (draft !== undefined) throw new Error(orphanedDraftError)
          this.expected = undefined
          this.expectedDraft = undefined
          return { session: backup, shouldPersist: true, draft: undefined }
        }

        const existing = await validate(stored)
        const storedFingerprint = canonicalEvaluationJson(stored)
        if (canonicalEvaluationJson(existing) !== canonicalEvaluationJson(backup)) {
          throw new Error('Die Sitzungssicherung unterscheidet sich vom vorhandenen lokalen Adjudikationsstand. Der lokale Stand bleibt unverändert.')
        }
        this.expected = storedFingerprint
        this.expectedDraft = draft === undefined ? undefined : canonicalEvaluationJson(draft)
        return { session: existing, shouldPersist: false, draft }
      })
    })
    this.queue = operation.then(() => undefined, () => undefined)
    return operation
  }

  saveWithDraft(value: unknown, draft: unknown | undefined): Promise<void> {
    const snapshot = structuredClone(value)
    const draftSnapshot = draft === undefined ? undefined : structuredClone(draft)
    const draftKey = `adjudication-draft::${this.key}`
    const operation = this.queue.catch(() => undefined).then(async () => {
      if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Speicherung. Exportieren Sie eine Sitzungssicherung.')
      await navigator.locks.request(`prebi:${this.key}`, async () => {
        const previous = await readSession<unknown>(this.key)
        const previousDraft = await readSession<unknown>(draftKey)
        if (previous === undefined && previousDraft !== undefined) throw new Error(orphanedDraftError)
        const fingerprint = previous === undefined ? undefined : canonicalEvaluationJson(previous)
        const draftFingerprint = previousDraft === undefined ? undefined : canonicalEvaluationJson(previousDraft)
        if (fingerprint !== this.expected || draftFingerprint !== this.expectedDraft) {
          throw new Error('Ein anderes Fenster hat diesen Adjudikationsstand oder Entwurf geändert. Laden Sie die Seite neu; es wird nichts überschrieben.')
        }
        const nextFingerprint = canonicalEvaluationJson(snapshot)
        await writeSessionPair(this.key, snapshot, draftKey, draftSnapshot, fingerprint !== nextFingerprint)
        this.expected = nextFingerprint
        this.expectedDraft = draftSnapshot === undefined ? undefined : canonicalEvaluationJson(draftSnapshot)
      })
    })
    this.queue = operation.catch(() => undefined)
    return operation
  }

  save(value: unknown): Promise<void> {
    const snapshot = structuredClone(value)
    const operation = this.queue.catch(() => undefined).then(async () => {
      if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Speicherung. Exportieren Sie eine Sitzungssicherung.')
      await navigator.locks.request(`prebi:${this.key}`, async () => {
        const previous = await readSession<unknown>(this.key)
        if (previous === undefined && await readSession<unknown>(`adjudication-draft::${this.key}`) !== undefined) {
          throw new Error(orphanedDraftError)
        }
        const fingerprint = previous === undefined ? undefined : canonicalEvaluationJson(previous)
        if (fingerprint !== this.expected) {
          throw new Error('Ein anderes Fenster hat diesen Adjudikationsstand geändert. Exportieren Sie Ihre Änderungen und laden Sie die Seite neu; es wird nichts überschrieben.')
        }
        await writeSession(this.key, snapshot)
        this.expected = canonicalEvaluationJson(snapshot)
      })
    })
    this.queue = operation.catch(() => undefined)
    return operation
  }
}
