import {
  validateFeedbackArtifact,
  validateFeedbackGenerationRequest,
  type ConfirmedAnalyticsReference,
  type FeedbackCondition,
  type FeedbackGenerationArtifact,
  type FeedbackGenerationRequest,
} from './feedbackContracts'
import { getReflectionAnalyticsValidator } from './researchContracts'

export const FEEDBACK_ENDPOINT = '/api/v2/feedback'
export const MAX_FEEDBACK_BODY_BYTES = 2_411_745
export const MAX_FEEDBACK_TEXT_CODE_POINTS = 15_000
export const DEFAULT_FEEDBACK_TIMEOUT_MS = 240_000

const backendCommitPattern = /^[0-9a-f]{40}$/
const knownErrors = new Map([
  ['422:invalid_request', { category: 'invalid_request', disposition: 'continue' as const, message: 'Die Anfrage wurde vom Feedbackdienst abgelehnt.' }],
  ['502:invalid_feedback', { category: 'invalid_feedback', disposition: 'continue' as const, message: 'Die erzeugte Rückmeldung war ungültig.' }],
  ['502:provider_failure', { category: 'provider_failure', disposition: 'pause' as const, message: 'Der Feedbackdienst ist vorübergehend nicht verfügbar.' }],
  ['503:credentials_unavailable', { category: 'credentials_unavailable', disposition: 'pause' as const, message: 'Die Zugangsdaten des Feedbackdienstes sind nicht verfügbar.' }],
  ['503:tracing_configuration_error', { category: 'tracing_configuration_error', disposition: 'pause' as const, message: 'Die Datenschutzkonfiguration des Feedbackdienstes verhindert die Anfrage.' }],
  ['503:limiter_unavailable', { category: 'limiter_unavailable', disposition: 'pause' as const, message: 'Die Anfragesteuerung des Feedbackdienstes ist nicht verfügbar.' }],
  ['503:provenance_unavailable', { category: 'provenance_unavailable', disposition: 'pause' as const, message: 'Die Backend-Version konnte nicht verifiziert werden.' }],
  ['500:internal_error', { category: 'internal_error', disposition: 'pause' as const, message: 'Im Feedbackdienst ist ein interner Fehler aufgetreten.' }],
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

export type FeedbackFailureDisposition = 'continue' | 'pause' | 'interrupted'

export class FeedbackApiError extends Error {
  constructor(
    readonly category: string,
    readonly disposition: FeedbackFailureDisposition,
    message: string,
  ) {
    super(message)
    this.name = 'FeedbackApiError'
  }
}

export interface FeedbackGenerationResult {
  artifact: FeedbackGenerationArtifact
  generationBackendCommit: string
}

export function createFeedbackGenerationRequest(
  condition: FeedbackCondition,
  confirmedAnalytics: Record<string, unknown>,
  confirmedAnalyticsReference: ConfirmedAnalyticsReference,
): FeedbackGenerationRequest {
  const request = validateFeedbackGenerationRequest({
    condition,
    confirmed_analytics: confirmedAnalytics,
    confirmed_analytics_reference: confirmedAnalyticsReference,
  })
  const documentId = request.confirmed_analytics.document_id
  const documentText = request.confirmed_analytics.document_text
  const metadata = request.confirmed_analytics.metadata
  const validateAnalytics = getReflectionAnalyticsValidator()
  if (!validateAnalytics(request.confirmed_analytics)
    || request.confirmed_analytics.state !== 'confirmed'
    || typeof documentId !== 'string'
    || !documentId.trim()
    || typeof documentText !== 'string'
    || !documentText.trim()
    || request.confirmed_analytics.original_text !== documentText
    || Array.from(documentText).length > MAX_FEEDBACK_TEXT_CODE_POINTS
    || !isRecord(metadata)
    || metadata.schema_version !== '1.0.0'
    || metadata.codebook_version !== '0.1.0') {
    throw new FeedbackApiError('invalid_request', 'continue', 'Die bestätigte Analyse ist für diese Anfrage nicht geeignet.')
  }
  const body = JSON.stringify(request)
  assertFeedbackBodySize(body)
  return request
}

function assertFeedbackBodySize(body: string): void {
  if (new TextEncoder().encode(body).byteLength > MAX_FEEDBACK_BODY_BYTES) {
    throw new FeedbackApiError('invalid_request', 'continue', 'Die serialisierte Feedbackanfrage überschreitet das zulässige Größenlimit.')
  }
}

export function serializeFeedbackGenerationRequest(value: unknown): string {
  const body = JSON.stringify(validateFeedbackGenerationRequest(value))
  assertFeedbackBodySize(body)
  return body
}

export async function generateFeedback(
  condition: FeedbackCondition,
  confirmedAnalytics: Record<string, unknown>,
  confirmedAnalyticsReference: ConfirmedAnalyticsReference,
  options: {
    fetcher?: typeof fetch
    timeoutMs?: number
  } = {},
): Promise<FeedbackGenerationResult> {
  const request = createFeedbackGenerationRequest(condition, confirmedAnalytics, confirmedAnalyticsReference)
  const body = serializeFeedbackGenerationRequest(request)
  const documentId = request.confirmed_analytics.document_id
  if (typeof documentId !== 'string') throw new FeedbackApiError('invalid_request', 'continue', 'Die Reflexionskennung fehlt.')
  const fetcher = options.fetcher ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_FEEDBACK_TIMEOUT_MS
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    let response: Response
    try {
      response = await fetcher(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
      })
    } catch {
      throw new FeedbackApiError(
        timedOut ? 'timeout' : 'transport_uncertain',
        'interrupted',
        timedOut
          ? 'Die Anfrage hat das Zeitlimit überschritten; ihr Ausgang ist ungewiss. Es wurde nichts automatisch wiederholt.'
          : 'Die Verbindung wurde unterbrochen; der Ausgang ist ungewiss. Es wurde nichts automatisch wiederholt.',
      )
    }

    if (response.status === 401) {
      throw new FeedbackApiError('session_expired', 'pause', 'Die Anmeldung ist abgelaufen oder nicht aktiv. Lokal gespeicherte Arbeitsstände bleiben unverändert. Melden Sie sich erneut an und starten Sie die Anfrage nur ausdrücklich erneut.')
    }
    if (response.status === 403) {
      throw new FeedbackApiError('access_denied', 'pause', 'Der Zugriff auf den Feedbackdienst ist nicht freigegeben. Lokal gespeicherte Arbeitsstände bleiben unverändert; die Anfrage wurde nicht wiederholt.')
    }

    let responseText: string
    try {
      responseText = await response.text()
    } catch {
      throw new FeedbackApiError(
        timedOut ? 'timeout' : 'response_body_transport_uncertain',
        'interrupted',
        'Der Antwortkörper wurde nicht vollständig empfangen; der Ausgang ist ungewiss. Es wurde nichts automatisch wiederholt.',
      )
    }

    let responseBody: unknown
    try {
      responseBody = JSON.parse(responseText)
    } catch {
      throw new FeedbackApiError(
        response.ok ? 'malformed_success' : 'malformed_error_response',
        'pause',
        'Der Feedbackdienst lieferte eine ungültige JSON-Antwort.',
      )
    }

    if (!response.ok) {
      const code = typeof responseBody === 'object' && responseBody !== null
        ? (responseBody as { code?: unknown }).code
        : undefined
      const failure = typeof code === 'string' ? knownErrors.get(`${response.status}:${code}`) : undefined
      if (!failure) {
        throw new FeedbackApiError('unknown_backend_error', 'pause', 'Der Feedbackdienst meldete einen nicht unterstützten Fehler; die Warteschlange wurde angehalten.')
      }
      throw new FeedbackApiError(failure.category, failure.disposition, failure.message)
    }

    const commit = response.headers.get('X-PReBi-Backend-Commit')
    if (!commit || !backendCommitPattern.test(commit)) {
      throw new FeedbackApiError('provenance_unavailable', 'pause', 'Die Backend-Version fehlt oder ist ungültig; die Rückmeldung wurde nicht übernommen.')
    }
    let artifact: FeedbackGenerationArtifact
    try {
      artifact = validateFeedbackArtifact(responseBody, {
        condition,
        documentId,
        confirmedAnalyticsReference: request.confirmed_analytics_reference,
        confirmedAnalytics: request.confirmed_analytics,
        expectedBackendCommit: commit,
      })
    } catch {
      throw new FeedbackApiError('malformed_success', 'pause', 'Die erfolgreiche Feedbackantwort konnte nicht sicher validiert werden.')
    }
    return { artifact, generationBackendCommit: commit }
  } finally {
    clearTimeout(timer)
  }
}
