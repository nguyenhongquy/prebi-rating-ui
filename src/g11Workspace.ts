import { listSessions, readSession, replaceSessions, writeSession, writeSessionsAtomically } from './localSessions'
import { canonicalJson } from './ratingValidation'

export const G11_PREFIX = 'g1.1::'
const METADATA_KEY = `${G11_PREFIX}workspace`
const LOCK_NAME = 'prebi:g1.1:workspace'
const SESSION_PREFIX = `${G11_PREFIX}session::`

export type ReflectionBundle = {
  bundle_id: string
  reflection_id: string
  reflection: unknown
  [key: string]: unknown
}

export type RequestAttempt = {
  attempt_id: string
  status: 'pending' | 'interrupted' | 'succeeded' | 'failed'
  error: string | null
}

export type ResearchSession = {
  kind: 'prebi_g1.1_research_session'
  schema_version: '1.0.0'
  session_id: string
  lecturer_id: string
  reflection_id: string
  bundle_id: string
  revision: number
  stage: 'prepared' | 'review' | 'confirmed' | 'approved' | 'rejected'
  prepared_bundle: ReflectionBundle
  contribution: { reflection_text: string; comment: string; feedback_draft: string }
  requests: { analytics: RequestAttempt[]; feedback: RequestAttempt[] }
  artifacts: unknown[]
}

export type WorkspaceMetadata = {
  lecturer_id: string
  selected_session_id: string | null
  last_exported_at: string | null
  last_exported_revisions: Record<string, number>
}

export type WorkspaceExport = {
  kind: 'prebi_g1.1_workspace'
  schema_version: '1.0.0'
  lecturer_id: string
  sessions: ResearchSession[]
}

export type PersistenceState = 'unsaved' | 'saving' | 'saved' | 'failed'

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function identifier(value: unknown, message: string): asserts value is string {
  requireThat(typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value), message)
}

export function parseReflectionBundle(value: unknown): ReflectionBundle {
  requireThat(isRecord(value), 'Ungültiges Reflexionspaket.')
  identifier(value.bundle_id, 'Die Paketkennung fehlt oder ist ungültig.')
  identifier(value.reflection_id, 'Die Reflexionskennung fehlt oder ist ungültig.')
  requireThat(Object.hasOwn(value, 'reflection') && value.reflection !== null, 'Das Reflexionspaket enthält keine Reflexion.')
  return structuredClone(value) as ReflectionBundle
}

export function parseResearchSession(value: unknown): ResearchSession {
  requireThat(isRecord(value) && value.kind === 'prebi_g1.1_research_session' && value.schema_version === '1.0.0', 'Ungültige oder nicht unterstützte G1.1-Sitzung.')
  identifier(value.session_id, 'Ungültige Sitzungskennung.')
  identifier(value.lecturer_id, 'Ungültiger Dozierendencode.')
  identifier(value.reflection_id, 'Ungültige Reflexionskennung.')
  identifier(value.bundle_id, 'Ungültige Paketkennung.')
  requireThat(Number.isSafeInteger(value.revision) && (value.revision as number) >= 0, 'Ungültige Sitzungsrevision.')
  requireThat(['prepared', 'review', 'confirmed', 'approved', 'rejected'].includes(String(value.stage)), 'Ungültiger Arbeitsstand.')
  const bundle = parseReflectionBundle(value.prepared_bundle)
  requireThat(bundle.bundle_id === value.bundle_id && bundle.reflection_id === value.reflection_id, 'Paket- und Reflexionskennung stimmen nicht überein.')
  const contribution = value.contribution
  const requests = value.requests
  requireThat(isRecord(contribution)
    && ['reflection_text', 'comment', 'feedback_draft'].every(key => typeof contribution[key] === 'string'), 'Ungültiger Dozierendenbeitrag.')
  requireThat(isRecord(requests) && ['analytics', 'feedback'].every(key => Array.isArray(requests[key])), 'Ungültiger Anfrageverlauf.')
  for (const attempts of [requests.analytics, requests.feedback] as unknown[][]) {
    for (const attempt of attempts) {
      requireThat(isRecord(attempt), 'Ungültiger Anfrageversuch.')
      identifier(attempt.attempt_id, 'Ungültige Versuchskennung.')
      requireThat(['pending', 'interrupted', 'succeeded', 'failed'].includes(String(attempt.status)), 'Ungültiger Anfragestatus.')
      requireThat(attempt.error === null || typeof attempt.error === 'string', 'Ungültiger Anfragefehler.')
    }
  }
  requireThat(Array.isArray(value.artifacts), 'Ungültige Forschungsartefakte.')
  return structuredClone(value) as unknown as ResearchSession
}

