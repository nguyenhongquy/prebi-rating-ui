import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import sessionSchema from '../schemas/g1.1/research-session-1.4.0.schema.json'
import { getFeedbackArtifactValidator, isUtcTimestamp } from './feedbackContracts'
import type { ResearchEventType, WorkspaceExport } from './researchContracts'
import { isDemoBuild } from './demoMode'

const ajv = new Ajv({ strictSchema: false })
addFormats(ajv)
const editableFeedback = ajv.compile({
  $defs: sessionSchema.$defs,
  $ref: '#/$defs/editableFeedbackContent',
})

// Registry evidence and update procedure are recorded in the WP4 implementation report.
const analyticsModelIdentifiers = new Set(['gemini-3.5-flash-lite'])
const analyticsSourceVersions = new Set(['gemini-3.5-flash-lite', '0.1.0', '0.2.0'])
const analyticsPromptVersions = new Set(['1.0.0', '1.1.0', '1.2.0'])
const analyticsSchemaVersions = new Set(['1.0.0'])
const analyticsCodebookVersions = new Set(['0.1.0', '0.2.0'])
const feedbackModelNames = new Set(['gemini-3.5-flash-lite'])
const feedbackPromptVersions = new Map<string, readonly string[]>([
  ['generation', ['3.0.0']],
  ['generation_g11_confirmed_analytics', ['1.0.0']],
])

