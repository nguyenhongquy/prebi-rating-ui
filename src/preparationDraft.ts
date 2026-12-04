import { parseReflectionBundle, type ReflectionBundle } from './researchContracts'
import reflectionBundleSchema from '../schemas/g1.1/reflection-bundle-1.0.0.schema.json'

export type PageSelection =
  | { mode: 'all' }
  | { mode: 'skip_first' }
  | { mode: 'range'; start: number; end: number }

export type PreparationDocument = {
  reflection_id: string
  reflection_label: string
  original_filename: string
  content_sha256: string
  page_count: number | null
  page_selection_override: PageSelection | null
  extracted_pages: number[] | null
  prepared_text: string
  manually_edited: boolean
  pseudonymized: boolean
  confirmed: boolean
  confirmed_pages: number[] | null
  deferred: boolean
  extraction_error: string | null
}

export type MappingRow = {
  bundle_id: string
  reflection_id: string
  reflection_label: string
  original_filename: string
}

export type FinalizedPreparation = {
  bundle: ReflectionBundle
  mapping: MappingRow[]
  workspace_imported: boolean
  bundle_saved: boolean
  mapping_saved: boolean
}

export type PreparationDraft = {
  kind: 'prebi_preparation_draft'
  schema_version: '1.0.0'
  draft_id: string
  revision: number
  next_label: number
  batch_page_selection: PageSelection
  documents: PreparationDocument[]
  pending_finalization: FinalizedPreparation | null
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

function validPages(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0
    && value.every((page, index) => Number.isSafeInteger(page) && page > 0 && (index === 0 || page > value[index - 1]))
}

function samePages(left: number[] | null, right: number[] | null): boolean {
  return left !== null && right !== null && left.length === right.length && left.every((page, index) => page === right[index])
}

export function parsePageSelection(value: unknown): PageSelection {
  requireThat(isRecord(value), 'Ungültige Seitenauswahl.')
  if (value.mode === 'all') return { mode: 'all' }
  if (value.mode === 'skip_first') return { mode: 'skip_first' }
  requireThat(value.mode === 'range'
    && Number.isSafeInteger(value.start) && (value.start as number) > 0
    && Number.isSafeInteger(value.end) && (value.end as number) >= (value.start as number), 'Geben Sie einen gültigen Seitenbereich an.')
  return { mode: 'range', start: value.start as number, end: value.end as number }
}

export function resolvePageSelection(selectionValue: unknown, pageCount: number): number[] {
  requireThat(Number.isSafeInteger(pageCount) && pageCount > 0, 'Das PDF enthält keine gültigen Seiten.')
  const selection = parsePageSelection(selectionValue)
  let start = 1
  let end = pageCount
  if (selection.mode === 'skip_first') start = 2
  if (selection.mode === 'range') {
    start = selection.start
    end = selection.end
  }
  requireThat(start <= pageCount && end <= pageCount, `Der Seitenbereich muss zwischen 1 und ${pageCount} liegen.`)
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

export function createPreparationDraft(): PreparationDraft {
  return {
    kind: 'prebi_preparation_draft',
    schema_version: '1.0.0',
    draft_id: crypto.randomUUID(),
    revision: 0,
    next_label: 1,
    batch_page_selection: { mode: 'all' },
    documents: [],
    pending_finalization: null,
  }
}

export function parsePreparationDraft(value: unknown): PreparationDraft {
  requireThat(isRecord(value)
    && value.kind === 'prebi_preparation_draft'
    && value.schema_version === '1.0.0'
    && isUuid(value.draft_id)
    && Number.isSafeInteger(value.revision) && (value.revision as number) >= 0
    && Number.isSafeInteger(value.next_label) && (value.next_label as number) > 0
    && Array.isArray(value.documents) && value.documents.length <= 1000,
  'Der lokale Vorbereitungstand ist ungültig oder wird nicht unterstützt.')

  const documents = value.documents.map((entry): PreparationDocument => {
    requireThat(isRecord(entry)
      && isUuid(entry.reflection_id)
      && typeof entry.reflection_label === 'string' && /^R\d{3,}$/.test(entry.reflection_label)
      && typeof entry.original_filename === 'string'
      && typeof entry.content_sha256 === 'string' && /^[a-f0-9]{64}$/.test(entry.content_sha256)
      && (entry.page_count === null || (Number.isSafeInteger(entry.page_count) && (entry.page_count as number) > 0))
      && typeof entry.prepared_text === 'string'
      && typeof entry.manually_edited === 'boolean'
      && typeof entry.pseudonymized === 'boolean'
      && typeof entry.confirmed === 'boolean'
      && typeof entry.deferred === 'boolean'
      && (entry.extraction_error === null || typeof entry.extraction_error === 'string')
      && (entry.extracted_pages === null || validPages(entry.extracted_pages))
      && (entry.confirmed_pages === null || validPages(entry.confirmed_pages)),
    'Ein Dokument im lokalen Vorbereitungsstand ist ungültig.')
    const override = entry.page_selection_override === null ? null : parsePageSelection(entry.page_selection_override)
    requireThat(!entry.confirmed || (entry.confirmed_pages !== null && entry.extracted_pages !== null), 'Eine Bestätigung ohne extrahierte Seiten ist ungültig.')
    return {
      reflection_id: entry.reflection_id,
      reflection_label: entry.reflection_label,
      original_filename: entry.original_filename,
      content_sha256: entry.content_sha256,
      page_count: entry.page_count as number | null,
      page_selection_override: override,
      extracted_pages: entry.extracted_pages as number[] | null,
      prepared_text: entry.prepared_text,
      manually_edited: entry.manually_edited,
      pseudonymized: entry.pseudonymized,
      confirmed: entry.confirmed,
      confirmed_pages: entry.confirmed_pages as number[] | null,
      deferred: entry.deferred,
      extraction_error: entry.extraction_error,
    }
  })

  const ids = new Set<string>()
  const labels = new Set<string>()
  const hashes = new Set<string>()
  for (const document of documents) {
    requireThat(!ids.has(document.reflection_id) && !labels.has(document.reflection_label) && !hashes.has(document.content_sha256), 'Der lokale Vorbereitungstand enthält doppelte Dokumentkennungen oder PDFs.')
    ids.add(document.reflection_id)
    labels.add(document.reflection_label)
    hashes.add(document.content_sha256)
  }

  const selection = parsePageSelection(value.batch_page_selection)
  let pending: FinalizedPreparation | null = null
  if (value.pending_finalization !== null) {
    requireThat(isRecord(value.pending_finalization), 'Der offene Abschlussstand ist ungültig.')
    const bundle = parseReflectionBundle(value.pending_finalization.bundle)
    requireThat(Array.isArray(value.pending_finalization.mapping)
      && typeof value.pending_finalization.workspace_imported === 'boolean'
      && (value.pending_finalization.bundle_saved === undefined || typeof value.pending_finalization.bundle_saved === 'boolean')
      && typeof value.pending_finalization.mapping_saved === 'boolean', 'Die Zuordnung des Abschlussstands ist ungültig.')
    const mapping = value.pending_finalization.mapping.map((row): MappingRow => {
      requireThat(isRecord(row)
        && row.bundle_id === bundle.bundle_id
        && typeof row.reflection_id === 'string'
        && typeof row.reflection_label === 'string'
        && typeof row.original_filename === 'string', 'Eine Zeile der vertraulichen Zuordnung ist ungültig.')
      return {
        bundle_id: row.bundle_id as string,
        reflection_id: row.reflection_id,
        reflection_label: row.reflection_label,
        original_filename: row.original_filename,
      }
    })
    requireThat(mapping.length === bundle.reflections.length
      && bundle.reflections.every((reflection, index) => mapping[index].reflection_id === reflection.reflection_id
        && mapping[index].reflection_label === reflection.reflection_label), 'Die vertrauliche Zuordnung passt nicht zum Reflexionspaket.')
    pending = {
      bundle,
      mapping,
      workspace_imported: value.pending_finalization.workspace_imported,
      bundle_saved: value.pending_finalization.bundle_saved === true,
      mapping_saved: value.pending_finalization.mapping_saved,
    }
  } else {
    requireThat(value.pending_finalization === null, 'Der offene Abschlussstand ist ungültig.')
  }

  return {
    kind: 'prebi_preparation_draft',
    schema_version: '1.0.0',
    draft_id: value.draft_id,
    revision: value.revision as number,
    next_label: value.next_label as number,
    batch_page_selection: selection,
    documents,
    pending_finalization: pending,
  }
}

function revise(draft: PreparationDraft, updates: Partial<PreparationDraft>): PreparationDraft {
  return parsePreparationDraft({ ...draft, ...updates, revision: draft.revision + 1 })
}

function selectedPages(document: PreparationDocument, selection: PageSelection): number[] | null {
  if (document.page_count === null) return null
  try {
    return resolvePageSelection(selection, document.page_count)
  } catch {
    return null
  }
}

function effectivePages(document: PreparationDocument, batch: PageSelection): number[] | null {
  return selectedPages(document, document.page_selection_override ?? batch)
}

export function pageSelectionError(draft: PreparationDraft, document: PreparationDocument): string | null {
  if (document.page_count === null || effectivePages(document, draft.batch_page_selection)) return null
  if (document.page_count === 1) {
    const selection = document.page_selection_override ?? draft.batch_page_selection
    if (selection.mode === 'range' && selection.start === 1) return 'Dieses PDF enthält nur eine Seite. Wählen Sie nur Seite 1 für die Textextraktion.'
    return 'Dieses PDF enthält nur eine Seite. Mit der bisherigen Seitenauswahl bleibt keine Seite für die Textextraktion übrig.'
  }
  return `Die Seitenauswahl passt nicht zu diesem PDF. Wählen Sie Seiten zwischen 1 und ${document.page_count}.`
}

export function isLegacyPageSelectionFailure(document: PreparationDocument): boolean {
  return document.page_count !== null
    && document.extraction_error === `Der Seitenbereich muss zwischen 1 und ${document.page_count} liegen.`
}

function clearResolvedPageFailure(draft: PreparationDraft, document: PreparationDocument): PreparationDocument {
  return isLegacyPageSelectionFailure(document) && !pageSelectionError(draft, document)
    ? { ...document, extraction_error: null }
    : document
}

function invalidateIfSelectionChanged(
  document: PreparationDocument,
  before: PageSelection,
  after: PageSelection,
): PreparationDocument {
  const oldPages = selectedPages(document, before)
  const newPages = selectedPages(document, after)
  if (samePages(oldPages, newPages)) return document
  return { ...document, confirmed: false, confirmed_pages: null }
}

export function setBatchPageSelection(draft: PreparationDraft, selectionValue: unknown): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  const selection = parsePageSelection(selectionValue)
  const updated = { ...draft, batch_page_selection: selection }
  const documents = draft.documents.map(document => {
    if (document.page_selection_override) return document
    return clearResolvedPageFailure(updated, invalidateIfSelectionChanged(document, draft.batch_page_selection, selection))
  })
  return revise(draft, { batch_page_selection: selection, documents })
}

export function setDocumentPageSelection(
  draft: PreparationDraft,
  reflectionId: string,
  selectionValue: unknown | null,
): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  const selection = selectionValue === null ? null : parsePageSelection(selectionValue)
  const documents = draft.documents.map(document => {
    if (document.reflection_id !== reflectionId) return document
    const before = document.page_selection_override ?? draft.batch_page_selection
    const after = selection ?? draft.batch_page_selection
    const changed = invalidateIfSelectionChanged(document, before, after)
    return clearResolvedPageFailure(draft, { ...changed, page_selection_override: selection })
  })
  requireThat(documents.some(document => document.reflection_id === reflectionId), 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function addPreparationDocument(
  draft: PreparationDraft,
  filename: string,
  sha256: string,
): { draft: PreparationDraft; document: PreparationDocument } {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  requireThat(typeof filename === 'string' && filename.trim().length > 0, 'Der Dateiname fehlt.')
  requireThat(/^[a-f0-9]{64}$/.test(sha256), 'Der PDF-Prüfwert ist ungültig.')
  requireThat(draft.documents.length < 1000, 'Ein Vorbereitungstand kann höchstens 1.000 Dokumente enthalten.')
  requireThat(!draft.documents.some(document => document.content_sha256 === sha256), 'Dieses PDF ist bereits im Vorbereitungstand enthalten.')
  const document: PreparationDocument = {
    reflection_id: crypto.randomUUID(),
    reflection_label: `R${String(draft.next_label).padStart(3, '0')}`,
    original_filename: filename,
    content_sha256: sha256,
    page_count: null,
    page_selection_override: null,
    extracted_pages: null,
    prepared_text: '',
    manually_edited: false,
    pseudonymized: false,
    confirmed: false,
    confirmed_pages: null,
    deferred: false,
    extraction_error: null,
  }
  const next = revise(draft, { documents: [...draft.documents, document], next_label: draft.next_label + 1 })
  return { draft: next, document }
}

export function recordExtraction(
  draft: PreparationDraft,
  reflectionId: string,
  pageCount: number,
  pages: number[],
  text: string,
  overwritePreparedText = false,
): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  requireThat(typeof text === 'string' && text.trim().length > 0, 'Auf den ausgewählten Seiten wurde kein Reflexionstext gefunden.')
  requireThat(Number.isSafeInteger(pageCount) && pageCount > 0 && validPages(pages) && pages.every(page => page <= pageCount), 'Die extrahierten Seiten sind ungültig.')
  const existing = draft.documents.find(document => document.reflection_id === reflectionId)
  requireThat(existing, 'Das Dokument ist nicht vorhanden.')
  const hasPreparedText = existing.prepared_text !== '' || existing.manually_edited || existing.confirmed || existing.pseudonymized
  requireThat(!hasPreparedText || overwritePreparedText, existing.manually_edited
    ? 'Die erneute Extraktion würde manuelle Textkorrekturen überschreiben. Bestätigen Sie dies ausdrücklich.'
    : 'Die erneute Extraktion würde vorbereiteten Text überschreiben. Bestätigen Sie dies ausdrücklich.')
  const documents = draft.documents.map(document => document.reflection_id === reflectionId
    ? { ...document, page_count: pageCount, extracted_pages: [...pages], prepared_text: text, manually_edited: false, pseudonymized: false, confirmed: false, confirmed_pages: null, extraction_error: null }
    : document)
  requireThat(documents.some(document => document.reflection_id === reflectionId), 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function recordExtractionFailure(
  draft: PreparationDraft,
  reflectionId: string,
  message: string,
  pageCount: number | null = null,
): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  requireThat(message.trim().length > 0, 'Die Fehlerbeschreibung fehlt.')
  requireThat(pageCount === null || (Number.isSafeInteger(pageCount) && pageCount > 0), 'Die Seitenzahl ist ungültig.')
  const documents = draft.documents.map(document => document.reflection_id === reflectionId
    ? { ...document, page_count: pageCount ?? document.page_count, confirmed: false, confirmed_pages: null, extraction_error: message }
    : document)
  requireThat(documents.some(document => document.reflection_id === reflectionId), 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function recordPageSelectionFailure(
  draft: PreparationDraft,
  reflectionId: string,
  pageCount: number,
): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  requireThat(Number.isSafeInteger(pageCount) && pageCount > 0, 'Die Seitenzahl ist ungültig.')
  const documents = draft.documents.map(document => document.reflection_id === reflectionId
    ? { ...document, page_count: pageCount, confirmed: false, confirmed_pages: null }
    : document)
  requireThat(documents.some(document => document.reflection_id === reflectionId), 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function isDocumentSelectionFresh(draft: PreparationDraft, document: PreparationDocument): boolean {
  const currentPages = effectivePages(document, draft.batch_page_selection)
  return samePages(document.extracted_pages, currentPages)
}

export function isDocumentConfirmationFresh(draft: PreparationDraft, document: PreparationDocument): boolean {
  return document.confirmed
    && isDocumentSelectionFresh(draft, document)
    && samePages(document.confirmed_pages, effectivePages(document, draft.batch_page_selection))
}

export function preparedTextError(document: PreparationDocument): string | null {
  if (!document.prepared_text.trim()) return `${document.reflection_label}: Der vorbereitete Text darf nicht leer sein.`
  const maxLength = reflectionBundleSchema.properties.reflections.items.properties.prepared_text.maxLength
  if (document.prepared_text.length > maxLength) {
    let length = 0
    for (const _character of document.prepared_text) {
      if (++length > maxLength) return `${document.reflection_label}: Der vorbereitete Text ist für das Reflexionspaket zu lang (höchstens ${maxLength.toLocaleString('de-DE')} Zeichen).`
    }
  }
  return null
}

export function documentFinalizationError(draft: PreparationDraft, document: PreparationDocument): string | null {
  const textError = preparedTextError(document)
  if (textError) return textError
  if (!isDocumentConfirmationFresh(draft, document)) return `${document.reflection_label}: Prüfen und bestätigen Sie den Text mit der aktuellen Seitenauswahl.`
  if (document.extraction_error) return `${document.reflection_label}: Beheben Sie den Extraktionsfehler vor dem Abschluss.`
  if (!document.pseudonymized) return `${document.reflection_label}: Bestätigen Sie die Prüfung und Pseudonymisierung vor dem Abschluss.`
  return null
}

export function preparationFinalizationError(draft: PreparationDraft): string | null {
  if (draft.pending_finalization) return null
  const active = draft.documents.filter(document => !document.deferred)
  if (!active.length) return 'Fügen Sie mindestens eine bestätigte Reflexion zum Abschluss hinzu.'
  for (const document of active) {
    const error = documentFinalizationError(draft, document)
    if (error) return error
  }
  return null
}

export function updatePreparedText(draft: PreparationDraft, reflectionId: string, text: string): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  requireThat(typeof text === 'string', 'Der Reflexionstext muss Text sein.')
  const documents = draft.documents.map(document => document.reflection_id === reflectionId
    ? { ...document, prepared_text: text, manually_edited: true, pseudonymized: false, confirmed: false, confirmed_pages: null }
    : document)
  requireThat(documents.some(document => document.reflection_id === reflectionId), 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function setDocumentPseudonymized(draft: PreparationDraft, reflectionId: string, pseudonymized: boolean): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  const document = draft.documents.find(item => item.reflection_id === reflectionId)
  requireThat(document, 'Das Dokument ist nicht vorhanden.')
  requireThat(!pseudonymized || isDocumentSelectionFresh(draft, document), 'Extrahieren Sie zuerst die aktuelle Seitenauswahl.')
  requireThat(!pseudonymized || !document.extraction_error, 'Beheben Sie den Extraktionsfehler, bevor Sie bestätigen.')
  const documents = draft.documents.map(item => item.reflection_id === reflectionId
    ? { ...item, pseudonymized, confirmed: false, confirmed_pages: null }
    : item)
  return revise(draft, { documents })
}

export function confirmPreparedText(draft: PreparationDraft, reflectionId: string): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  const document = draft.documents.find(item => item.reflection_id === reflectionId)
  requireThat(document, 'Das Dokument ist nicht vorhanden.')
  const textError = preparedTextError(document)
  requireThat(!textError, textError ?? '')
  requireThat(document.pseudonymized, 'Bestätigen Sie zuerst, dass identifizierende Angaben pseudonymisiert wurden.')
  requireThat(isDocumentSelectionFresh(draft, document), 'Die Seitenauswahl hat sich geändert. Extrahieren Sie die aktuellen Seiten erneut, bevor Sie bestätigen.')
  requireThat(!document.extraction_error, 'Beheben Sie den Extraktionsfehler, bevor Sie bestätigen.')
  const pages = effectivePages(document, draft.batch_page_selection)
  requireThat(pages, 'Die Seitenauswahl ist ungültig.')
  const documents = draft.documents.map(item => item.reflection_id === reflectionId
    ? { ...item, confirmed: true, confirmed_pages: [...pages] }
    : item)
  return revise(draft, { documents })
}

export function setDocumentDeferred(draft: PreparationDraft, reflectionId: string, deferred: boolean): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  const documents = draft.documents.map(document => document.reflection_id === reflectionId ? { ...document, deferred } : document)
  requireThat(documents.some(document => document.reflection_id === reflectionId), 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function removePreparationDocument(draft: PreparationDraft, reflectionId: string): PreparationDraft {
  requireThat(!draft.pending_finalization, 'Ein Abschlussstand ist noch offen; bearbeiten Sie ihn zuerst.')
  const documents = draft.documents.filter(document => document.reflection_id !== reflectionId)
  requireThat(documents.length < draft.documents.length, 'Das Dokument ist nicht vorhanden.')
  return revise(draft, { documents })
}

export function createFinalizedPreparation(draft: PreparationDraft, createdAt = new Date().toISOString()): PreparationDraft {
  if (draft.pending_finalization) return draft
  const active = draft.documents.filter(document => !document.deferred)
  const validationError = preparationFinalizationError(draft)
  requireThat(!validationError, validationError ?? '')
  const bundle = parseReflectionBundle({
    kind: 'prebi_reflection_bundle',
    schema_version: '1.0.0',
    bundle_id: crypto.randomUUID(),
    created_at: createdAt,
    reflections: active.map(document => ({
      reflection_id: document.reflection_id,
      reflection_label: document.reflection_label,
      prepared_text: document.prepared_text,
    })),
  })
  const byId = new Map(active.map(document => [document.reflection_id, document]))
  const mapping = bundle.reflections.map(reflection => ({
    bundle_id: bundle.bundle_id,
    reflection_id: reflection.reflection_id,
    reflection_label: reflection.reflection_label,
    original_filename: byId.get(reflection.reflection_id)!.original_filename,
  }))
  return revise(draft, {
    pending_finalization: { bundle, mapping, workspace_imported: false, bundle_saved: false, mapping_saved: false },
  })
}

export function markBundleSaved(draft: PreparationDraft): PreparationDraft {
  requireThat(draft.pending_finalization, 'Es gibt keinen Abschlussstand.')
  if (draft.pending_finalization.bundle_saved) return draft
  return revise(draft, { pending_finalization: { ...draft.pending_finalization, bundle_saved: true } })
}

export function markMappingSaved(draft: PreparationDraft): PreparationDraft {
  requireThat(draft.pending_finalization, 'Es gibt keinen Abschlussstand.')
  if (draft.pending_finalization.mapping_saved) return draft
  return revise(draft, { pending_finalization: { ...draft.pending_finalization, mapping_saved: true } })
}

export function markWorkspaceImportSucceeded(draft: PreparationDraft): PreparationDraft {
  requireThat(draft.pending_finalization, 'Es gibt keinen Abschlussstand.')
  if (draft.pending_finalization.workspace_imported) return draft
  return revise(draft, { pending_finalization: { ...draft.pending_finalization, workspace_imported: true } })
}

export function canCompleteFinalization(draft: PreparationDraft): boolean {
  return Boolean(draft.pending_finalization?.mapping_saved
    && (draft.pending_finalization.workspace_imported || draft.pending_finalization.bundle_saved))
}

export function completeFinalization(draft: PreparationDraft): PreparationDraft {
  requireThat(canCompleteFinalization(draft) && draft.pending_finalization, 'Speichern Sie zuerst die vertrauliche Zuordnung und übertragen Sie das Paket oder bestätigen Sie die sichere Speicherung des JSON-Pakets.')
  const transferred = new Set<string>(draft.pending_finalization.bundle.reflections.map(reflection => reflection.reflection_id))
  return revise(draft, {
    documents: draft.documents.filter(document => !transferred.has(document.reflection_id)),
    pending_finalization: null,
  })
}

function csvCell(value: string): string {
  const safe = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

export function mappingCsv(snapshot: FinalizedPreparation): string {
  const header = ['bundle_id', 'reflection_id', 'reflection_label', 'original_filename']
  const rows = snapshot.mapping.map(row => [row.bundle_id, row.reflection_id, row.reflection_label, row.original_filename])
  return `\uFEFF${[header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}
