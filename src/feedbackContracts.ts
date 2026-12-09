import Ajv2020 from 'ajv/dist/2020.js'
import type { ValidateFunction } from 'ajv'
import addFormats from 'ajv-formats'
import feedbackArtifactSchema10 from '../schemas/g1.1/feedback-generation-1.0.0.schema.json'
import feedbackArtifactSchema11 from '../schemas/g1.1/feedback-generation-1.1.0.schema.json'
import { canonicalJson } from './ratingValidation'
import { isDemoBuild } from './demoMode'

export type FeedbackCondition = 'G1' | 'G1.1'

export interface ConfirmedAnalyticsReference {
  type: 'analytics'
  revision: 0
  state: 'confirmed'
  confirmed_at: string
}

export interface FeedbackGenerationRequest {
  condition: FeedbackCondition
  confirmed_analytics: Record<string, unknown>
  confirmed_analytics_reference: ConfirmedAnalyticsReference
}

export interface FeedbackGenerationArtifact {
  schema_version: '1.1.0'
  document_id: string
  confirmed_analytics_reference: ConfirmedAnalyticsReference
  output: {
    evidence_synthesis: Array<Record<string, unknown>>
    assessment: { component_assessments: Array<Record<string, unknown>> }
    feedback: Record<string, unknown>
  }
  provenance: {
    run_id: string
    generation_timestamp: string
    condition: FeedbackCondition
    model_name: string
    generation_parameters: Record<string, unknown>
    prompt_components: Array<{ artifact_id: string; version: string; sha256: string }>
    rendered_prompt_sha256: string
    rubric_id: string
    rubric_version: string
    rubric_artifact_sha256: string
    pipeline_version: string
    backend_commit: string
    attempt_count: number
  }
}

export interface EditableFeedbackContent {
  assessment: {
    component_assessments: Array<{
      dimension_id: 'SW' | 'UA' | 'HA'
      band: number
      justification: string
      evidence_segment_ids: string[]
      intermediate_score_explanation?: string | null
    }>
  }
  feedback: Partial<Record<'strengths' | 'weaknesses' | 'suggestions', Array<{
    message: string
    evidence_segment_ids?: string[]
  }>>>
}

export interface FeedbackArtifactContext {
  condition: FeedbackCondition
  documentId: string
  confirmedAnalyticsReference: ConfirmedAnalyticsReference
  confirmedAnalytics: Record<string, unknown>
  expectedBackendCommit?: string
  allowSyntheticCommit?: boolean
}

export interface FeedbackPairComparison {
  complete: boolean
  comparable: boolean
  reasons: string[]
}

const ajv2020 = new Ajv2020({ allErrors: true, strictSchema: false })
addFormats(ajv2020)

let validator10: ValidateFunction | undefined
let validator11: ValidateFunction | undefined

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function compileArtifactValidator(version: '1.0.0' | '1.1.0'): ValidateFunction {
  if (version === '1.0.0') {
    validator10 ??= ajv2020.compile(feedbackArtifactSchema10)
    return validator10
  }
  validator11 ??= ajv2020.compile(feedbackArtifactSchema11)
  return validator11
}

export function getFeedbackArtifactValidator(version: '1.0.0' | '1.1.0' = '1.1.0'): ValidateFunction {
  return compileArtifactValidator(version)
}

export function isUtcTimestamp(value: unknown): value is string {
  if (typeof value !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return false
  const canonical = parsed.toISOString()
  return canonical === value || canonical.replace(/\.000Z$/, 'Z') === value
}

export function isGenerationUtcTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/.exec(value)
  if (!match || match[1].startsWith('0000-')) return false
  const milliseconds = (match[2] ?? '').padEnd(3, '0').slice(0, 3)
  return isUtcTimestamp(`${match[1]}.${milliseconds}Z`)
}

function isConfirmedAnalyticsReference(value: unknown): value is ConfirmedAnalyticsReference {
  return isRecord(value)
    && canonicalJson(Object.keys(value).sort()) === canonicalJson(['confirmed_at', 'revision', 'state', 'type'])
    && value.type === 'analytics'
    && value.revision === 0
    && value.state === 'confirmed'
    && isUtcTimestamp(value.confirmed_at)
}

export function validateConfirmedAnalyticsReference(value: unknown): ConfirmedAnalyticsReference {
  requireThat(isConfirmedAnalyticsReference(value),
  'Confirmed analytics reference is invalid.')
  return structuredClone(value)
}

