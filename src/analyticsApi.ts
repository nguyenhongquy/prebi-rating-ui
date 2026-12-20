import { getReflectionAnalyticsValidator } from './researchContracts'

export const ANALYTICS_ENDPOINT = '/api/g1.1/analytics'
export const MAX_ANALYTICS_ID_CODE_POINTS = 128
export const MAX_ANALYTICS_TEXT_CODE_POINTS = 15_000
export const MAX_ANALYTICS_BODY_BYTES = 100 * 1024
export const DEFAULT_ANALYTICS_TIMEOUT_MS = 240_000

const backendCommitPattern = /^[0-9a-f]{40}$/
const knownErrors = new Map([
  ['422:invalid_request', { category: 'invalid_request', disposition: 'continue' as const, message: 'Die Reflexion wurde vom Analysedienst abgelehnt.' }],
  ['502:invalid_analytics', { category: 'invalid_analytics', disposition: 'continue' as const, message: 'Die erzeugte Analyse war ungültig.' }],
  ['502:provider_failure', { category: 'provider_failure', disposition: 'pause' as const, message: 'Der Analysedienst ist vorübergehend nicht verfügbar.' }],
  ['503:credentials_unavailable', { category: 'credentials_unavailable', disposition: 'pause' as const, message: 'Die Zugangsdaten des Analysedienstes sind nicht verfügbar.' }],
  ['503:limiter_unavailable', { category: 'limiter_unavailable', disposition: 'pause' as const, message: 'Die Anfragesteuerung des Analysedienstes ist nicht verfügbar.' }],
  ['503:tracing_configuration_error', { category: 'tracing_configuration_error', disposition: 'pause' as const, message: 'Die Datenschutzkonfiguration des Analysedienstes verhindert die Anfrage.' }],
  ['503:provenance_unavailable', { category: 'provenance_unavailable', disposition: 'pause' as const, message: 'Die Backend-Version konnte nicht verifiziert werden.' }],
  ['500:internal_error', { category: 'internal_error', disposition: 'pause' as const, message: 'Im Analysedienst ist ein interner Fehler aufgetreten.' }],
])

export type AnalyticsFailureDisposition = 'continue' | 'pause' | 'interrupted'

export class AnalyticsApiError extends Error {
  constructor(
    readonly category: string,
    readonly disposition: AnalyticsFailureDisposition,
    message: string,
  ) {
    super(message)
    this.name = 'AnalyticsApiError'
  }
}

export type AnalyticsGenerationResult = {
  artifact: Record<string, unknown>
  generationBackendCommit: string
}

export function validateAnalyticsPayload(documentId: string, reflectionText: string): { document_id: string; reflection_text: string } {
  if (!documentId.trim() || Array.from(documentId).length > MAX_ANALYTICS_ID_CODE_POINTS) {
    throw new AnalyticsApiError('invalid_request', 'continue', 'Die Reflexionskennung fehlt oder überschreitet 128 Unicode-Codepoints.')
  }
  if (!reflectionText.trim() || Array.from(reflectionText).length > MAX_ANALYTICS_TEXT_CODE_POINTS) {
    throw new AnalyticsApiError('invalid_request', 'continue', 'Der vorbereitete Text ist leer oder überschreitet 15.000 Unicode-Codepoints.')
  }
  const body = { document_id: documentId, reflection_text: reflectionText }
  if (new TextEncoder().encode(JSON.stringify(body)).byteLength > MAX_ANALYTICS_BODY_BYTES) {
    throw new AnalyticsApiError('invalid_request', 'continue', 'Die serialisierte Anfrage überschreitet 100 KiB.')
  }
  return body
}

