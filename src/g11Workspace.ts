import { listSessions, readSession, replaceSessions, writeSession, writeSessionsAtomically } from './localSessions'
import { isDemoBuild } from './demoMode'
import { canonicalJson } from './ratingValidation'
import { defaultFeedbackLetterConfiguration, parseFeedbackLetterConfiguration, type FeedbackLetterConfiguration } from './feedbackLetterConfiguration'
import { validateWorkspaceExportEligibility } from './workspaceExportEligibility'
import {
  brandId,
  brandUUID,
  createResearchSession,
  migrateResearchSession,
  migrateWorkspaceExport,
  orderResearchSessions,
  parseReflectionBundle as parseM3ReflectionBundle,
  parseResearchSession as parseM3ResearchSession,
  parseWorkspaceExport as parseM3WorkspaceExport,
  recoverInterruptedRequests,
  assertResearchSessionTransition,
  type ReflectionBundle,
  type ResearchSession,
  type WorkspaceExport,
} from './researchContracts'

export const G11_PREFIX = 'g1.1::'
export const MAX_WORKSPACE_EXPORT_BYTES = 50_000_000
const METADATA_KEY = `${G11_PREFIX}workspace`
const LOCK_NAME = isDemoBuild ? 'prebi:demo-v0.1:g1.1:workspace' : 'prebi:g1.1:workspace'
const SESSION_PREFIX = `${G11_PREFIX}session::`

export type { ReflectionBundle, ResearchSession, WorkspaceExport } from './researchContracts'

export type WorkspaceMetadata = {
  lecturer_id: string
  selected_session_id: string | null
  last_exported_at: string | null
  last_exported_revisions: Record<string, number>
  last_exported_schema_version: '1.0.0' | '1.1.0' | '1.2.0' | '1.3.0' | '1.4.0' | '1.5.0' | null
  letter_configuration: FeedbackLetterConfiguration
  last_exported_letter_configuration: FeedbackLetterConfiguration | null
}

export type PersistenceState = 'unsaved' | 'saving' | 'saved' | 'failed'
export class WorkspaceExportTooLargeError extends Error {
  constructor() {
    super('Der Arbeitsbereichsexport überschreitet die Wiederherstellungsgrenze von 50.000.000 Bytes.')
    this.name = 'WorkspaceExportTooLargeError'
  }
}
export type GenerationLease = {
  token: string
  generation: number
  ownership: number
}
export type WorkspaceExportContext = {
  ownership: number
  epoch: number
}
export type GenerationTaskKind = 'analytics' | 'feedback'
export type GenerationRequestContext = GenerationLease & {
  taskKind: GenerationTaskKind
  sessionId: string
  attemptId: string
  condition?: 'G1' | 'G1.1'
}
export type AnalyticsRequestContext = GenerationRequestContext & { taskKind: 'analytics'; condition?: never }
export type FeedbackRequestContext = GenerationRequestContext & { taskKind: 'feedback'; condition: 'G1' | 'G1.1' }

export function createLatestRequestGuard() {
  let generation = 0
  return {
    begin() {
      const current = ++generation
      return () => current === generation
    },
    invalidate() {
      generation++
    },
  }
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function identifier(value: unknown, message: string): asserts value is string {
  requireThat(typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value), message)
}

function validateForExport<T>(validate: () => T): T {
  try { return validate() }
  catch { throw new Error('Der Arbeitsstand entspricht nicht dem Forschungsdatenvertrag (WP4_CONTRACT).') }
}

export function parseReflectionBundle(value: unknown): ReflectionBundle {
  return parseM3ReflectionBundle(value)
}

export function parseResearchSession(value: unknown): ResearchSession {
  return parseM3ResearchSession(value)
}

function parseMetadata(value: unknown): WorkspaceMetadata {
  requireThat(isRecord(value), 'Ungültige Arbeitsbereichsmetadaten.')
  identifier(value.lecturer_id, 'Ungültiger Dozierendencode.')
  requireThat(value.selected_session_id === null || typeof value.selected_session_id === 'string', 'Ungültige Sitzungsauswahl.')
  requireThat(value.last_exported_at === null || typeof value.last_exported_at === 'string', 'Ungültiger Exportzeitpunkt.')
  requireThat(isRecord(value.last_exported_revisions)
    && Object.values(value.last_exported_revisions).every(revision => Number.isSafeInteger(revision) && (revision as number) >= 0), 'Ungültige Exportrevisionen.')
  requireThat(value.last_exported_schema_version === undefined || value.last_exported_schema_version === null
    || value.last_exported_schema_version === '1.0.0'
    || value.last_exported_schema_version === '1.1.0'
    || value.last_exported_schema_version === '1.2.0'
    || value.last_exported_schema_version === '1.3.0'
    || value.last_exported_schema_version === '1.4.0'
    || value.last_exported_schema_version === '1.5.0', 'Ungültige Exportversion.')
  return {
    ...structuredClone(value),
    lecturer_id: value.lecturer_id,
    selected_session_id: value.selected_session_id,
    last_exported_at: value.last_exported_at,
    last_exported_revisions: structuredClone(value.last_exported_revisions) as Record<string, number>,
    last_exported_schema_version: (value.last_exported_schema_version ?? null) as WorkspaceMetadata['last_exported_schema_version'],
    letter_configuration: Object.hasOwn(value, 'letter_configuration')
      ? parseFeedbackLetterConfiguration(value.letter_configuration) : defaultFeedbackLetterConfiguration(),
    last_exported_letter_configuration: !Object.hasOwn(value, 'last_exported_letter_configuration') || value.last_exported_letter_configuration === null
      ? null : parseFeedbackLetterConfiguration(value.last_exported_letter_configuration),
  }
}