export function validateFeedbackGenerationRequest(value: unknown): FeedbackGenerationRequest {
  requireThat(isRecord(value), 'Feedback generation request must be an object.')
  const keys = Object.keys(value).sort()
  requireThat(canonicalJson(keys) === canonicalJson([
    'condition',
    'confirmed_analytics',
    'confirmed_analytics_reference',
  ].sort()), 'Feedback generation request contains unsupported fields.')
  requireThat(value.condition === 'G1' || value.condition === 'G1.1', 'Feedback generation condition is unsupported.')
  requireThat(isRecord(value.confirmed_analytics), 'Confirmed analytics must be an object.')
  const reference = validateConfirmedAnalyticsReference(value.confirmed_analytics_reference)
  return {
    condition: value.condition,
    confirmed_analytics: structuredClone(value.confirmed_analytics),
    confirmed_analytics_reference: reference,
  }
}

function assertText(value: unknown, message: string): asserts value is string {
  requireThat(typeof value === 'string' && value.trim().length > 0, message)
}

function assertEvidenceIds(value: unknown, knownIds: Set<string>, message: string): asserts value is string[] {
  requireThat(Array.isArray(value), message)
  const seen = new Set<string>()
  for (const id of value) {
    requireThat(typeof id === 'string' && knownIds.has(id) && !seen.has(id), message)
    seen.add(id)
  }
}

function expectedPromptComponents(condition: FeedbackCondition): Array<{ artifact_id: string; version: string }> {
  return condition === 'G1'
    ? [{ artifact_id: 'generation', version: '3.0.0' }]
    : [
        { artifact_id: 'generation', version: '3.0.0' },
        { artifact_id: 'generation_g11_confirmed_analytics', version: '1.0.0' },
      ]
}

function validateArtifactSemantics(value: Record<string, unknown>, context: FeedbackArtifactContext): FeedbackGenerationArtifact {
  const validate = compileArtifactValidator('1.1.0')
  requireThat(validate(value), `Invalid FeedbackGenerationArtifact v1.1.0: ${ajv2020.errorsText(validate.errors)}`)
  const artifact = value as unknown as FeedbackGenerationArtifact
  const provenance = artifact.provenance
  const reference = validateConfirmedAnalyticsReference(artifact.confirmed_analytics_reference)
  const sourceReference = validateConfirmedAnalyticsReference(context.confirmedAnalyticsReference)
  requireThat(artifact.document_id === context.documentId, 'Feedback document_id does not match the locked reflection.')
  requireThat(canonicalJson(reference) === canonicalJson(sourceReference), 'Feedback analytics reference does not match the locked reference.')
  requireThat(provenance.condition === context.condition, 'Feedback condition does not match the requested condition.')
  requireThat(isGenerationUtcTimestamp(provenance.generation_timestamp), 'Feedback generation timestamp must be UTC.')
  requireThat(context.allowSyntheticCommit || provenance.backend_commit !== '0'.repeat(40)
    || (isDemoBuild && provenance.model_name === 'synthetic-fixture-model-no-provider'
      && provenance.generation_parameters.fixture_mode === 'synthetic-no-provider'),
    'Synthetic backend commit sentinel is not valid generation evidence.')
  if (context.expectedBackendCommit !== undefined) {
    requireThat(provenance.backend_commit === context.expectedBackendCommit,
      'Feedback backend commit does not match the response header.')
  }

  const analyticsDocumentId = context.confirmedAnalytics.document_id
  const analyticsText = context.confirmedAnalytics.document_text
  const metadata = context.confirmedAnalytics.metadata
  const segments = context.confirmedAnalytics.segments
  requireThat(analyticsDocumentId === context.documentId
    && thisIsConfirmedAnalytics(context.confirmedAnalytics)
    && isRecord(metadata)
    && metadata.schema_version === '1.0.0'
    && metadata.codebook_version === '0.1.0'
    && typeof analyticsText === 'string'
    && analyticsText.trim().length > 0
    && Array.from(analyticsText).length <= 15_000
    && Array.isArray(segments),
  'Locked confirmed analytics is unsupported or does not match the reflection.')
  const knownIds = new Set<string>()
  for (const segment of segments) {
    requireThat(isRecord(segment) && typeof segment.segment_id === 'string' && !knownIds.has(segment.segment_id),
      'Locked analytics segment identifiers are invalid.')
    knownIds.add(segment.segment_id)
  }
  requireThat(knownIds.size > 0, 'Locked analytics must contain at least one segment.')

  const components = provenance.prompt_components
  const expectedComponents = expectedPromptComponents(context.condition)
  requireThat(canonicalJson(components.map(({ artifact_id, version }) => ({ artifact_id, version })))
    === canonicalJson(expectedComponents), 'Feedback prompt components do not match the approved condition composition.')

  const dimensions = ['SW', 'UA', 'HA']
  const synthesis = artifact.output.evidence_synthesis
  const assessments = artifact.output.assessment.component_assessments
  requireThat(synthesis.length === dimensions.length
    && assessments.length === dimensions.length
    && new Set(synthesis.map(item => item.dimension_id)).size === dimensions.length
    && new Set(assessments.map(item => item.dimension_id)).size === dimensions.length
    && dimensions.every(dimension => synthesis.some(item => item.dimension_id === dimension)
      && assessments.some(item => item.dimension_id === dimension)),
  'Feedback must contain exactly one synthesis and assessment for SW, UA and HA.')

  for (const dimension of synthesis) {
    for (const field of ['demonstrated_depth', 'development', 'integrative_coherence', 'limitations', 'uncertainty']) {
      const claims = dimension[field]
      requireThat(Array.isArray(claims), 'Feedback synthesis fields are invalid.')
      for (const claim of claims) {
        requireThat(isRecord(claim), 'Feedback synthesis claim is invalid.')
        assertText(claim.interpretation, 'Feedback synthesis interpretation must not be blank.')
        assertEvidenceIds(claim.evidence_refs, knownIds, 'Feedback synthesis evidence references must be known and unique.')
      }
    }
  }
  for (const assessment of assessments) {
    assertText(assessment.justification, 'Feedback assessment justification must not be blank.')
    requireThat(typeof assessment.band === 'number'
      && Number.isFinite(assessment.band)
      && assessment.band >= 0
      && assessment.band <= 3
      && Number.isInteger(assessment.band * 2),
    'Feedback assessment score must use an allowed half-step from 0 to 3.')
    const intermediate = assessment.intermediate_score_explanation
    if (Number.isInteger(assessment.band)) {
      requireThat(intermediate == null, 'Integer feedback scores must not have intermediate explanations.')
    } else {
      assertText(intermediate, 'Half-step feedback scores require an intermediate explanation.')
    }
    assertEvidenceIds(assessment.evidence_segment_ids, knownIds, 'Assessment evidence references must be known and unique.')
  }

  let qualitativeCount = 0
  for (const category of ['strengths', 'weaknesses', 'suggestions']) {
    const points = artifact.output.feedback[category]
    if (points === undefined) continue
    requireThat(Array.isArray(points), 'Qualitative feedback category is invalid.')
    for (const point of points) {
      requireThat(isRecord(point), 'Qualitative feedback point is invalid.')
      assertText(point.message, 'Qualitative feedback message must not be blank.')
      if (point.evidence_segment_ids !== undefined) {
        assertEvidenceIds(point.evidence_segment_ids, knownIds, 'Qualitative feedback evidence references must be known and unique.')
      }
      qualitativeCount++
    }
  }
  requireThat(qualitativeCount > 0, 'Feedback must contain at least one qualitative item.')
  return structuredClone(artifact)
}