function parseMetadata(value: unknown): WorkspaceMetadata {
  requireThat(isRecord(value), 'Ungültige Arbeitsbereichsmetadaten.')
  identifier(value.lecturer_id, 'Ungültiger Dozierendencode.')
  requireThat(value.selected_session_id === null || typeof value.selected_session_id === 'string', 'Ungültige Sitzungsauswahl.')
  requireThat(value.last_exported_at === null || typeof value.last_exported_at === 'string', 'Ungültiger Exportzeitpunkt.')
  requireThat(isRecord(value.last_exported_revisions)
    && Object.values(value.last_exported_revisions).every(revision => Number.isSafeInteger(revision) && (revision as number) >= 0), 'Ungültige Exportrevisionen.')
  return structuredClone(value) as WorkspaceMetadata
}

function createSession(bundle: ReflectionBundle, lecturerId: string, sessionId: string): ResearchSession {
  const prepared = structuredClone(bundle)
  const reflection = typeof prepared.reflection === 'string' ? prepared.reflection : ''
  return {
    kind: 'prebi_g1.1_research_session',
    schema_version: '1.0.0',
    session_id: sessionId,
    lecturer_id: lecturerId,
    reflection_id: bundle.reflection_id,
    bundle_id: bundle.bundle_id,
    revision: 0,
    stage: 'prepared',
    prepared_bundle: prepared,
    contribution: { reflection_text: reflection, comment: '', feedback_draft: '' },
    requests: { analytics: [], feedback: [] },
    artifacts: [],
  }
}

export class G11Workspace {
  private writable = false
  private releaseLock: (() => void) | undefined
  private lockPromise: Promise<void> | undefined
  private queue: Promise<void> = Promise.resolve()
  private readonly pending = new Map<string, ResearchSession>()

  constructor(
    private readonly storage: Pick<typeof import('./localSessions'), 'readSession' | 'writeSession' | 'listSessions' | 'replaceSessions' | 'writeSessionsAtomically'> = { readSession, writeSession, listSessions, replaceSessions, writeSessionsAtomically },
    private readonly changed: (sessionId: string, state: PersistenceState, error?: unknown) => void = () => {},
  ) {}

  get canEdit() { return this.writable }

  markUnsaved(sessionId: string) {
    this.changed(sessionId, 'unsaved')
  }