const errorCategories = new Set([
  'invalid_request', 'invalid_analytics', 'invalid_feedback', 'provider_failure',
  'credentials_unavailable', 'limiter_unavailable', 'tracing_configuration_error',
  'provenance_unavailable', 'internal_error', 'unknown_error', 'unknown_backend_error',
  'timeout', 'transport_uncertain', 'response_body_transport_uncertain',
  'malformed_success', 'malformed_error_response', 'dispatch_guard_failed', 'consent_withdrawn',
])
const triggers = new Set([
  'field_blur', 'item_added', 'item_removed', 'evidence_changed', 'session_switched',
  'approved', 'rejected', 'component_reset', 'finalization_prepared',
])
const rejectionCodes = new Set([
  'CONTENT_ERROR', 'REFLECTION_REFERENCE', 'PEDAGOGICAL_FIT', 'TOO_GENERAL', 'REVISION_EFFORT', 'OTHER',
])
const eventFields: Record<ResearchEventType, readonly string[]> = {
  reflection_prepared: ['preparation_method'],
  analytics_requested: ['attempt_id'],
  analytics_succeeded: ['attempt_id'],
  analytics_failed: ['attempt_id', 'safe_error_category'],
  analytics_interrupted: ['attempt_id'],
  analytics_confirmed: [],
  analytics_rejected: [],
  feedback_requested: ['attempt_id', 'condition', 'confirmed_analytics_reference'],
  feedback_succeeded: ['attempt_id', 'condition'],
  feedback_failed: ['attempt_id', 'condition', 'safe_error_category'],
  feedback_interrupted: ['attempt_id', 'condition'],
  feedback_revision_recorded: ['feedback_revision', 'trigger'],
  feedback_approved: ['feedback_revision', 'condition', 'generation_run_id', 'artifact'],
  feedback_rejected: ['feedback_revision', 'condition', 'generation_run_id', 'artifact', 'reason_codes'],
  feedback_comparison_assigned: ['display_order'],
  paired_feedback_evaluation_resolved: ['status'],
  feedback_condition_selected: ['label', 'condition', 'generation_run_id'],
  evaluation_submitted: ['questionnaire_id', 'questionnaire_version', 'artifact'],
  evaluation_updated: ['questionnaire_id', 'questionnaire_version', 'artifact'],
  evaluation_skipped: ['questionnaire_id', 'questionnaire_version', 'artifact'],
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export class WorkspaceExportEligibilityError extends Error {
  constructor(code: string, sessionId: string, path: string) {
    super(`Export aus Datenschutzgründen blockiert (${code}): Sitzung ${sessionId}, ${path}.`)
    this.name = 'WorkspaceExportEligibilityError'
  }
}

function validateParameters(value: unknown, reject: (path: string) => never, path: string): void {
  if (!isRecord(value)) return reject(path)
  for (const [key, parameter] of Object.entries(value)) {
    if (key === 'temperature' || key === 'top_p') {
      if (typeof parameter !== 'number' || !Number.isFinite(parameter)
        || parameter < 0 || parameter > (key === 'temperature' ? 2 : 1)) reject(`${path}.${key}`)
    } else if (key === 'top_k' || key === 'max_output_tokens' || key === 'seed') {
      if (!Number.isSafeInteger(parameter) || (key !== 'seed' && (parameter as number) <= 0)) reject(`${path}.${key}`)
    } else {
      reject(`${path}.[unbekannt]`)
    }
  }
}

function validateFeedbackProvenance(value: unknown, reject: (path: string) => never, path: string): void {
  if (!isRecord(value)) return reject(path)
  const synthetic = isDemoBuild && value.model_name === 'synthetic-fixture-model-no-provider'
    && value.backend_commit === '0'.repeat(40)
    && isRecord(value.generation_parameters)
    && Object.keys(value.generation_parameters).length === 1
    && value.generation_parameters.fixture_mode === 'synthetic-no-provider'
  if (!synthetic) {
    if (typeof value.model_name !== 'string' || !feedbackModelNames.has(value.model_name)) reject(`${path}.model_name`)
    validateParameters(value.generation_parameters, reject, `${path}.generation_parameters`)
  }
  if (value.rubric_id !== 'unterrichtsreflexion-expert') reject(`${path}.rubric_id`)
  if (value.rubric_version !== '1.3.0') reject(`${path}.rubric_version`)
  if (value.pipeline_version !== '2.0.0') reject(`${path}.pipeline_version`)
  if (!Array.isArray(value.prompt_components)) return reject(`${path}.prompt_components`)
  for (const [index, component] of value.prompt_components.entries()) {
    const componentPath = `${path}.prompt_components[${index}]`
    if (!isRecord(component)) return reject(componentPath)
    const versions = typeof component.artifact_id === 'string' ? feedbackPromptVersions.get(component.artifact_id) : undefined
    if (!versions) return reject(`${componentPath}.artifact_id`)
    if (typeof component.version !== 'string' || !versions.includes(component.version)) reject(`${componentPath}.version`)
  }
}

function validateHistoricalFeedback(value: unknown, reject: (path: string) => never, path: string): void {
  if (value === undefined || value === null) return
  if (!isRecord(value)) return reject(path)
  const version = value.schema_version
  if ((version === '1.0.0' || version === '1.1.0') && getFeedbackArtifactValidator(version)(value)) {
    validateFeedbackProvenance(value.provenance, reject, `${path}.provenance`)
    return
  }
  if (editableFeedback(value)) return
  reject(path)
}

function validateEventDetails(value: unknown, type: ResearchEventType, reject: (path: string) => never, path: string): void {
  if (value === null || value === undefined) return
  if (!isRecord(value)) return reject(path)
  const closed = (object: unknown, keys: readonly string[], field: string): Record<string, unknown> => {
    if (!isRecord(object)) return reject(field)
    if (Object.keys(object).some(key => !keys.includes(key))) return reject(`${field}.[unbekannt]`)
    return object
  }
  closed(value, eventFields[type], path)
  for (const [key, item] of Object.entries(value)) {
    const field = `${path}.${key}`
    if (key === 'confirmed_analytics_reference') {
      const ref = closed(item, ['type', 'revision', 'state', 'confirmed_at'], field)
      if (ref.type !== 'analytics' || ref.revision !== 0 || ref.state !== 'confirmed' || !isUtcTimestamp(ref.confirmed_at)) reject(field)
    } else if (key === 'artifact') {
      const ref = closed(item, ['type', 'revision', 'condition', 'generation_run_id'], field)
      if ((ref.type !== 'analytics' && ref.type !== 'feedback')
        || !Number.isSafeInteger(ref.revision) || (ref.revision as number) < 0
        || (ref.condition !== undefined && ref.condition !== 'G1' && ref.condition !== 'G1.1')
        || (ref.generation_run_id !== undefined && (typeof ref.generation_run_id !== 'string'
          || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(ref.generation_run_id)))) reject(field)
    } else if (key === 'display_order') {
      const order = closed(item, ['A', 'B'], field)
      if (!((order.A === 'G1' && order.B === 'G1.1') || (order.A === 'G1.1' && order.B === 'G1'))) reject(field)
    } else if (key === 'reason_codes') {
      if (!Array.isArray(item) || item.some(code => typeof code !== 'string' || !rejectionCodes.has(code))) reject(field)
    } else if (key === 'preparation_method') {
      if (item !== 'manual') reject(field)
    } else if (key === 'trigger') {
      if (typeof item !== 'string' || !triggers.has(item)) reject(field)
    } else if (key === 'safe_error_category') {
      if (item !== null && (typeof item !== 'string' || !errorCategories.has(item))) reject(field)
    } else if (key === 'attempt_id' || key === 'generation_run_id') {
      if (typeof item !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(item)) reject(field)
    } else if (key === 'condition') {
      if (item !== 'G1' && item !== 'G1.1') reject(field)
    } else if (key === 'feedback_revision') {
      if (!Number.isSafeInteger(item) || (item as number) < 0) reject(field)
    } else if (key === 'status') {
      if (item !== 'submitted' && item !== 'skipped') reject(field)
    } else if (key === 'label') {
      if (item !== 'A' && item !== 'B') reject(field)
    } else if (key === 'questionnaire_id') {
      if (item !== 'analytics_review' && item !== 'feedback_baseline' && item !== 'feedback_final') reject(field)
    } else if (key === 'questionnaire_version') {
      if (item !== '1.0.0' && item !== '1.1.0') reject(field)
    }
  }
}

export function validateWorkspaceExportEligibility(workspace: WorkspaceExport): void {
  for (const session of workspace.sessions) {
    const reject = (path: string): never => {
      throw new WorkspaceExportEligibilityError('WP4_PRIVACY', session.session_id, path)
    }
    const analytics = session.analytics
    if (analytics?.uncertainty_explanations && Object.keys(analytics.uncertainty_explanations).length) reject('analytics.uncertainty_explanations')
    if (analytics?.segment_edit_history?.length) reject('analytics.segment_edit_history')
    if (analytics) {
      if (!analyticsSourceVersions.has(analytics.source_model_version)
        && !(isDemoBuild && analytics.source_model_version === 'synthetic-demo-no-provider'
          && analytics.generation_backend_commit === '0'.repeat(40))) reject('analytics.source_model_version')
      for (const [name, artifact] of [['original', analytics.original], ['reviewed', analytics.reviewed]] as const) {
        if (artifact == null) continue
        if (!isRecord(artifact)) return reject(`analytics.${name}.metadata`)
        const metadata = artifact.metadata
        if (!isRecord(metadata)) return reject(`analytics.${name}.metadata`)
        if (typeof metadata.schema_version !== 'string' || !analyticsSchemaVersions.has(metadata.schema_version)) {
          reject(`analytics.${name}.metadata.schema_version`)
        }
        if (typeof metadata.codebook_version !== 'string' || !analyticsCodebookVersions.has(metadata.codebook_version)) {
          reject(`analytics.${name}.metadata.codebook_version`)
        }
        if ((typeof metadata.model_identifier !== 'string' || !analyticsModelIdentifiers.has(metadata.model_identifier))
          && !(isDemoBuild && metadata.model_identifier === 'synthetic-demo-no-provider'
            && analytics.generation_backend_commit === '0'.repeat(40))) {
          reject(`analytics.${name}.metadata.model_identifier`)
        }
        if (typeof metadata.prompt_version !== 'string' || !analyticsPromptVersions.has(metadata.prompt_version)) {
          reject(`analytics.${name}.metadata.prompt_version`)
        }
      }
    }
    const requests = [
      ['analytics_request', session.analytics_request],
      ['feedback_request', session.feedback_request],
      ...(session.feedback?.format === 'paired_document_generation'
        ? [['feedback.conditions.G1.request', session.feedback.conditions.G1.request],
            ['feedback.conditions.G1.1.request', session.feedback.conditions['G1.1'].request]] as const
        : []),
    ] as const
    for (const [path, request] of requests) {
      if (request?.safe_error_category != null && !errorCategories.has(request.safe_error_category)) reject(`${path}.safe_error_category`)
    }
    const feedback = session.feedback
    if (feedback?.format === 'paired_document_generation') {
      for (const condition of ['G1', 'G1.1'] as const) {
        const original = feedback.conditions[condition].original
        if (original) validateFeedbackProvenance(original.provenance, reject, `feedback.conditions.${condition}.original.provenance`)
      }
    } else if (feedback) {
      validateHistoricalFeedback(feedback.original, reject, 'feedback.original')
      validateHistoricalFeedback(feedback.draft, reject, 'feedback.draft')
      for (const [index, revision] of (feedback.revisions ?? []).entries()) {
        validateHistoricalFeedback(revision.feedback, reject, `feedback.revisions[${index}].feedback`)
      }
    }
    for (const [index, event] of session.events.entries()) {
      validateEventDetails(event.details, event.type, path => reject(`${path} (${event.type})`), `events[${index}].details`)
    }
  }
}