export class G11Workspace {
  private writable = false
  private closing = false
  private ownership = 0
  private releaseLock: (() => void) | undefined
  private lockPromise: Promise<void> | undefined
  private queue: Promise<void> = Promise.resolve()
  private readonly pending = new Map<string, ResearchSession>()
  private readonly appliedSnapshots = new Map<string, ResearchSession>()
  private readonly persistence = new Map<string, PersistenceState>()
  private generation = 0
  private generationLease: GenerationLease | undefined
  private activeRequest: GenerationRequestContext | undefined
  private workspaceOperation: symbol | undefined
  private workspaceWrite: Promise<void> | undefined
  private workspaceEpoch = 0
  private readonly exportSnapshots = new WeakMap<WorkspaceExport, { ownership: number; epoch: number; content: string }>()

  constructor(
    private readonly storage: Pick<typeof import('./localSessions'), 'readSession' | 'writeSession' | 'listSessions' | 'replaceSessions' | 'writeSessionsAtomically'> = { readSession, writeSession, listSessions, replaceSessions, writeSessionsAtomically },
    private readonly changed: (sessionId: string, state: PersistenceState, error?: unknown) => void = () => {},
  ) {}

  get canEdit() { return this.writable }
  get generationActive() { return this.generationLease !== undefined }
  captureExportContext(): WorkspaceExportContext {
    this.assertWritable()
    return { ownership: this.ownership, epoch: this.workspaceEpoch }
  }
  isExportContextCurrent(context: WorkspaceExportContext): boolean {
    return this.writable && !this.closing
      && this.ownership === context.ownership
      && this.workspaceEpoch === context.epoch
  }

  persistenceState(sessionId: string): PersistenceState {
    return this.persistence.get(sessionId) ?? 'saved'
  }

  workspacePersistenceState(sessionIds: string[]): PersistenceState {
    const ids = new Set([...sessionIds, ...this.persistence.keys()])
    const states = [...ids].map(sessionId => this.persistenceState(sessionId))
    if (states.includes('failed')) return 'failed'
    if (states.includes('saving')) return 'saving'
    if (states.includes('unsaved')) return 'unsaved'
    return 'saved'
  }

  markUnsaved(sessionId: string, snapshot?: ResearchSession) {
    if (snapshot) {
      const parsed = parseResearchSession(snapshot)
      requireThat(parsed.session_id === sessionId, 'Der ungespeicherte Arbeitsstand gehört zu einer anderen Sitzung.')
      const previous = this.appliedSnapshots.get(sessionId)
      if (previous) assertResearchSessionTransition(previous, parsed)
      this.rememberAppliedSnapshot(parsed)
    }
    this.persistence.set(sessionId, 'unsaved')
    this.changed(sessionId, 'unsaved')
  }

  beginGenerationLease(): GenerationLease {
    this.assertWritable()
    requireThat(!this.workspaceOperation, 'Während eines Arbeitsbereichsvorgangs kann keine Analyse gestartet werden.')
    requireThat(!this.generationLease, 'Für diesen Arbeitsbereich läuft bereits eine Generierungswarteschlange.')
    const lease = { token: globalThis.crypto.randomUUID(), generation: ++this.generation, ownership: this.ownership }
    this.generationLease = lease
    return { ...lease }
  }

  beginCorrectionApplyOperation(): { isCurrent: () => boolean; release: () => void } {
    return this.claimWorkspaceOperation(true)
  }

  beginReviewCompletionOperation(): { isCurrent: () => boolean; release: () => void } {
    return this.claimWorkspaceOperation(true)
  }

  private claimWorkspaceOperation(allowGeneration = false): { isCurrent: () => boolean; release: () => void } {
    this.assertWritable()
    requireThat(allowGeneration || !this.generationLease, 'Während einer Analysewarteschlange kann der Arbeitsbereich nicht geändert werden.')
    requireThat(!this.workspaceOperation, 'Ein anderer Arbeitsbereichsvorgang läuft bereits.')
    const operation = Symbol('workspace-operation')
    const ownership = this.ownership
    this.workspaceOperation = operation
    return {
      isCurrent: () => this.writable && !this.closing
        && this.ownership === ownership
        && this.workspaceOperation === operation,
      release: () => {
        if (this.workspaceOperation === operation) {
          this.workspaceOperation = undefined
        }
      },
    }
  }