  async acquireEditing(): Promise<boolean> {
    if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Bearbeitung. Der Arbeitsbereich bleibt schreibgeschützt.')
    if (this.lockPromise) return false
    let acquired!: (value: boolean) => void
    const ready = new Promise<boolean>(resolve => { acquired = resolve })
    this.lockPromise = navigator.locks.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, async lock => {
      if (!lock) { acquired(false); return }
      this.writable = true
      acquired(true)
      await new Promise<void>(resolve => { this.releaseLock = resolve })
      this.writable = false
    }).then(() => {}, error => {
      this.writable = false
      acquired(false)
      throw error
    })
    const acquiredValue = await ready
    if (!acquiredValue) {
      await this.lockPromise
      this.lockPromise = undefined
    }
    return acquiredValue
  }

  async releaseEditing(): Promise<void> {
    this.releaseLock?.()
    this.releaseLock = undefined
    await this.lockPromise
    this.lockPromise = undefined
  }

  async initialize(lecturerId: string): Promise<WorkspaceMetadata> {
    identifier(lecturerId, 'Der Dozierendencode ist ungültig.')
    const saved = await this.storage.readSession<unknown>(METADATA_KEY)
    if (saved !== undefined) return parseMetadata(saved)
    const metadata: WorkspaceMetadata = { lecturer_id: lecturerId, selected_session_id: null, last_exported_at: null, last_exported_revisions: {} }
    if (this.writable) await this.storage.writeSession(METADATA_KEY, metadata)
    return metadata
  }

  async metadata(): Promise<WorkspaceMetadata | undefined> {
    const value = await this.storage.readSession<unknown>(METADATA_KEY)
    return value === undefined ? undefined : parseMetadata(value)
  }

  async select(sessionId: string | null): Promise<void> {
    this.assertWritable()
    const metadata = await this.metadata()
    requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    if (sessionId !== null) requireThat((await this.load(sessionId)) !== undefined, 'Die ausgewählte Sitzung ist nicht vorhanden.')
    await this.storage.writeSession(METADATA_KEY, { ...metadata, selected_session_id: sessionId })
  }

  async list(): Promise<ResearchSession[]> {
    const entries = await this.storage.listSessions<unknown>(SESSION_PREFIX)
    return entries.map(entry => parseResearchSession(entry.value)).sort((a, b) => a.session_id.localeCompare(b.session_id))
  }

  async load(sessionId: string): Promise<ResearchSession | undefined> {
    const value = await this.storage.readSession<unknown>(this.sessionKey(sessionId))
    return value === undefined ? undefined : parseResearchSession(value)
  }

  async importBundle(value: unknown, sessionId: string): Promise<{ session: ResearchSession; created: boolean }> {
    this.assertWritable()
    const bundle = parseReflectionBundle(value)
    const metadata = await this.metadata()
    requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    const existing = (await this.list()).find(session => session.lecturer_id === metadata.lecturer_id && session.reflection_id === bundle.reflection_id)
    if (existing) {
      if (metadata.selected_session_id !== existing.session_id) {
        await this.storage.writeSession(METADATA_KEY, { ...metadata, selected_session_id: existing.session_id })
      }
      return { session: existing, created: false }
    }
    requireThat(!(await this.load(sessionId)), 'Die Sitzungskennung ist bereits vergeben.')
    const session = createSession(bundle, metadata.lecturer_id, sessionId)
    const nextMetadata = { ...metadata, selected_session_id: session.session_id }
    await this.storage.writeSessionsAtomically([
      { key: this.sessionKey(session.session_id), value: session },
      { key: METADATA_KEY, value: nextMetadata },
    ])
    return { session, created: true }
  }

  save(sessionValue: ResearchSession): Promise<void> {
    this.assertWritable()
    const session = parseResearchSession(sessionValue)
    this.pending.set(session.session_id, session)
    this.changed(session.session_id, 'saving')
    const operation = this.queue.then(async () => {
      const current = await this.storage.readSession<unknown>(this.sessionKey(session.session_id))
      const previous = current === undefined ? undefined : parseResearchSession(current)
      if (previous && session.revision < previous.revision) {
        if (this.pending.get(session.session_id) === session) this.pending.delete(session.session_id)
        throw new Error('Ein älterer Arbeitsstand kann den neueren Stand nicht überschreiben.')
      }
      if (previous && session.revision === previous.revision && canonicalJson(session) !== canonicalJson(previous)) throw new Error('Versionskonflikt: Der Arbeitsstand wurde in einem anderen Fenster geändert.')
      if (previous && ['approved', 'rejected'].includes(previous.stage) && canonicalJson(session) !== canonicalJson(previous)) throw new Error('Abgeschlossene Sitzungen sind schreibgeschützt.')
      if (!previous || session.revision > previous.revision) await this.storage.writeSession(this.sessionKey(session.session_id), session)
      if (this.pending.get(session.session_id) === session) this.pending.delete(session.session_id)
    })
    this.queue = operation.catch(() => {})
    return operation.then(() => this.changed(session.session_id, 'saved'), error => {
      this.changed(session.session_id, 'failed', error)
      throw error
    })
  }

  retry(sessionId: string): Promise<void> {
    const session = this.pending.get(sessionId)
    if (!session) return Promise.resolve()
    return this.save(session)
  }

  async persistenceBarrier(session: ResearchSession): Promise<void> {
    await this.save(session)
  }

  async flush(): Promise<void> {
    await this.queue
    for (const session of [...this.pending.values()]) await this.save(session)
    await this.queue
  }

  async recover(): Promise<string[]> {
    this.assertWritable()
    const recovered: string[] = []
    for (const session of await this.list()) {
      const next = structuredClone(session)
      let changed = false
      for (const requests of [next.requests.analytics, next.requests.feedback]) {
        for (const attempt of requests) {
          if (attempt.status === 'pending') {
            attempt.status = 'interrupted'
            attempt.error = 'Ausführung unterbrochen; Ergebnis unbekannt. Nur ausdrücklich erneut versuchen.'
            recovered.push(attempt.attempt_id)
            changed = true
          }
        }
      }
      if (changed) {
        next.revision++
        await this.save(next)
      }
    }
    await this.flush()
    return recovered
  }

  async exportWorkspace(unsaved: ResearchSession[] = [], emergency = false): Promise<WorkspaceExport> {
    try { await this.flush() }
    catch (error) { if (!emergency) throw error }
    const stored = await this.list()
    const byId = new Map(stored.map(session => [session.session_id, session]))
    const inMemory = emergency ? [...this.pending.values(), ...unsaved] : unsaved
    for (const session of inMemory) {
      const parsed = parseResearchSession(session)
      const storedSession = byId.get(parsed.session_id)
      if (!storedSession || parsed.revision >= storedSession.revision) byId.set(parsed.session_id, parsed)
    }
    const metadata = await this.metadata()
    requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    return { kind: 'prebi_g1.1_workspace', schema_version: '1.0.0', lecturer_id: metadata.lecturer_id, sessions: [...byId.values()] }
  }

  async recordExport(workspace: WorkspaceExport, at = new Date().toISOString()): Promise<void> {
    this.assertWritable()
    const metadata = await this.metadata()
    requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    await this.storage.writeSession(METADATA_KEY, {
      ...metadata,
      last_exported_at: at,
      last_exported_revisions: Object.fromEntries(workspace.sessions.map(session => [session.session_id, session.revision])),
    })
  }

  async restore(value: unknown, confirmReplacement: boolean): Promise<'restored' | 'identical'> {
    this.assertWritable()
    await this.flush()
    const workspace = parseWorkspaceExport(value)
    const existing = await this.list()
    const sortSessions = (sessions: ResearchSession[]) => [...sessions].sort((a, b) => a.session_id.localeCompare(b.session_id))
    if (existing.length && canonicalJson(sortSessions(existing)) === canonicalJson(sortSessions(workspace.sessions))) return 'identical'
    requireThat(!existing.length || confirmReplacement, 'Der bestehende Arbeitsbereich muss ausdrücklich zum Ersetzen bestätigt werden.')
    const metadata: WorkspaceMetadata = {
      lecturer_id: workspace.lecturer_id,
      selected_session_id: workspace.sessions[0]?.session_id ?? null,
      last_exported_at: null,
      last_exported_revisions: {},
    }
    await this.storage.replaceSessions(G11_PREFIX, [
      { key: METADATA_KEY, value: metadata },
      ...workspace.sessions.map(session => ({ key: this.sessionKey(session.session_id), value: session })),
    ])
    return 'restored'
  }

  private assertWritable() {
    if (!this.writable) throw new Error('Der Arbeitsbereich ist schreibgeschützt. Aktivieren Sie zuerst die Bearbeitung.')
  }

  private sessionKey(sessionId: string) {
    identifier(sessionId, 'Ungültige Sitzungskennung.')
    return `${SESSION_PREFIX}${sessionId}`
  }
}

