import { readSession, writeSession } from './localSessions'
import { canonicalEvaluationJson } from './pairwiseEvaluationValidation'

export class AdjudicationPersistence {
  private expected: string | undefined
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly key: string) {
    if (!key.startsWith('adjudication::')) throw new Error('Der Adjudikationsspeicher benötigt einen eigenen Namensraum.')
  }

  async load(): Promise<unknown | undefined> {
    const stored = await readSession<unknown>(this.key)
    this.expected = stored === undefined ? undefined : canonicalEvaluationJson(stored)
    return stored
  }

  restoreBackup<T>(
    backup: T,
    validate: (value: unknown) => Promise<T>,
  ): Promise<{ session: T; shouldPersist: boolean }> {
    const operation = this.queue.catch(() => undefined).then(async () => {
      if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Speicherung. Exportieren Sie eine Sitzungssicherung.')
      return navigator.locks.request(`prebi:${this.key}`, async () => {
        const stored = await readSession<unknown>(this.key)
        if (stored === undefined) {
          this.expected = undefined
          return { session: backup, shouldPersist: true }
        }

        const existing = await validate(stored)
        const storedFingerprint = canonicalEvaluationJson(stored)
        if (canonicalEvaluationJson(existing) !== canonicalEvaluationJson(backup)) {
          throw new Error('Die Sitzungssicherung unterscheidet sich vom vorhandenen lokalen Adjudikationsstand. Der lokale Stand bleibt unverändert.')
        }
        this.expected = storedFingerprint
        return { session: existing, shouldPersist: false }
      })
    })
    this.queue = operation.then(() => undefined, () => undefined)
    return operation
  }

  save(value: unknown): Promise<void> {
    const snapshot = structuredClone(value)
    const operation = this.queue.catch(() => undefined).then(async () => {
      if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Speicherung. Exportieren Sie eine Sitzungssicherung.')
      await navigator.locks.request(`prebi:${this.key}`, async () => {
        const previous = await readSession<unknown>(this.key)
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