  private async commitWorkspaceWrite(isCurrent: () => boolean, write: () => Promise<void>): Promise<void> {
    requireThat(isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
    const pending = write()
    this.workspaceWrite = pending
    try { await pending }
    finally { if (this.workspaceWrite === pending) this.workspaceWrite = undefined }
  }

  private rememberAppliedSnapshot(session: ResearchSession): void {
    const current = this.appliedSnapshots.get(session.session_id)
    requireThat(!current || session.revision >= current.revision, 'Ein älterer Arbeitsstand kann den neuesten angewendeten Stand nicht ersetzen.')
    requireThat(!current || session.revision !== current.revision || canonicalJson(session) === canonicalJson(current),
      'Versionskonflikt: Gleich revisionierte Arbeitsstände enthalten unterschiedliche Daten.')
    if (!current || session.revision > current.revision) this.appliedSnapshots.set(session.session_id, session)
  }

  private retainAppliedSnapshot(session: ResearchSession): void {
    const current = this.appliedSnapshots.get(session.session_id)
    requireThat(!current || session.revision !== current.revision || canonicalJson(session) === canonicalJson(current),
      'Versionskonflikt: Gleich revisionierte Arbeitsstände enthalten unterschiedliche Daten.')
    if (!current || session.revision > current.revision) this.appliedSnapshots.set(session.session_id, session)
  }

  private rememberPendingSnapshot(session: ResearchSession): void {
    const current = this.pending.get(session.session_id)
    if (current && session.revision < current.revision) return
    requireThat(!current || session.revision !== current.revision || canonicalJson(session) === canonicalJson(current),
      'Versionskonflikt: Gleich revisionierte Speicheraufträge enthalten unterschiedliche Daten.')
    if (!current || session.revision >= current.revision) this.pending.set(session.session_id, session)
  }

  isGenerationLeaseCurrent(lease: GenerationLease): boolean {
    return this.writable && !this.closing
      && this.generationLease?.token === lease.token
      && this.generationLease.generation === lease.generation
      && this.ownership === lease.ownership
  }

  beginAnalyticsRequestContext(lease: GenerationLease, sessionId: string, attemptId: string): AnalyticsRequestContext {
    requireThat(this.isGenerationLeaseCurrent(lease), 'Der Generierungskontext ist nicht mehr aktuell.')
    requireThat(!this.activeRequest, 'Im Arbeitsbereich ist bereits eine Analyseanfrage aktiv.')
    const context: AnalyticsRequestContext = { ...lease, sessionId, attemptId, taskKind: 'analytics' }
    this.activeRequest = context
    return { ...context }
  }

  beginFeedbackRequestContext(
    lease: GenerationLease,
    sessionId: string,
    attemptId: string,
    condition: 'G1' | 'G1.1',
  ): FeedbackRequestContext {
    requireThat(this.isGenerationLeaseCurrent(lease), 'Der Generierungskontext ist nicht mehr aktuell.')
    requireThat(!this.activeRequest, 'Im Arbeitsbereich ist bereits eine Generierungsanfrage aktiv.')
    const context: FeedbackRequestContext = { ...lease, sessionId, attemptId, taskKind: 'feedback', condition }
    this.activeRequest = context
    return { ...context }
  }

  isAnalyticsRequestContextCurrent(context: AnalyticsRequestContext): boolean {
    return context.taskKind === 'analytics'
      && this.isGenerationLeaseCurrent(context)
      && this.activeRequest?.token === context.token
      && this.activeRequest.taskKind === context.taskKind
      && this.activeRequest.sessionId === context.sessionId
      && this.activeRequest.attemptId === context.attemptId
  }

  isFeedbackRequestContextCurrent(context: FeedbackRequestContext): boolean {
    return context.taskKind === 'feedback'
      && this.isGenerationLeaseCurrent(context)
      && this.activeRequest?.token === context.token
      && this.activeRequest.taskKind === context.taskKind
      && this.activeRequest.sessionId === context.sessionId
      && this.activeRequest.attemptId === context.attemptId
      && this.activeRequest.condition === context.condition
  }

  isAnalyticsRequestActive(sessionId: string): boolean {
    return this.activeRequest?.sessionId === sessionId
  }

  finishAnalyticsRequestContext(context: AnalyticsRequestContext): void {
    if (context.taskKind === 'analytics'
      && this.activeRequest?.token === context.token
      && this.activeRequest.taskKind === context.taskKind
      && this.activeRequest.sessionId === context.sessionId
      && this.activeRequest.attemptId === context.attemptId) this.activeRequest = undefined
  }

  finishFeedbackRequestContext(context: FeedbackRequestContext): void {
    if (context.taskKind === 'feedback'
      && this.activeRequest?.token === context.token
      && this.activeRequest.taskKind === context.taskKind
      && this.activeRequest.sessionId === context.sessionId
      && this.activeRequest.attemptId === context.attemptId
      && this.activeRequest.condition === context.condition) this.activeRequest = undefined
  }
  finishGenerationLease(lease: GenerationLease): void {
    if (this.generationLease?.token !== lease.token) return
    this.activeRequest = undefined
    this.generationLease = undefined
    this.generation++
  }

  async acquireEditing(): Promise<boolean> {
    if (!navigator.locks) throw new Error('Dieser Browser unterstützt keine sichere tabübergreifende Bearbeitung. Der Arbeitsbereich bleibt schreibgeschützt.')
    if (this.lockPromise) return false
    let acquired!: (value: boolean) => void
    const ready = new Promise<boolean>(resolve => { acquired = resolve })
    this.lockPromise = navigator.locks.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, async lock => {
      if (!lock) { acquired(false); return }
      this.closing = false
      this.ownership++
      this.generation++
      this.writable = true
      const released = new Promise<void>(resolve => { this.releaseLock = resolve })
      try {
        await this.migrateStoredWorkspace()
        if (this.closing) {
          acquired(false)
          return
        }
        acquired(true)
        await released
      } catch (error) {
        acquired(false)
        throw error
      } finally {
        this.writable = false
      }
    }).then(() => {}, error => {
      this.writable = false
      acquired(false)
      throw error
    })
    const acquiredValue = await ready
    if (!acquiredValue) {
      const lockPromise = this.lockPromise
      try { await lockPromise }
      finally {
        if (this.lockPromise === lockPromise) this.lockPromise = undefined
      }
    }
    return acquiredValue
  }

  async releaseEditing(): Promise<void> {
    if (!this.writable) return
    this.closing = true
    if (this.workspaceWrite) {
      try { await this.workspaceWrite } catch { /* The owning operation reports the write failure. */ }
    }
    try { await this.flush() } catch {}
    finally {
      this.writable = false
      this.generation++
      this.activeRequest = undefined
      this.generationLease = undefined
      this.workspaceOperation = undefined
      this.releaseLock?.()
      this.releaseLock = undefined
      await this.lockPromise
      this.lockPromise = undefined
    }
  }

  private async migrateStoredWorkspace(): Promise<void> {
    const operation = this.claimWorkspaceOperation(true)
    try { await this.migrateStoredWorkspaceWhileLocked(operation.isCurrent) }
    finally { operation.release() }
  }

