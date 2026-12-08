import { canonicalJson } from './ratingValidation'
import {
  parseFeedbackLetterConfiguration,
  type FeedbackLetterConfiguration,
} from './feedbackLetterConfiguration'
import {
  createStudentLetterPresentation,
  type StudentLetterPresentation,
} from './studentLetterPresentation'
import type { G11Workspace, WorkspaceExportContext } from './g11Workspace'
import type { ResearchSession } from './researchContracts'

export type StudentPdfExportMode = 'individual' | 'selected-approved' | 'all-approved'

export type StudentPdfIdentity = {
  sessionId: string
  reflectionId: string
  reflectionLabel: string
}

export type StudentPdfSnapshotItem = {
  identity: StudentPdfIdentity
  revision: number
  filename: string
  presentation: StudentLetterPresentation
}

export type StudentPdfExportSnapshot = {
  mode: StudentPdfExportMode
  lecturerId: string
  context: WorkspaceExportContext
  configuration: FeedbackLetterConfiguration
  items: StudentPdfSnapshotItem[]
}

export type StudentPdfSnapshotContext = {
  currentLecturerId(): string | null
  hasResearchConsent(): boolean
  hasPendingRecovery(): boolean
  flushPendingAutosave(): Promise<void>
}

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/i
const reflectionLabel = /^R[0-9]{3,}(?![\s\S])/
const MAX_STUDENT_PDF_BATCH_SIZE = 10

function assertIdentity(identity: StudentPdfIdentity): string {
  if (!identity || typeof identity !== 'object'
    || !uuidV4.test(identity.reflectionId)
    || !reflectionLabel.test(identity.reflectionLabel)) {
    throw new Error('Eine Reflexionskennung entspricht nicht dem gültigen M5-Arbeitsbereichsvertrag.')
  }
  return identity.reflectionId.replaceAll('-', '').toLowerCase()
}

export function deriveStudentPdfFilenames(
  identities: readonly StudentPdfIdentity[],
): ReadonlyMap<string, string> {
  if (!Array.isArray(identities)) throw new TypeError('Die Arbeitsbereichskennungen sind ungültig.')
  const seen = new Set<string>()
  const entries = identities.map(identity => {
    const compactId = assertIdentity(identity)
    if (seen.has(compactId)) throw new Error('Der Arbeitsbereich enthält doppelte oder widersprüchliche Reflexionskennungen.')
    seen.add(compactId)
    return { ...identity, compactId }
  }).sort((left, right) => (left.reflectionLabel < right.reflectionLabel ? -1 : left.reflectionLabel > right.reflectionLabel ? 1 : 0)
    || (left.compactId < right.compactId ? -1 : left.compactId > right.compactId ? 1 : 0))

  const filenames = new Map<string, string>()
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]
    let prefixLength = 8
    for (const neighbor of [entries[index - 1], entries[index + 1]]) {
      if (neighbor?.reflectionLabel === entry.reflectionLabel) {
        let shared = 0
        while (shared < entry.compactId.length && entry.compactId[shared] === neighbor.compactId[shared]) shared++
        prefixLength = Math.max(prefixLength, shared + 1)
      }
    }
    filenames.set(entry.reflectionId, `${entry.reflectionLabel}_${entry.compactId.slice(0, prefixLength)}_Rueckmeldung.pdf`)
  }
  return filenames
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

function assertSnapshotContext(
  workspace: Pick<G11Workspace, 'canEdit' | 'generationActive'>,
  context: StudentPdfSnapshotContext,
  lecturerId: string,
): void {
  if (!workspace.canEdit || workspace.generationActive
    || !context.hasResearchConsent()
    || context.hasPendingRecovery()
    || context.currentLecturerId() !== lecturerId) {
    throw new Error('Der Arbeitsbereich ist für den PDF-Export nicht aktuell freigegeben.')
  }
}

function eligiblePresentation(session: ResearchSession, configuration: FeedbackLetterConfiguration) {
  if (session.stage !== 'approved') throw new Error('Die ausgewählte Reflexion ist nicht freigegeben.')
  return createStudentLetterPresentation(session, configuration)
}