export function parseWorkspaceExport(value: unknown): WorkspaceExport {
  requireThat(isRecord(value) && value.kind === 'prebi_g1.1_workspace' && value.schema_version === '1.0.0', 'Ungültiger oder nicht unterstützter Arbeitsbereichsexport.')
  identifier(value.lecturer_id, 'Ungültiger Dozierendencode im Export.')
  requireThat(Array.isArray(value.sessions), 'Der Export enthält keine Sitzungsliste.')
  const sessions = value.sessions.map(parseResearchSession)
  requireThat(sessions.every(session => session.lecturer_id === value.lecturer_id), 'Der Export enthält Sitzungen verschiedener Dozierendencodes.')
  requireThat(new Set(sessions.map(session => session.session_id)).size === sessions.length, 'Der Export enthält doppelte Sitzungskennungen.')
  requireThat(new Set(sessions.map(session => `${session.lecturer_id}:${session.reflection_id}`)).size === sessions.length, 'Der Export enthält doppelte Reflexionssitzungen.')
  return { kind: 'prebi_g1.1_workspace', schema_version: '1.0.0', lecturer_id: value.lecturer_id, sessions }
}

export function createAutosaver(workspace: G11Workspace, delay = 500) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const scheduled = new Map<string, ResearchSession>()
  return {
    schedule(session: ResearchSession) {
      workspace.markUnsaved(session.session_id)
      scheduled.set(session.session_id, session)
      const previous = timers.get(session.session_id)
      if (previous) clearTimeout(previous)
      timers.set(session.session_id, setTimeout(() => {
        timers.delete(session.session_id)
        void workspace.save(session).then(() => {
          if (scheduled.get(session.session_id) === session) scheduled.delete(session.session_id)
        }).catch(() => {})
      }, delay))
    },
    async flush() {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      for (const session of [...scheduled.values()]) {
        await workspace.save(session)
        if (scheduled.get(session.session_id) === session) scheduled.delete(session.session_id)
      }
      await workspace.flush()
    },
    async retry(sessionId: string) {
      const timer = timers.get(sessionId)
      if (timer) { clearTimeout(timer); timers.delete(sessionId) }
      const session = scheduled.get(sessionId)
      if (session) {
        await workspace.save(session)
        if (scheduled.get(sessionId) === session) scheduled.delete(sessionId)
      } else await workspace.retry(sessionId)
    },
  }
}