  private async migrateStoredWorkspaceWhileLocked(isCurrent: () => boolean): Promise<void> {
    const rawMetadata = await this.storage.readSession<unknown>(METADATA_KEY)
    const entries = await this.storage.listSessions<unknown>(SESSION_PREFIX)
    if (rawMetadata === undefined) {
      requireThat(entries.length === 0, 'Sitzungen ohne Arbeitsbereichsmetadaten können nicht migriert werden.')
      return
    }
    const metadata = parseMetadata(rawMetadata)
    const sessions = entries.map(entry => {
      const session = migrateResearchSession(entry.value)
      requireThat(entry.key === this.sessionKey(session.session_id), 'Die gespeicherte Sitzungskennung stimmt nicht überein.')
      return session
    })
    parseM3WorkspaceExport({
      kind: 'prebi_workspace_export',
      schema_version: '1.5.0',
      exported_at: new Date(0).toISOString(),
      lecturer_id: metadata.lecturer_id,
      application_version: 'migration',
      letter_configuration: metadata.letter_configuration,
      sessions,
    })
    if (entries.some((entry, index) => canonicalJson(entry.value) !== canonicalJson(sessions[index]))
      && metadata.last_exported_schema_version !== null
      && metadata.last_exported_schema_version !== '1.4.0') metadata.last_exported_schema_version = null
    const updates: Array<{ key: string; value: unknown }> = entries.flatMap((entry, index) =>
      canonicalJson(entry.value) === canonicalJson(sessions[index]) ? [] : [{ key: entry.key, value: sessions[index] }])
    if (canonicalJson(rawMetadata) !== canonicalJson(metadata)) updates.push({ key: METADATA_KEY, value: metadata })
    if (updates.length) {
      await this.commitWorkspaceWrite(isCurrent, () => this.storage.writeSessionsAtomically(updates))
    }
  }