export async function createStudentPdfExportSnapshot(
  workspace: G11Workspace,
  context: StudentPdfSnapshotContext,
  mode: StudentPdfExportMode,
  selectedSessionIds: readonly ResearchSession['session_id'][] = [],
): Promise<StudentPdfExportSnapshot> {
  if (mode !== 'individual' && mode !== 'selected-approved' && mode !== 'all-approved') {
    throw new TypeError('Der PDF-Exportmodus ist ungültig.')
  }
  if (!Array.isArray(selectedSessionIds)
    || selectedSessionIds.some(id => typeof id !== 'string')
    || new Set(selectedSessionIds).size !== selectedSessionIds.length) {
    throw new Error('Die Sitzungsauswahl enthält ungültige oder doppelte Kennungen.')
  }

  const operation = workspace.beginReviewCompletionOperation()
  try {
    const lecturerId = context.currentLecturerId()
    if (!lecturerId) throw new Error('Der Arbeitsbereich ist nicht initialisiert.')
    assertSnapshotContext(workspace, context, lecturerId)
    const workspaceContext = workspace.captureExportContext()

    try {
      await context.flushPendingAutosave()
      await workspace.flush()
    } catch {
      throw new Error('Arbeitsbereichsänderungen konnten nicht bestätigt gespeichert werden. PDF-Export ist blockiert.')
    }
    assertSnapshotContext(workspace, context, lecturerId)
    if (!operation.isCurrent()) throw new Error('Der Arbeitsbereichsvorgang wurde unterbrochen.')

    const metadata = await workspace.metadata()
    if (!metadata || metadata.lecturer_id !== lecturerId) {
      throw new Error('Die dauerhaft gespeicherte Dozierendenkennung stimmt nicht mit dem Arbeitsbereich überein.')
    }
    const configuration = parseFeedbackLetterConfiguration(metadata.letter_configuration)
    const { applied, persisted } = await workspace.listSnapshot()
    if (applied.length !== persisted.length) throw new Error('Der Arbeitsbereich ist nicht vollständig dauerhaft gespeichert.')
    const persistedById = new Map(persisted.map(session => [session.session_id, session]))
    if (persistedById.size !== persisted.length
      || new Set(persisted.map(session => session.session_id.toLowerCase())).size !== persisted.length) {
      throw new Error('Der Arbeitsbereich enthält doppelte Sitzungskennungen.')
    }

    for (const session of applied) {
      const durable = persistedById.get(session.session_id)
      if (!durable || canonicalJson(durable) !== canonicalJson(session)
        || session.lecturer_id !== lecturerId
        || workspace.persistenceState(session.session_id) !== 'saved') {
        throw new Error('Die angewendeten und dauerhaft gespeicherten Sitzungen stimmen nicht exakt überein.')
      }
      const exact = await workspace.readDurableSession(session.session_id)
      if (!exact || canonicalJson(exact) !== canonicalJson(session)) {
        throw new Error('Eine Sitzung konnte nicht als exakter dauerhafter Stand bestätigt werden.')
      }
    }
    assertSnapshotContext(workspace, context, lecturerId)
    if (!operation.isCurrent()) throw new Error('Der Arbeitsbereichsvorgang wurde unterbrochen.')

    const identities = applied.map(session => ({
      sessionId: session.session_id,
      reflectionId: session.reflection_id,
      reflectionLabel: session.reflection_label,
    }))
    const filenames = deriveStudentPdfFilenames(identities)
    const byId = new Map(applied.map(session => [session.session_id, session]))
    const getApprovedSession = (sessionId: ResearchSession['session_id']): ResearchSession => {
      const session = byId.get(sessionId)
      if (!session) throw new Error('Die Auswahl enthält eine unbekannte Sitzung.')
      if (session.stage !== 'approved') throw new Error('Die ausgewählte Reflexion ist nicht freigegeben.')
      return session
    }
    let selected: ResearchSession[]
    switch (mode) {
      case 'individual':
        if (selectedSessionIds.length !== 1) throw new Error('Einzel-Export erfordert genau eine freigegebene Reflexion.')
        selected = selectedSessionIds.map(getApprovedSession)
        break
      case 'selected-approved':
        if (selectedSessionIds.length === 0) throw new Error('Wählen Sie mindestens eine freigegebene Reflexion aus.')
        selected = selectedSessionIds.map(getApprovedSession)
        break
      case 'all-approved':
        if (selectedSessionIds.length !== 0) throw new Error('Gesamtexport darf keine explizite Auswahl enthalten.')
        selected = applied.filter(session => session.stage === 'approved')
        break
    }
    if (!selected.length) throw new Error('Es sind keine freigegebenen Reflexionen für den Export verfügbar.')
    if (selected.length > MAX_STUDENT_PDF_BATCH_SIZE) {
      throw new RangeError(`Der Stapel überschreitet die nachgewiesene Grenze von ${MAX_STUDENT_PDF_BATCH_SIZE} PDFs.`)
    }

    const items = selected.map(session => {
      const identity = identities.find(item => item.sessionId === session.session_id)
      const filename = identity && filenames.get(identity.reflectionId)
      if (!identity || !filename) throw new Error('Die Sitzung fehlt in den vollständigen Arbeitsbereichskennungen.')
      return {
        identity,
        revision: session.revision,
        filename,
        presentation: eligiblePresentation(session, configuration),
      }
    })
    assertSnapshotContext(workspace, context, lecturerId)
    return deepFreeze({
      mode,
      lecturerId,
      context: workspaceContext,
      configuration: structuredClone(configuration),
      items,
    })
  } finally {
    operation.release()
  }
}

export function isStudentPdfSnapshotContextCurrent(
  workspace: G11Workspace,
  context: StudentPdfSnapshotContext,
  snapshot: StudentPdfExportSnapshot,
): boolean {
  return workspace.isExportContextCurrent(snapshot.context)
    && !workspace.generationActive
    && context.hasResearchConsent()
    && !context.hasPendingRecovery()
    && context.currentLecturerId() === snapshot.lecturerId
}