function thisIsConfirmedAnalytics(value: Record<string, unknown>): boolean {
  return value.state === 'confirmed'
}

export function validateFeedbackArtifact(value: unknown, context: FeedbackArtifactContext): FeedbackGenerationArtifact {
  requireThat(isRecord(value), 'Feedback artifact must be an object.')
  return validateArtifactSemantics(value, context)
}

export function isHistoricalFeedbackArtifact(value: unknown): boolean {
  if (!isRecord(value) || value.schema_version !== '1.0.0') return false
  const validate = compileArtifactValidator('1.0.0')
  if (!validate(value)) return false
  const provenance = value.provenance
  return isRecord(provenance)
    && provenance.condition === 'G1.1'
    && isGenerationUtcTimestamp(provenance.generation_timestamp)
    && typeof provenance.backend_commit === 'string'
    && /^[0-9a-f]{40}$/.test(provenance.backend_commit)
}

export function projectEditableFeedbackContent(artifact: FeedbackGenerationArtifact): EditableFeedbackContent {
  return structuredClone({
    assessment: artifact.output.assessment,
    feedback: artifact.output.feedback,
  }) as EditableFeedbackContent
}

export function validateEditableFeedbackContent(
  value: unknown,
  _artifact: FeedbackGenerationArtifact,
  confirmedAnalytics: Record<string, unknown>,
): EditableFeedbackContent {
  requireThat(isRecord(value) && isRecord(value.assessment) && isRecord(value.feedback),
    'Editable feedback content must contain assessment and feedback objects.')
  const knownIds = new Set<string>()
  const segments = confirmedAnalytics.segments
  requireThat(Array.isArray(segments), 'Confirmed analytics segments are invalid.')
  for (const segment of segments) {
    requireThat(isRecord(segment) && typeof segment.segment_id === 'string', 'Confirmed analytics segment identifier is invalid.')
    knownIds.add(segment.segment_id)
  }

  const assessments = value.assessment.component_assessments
  requireThat(Array.isArray(assessments)
    && assessments.length === 3
    && new Set(assessments.map(item => isRecord(item) ? item.dimension_id : undefined)).size === 3,
  'Editable assessment must contain exactly one SW, UA and HA dimension.')
  for (const assessment of assessments) {
    requireThat(isRecord(assessment)
      && (assessment.dimension_id === 'SW' || assessment.dimension_id === 'UA' || assessment.dimension_id === 'HA')
      && typeof assessment.band === 'number'
      && Number.isFinite(assessment.band)
      && assessment.band >= 0
      && assessment.band <= 3
      && Number.isInteger(assessment.band * 2),
    'Editable assessment must use exactly one SW, UA and HA with finite half-step scores from 0 to 3.')
    requireThat(typeof assessment.justification === 'string', 'Editable justifications must be strings.')
    assertEvidenceIds(assessment.evidence_segment_ids, knownIds, 'Editable assessment evidence must be known and unique.')
    if (assessment.intermediate_score_explanation !== undefined && assessment.intermediate_score_explanation !== null) {
      requireThat(typeof assessment.intermediate_score_explanation === 'string',
        'Editable intermediate explanations must be strings or null.')
    }
  }

  const feedback = value.feedback
  const allowedCategories = ['strengths', 'weaknesses', 'suggestions']
  requireThat(Object.keys(feedback).every(key => allowedCategories.includes(key)),
    'Editable feedback contains an unsupported category.')
  for (const category of allowedCategories) {
    const points = feedback[category]
    if (points === undefined) continue
    requireThat(Array.isArray(points), 'Editable qualitative categories must be arrays.')
    for (const point of points) {
      requireThat(isRecord(point) && typeof point.message === 'string',
        'Editable qualitative messages must be strings.')
      if (point.evidence_segment_ids !== undefined) {
        assertEvidenceIds(point.evidence_segment_ids, knownIds, 'Editable qualitative evidence must be known and unique.')
      }
    }
  }
  return structuredClone(value) as unknown as EditableFeedbackContent
}