  async initialize(lecturerId: string): Promise<WorkspaceMetadata> {
    identifier(lecturerId, 'Der Dozierendencode ist ungültig.')
    const operation = this.writable ? this.claimWorkspaceOperation(true) : undefined
    try {
      const saved = await this.storage.readSession<unknown>(METADATA_KEY)
      if (operation) requireThat(operation.isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
      if (saved !== undefined) return parseMetadata(saved)
      const metadata: WorkspaceMetadata = {
        lecturer_id: lecturerId, selected_session_id: null, last_exported_at: null,
        last_exported_revisions: {}, last_exported_schema_version: null,
        letter_configuration: defaultFeedbackLetterConfiguration(), last_exported_letter_configuration: null,
      }
      if (operation) await this.commitWorkspaceWrite(operation.isCurrent, () => this.storage.writeSession(METADATA_KEY, metadata))
      return metadata
    } finally { operation?.release() }
  }

  async metadata(): Promise<WorkspaceMetadata | undefined> {
    const value = await this.storage.readSession<unknown>(METADATA_KEY)
    return value === undefined ? undefined : parseMetadata(value)
  }

  async getLetterConfiguration(): Promise<FeedbackLetterConfiguration> {
    const metadata = await this.metadata()
    requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    return parseFeedbackLetterConfiguration(metadata.letter_configuration)
  }

  async saveLetterConfiguration(value: unknown): Promise<FeedbackLetterConfiguration> {
    const configuration = parseFeedbackLetterConfiguration(value)
    const operation = this.claimWorkspaceOperation()
    try {
      const metadata = await this.metadata()
      requireThat(operation.isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
      requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
      await this.commitWorkspaceWrite(operation.isCurrent, () => this.storage.writeSession(METADATA_KEY, { ...metadata, letter_configuration: configuration }))
      return parseFeedbackLetterConfiguration(configuration)
    } finally { operation.release() }
  }

  async resetLetterConfiguration(): Promise<FeedbackLetterConfiguration> {
    return this.saveLetterConfiguration(defaultFeedbackLetterConfiguration())
  }

  async select(sessionId: string | null): Promise<void> {
    const operation = this.claimWorkspaceOperation(true)
    try {
      const metadata = await this.metadata()
      requireThat(operation.isCurrent(), 'Die Arbeitsbereichsauswahl wurde während des Vorgangs geändert.')
      requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
      if (sessionId !== null) requireThat((await this.load(sessionId)) !== undefined, 'Die ausgewählte Sitzung ist nicht vorhanden.')
      requireThat(operation.isCurrent(), 'Die Arbeitsbereichsauswahl wurde während des Vorgangs geändert.')
      await this.commitWorkspaceWrite(operation.isCurrent, () => this.storage.writeSession(METADATA_KEY, { ...metadata, selected_session_id: sessionId }))
    } finally {
      operation.release()
    }
  }

  async list(): Promise<ResearchSession[]> {
    const entries = await this.storage.listSessions<unknown>(SESSION_PREFIX)
    return orderResearchSessions(entries.map(entry => parseResearchSession(entry.value)))
  }

  async listApplied(): Promise<ResearchSession[]> {
    return (await this.listSnapshot()).applied
  }

  async listSnapshot(): Promise<{ applied: ResearchSession[]; persisted: ResearchSession[] }> {
    const persisted = await this.list()
    const sessions = new Map<string, ResearchSession>(persisted.map(session => [session.session_id, session]))
    for (const [sessionId, snapshot] of this.appliedSnapshots) {
      const stored = sessions.get(sessionId)
      if (!stored || snapshot.revision > stored.revision) sessions.set(sessionId, snapshot)
      else if (snapshot.revision === stored.revision && canonicalJson(snapshot) !== canonicalJson(stored)) {
        throw new Error('Versionskonflikt: Gleich revisionierte Arbeitsstände enthalten unterschiedliche Daten.')
      }
    }
    return { applied: orderResearchSessions([...sessions.values()]), persisted }
  }

  async load(sessionId: string): Promise<ResearchSession | undefined> {
    const applied = this.appliedSnapshots.get(sessionId)
    if (applied) return structuredClone(applied)
    const value = await this.storage.readSession<unknown>(this.sessionKey(sessionId))
    return value === undefined ? undefined : parseResearchSession(value)
  }

  async readDurableSession(sessionId: string): Promise<ResearchSession | undefined> {
    const value = await this.storage.readSession<unknown>(this.sessionKey(sessionId))
    if (value === undefined) return undefined
    const session = parseResearchSession(value)
    requireThat(session.session_id === sessionId, 'Der dauerhaft gespeicherte Arbeitsstand gehört zu einer anderen Sitzung.')
    return session
  }

  async importBundle(value: unknown, sessionId: string): Promise<{ session: ResearchSession; created: boolean }> {
    const operation = this.claimWorkspaceOperation()
    try { return await this.importBundleWhileLocked(value, sessionId, operation.isCurrent) }
    finally { operation.release() }
  }

  private async importBundleWhileLocked(value: unknown, sessionId: string, isCurrent: () => boolean): Promise<{ session: ResearchSession; created: boolean }> {
    const bundle = parseReflectionBundle(value)
    const metadata = await this.metadata()
    requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    const existingSessions = await this.list()
    const existingPairs = new Set(existingSessions.map(session => `${session.lecturer_id}:${session.reflection_id}`))
    const createdSessions: ResearchSession[] = []
    for (const [index, reflection] of bundle.reflections.entries()) {
      if (existingPairs.has(`${metadata.lecturer_id}:${reflection.reflection_id}`)) continue
      const generatedId = index === 0 ? sessionId : brandUUID<ResearchSession['session_id']>(globalThis.crypto.randomUUID())
      requireThat(!(await this.load(generatedId)), 'Die Sitzungskennung ist bereits vergeben.')
      createdSessions.push(createResearchSession(
        brandId<ResearchSession['lecturer_id']>(metadata.lecturer_id),
        bundle.bundle_id,
        reflection,
        generatedId,
        undefined,
        index,
      ))
    }
    if (!createdSessions.length) {
      const existing = existingSessions.find(session => `${session.lecturer_id}:${session.reflection_id}` === `${metadata.lecturer_id}:${bundle.reflections[0].reflection_id}`)
      requireThat(existing, 'Das Reflexionspaket ist nicht vorhanden.')
      requireThat(isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
      if (metadata.selected_session_id !== existing.session_id) {
        await this.commitWorkspaceWrite(isCurrent, () => this.storage.writeSession(METADATA_KEY, { ...metadata, selected_session_id: existing.session_id }))
      }
      return { session: existing, created: false }
    }
    parseM3WorkspaceExport({
      kind: 'prebi_workspace_export',
      schema_version: '1.5.0',
      exported_at: new Date(0).toISOString(),
      lecturer_id: metadata.lecturer_id,
      application_version: 'import',
      letter_configuration: metadata.letter_configuration,
      sessions: [...existingSessions, ...createdSessions],
    })
    const nextMetadata = { ...metadata, selected_session_id: createdSessions[0].session_id }
    requireThat(isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
    await this.commitWorkspaceWrite(isCurrent, () => this.storage.writeSessionsAtomically([
      ...createdSessions.map(session => ({ key: this.sessionKey(session.session_id), value: session })),
      { key: METADATA_KEY, value: nextMetadata },
    ]))
    this.workspaceEpoch++
    const session = createdSessions[0]
    return { session, created: true }
  }

  async save(sessionValue: ResearchSession): Promise<void> {
    this.assertWritable()
    const session = parseResearchSession(sessionValue)
    requireThat(session.schema_version === '1.4.0', 'Historische Sitzungen müssen vor der Bearbeitung migriert werden.')
    const locallyApplied = this.appliedSnapshots.get(session.session_id)
    requireThat(!locallyApplied || session.revision >= locallyApplied.revision, 'Ein älterer Arbeitsstand kann den neuesten angewendeten Stand nicht ersetzen.')
    requireThat(!locallyApplied || session.revision !== locallyApplied.revision || canonicalJson(session) === canonicalJson(locallyApplied),
      'Versionskonflikt: Gleich revisionierte Arbeitsstände enthalten unterschiedliche Daten.')
    let stored: unknown
    try {
      stored = await this.storage.readSession<unknown>(this.sessionKey(session.session_id))
    } catch (error) {
      this.retainAppliedSnapshot(session)
      this.rememberPendingSnapshot(session)
      this.persistence.set(session.session_id, 'failed')
      this.changed(session.session_id, 'failed', error)
      throw error
    }
    const previous = stored === undefined ? undefined : parseResearchSession(stored)
    requireThat(!previous || session.revision >= previous.revision, 'Ein älterer Arbeitsstand kann den neueren Stand nicht überschreiben.')
    requireThat(!previous || session.revision !== previous.revision || canonicalJson(session) === canonicalJson(previous),
      'Versionskonflikt: Der gespeicherte Arbeitsstand enthält bei gleicher Revision andere Daten.')
    requireThat(!previous || !['approved', 'analytics_rejected', 'feedback_rejected'].includes(previous.stage)
      || canonicalJson(session) === canonicalJson(previous), 'Abgeschlossene Sitzungen sind schreibgeschützt.')
    const predecessor = locallyApplied && (!previous || locallyApplied.revision >= previous.revision) ? locallyApplied : previous
    if (predecessor) assertResearchSessionTransition(predecessor, session)
    this.retainAppliedSnapshot(session)
    await this.enqueueSave(session)
  }

  private enqueueSave(session: ResearchSession): Promise<void> {
    const ownership = this.ownership
    this.rememberPendingSnapshot(session)
    const latestApplied = this.appliedSnapshots.get(session.session_id)
    const currentSnapshotIsSaving = latestApplied && canonicalJson(latestApplied) === canonicalJson(session)
    this.persistence.set(session.session_id, currentSnapshotIsSaving ? 'saving' : 'unsaved')
    this.changed(session.session_id, currentSnapshotIsSaving ? 'saving' : 'unsaved')
    const operation = this.queue.then(async () => {
      requireThat(this.writable && this.ownership === ownership, 'Ein anderes Fenster hat inzwischen die Bearbeitung übernommen.')
      const current = await this.storage.readSession<unknown>(this.sessionKey(session.session_id))
      const previous = current === undefined ? undefined : parseResearchSession(current)
      if (previous && session.revision < previous.revision) {
        if (this.pending.get(session.session_id) === session) this.pending.delete(session.session_id)
        const applied = this.appliedSnapshots.get(session.session_id)
        requireThat(!applied || applied.revision !== previous.revision || canonicalJson(applied) === canonicalJson(previous),
          'Versionskonflikt: Der gespeicherte Arbeitsstand enthält bei gleicher Revision andere Daten.')
        if (applied && applied.revision <= previous.revision) this.appliedSnapshots.delete(session.session_id)
        return
      }
      if (previous && session.revision === previous.revision && canonicalJson(session) !== canonicalJson(previous)) throw new Error('Versionskonflikt: Der Arbeitsstand wurde in einem anderen Fenster geändert.')
      if (previous && ['approved', 'analytics_rejected', 'feedback_rejected'].includes(previous.stage) && canonicalJson(session) !== canonicalJson(previous)) throw new Error('Abgeschlossene Sitzungen sind schreibgeschützt.')
      if (previous) assertResearchSessionTransition(previous, session)
      requireThat(this.writable && this.ownership === ownership, 'Die Bearbeitung wurde während des Schreibens übernommen.')
      if (!previous || session.revision > previous.revision) await this.storage.writeSession(this.sessionKey(session.session_id), session)
      if (this.pending.get(session.session_id) === session) {
        this.pending.delete(session.session_id)
        const applied = this.appliedSnapshots.get(session.session_id)
        if (applied && canonicalJson(applied) === canonicalJson(session)) this.appliedSnapshots.delete(session.session_id)
      }
    })
    this.queue = operation.catch(() => {})
    return operation.then(() => {
      const state: PersistenceState = this.pending.has(session.session_id)
        ? 'saving'
        : this.appliedSnapshots.has(session.session_id) ? 'unsaved' : 'saved'
      this.persistence.set(session.session_id, state)
      this.changed(session.session_id, state)
    }, error => {
      const pending = this.pending.get(session.session_id)
      const state: PersistenceState = pending && pending !== session
        ? 'saving'
        : pending === session ? 'failed'
          : this.appliedSnapshots.has(session.session_id) ? 'unsaved' : 'failed'
      this.persistence.set(session.session_id, state)
      this.changed(session.session_id, state, error)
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
    const failed = [...this.persistence].filter(([, state]) => state === 'failed').map(([sessionId]) => sessionId)
    if (failed.length) throw new Error(`Speichern fehlgeschlagen; für ${failed.length} Sitzung(en) ist eine ausdrückliche Speicherwiederholung erforderlich.`)
    if (this.pending.size) throw new Error('Nicht gespeicherte Arbeitsstände müssen ausdrücklich erneut gespeichert werden.')
    if ([...this.persistence.values()].includes('unsaved')) {
      throw new Error('Es gibt geplante, noch nicht dauerhaft gespeicherte Änderungen.')
    }
  }

  async recover(): Promise<string[]> {
    this.assertWritable()
    const recovered: string[] = []
    for (const session of await this.list()) {
      const next = recoverInterruptedRequests(session)
      if (canonicalJson(next) !== canonicalJson(session)) {
        for (const request of [next.analytics_request, next.feedback_request]) {
          if (request?.state === 'interrupted' && request.attempt_id) recovered.push(request.attempt_id)
        }
        if (next.feedback?.format === 'paired_document_generation') {
          for (const condition of ['G1', 'G1.1'] as const) {
            const request = next.feedback.conditions[condition].request
            if (request.state === 'interrupted' && request.attempt_id) recovered.push(request.attempt_id)
          }
        }
        await this.save(next)
      }
    }
    await this.flush()
    return recovered
  }

  async exportWorkspace(unsaved: ResearchSession[] = [], emergency = false): Promise<WorkspaceExport> {
    try { await this.flush() }
    catch (error) { if (!emergency) throw error }
    const epoch = this.workspaceEpoch
    const ownership = this.ownership
    const entries = await this.storage.listSessions<unknown>(G11_PREFIX)
    const metadataEntry = entries.find(entry => entry.key === METADATA_KEY)
    requireThat(metadataEntry, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
    const metadata = parseMetadata(metadataEntry.value)
    const stored = entries.filter(entry => entry.key.startsWith(SESSION_PREFIX)).map(entry => {
      const session = validateForExport(() => parseResearchSession(entry.value))
      requireThat(entry.key === this.sessionKey(session.session_id), 'Die gespeicherte Sitzungskennung stimmt nicht überein.')
      return session
    })
    const byId = new Map(stored.map(session => [session.session_id, session]))
    const inMemory = emergency
      ? [...this.appliedSnapshots.values(), ...this.pending.values(), ...unsaved]
      : []
    const revisions = new Map<string, Map<number, ResearchSession>>()
    const remember = (session: ResearchSession) => {
      const byRevision = revisions.get(session.session_id) ?? new Map<number, ResearchSession>()
      const prior = byRevision.get(session.revision)
      if (prior && canonicalJson(prior) !== canonicalJson(session)) {
        throw new Error('Versionskonflikt: Gleich revisionierte Arbeitsstände enthalten unterschiedliche Daten und wurden nicht zusammengeführt.')
      }
      byRevision.set(session.revision, session)
      revisions.set(session.session_id, byRevision)
    }
    for (const session of stored) remember(session)
    const candidates = inMemory.map(session => validateForExport(() => parseResearchSession(session)))
    for (const session of candidates) remember(session)
    candidates.sort((a, b) => a.revision - b.revision)
    for (const parsed of candidates) {
      const storedSession = byId.get(parsed.session_id)
      if (!storedSession || parsed.revision > storedSession.revision) {
        if (storedSession) validateForExport(() => assertResearchSessionTransition(storedSession, parsed))
        byId.set(parsed.session_id, parsed)
      }
    }
    const workspace = validateForExport(() => parseM3WorkspaceExport({
      kind: 'prebi_workspace_export',
      schema_version: '1.5.0',
      exported_at: new Date().toISOString(),
      lecturer_id: brandId(metadata.lecturer_id),
      application_version: '0.1.0',
      letter_configuration: metadata.letter_configuration,
      sessions: orderResearchSessions([...byId.values()]),
    }))
    validateWorkspaceExportEligibility(workspace)
    if (!emergency && workspaceExportByteLength(workspace) > MAX_WORKSPACE_EXPORT_BYTES) {
      throw new WorkspaceExportTooLargeError()
    }
    this.exportSnapshots.set(workspace, { ownership, epoch, content: canonicalJson(workspace) })
    return workspace
  }

  async recordExport(workspace: WorkspaceExport, at = new Date().toISOString()): Promise<void> {
    const exported = this.exportSnapshots.get(workspace)
    requireThat(exported && exported.ownership === this.ownership && exported.epoch === this.workspaceEpoch
      && exported.content === canonicalJson(workspace), 'Der exportierte Arbeitsstand gehört nicht mehr zum aktuellen Arbeitsbereich.')
    const snapshot = parseM3WorkspaceExport(workspace)
    const operation = this.claimWorkspaceOperation(true)
    try {
      const metadata = await this.metadata()
      requireThat(operation.isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
      requireThat(exported.epoch === this.workspaceEpoch && exported.ownership === this.ownership,
        'Der exportierte Arbeitsstand gehört nicht mehr zum aktuellen Arbeitsbereich.')
      requireThat(metadata, 'Der Arbeitsbereich wurde noch nicht initialisiert.')
      await this.commitWorkspaceWrite(operation.isCurrent, () => this.storage.writeSession(METADATA_KEY, {
        ...metadata,
        last_exported_at: at,
        last_exported_revisions: Object.fromEntries(snapshot.sessions.map(session => [session.session_id, session.revision])),
        last_exported_schema_version: snapshot.schema_version,
        last_exported_letter_configuration: snapshot.schema_version === '1.5.0' ? snapshot.letter_configuration : null,
      }))
    } finally { operation.release() }
  }

  async restore(value: unknown, confirmReplacement: boolean): Promise<'restored' | 'identical'> {
    const operation = this.claimWorkspaceOperation()
    try { return await this.restoreWhileLocked(value, confirmReplacement, operation.isCurrent) }
    finally { operation.release() }
  }

  async resetDemo(): Promise<void> {
    requireThat(isDemoBuild, 'Zurücksetzen ist nur im Demo-Modus verfügbar.')
    const operation = this.claimWorkspaceOperation()
    try {
      await this.flush()
      requireThat(operation.isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
      await this.commitWorkspaceWrite(operation.isCurrent, () => this.storage.replaceSessions(G11_PREFIX, []))
      this.workspaceEpoch++
      this.appliedSnapshots.clear()
      this.pending.clear()
      this.persistence.clear()
    } finally { operation.release() }
  }

  private async restoreWhileLocked(value: unknown, confirmReplacement: boolean, isCurrent: () => boolean): Promise<'restored' | 'identical'> {
    await this.flush()
    const workspace = migrateWorkspaceExport(value)
    const existing = await this.list()
    const currentMetadata = await this.metadata()
    const sortSessions = (sessions: ResearchSession[]) => [...sessions].sort((a, b) => a.session_id.localeCompare(b.session_id))
    requireThat(isCurrent(), 'Die Bearbeitung wurde während des Vorgangs übernommen.')
    if (currentMetadata && currentMetadata.lecturer_id === workspace.lecturer_id
      && canonicalJson(currentMetadata.letter_configuration) === canonicalJson(workspace.letter_configuration)
      && canonicalJson(sortSessions(existing)) === canonicalJson(sortSessions(workspace.sessions))) return 'identical'
    const customized = currentMetadata && canonicalJson(currentMetadata.letter_configuration) !== canonicalJson(defaultFeedbackLetterConfiguration())
    requireThat((!existing.length && !customized) || confirmReplacement, 'Der bestehende Arbeitsbereich muss ausdrücklich bestätigt werden, bevor er ersetzt werden kann.')
    const metadata: WorkspaceMetadata = {
      lecturer_id: workspace.lecturer_id,
      selected_session_id: workspace.sessions[0]?.session_id ?? null,
      last_exported_at: null,
      last_exported_revisions: {},
      last_exported_schema_version: null,
      letter_configuration: workspace.letter_configuration,
      last_exported_letter_configuration: null,
    }
    await this.commitWorkspaceWrite(isCurrent, () => this.storage.replaceSessions(G11_PREFIX, [
      { key: METADATA_KEY, value: metadata },
      ...workspace.sessions.map(session => ({ key: this.sessionKey(session.session_id), value: session })),
    ]))
    this.workspaceEpoch++
    this.appliedSnapshots.clear()
    this.pending.clear()
    this.persistence.clear()
    return 'restored'
  }

  private assertWritable() {
    if (!this.writable || this.closing) throw new Error('Der Arbeitsbereich ist schreibgeschützt. Aktivieren Sie zuerst die Bearbeitung.')
  }

  private sessionKey(sessionId: string) {
    identifier(sessionId, 'Ungültige Sitzungskennung.')
    return `${SESSION_PREFIX}${sessionId}`
  }
}

export type WorkspaceRefreshSnapshot = {
  metadata: WorkspaceMetadata | undefined
  sessions: ResearchSession[]
  persistedSessions: ResearchSession[]
  selectedSessionId: string | null
  selectedSession: ResearchSession | null
}

export function createWorkspaceRefreshCoordinator(
  workspace: Pick<G11Workspace, 'metadata' | 'listSnapshot' | 'load'>,
) {
  let intendedSelection: string | null | undefined
  let selectionVersion = 0
  let refreshVersion = 0

  function setIntendedSelection(sessionId: string | null | undefined) {
    intendedSelection = sessionId
    selectionVersion++
    refreshVersion++
  }

  function invalidate() {
    refreshVersion++
  }

  return {
    get intendedSelection() {
      return intendedSelection
    },
    setIntendedSelection,
    invalidate,
    async refresh(explicitSelection?: string | null): Promise<WorkspaceRefreshSnapshot | null> {
      if (explicitSelection !== undefined && explicitSelection !== intendedSelection) {
        setIntendedSelection(explicitSelection)
      }

      const requestSelection = intendedSelection
      const requestSelectionVersion = selectionVersion
      const requestVersion = ++refreshVersion
      const isCurrent = () => requestSelectionVersion === selectionVersion && requestVersion === refreshVersion

      const metadata = await workspace.metadata()
      if (!isCurrent()) return null
      if (!metadata) {
        return { metadata: undefined, sessions: [], persistedSessions: [], selectedSessionId: null, selectedSession: null }
      }

      const { applied: sessions, persisted: persistedSessions } = await workspace.listSnapshot()
      if (!isCurrent()) return null
      const selectedSessionId = requestSelection === undefined ? metadata.selected_session_id : requestSelection
      const selectedSession = selectedSessionId
        ? await workspace.load(selectedSessionId) ?? null
        : null
      if (!isCurrent()) return null

      if (intendedSelection === undefined) intendedSelection = selectedSessionId
      return { metadata, sessions, persistedSessions, selectedSessionId, selectedSession }
    },
    clearIntendedSelection() {
      setIntendedSelection(undefined)
    },
  }
}

export function parseWorkspaceExport(value: unknown): WorkspaceExport {
  return parseM3WorkspaceExport(value)
}

export function serializeWorkspaceExport(workspace: WorkspaceExport): string {
  return JSON.stringify(workspace, null, 2)
}

export function workspaceExportByteLength(workspace: WorkspaceExport): number {
  return new TextEncoder().encode(serializeWorkspaceExport(workspace)).byteLength
}

export function hasChangesSinceWorkspaceExport(
  sessions: Pick<ResearchSession, 'session_id' | 'revision'>[],
  exportedRevisions: Record<string, number>,
  exportedSchemaVersion: WorkspaceMetadata['last_exported_schema_version'],
  configuration: FeedbackLetterConfiguration,
  exportedConfiguration: FeedbackLetterConfiguration | null,
): boolean {
  return exportedSchemaVersion !== '1.5.0'
    || exportedConfiguration === null
    || canonicalJson(configuration) !== canonicalJson(exportedConfiguration)
    || sessions.length !== Object.keys(exportedRevisions).length
    || sessions.some(session => exportedRevisions[session.session_id] !== session.revision)
}

export function createAutosaver(workspace: Pick<G11Workspace, 'markUnsaved' | 'save' | 'flush' | 'retry'>, delay = 500) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const scheduled = new Map<string, ResearchSession>()
  const failed = new Map<string, ResearchSession>()
  const inFlight = new Map<string, { session: ResearchSession; promise: Promise<void> }>()
  const sameSnapshot = (left: ResearchSession | undefined, right: ResearchSession) =>
    Boolean(left && canonicalJson(left) === canonicalJson(right))
  function persist(session: ResearchSession): Promise<void> {
    const active = inFlight.get(session.session_id)
    if (active && sameSnapshot(active.session, session)) return active.promise
    const promise = (async () => {
      try {
        await workspace.save(session)
      } catch (error) {
        if (sameSnapshot(scheduled.get(session.session_id), session)) failed.set(session.session_id, session)
        throw error
      }
      if (sameSnapshot(scheduled.get(session.session_id), session)) {
        scheduled.delete(session.session_id)
        if (sameSnapshot(failed.get(session.session_id), session)) failed.delete(session.session_id)
      }
    })()
    inFlight.set(session.session_id, { session, promise })
    void promise.then(
      () => { if (inFlight.get(session.session_id)?.promise === promise) inFlight.delete(session.session_id) },
      () => { if (inFlight.get(session.session_id)?.promise === promise) inFlight.delete(session.session_id) },
    )
    return promise
  }
  return {
    schedule(session: ResearchSession) {
      workspace.markUnsaved(session.session_id, session)
      const previousSnapshot = scheduled.get(session.session_id)
      if (previousSnapshot && !sameSnapshot(previousSnapshot, session)) failed.delete(session.session_id)
      scheduled.set(session.session_id, session)
      const previousTimer = timers.get(session.session_id)
      if (previousTimer) clearTimeout(previousTimer)
      timers.set(session.session_id, setTimeout(() => {
        timers.delete(session.session_id)
        void persist(session).catch(() => {})
      }, delay))
    },
    async flush() {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      for (const session of [...scheduled.values()]) {
        if (sameSnapshot(failed.get(session.session_id), session)) continue
        await persist(session)
      }
      await workspace.flush()
    },
    async retry(sessionId: string) {
      const timer = timers.get(sessionId)
      if (timer) { clearTimeout(timer); timers.delete(sessionId) }
      const session = scheduled.get(sessionId)
      if (session) {
        await persist(session)
      } else await workspace.retry(sessionId)
    },
  }
}