function validateArtifact(
  value: unknown,
  documentId: string,
  reflectionText: string,
): Record<string, unknown> {
  const validate = getReflectionAnalyticsValidator()
  if (!validate(value) || typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AnalyticsApiError('malformed_success', 'pause', 'Die erfolgreiche Antwort entspricht nicht dem Analyseschema.')
  }
  const artifact = value as Record<string, unknown>
  const metadata = artifact.metadata as Record<string, unknown> | undefined
  const segments = artifact.segments
  if (artifact.document_id !== documentId
    || artifact.state !== 'original'
    || artifact.original_text !== reflectionText
    || artifact.document_text !== reflectionText
    || metadata?.schema_version !== '1.0.0'
    || !Array.isArray(segments)
    || segments.some(segment => {
      if (typeof segment !== 'object' || segment === null) return true
      const labels = (segment as { process_labels?: unknown }).process_labels
      const edits = (segment as { edit_history?: unknown }).edit_history
      return !Array.isArray(labels)
        || labels.some(label => typeof label !== 'object' || label === null || (label as { source?: unknown }).source !== 'llm')
        || !Array.isArray(edits)
        || edits.length > 0
    })) {
    throw new AnalyticsApiError('malformed_success', 'pause', 'Die Analyse stimmt nicht mit der angefragten Reflexion oder ihrem Originalstatus überein.')
  }

  const codePoints = Array.from(reflectionText)
  let cursor = 0
  const ids = new Set<string>()
  for (const [index, rawSegment] of segments.entries()) {
    const segment = rawSegment as Record<string, unknown>
    if (typeof segment.segment_id !== 'string'
      || ids.has(segment.segment_id)
      || segment.order !== index
      || segment.char_offset_start !== cursor
      || !Number.isInteger(segment.char_offset_end)
      || (segment.char_offset_end as number) <= cursor
      || typeof segment.text !== 'string') {
      throw new AnalyticsApiError('malformed_success', 'pause', 'Die Segmentierung der Analyse ist ungültig.')
    }
    const end = segment.char_offset_end as number
    if (codePoints.slice(cursor, end).join('') !== segment.text) {
      throw new AnalyticsApiError('malformed_success', 'pause', 'Die Segmentierung rekonstruiert den vorbereiteten Text nicht exakt.')
    }
    cursor = end
    ids.add(segment.segment_id)
  }
  if (cursor !== codePoints.length) {
    throw new AnalyticsApiError('malformed_success', 'pause', 'Die Segmentierung deckt den vorbereiteten Text nicht vollständig ab.')
  }
  return structuredClone(artifact)
}

export async function generateAnalytics(
  documentId: string,
  reflectionText: string,
  options: {
    fetcher?: typeof fetch
    timeoutMs?: number
  } = {},
): Promise<AnalyticsGenerationResult> {
  const body = validateAnalyticsPayload(documentId, reflectionText)
  const fetcher = options.fetcher ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_ANALYTICS_TIMEOUT_MS
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    let response: Response
    try {
      response = await fetcher(ANALYTICS_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      })
    } catch {
      throw new AnalyticsApiError(
        timedOut ? 'timeout' : 'transport_uncertain',
        'interrupted',
        timedOut
          ? 'Die Anfrage hat das Zeitlimit überschritten; ihr Ausgang ist ungewiss. Es wurde nichts automatisch wiederholt.'
          : 'Die Verbindung wurde unterbrochen; der Ausgang der Anfrage ist ungewiss. Es wurde nichts automatisch wiederholt.',
      )
    }

    if (response.status === 401) {
      throw new AnalyticsApiError('session_expired', 'pause', 'Die Anmeldung ist abgelaufen oder nicht aktiv. Lokal gespeicherte Arbeitsstände bleiben unverändert. Melden Sie sich erneut an und starten Sie die Anfrage nur ausdrücklich erneut.')
    }
    if (response.status === 403) {
      throw new AnalyticsApiError('access_denied', 'pause', 'Der Zugriff auf den Analysedienst ist nicht freigegeben. Lokal gespeicherte Arbeitsstände bleiben unverändert; die Anfrage wurde nicht wiederholt.')
    }

    let responseText: string
    try {
      responseText = await response.text()
    } catch {
      if (timedOut) {
        throw new AnalyticsApiError('timeout', 'interrupted', 'Die Antwort wurde nicht rechtzeitig vollständig empfangen; ihr Ausgang ist ungewiss.')
      }
      throw new AnalyticsApiError(
        'response_body_transport_uncertain',
        'interrupted',
        'Der Antwortkörper wurde während der Übertragung unterbrochen; der Ausgang ist ungewiss. Es wurde nichts automatisch wiederholt.',
      )
    }

    let responseBody: unknown
    try {
      responseBody = JSON.parse(responseText)
    } catch {
      if (!response.ok) {
        throw new AnalyticsApiError('malformed_error_response', 'pause', 'Der Analysedienst lieferte eine ungültige Fehlerantwort.')
      }
      throw new AnalyticsApiError('malformed_success', 'pause', 'Der Analysedienst lieferte keine gültige JSON-Antwort.')
    }

    if (!response.ok) {
      const code = typeof responseBody === 'object' && responseBody !== null
        ? (responseBody as { code?: unknown }).code
        : undefined
      const failure = typeof code === 'string' ? knownErrors.get(`${response.status}:${code}`) : undefined
      if (!failure) {
        throw new AnalyticsApiError('unknown_backend_error', 'pause', 'Der Analysedienst meldete einen nicht unterstützten Fehler. Die Warteschlange wurde angehalten.')
      }
      throw new AnalyticsApiError(failure.category, failure.disposition, failure.message)
    }

    const commit = response.headers.get('X-PReBi-Backend-Commit')
    if (!commit || !backendCommitPattern.test(commit)) {
      throw new AnalyticsApiError('provenance_unavailable', 'pause', 'Die Backend-Version fehlt oder ist ungültig; die Analyse wurde nicht übernommen.')
    }
    return {
      artifact: validateArtifact(responseBody, documentId, reflectionText),
      generationBackendCommit: commit,
    }
  } finally {
    clearTimeout(timer)
  }
}