export function compareFeedbackPair(
  g1: FeedbackGenerationArtifact | null,
  g11: FeedbackGenerationArtifact | null,
): FeedbackPairComparison {
  if (!g1 || !g11) {
    return {
      complete: false,
      comparable: false,
      reasons: ['missing_condition'],
    }
  }
  const reasons: string[] = []
  const left = g1.provenance
  const right = g11.provenance
  if (left.condition !== 'G1' || right.condition !== 'G1.1') reasons.push('condition_mismatch')
  if (left.run_id === right.run_id) reasons.push('run_id_collision')
  if (g1.schema_version !== '1.1.0' || g11.schema_version !== '1.1.0') reasons.push('schema_mismatch')
  if ((left.backend_commit === '0'.repeat(40) || right.backend_commit === '0'.repeat(40))
    && !(isDemoBuild && left.backend_commit === '0'.repeat(40) && right.backend_commit === '0'.repeat(40)
      && left.model_name === 'synthetic-fixture-model-no-provider' && right.model_name === left.model_name
      && left.generation_parameters.fixture_mode === 'synthetic-no-provider'
      && right.generation_parameters.fixture_mode === 'synthetic-no-provider')) reasons.push('synthetic_provenance')
  if (g1.document_id !== g11.document_id
    || canonicalJson(g1.confirmed_analytics_reference) !== canonicalJson(g11.confirmed_analytics_reference)) {
    reasons.push('source_mismatch')
  }
  if (left.model_name !== right.model_name
    || canonicalJson(left.generation_parameters) !== canonicalJson(right.generation_parameters)
    || left.rubric_id !== right.rubric_id
    || left.rubric_version !== right.rubric_version
    || left.rubric_artifact_sha256 !== right.rubric_artifact_sha256
    || left.prompt_components[0]?.artifact_id !== right.prompt_components[0]?.artifact_id
    || left.prompt_components[0]?.version !== right.prompt_components[0]?.version
    || left.prompt_components[0]?.sha256 !== right.prompt_components[0]?.sha256
    || left.pipeline_version !== right.pipeline_version
    || left.backend_commit !== right.backend_commit) {
    reasons.push('configuration_mismatch')
  }
  return { complete: true, comparable: reasons.length === 0, reasons }
}
