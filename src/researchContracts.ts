/**
 * G1.1 Research Session Data Contracts
 * 
 * Frontend-owned contracts for autonomous lecturer work across multiple reflections.
 * - ReflectionBundle: Container for prepared reflection inputs
 * - ResearchSession: Single lecturer-reflection pair with lifecycle, analytics, feedback, and research events
 * - WorkspaceExport: Unified JSON export for research submission and recovery
 * 
 * Features:
 * - Automatic UUID v4 identifiers for sessions and reflections
 * - Versioned JSON Schemas with strict validation
 * - Semantic research events and optional evaluations
 * - Immutable prepared baseline and original analytics
 * - Revision snapshots for feedback with structured triggers
 * - Domain transitions with locking for analytics and feedback
 * - Validated restoration with conflict detection
 */

import Ajv from 'ajv'
import type { ValidateFunction } from 'ajv'
import addFormats from 'ajv-formats'
import { canonicalJson } from './ratingValidation'
import reflectionBundleSchema from '../schemas/g1.1/reflection-bundle-1.0.0.schema.json'
import reflectionAnalyticsSchema from '../schemas/g1.1/reflection-analytics-1.0.0.schema.json'
import researchSessionSchema from '../schemas/g1.1/research-session-1.0.0.schema.json'
import workspaceExportSchema from '../schemas/g1.1/workspace-export-1.0.0.schema.json'
import researchSessionSchema11 from '../schemas/g1.1/research-session-1.1.0.schema.json'
import workspaceExportSchema11 from '../schemas/g1.1/workspace-export-1.1.0.schema.json'
import researchSessionSchema12 from '../schemas/g1.1/research-session-1.2.0.schema.json'
import workspaceExportSchema12 from '../schemas/g1.1/workspace-export-1.2.0.schema.json'
import researchSessionSchema13 from '../schemas/g1.1/research-session-1.3.0.schema.json'
import workspaceExportSchema13 from '../schemas/g1.1/workspace-export-1.3.0.schema.json'
import researchSessionSchema14 from '../schemas/g1.1/research-session-1.4.0.schema.json'
import workspaceExportSchema14 from '../schemas/g1.1/workspace-export-1.4.0.schema.json'
import workspaceExportSchema15 from '../schemas/g1.1/workspace-export-1.5.0.schema.json'
import { defaultFeedbackLetterConfiguration, parseFeedbackLetterConfiguration, type FeedbackLetterConfiguration } from './feedbackLetterConfiguration'
import { projectAnnotatedStudentFeedback } from './studentFeedbackProjection'
import {
  compareFeedbackPair,
  projectEditableFeedbackContent,
  validateEditableFeedbackContent,
  validateFeedbackArtifact,
  validateConfirmedAnalyticsReference,
  type ConfirmedAnalyticsReference,
  type EditableFeedbackContent,
  type FeedbackCondition,
  type FeedbackGenerationArtifact,
} from './feedbackContracts'
import analyticsReviewQuestionnaire from '../questionnaires/g1.1/analytics-review-1.0.0.json'
import analyticsReviewQuestionnaire11 from '../questionnaires/g1.1/analytics-review-1.1.0.json'
import feedbackBaselineQuestionnaire from '../questionnaires/g1.1/feedback-baseline-1.0.0.json'
import feedbackFinalQuestionnaire from '../questionnaires/g1.1/feedback-final-1.0.0.json'

// ============================================================================
// Types
// ============================================================================

export type ReflectionId = string & { readonly __brand: 'ReflectionId' }
export type SessionId = string & { readonly __brand: 'SessionId' }
export type BundleId = string & { readonly __brand: 'BundleId' }
export type LecturerId = string & { readonly __brand: 'LecturerId' }

export interface Reflection {
  reflection_id: ReflectionId
  reflection_label: string // Matches /^R\d{3,}$/
  prepared_text: string
}

export interface ReflectionBundle {
  kind: 'prebi_reflection_bundle'
  schema_version: '1.0.0'
  bundle_id: BundleId
  created_at: string // ISO 8601 UTC
  reflections: Reflection[]
}

export type SessionStage = 'prepared' | 'analytics_review' | 'analytics_confirmed' | 'analytics_rejected' | 'feedback_review' | 'approved' | 'feedback_rejected'
export type RequestState = 'idle' | 'pending' | 'succeeded' | 'failed' | 'interrupted'
export type RejectionReasonCode = 'CONTENT_ERROR' | 'REFLECTION_REFERENCE' | 'PEDAGOGICAL_FIT' | 'TOO_GENERAL' | 'REVISION_EFFORT' | 'OTHER'
export interface TechnicalRequestState {
  state: RequestState
  attempt_id: string | null
  started_at: string | null
  finished_at: string | null
  safe_error_category: string | null
}
export type FeedbackRevisionTrigger = 'field_blur' | 'item_added' | 'item_removed' | 'evidence_changed' | 'session_switched' | 'approved' | 'rejected'
export type EvaluationStatus = 'draft' | 'submitted' | 'skipped'
export type QuestionnaireId = 'analytics_review' | 'feedback_baseline' | 'feedback_final'
export type ArtifactType = 'analytics' | 'feedback'
export type RejectionReason = 'Inhaltlich fehlerhaft' | 'Unzureichender Bezug zur Reflexion' | 'Pädagogisch nicht angemessen' | 'Zu allgemein oder wenig hilfreich' | 'Zu hoher Überarbeitungsaufwand' | 'Sonstiges'

export type ResearchEventType = 
  | 'reflection_prepared'
  | 'analytics_requested'
  | 'analytics_succeeded'
  | 'analytics_failed'
  | 'analytics_interrupted'
  | 'analytics_confirmed'
  | 'analytics_rejected'
  | 'feedback_requested'
  | 'feedback_succeeded'
  | 'feedback_failed'
  | 'feedback_interrupted'
  | 'feedback_revision_recorded'
  | 'feedback_approved'
  | 'feedback_rejected'
  | 'feedback_comparison_assigned'
  | 'paired_feedback_evaluation_resolved'
  | 'feedback_condition_selected'
  | 'evaluation_submitted'
  | 'evaluation_updated'
  | 'evaluation_skipped'

export interface ResearchEvent {
  sequence: number
  timestamp: string // ISO 8601 UTC
  type: ResearchEventType
  details?: Record<string, unknown> | null
}

export interface ArtifactReference {
  type: ArtifactType
  revision: number
}

export interface SelectedFeedbackRef {
  type: 'feedback'
  condition: FeedbackCondition
  generation_run_id: string
  revision: number
}

export type EvaluationArtifactReference = ArtifactReference | SelectedFeedbackRef

export interface EvaluationResponses {
  segmentation_quality?: number | null
  classification_quality?: number | null
  overall_quality?: number | null
  satisfaction?: number | null
  comment?: string | null
}

export interface Evaluation {
  questionnaire_id: QuestionnaireId
  questionnaire_version: '1.0.0' | '1.1.0'
  status: EvaluationStatus
  artifact: EvaluationArtifactReference
  timestamp: string // ISO 8601 UTC
  responses?: EvaluationResponses | null
}

export interface FeedbackRevision {
  revision: number
  timestamp: string // ISO 8601 UTC
  trigger: FeedbackRevisionTrigger
  feedback: unknown // Full structured feedback snapshot
}

export interface FeedbackApproval {
  timestamp: string // ISO 8601 UTC
  feedback_revision: number
}

export interface FeedbackRejection {
  timestamp: string // ISO 8601 UTC
  reasons: RejectionReason[]
  reason_codes?: RejectionReasonCode[]
  feedback_revision: number
  explanation?: string | null
}

export interface FeedbackContainer {
  format?: 'legacy' | 'document_generation'
  original: unknown // Immutable originally generated feedback
  draft?: unknown | null
  revisions?: FeedbackRevision[]
  approval?: FeedbackApproval | null
  rejection?: FeedbackRejection | null
}

export interface PairedFeedbackCondition {
  request: TechnicalRequestState
  attempt_ids: string[]
  original: FeedbackGenerationArtifact | null
}

export type CandidateLabel = 'A' | 'B'
export type ReleaseReadiness = 'ready' | 'edit' | 'reject'
export type PairedFeedbackPreference = CandidateLabel | 'tie'

export type PairedFeedbackEvaluation =
  | {
      status: 'draft'
      release_readiness?: Partial<Record<CandidateLabel, ReleaseReadiness>>
      preference?: PairedFeedbackPreference
      comments?: Partial<Record<CandidateLabel | 'general', string>>
    }
  | {
      status: 'submitted'
      release_readiness: Record<CandidateLabel, ReleaseReadiness>
      preference: PairedFeedbackPreference
      comments?: Partial<Record<CandidateLabel | 'general', string>>
      resolved_at: string
    }
  | {
      status: 'skipped'
      skipped_at: string
    }

export interface SelectedFeedbackRevision extends Omit<FeedbackRevision, 'feedback' | 'trigger'> {
  trigger: FeedbackRevisionTrigger | 'component_reset' | 'finalization_prepared'
  feedback: EditableFeedbackContent
}

export interface SelectedReviewOutcome {
  outcome: 'agree' | 'time_constraint' | 'other'
  artifact: SelectedFeedbackRef
  timestamp: string
  explanation?: string | null
}

export type StudentContentScope = 'feedback_only' | 'annotated_reflection_and_feedback'

export type SelectedFeedbackDecision =
  | { status: 'approved'; artifact: SelectedFeedbackRef; timestamp: string; student_content_scope: StudentContentScope }
  | {
      status: 'rejected'
      artifact: SelectedFeedbackRef
      timestamp: string
      reasons: RejectionReasonCode[]
      explanation?: string | null
    }

type HistoricalSelectedFeedbackApproval = {
  status: 'approved'
  artifact: SelectedFeedbackRef
  timestamp: string
  student_content_scope?: never
}

export interface SelectedFeedbackReview {
  draft: EditableFeedbackContent
  revisions: SelectedFeedbackRevision[]
  baseline_reference?: SelectedFeedbackRef
  finalization?: {
    assessment?: SelectedReviewOutcome
    feedback?: SelectedReviewOutcome
  }
  decision?: SelectedFeedbackDecision | HistoricalSelectedFeedbackApproval
}

export interface FeedbackReview {
  protocol_id: 'm8_paired_feedback_review'
  protocol_version: '1.0.0'
  display_order: Record<CandidateLabel, FeedbackCondition>
  assigned_at: string
  paired_evaluation?: PairedFeedbackEvaluation
  selection?: {
    label: CandidateLabel
    condition: FeedbackCondition
    generation_run_id: string
    selected_at: string
  }
  selected_review?: SelectedFeedbackReview
}

export type PairedFeedbackDraft = {
  release_readiness?: Partial<Record<CandidateLabel, ReleaseReadiness>>
  preference?: PairedFeedbackPreference
  comments?: Partial<Record<CandidateLabel | 'general', string>>
}

export interface PairedFeedbackContainer {
  format: 'paired_document_generation'
  conditions: Record<FeedbackCondition, PairedFeedbackCondition>
  review?: FeedbackReview
  original?: never
  draft?: never
  revisions?: never
  approval?: never
  rejection?: never
}

export type SessionFeedback = FeedbackContainer | PairedFeedbackContainer

export interface AnalyticsRejection {
  timestamp: string // ISO 8601 UTC
  explanation?: string | null
}

export interface AnalyticsContainer {
  original: unknown // Immutable backend ReflectionAnalytics
  reviewed?: unknown | null
  confirmed_at?: string | null // ISO 8601 UTC
  locked_at?: string | null // ISO 8601 UTC
  rejection?: AnalyticsRejection | null
  source_schema_version: string
  source_model_version: string
  source_commit: string
  generation_backend_commit?: string | null
  uncertainty_explanations?: Record<string, unknown> | null
  segment_edit_history?: unknown[]
}

interface ResearchSessionBase {
  kind: 'prebi_research_session'
  session_id: SessionId
  lecturer_id: LecturerId
  bundle_id: BundleId
  reflection_id: ReflectionId
  reflection_label: string // Matches /^R\d{3,}$/
  prepared_text: string // Immutable copy at session creation
  revision: number // Monotonically increasing
  created_at: string // ISO 8601 UTC
  updated_at: string // ISO 8601 UTC
  stage: SessionStage
  feedback: SessionFeedback | null
  analytics_request?: TechnicalRequestState
  feedback_request?: TechnicalRequestState
  analytics_attempt_ids?: string[]
  feedback_attempt_ids?: string[]
  evaluations: Evaluation[]
  events: ResearchEvent[]
}

export type ResearchSession = ResearchSessionBase & (
  | { schema_version: '1.0.0'; bundle_position?: never; analytics: (Omit<AnalyticsContainer, 'generation_backend_commit'> & { generation_backend_commit?: never }) | null }
  | { schema_version: '1.1.0'; bundle_position: number | null; analytics: (AnalyticsContainer & { generation_backend_commit: string | null }) | null }
  | { schema_version: '1.2.0'; bundle_position: number | null; analytics: (AnalyticsContainer & { generation_backend_commit: string | null }) | null }
  | { schema_version: '1.3.0'; bundle_position: number | null; analytics: (AnalyticsContainer & { generation_backend_commit: string | null }) | null }
  | { schema_version: '1.4.0'; bundle_position: number | null; analytics: (AnalyticsContainer & { generation_backend_commit: string | null }) | null }
)

type WorkspaceExportBase = {
  kind: 'prebi_workspace_export'
  exported_at: string // ISO 8601 UTC
  lecturer_id: LecturerId
  application_version: string
  sessions: ResearchSession[]
}
export type WorkspaceExport = WorkspaceExportBase & (
  | { schema_version: '1.0.0' | '1.1.0' | '1.2.0' | '1.3.0' | '1.4.0'; letter_configuration?: never }
  | { schema_version: '1.5.0'; letter_configuration: FeedbackLetterConfiguration }
)
export type CurrentWorkspaceExport = WorkspaceExportBase & { schema_version: '1.5.0'; letter_configuration: FeedbackLetterConfiguration }

// ============================================================================
// Validation & Parsing
// ============================================================================

const ajv = new Ajv({ allErrors: true, strictSchema: false })
addFormats(ajv)

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function brandUUID<T>(value: string): T {
  return value as unknown as T
}

function brandId<T>(value: string): T {
  return value as unknown as T
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ATTEMPT_ID = /^[A-Za-z0-9._:-]{1,128}$/
const G1_BACKEND_COMMIT = '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98'

function browserRandomUUID(): string {
  if (!globalThis.crypto?.randomUUID) throw new Error('UUID generation is unavailable in this browser environment.')
  return globalThis.crypto.randomUUID()
}

function requireUUID(value: string, label: string): void {
  requireThat(UUID_V4.test(value), `${label} must be a UUID v4.`)
}

// Lazy-load schemas
let reflectionBundleValidator: ValidateFunction<ReflectionBundle> | undefined
let researchSessionValidator: ValidateFunction<ResearchSession> | undefined
let workspaceExportValidator: ValidateFunction<WorkspaceExport> | undefined
let researchSessionValidator11: ValidateFunction<ResearchSession> | undefined
let workspaceExportValidator11: ValidateFunction<WorkspaceExport> | undefined
let researchSessionValidator12: ValidateFunction<ResearchSession> | undefined
let workspaceExportValidator12: ValidateFunction<WorkspaceExport> | undefined
let researchSessionValidator13: ValidateFunction<ResearchSession> | undefined
let workspaceExportValidator13: ValidateFunction<WorkspaceExport> | undefined
let researchSessionValidator14: ValidateFunction<ResearchSession> | undefined
let workspaceExportValidator14: ValidateFunction<WorkspaceExport> | undefined
let workspaceExportValidator15: ValidateFunction<WorkspaceExport> | undefined
let reflectionAnalyticsValidator: ValidateFunction<Record<string, unknown>> | undefined

function getReflectionBundleValidator(): ValidateFunction<ReflectionBundle> {
  if (!reflectionBundleValidator) reflectionBundleValidator = ajv.compile(reflectionBundleSchema) as ValidateFunction<ReflectionBundle>
  return reflectionBundleValidator!
}

function getResearchSessionValidator(version: unknown): ValidateFunction<ResearchSession> {
  if (version === '1.4.0') {
    if (!researchSessionValidator14) researchSessionValidator14 = ajv.compile(researchSessionSchema14) as ValidateFunction<ResearchSession>
    return researchSessionValidator14
  }
  if (version === '1.3.0') {
    if (!researchSessionValidator13) researchSessionValidator13 = ajv.compile(researchSessionSchema13) as ValidateFunction<ResearchSession>
    return researchSessionValidator13
  }
  if (version === '1.2.0') {
    if (!researchSessionValidator12) researchSessionValidator12 = ajv.compile(researchSessionSchema12) as ValidateFunction<ResearchSession>
    return researchSessionValidator12
  }
  if (version === '1.1.0') {
    if (!researchSessionValidator11) researchSessionValidator11 = ajv.compile(researchSessionSchema11) as ValidateFunction<ResearchSession>
    return researchSessionValidator11
  }
  requireThat(version === '1.0.0', 'Unsupported research session schema version.')
  if (!researchSessionValidator) researchSessionValidator = ajv.compile(researchSessionSchema) as ValidateFunction<ResearchSession>
  return researchSessionValidator!
}

function getWorkspaceExportValidator(version: unknown): ValidateFunction<WorkspaceExport> {
  if (version === '1.5.0') {
    if (!workspaceExportValidator15) workspaceExportValidator15 = ajv.compile(workspaceExportSchema15) as ValidateFunction<WorkspaceExport>
    return workspaceExportValidator15
  }
  if (version === '1.4.0') {
    if (!workspaceExportValidator14) workspaceExportValidator14 = ajv.compile(workspaceExportSchema14) as ValidateFunction<WorkspaceExport>
    return workspaceExportValidator14
  }
  if (version === '1.3.0') {
    if (!workspaceExportValidator13) workspaceExportValidator13 = ajv.compile(workspaceExportSchema13) as ValidateFunction<WorkspaceExport>
    return workspaceExportValidator13
  }
  if (version === '1.2.0') {
    if (!workspaceExportValidator12) workspaceExportValidator12 = ajv.compile(workspaceExportSchema12) as ValidateFunction<WorkspaceExport>
    return workspaceExportValidator12
  }
  if (version === '1.1.0') {
    if (!workspaceExportValidator11) workspaceExportValidator11 = ajv.compile(workspaceExportSchema11) as ValidateFunction<WorkspaceExport>
    return workspaceExportValidator11
  }
  requireThat(version === '1.0.0', 'Unsupported workspace export schema version.')
  if (!workspaceExportValidator) workspaceExportValidator = ajv.compile(workspaceExportSchema) as ValidateFunction<WorkspaceExport>
  return workspaceExportValidator!
}

function questionnaireVersionValid(id: unknown, version: unknown): boolean {
  return (id === 'analytics_review' && (version === '1.0.0' || version === '1.1.0'))
    || ((id === 'feedback_baseline' || id === 'feedback_final') && version === '1.0.0')
}

export function getReflectionAnalyticsValidator(): ValidateFunction<Record<string, unknown>> {
  if (!reflectionAnalyticsValidator) reflectionAnalyticsValidator = ajv.compile(reflectionAnalyticsSchema) as ValidateFunction<Record<string, unknown>>
  return reflectionAnalyticsValidator!
}

function validateUniqueReflections(bundle: ReflectionBundle): void {
  const ids = new Set<string>()
  const labels = new Set<string>()
  
  for (const reflection of bundle.reflections) {
    requireUUID(reflection.reflection_id, 'Reflection ID')
    requireUUID(bundle.bundle_id, 'Bundle ID')
    requireThat(!ids.has(reflection.reflection_id), 'Reflection IDs within bundle must be unique.')
    requireThat(!labels.has(reflection.reflection_label), 'Reflection labels within bundle must be unique.')
    requireThat(reflection.prepared_text.trim().length > 0, 'Prepared text must not be blank.')
    
    ids.add(reflection.reflection_id)
    labels.add(reflection.reflection_label)
  }
}

export function parseReflectionBundle(value: unknown): ReflectionBundle {
  const validate = getReflectionBundleValidator()
  requireThat(validate(value), `Invalid reflection bundle: ${ajv.errorsText(validate.errors)}`)
  
  const bundle = value as ReflectionBundle
  validateUniqueReflections(bundle)
  
  return structuredClone(bundle)
}

function validateSessionEvents(events: ResearchEvent[], version: ResearchSession['schema_version']): void {
  const sequences = new Set<number>()
  let lastSequence = 0
  
  for (const event of events) {
    requireThat(!sequences.has(event.sequence), 'Event sequences must be unique.')
    requireThat(event.sequence > lastSequence, 'Event sequences must be monotonically increasing.')
    sequences.add(event.sequence)
    lastSequence = event.sequence
    validateEventPayload(event, version)
  }
}

function validateEventPayload(event: ResearchEvent, version: ResearchSession['schema_version']): void {
  const details = event.details as Record<string, unknown> | null | undefined
  const type = event.type
  if (type === 'reflection_prepared') {
    if (details !== null && details !== undefined) requireThat(typeof details.preparation_method === 'string', 'reflection_prepared requires preparation_method.')
  } else if (type === 'feedback_requested') {
    requireThat(typeof details?.attempt_id === 'string' && ATTEMPT_ID.test(details.attempt_id), 'feedback_requested requires attempt_id.')
    const reference = details.confirmed_analytics_reference as Record<string, unknown> | undefined
    requireThat(reference?.type === 'analytics' && reference.revision === 0 && reference.state === 'confirmed',
      'feedback_requested requires a confirmed analytics reference.')
    validateConfirmedAnalyticsReference(reference)
    if (details.condition !== undefined) requireThat(details.condition === 'G1' || details.condition === 'G1.1',
      'feedback_requested condition is unsupported.')
  } else if (type === 'analytics_requested' || type === 'analytics_succeeded' || type === 'analytics_failed' || type === 'analytics_interrupted'
    || type === 'feedback_succeeded' || type === 'feedback_failed' || type === 'feedback_interrupted') {
    if (details !== null && details !== undefined) {
      requireThat(typeof details.attempt_id === 'string' && ATTEMPT_ID.test(details.attempt_id as string), `${type} requires attempt_id.`)
      if (type.includes('failed')) requireThat(typeof details.safe_error_category === 'string', `${type} requires safe_error_category.`)
      if (type.startsWith('feedback_') && details.condition !== undefined) {
        requireThat(details.condition === 'G1' || details.condition === 'G1.1', `${type} condition is unsupported.`)
      }
    }
  } else if (type === 'feedback_revision_recorded') {
    requireThat(Number.isInteger(details?.feedback_revision) && (details?.feedback_revision as number) >= 1, 'feedback_revision_recorded requires feedback_revision.')
    requireThat(typeof details?.trigger === 'string', 'feedback_revision_recorded requires trigger.')
  } else if (type === 'feedback_approved') {
    requireThat(Number.isInteger(details?.feedback_revision) && (details?.feedback_revision as number) >= 0, 'feedback_approved requires feedback_revision.')
  } else if (type === 'feedback_rejected') {
    requireThat(Number.isInteger(details?.feedback_revision) && (details?.feedback_revision as number) >= 0, 'feedback_rejected requires feedback_revision.')
  } else if (type === 'feedback_comparison_assigned') {
    const order = details?.display_order
    requireThat(isRecord(order)
      && (order.A === 'G1' || order.A === 'G1.1')
      && (order.B === 'G1' || order.B === 'G1.1')
      && order.A !== order.B,
    'feedback_comparison_assigned requires a G1/G1.1 bijection.')
  } else if (type === 'paired_feedback_evaluation_resolved') {
    requireThat(details?.status === 'submitted' || details?.status === 'skipped',
      'paired_feedback_evaluation_resolved requires submitted or skipped status.')
  } else if (type === 'feedback_condition_selected') {
    requireThat((details?.label === 'A' || details?.label === 'B')
      && (details?.condition === 'G1' || details?.condition === 'G1.1')
      && typeof details?.generation_run_id === 'string'
      && details.generation_run_id.length > 0,
    'feedback_condition_selected requires the exact selected feedback identity.')
  } else if (type === 'analytics_confirmed' || type === 'analytics_rejected') {
    requireThat(details == null, `${type} must not carry a payload.`)
  } else if (type === 'evaluation_submitted' || type === 'evaluation_updated' || type === 'evaluation_skipped') {
    requireThat(questionnaireVersionValid(details?.questionnaire_id, details?.questionnaire_version), `${type} requires a supported questionnaire identity and version.`)
    requireThat(version !== '1.0.0' || details?.questionnaire_version === '1.0.0', `${type} requires questionnaire_version 1.0.0.`)
  }
}

function validateAnalyticsState(session: ResearchSession): void {
  if (!session.analytics) {
    requireThat(!['analytics_review', 'analytics_confirmed', 'analytics_rejected', 'feedback_review', 'approved', 'feedback_rejected'].includes(session.stage), 
      'Analytics required for stages beyond prepared.')
  }
  
  if (session.analytics) {
    requireThat(session.analytics.source_schema_version === '1.0.0', 'Unsupported ReflectionAnalytics schema version.')
    if (session.analytics.source_commit !== undefined) {
      requireThat(session.analytics.source_commit === G1_BACKEND_COMMIT, 'ReflectionAnalytics source commit is unsupported.')
    }
    const validateAnalyticsEnvelope = (artifact: unknown, label: string) => {
      requireThat(typeof artifact === 'object' && artifact !== null, `${label} analytics must be an object.`)
      requireThat(getReflectionAnalyticsValidator()(artifact as Record<string, unknown>), `Invalid backend ${label} ReflectionAnalytics artifact.`)
      const analytics = artifact as {
        document_id: string
        original_text: string
        document_text: string
        state: 'original' | 'working' | 'confirmed'
        metadata: unknown
        next_segment_number: number
        segments: Array<{
          segment_id: string
          text: string
          char_offset_start: number
          char_offset_end: number
          order: number
          scope: 'in_scope' | 'out_of_scope' | 'uncertain'
          scope_confidence: 'confirmed' | 'uncertain'
          scope_explanation: string | null
          boundary_uncertainty: string | null
          process_labels: Array<{ label: string; confidence: 'confirmed' | 'uncertain'; explanation: string | null }>
          edit_history: Array<{ before: unknown[]; after: unknown[]; operation: string }>
        }>
      }
      requireThat(analytics.document_id === session.reflection_id, `${label} analytics document_id must match the session reflection_id.`)
      requireThat(analytics.original_text === session.prepared_text, `${label} analytics original_text must match the immutable prepared baseline.`)
      const metadata = analytics.metadata as { schema_version: string; codebook_version: string }
      const semver = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:[-+][0-9A-Za-z.-]+)?$/
      requireThat(semver.test(metadata.schema_version) && semver.test(metadata.codebook_version),
        'Analytics schema and codebook versions must use semantic versioning.')
      if (label === 'original') {
        requireThat(analytics.state === 'original', 'Original analytics state must be original.')
        requireThat(analytics.document_text === analytics.original_text, 'Original analytics document_text must match original_text.')
        requireThat(analytics.segments.every(segment => (segment.edit_history ?? []).length === 0), 'Original analytics cannot contain lecturer edits.')
      } else {
        requireThat(['working', 'confirmed'].includes(analytics.state), 'Reviewed analytics must be working or confirmed.')
      }
      const seenIds = new Set<string>()
      let cursor = 0
      let maximumSegmentNumber = 0
      for (let index = 0; index < analytics.segments.length; index++) {
        const segment = analytics.segments[index]
        requireThat(!seenIds.has(segment.segment_id), 'Segment IDs must be unique.')
        seenIds.add(segment.segment_id)
        maximumSegmentNumber = Math.max(maximumSegmentNumber, Number(segment.segment_id.slice(1)))
        requireThat(segment.order === index, 'Segments must be ordered and contiguous.')
        requireThat(segment.char_offset_start === cursor && segment.char_offset_end > cursor, 'Segments must have contiguous offsets.')
        const codePoints = Array.from(analytics.document_text)
        requireThat(codePoints.slice(cursor, segment.char_offset_end).join('') === segment.text, 'Segment text must match document offsets.')
        requireThat(new Set(segment.process_labels.map(item => item.label)).size === segment.process_labels.length, 'Process labels must be unique.')
        if (segment.scope === 'uncertain') requireThat(segment.scope_confidence === 'uncertain' && !!segment.scope_explanation?.trim(), 'Uncertain scope requires an explanation.')
        for (const labelItem of segment.process_labels) {
          if (labelItem.confidence === 'uncertain') requireThat(!!labelItem.explanation?.trim(), 'Uncertain process labels require an explanation.')
          else requireThat(labelItem.explanation == null, 'Confirmed process labels must not contain an explanation.')
        }
        for (const edit of segment.edit_history ?? []) {
          requireThat(Array.isArray(edit.before) && edit.before.length > 0 && Array.isArray(edit.after) && edit.after.length > 0, 'Edit history requires before and after snapshots.')
          for (const snapshot of [...edit.before, ...edit.after]) {
            const snapshotId = (snapshot as { segment_id?: string }).segment_id
            if (snapshotId) maximumSegmentNumber = Math.max(maximumSegmentNumber, Number(snapshotId.slice(1)))
          }
        }
        cursor = segment.char_offset_end
      }
      requireThat(cursor === Array.from(analytics.document_text).length, 'Segments must cover the entire document text.')
      requireThat(analytics.next_segment_number > maximumSegmentNumber, 'next_segment_number must exceed all used and retired segment IDs.')
    }
    validateAnalyticsEnvelope(session.analytics.original, 'original')
    if (session.analytics.reviewed) {
      validateAnalyticsEnvelope(session.analytics.reviewed, 'reviewed')
      const original = session.analytics.original as { original_text: string; metadata: unknown }
      const reviewed = session.analytics.reviewed as { original_text: string; metadata: unknown; state: string }
      requireThat(reviewed.original_text === original.original_text, 'Reviewed analytics must preserve original_text.')
      requireThat(JSON.stringify(reviewed.metadata) === JSON.stringify(original.metadata), 'Reviewed analytics must preserve original metadata.')
      if (session.analytics.generation_backend_commit) {
        requireThat(!isAnalyticsReviewReadOnly(session), 'New reviewed analytics must preserve the prepared text.')
      }
      if (session.analytics.confirmed_at) requireThat(reviewed.state === 'confirmed', 'Confirmed analytics must reference a confirmed reviewed artifact.')
    }
    if (session.analytics.rejection) {
      requireThat(session.stage === 'analytics_rejected', 'Rejected analytics must be in analytics_rejected stage.')
    }
    if (session.analytics.confirmed_at) {
      requireThat(['analytics_confirmed', 'feedback_review', 'approved', 'feedback_rejected'].includes(session.stage), 
        'Confirmed analytics requires appropriate stage.')
    }
  }
}

function isSelectedFeedbackRef(value: EvaluationArtifactReference): value is SelectedFeedbackRef {
  return value.type === 'feedback' && 'condition' in value
}

function selectedRefFor(
  selection: NonNullable<FeedbackReview['selection']>,
  revision: number,
): SelectedFeedbackRef {
  return {
    type: 'feedback',
    condition: selection.condition,
    generation_run_id: selection.generation_run_id,
    revision,
  }
}

function validateSelectedFeedbackReference(
  value: unknown,
  review: FeedbackReview,
  requireExistingRevision = true,
): asserts value is SelectedFeedbackRef {
  requireThat(isRecord(value)
    && value.type === 'feedback'
    && (value.condition === 'G1' || value.condition === 'G1.1')
    && typeof value.generation_run_id === 'string'
    && typeof value.revision === 'number'
    && Number.isSafeInteger(value.revision)
    && value.revision >= 0,
  'Selected feedback reference is invalid.')
  const selection = review.selection
  requireThat(selection
    && value.condition === selection.condition
    && value.generation_run_id === selection.generation_run_id,
  'Selected feedback reference does not match the immutable selection.')
  if (requireExistingRevision && value.revision > 0) {
    requireThat(review.selected_review?.revisions.some(item => item.revision === value.revision),
      'Selected feedback reference does not resolve to an existing revision.')
  }
}

function validateModernPairedReview(session: ResearchSession, feedback: PairedFeedbackContainer): void {
  const review = feedback.review
  if (!review) {
    requireThat(!session.events.some(event =>
      event.type === 'feedback_comparison_assigned'
      || event.type === 'paired_feedback_evaluation_resolved'
      || event.type === 'feedback_condition_selected'),
    'M8 paired-review events require their durable review contract.')
    return
  }
  requireThat(session.schema_version === '1.3.0' || session.schema_version === '1.4.0', 'M8 paired review requires ResearchSession v1.3.0 or v1.4.0.')
  requireThat((session.stage === 'feedback_review'
    || session.stage === 'approved'
    || session.stage === 'feedback_rejected')
    && feedback.conditions.G1.original !== null
    && feedback.conditions['G1.1'].original !== null
    && compareFeedbackPair(feedback.conditions.G1.original, feedback.conditions['G1.1'].original).comparable,
  'M8 paired review requires two comparable immutable originals.')
  requireThat(review.protocol_id === 'm8_paired_feedback_review' && review.protocol_version === '1.0.0',
    'M8 paired review protocol identity is unsupported.')
  requireThat((review.display_order.A === 'G1' || review.display_order.A === 'G1.1')
    && (review.display_order.B === 'G1' || review.display_order.B === 'G1.1')
    && review.display_order.A !== review.display_order.B,
  'M8 display order must be a G1/G1.1 bijection.')

  const assignmentEvents = session.events.filter(event => event.type === 'feedback_comparison_assigned')
  requireThat(assignmentEvents.length === 1
    && assignmentEvents[0].timestamp === review.assigned_at
    && canonicalJson(assignmentEvents[0].details && (assignmentEvents[0].details as Record<string, unknown>).display_order)
      === canonicalJson(review.display_order),
  'M8 display order must match its single durable assignment event.')

  const evaluation = review.paired_evaluation
  const resolutionEvents = session.events.filter(event => event.type === 'paired_feedback_evaluation_resolved')
  if (evaluation?.status === 'draft') {
    requireThat(resolutionEvents.length === 0, 'A draft paired evaluation cannot have a resolution event.')
    requireThat(Object.values(evaluation.release_readiness ?? {}).every(value => value === 'ready' || value === 'edit' || value === 'reject'),
      'Draft release-readiness values are invalid.')
    requireThat(evaluation.preference === undefined
      || evaluation.preference === 'A' || evaluation.preference === 'B' || evaluation.preference === 'tie',
    'Draft preference is invalid.')
  } else if (evaluation?.status === 'submitted') {
    requireThat(evaluation.release_readiness.A === 'ready' || evaluation.release_readiness.A === 'edit' || evaluation.release_readiness.A === 'reject',
      'Submitted paired evaluation requires A release readiness.')
    requireThat(evaluation.release_readiness.B === 'ready' || evaluation.release_readiness.B === 'edit' || evaluation.release_readiness.B === 'reject',
      'Submitted paired evaluation requires B release readiness.')
    requireThat(evaluation.preference === 'A' || evaluation.preference === 'B' || evaluation.preference === 'tie',
      'Submitted paired evaluation requires a relative preference.')
    requireThat(resolutionEvents.length === 1
      && resolutionEvents[0].timestamp === evaluation.resolved_at
      && (resolutionEvents[0].details as Record<string, unknown> | null)?.status === 'submitted',
    'Submitted paired evaluation must match its durable resolution event.')
  } else if (evaluation?.status === 'skipped') {
    requireThat(resolutionEvents.length === 1
      && resolutionEvents[0].timestamp === evaluation.skipped_at
      && (resolutionEvents[0].details as Record<string, unknown> | null)?.status === 'skipped',
    'Skipped paired evaluation must match its durable resolution event.')
  } else {
    requireThat(resolutionEvents.length === 0, 'An unresolved paired evaluation cannot have a resolution event.')
  }

  const selection = review.selection
  if (!selection) {
    requireThat(review.selected_review === undefined, 'Selected review data requires an explicit candidate selection.')
    requireThat(!session.events.some(event => event.type === 'feedback_condition_selected'),
      'A selection event requires an explicit candidate selection.')
    return
  }
  requireThat(evaluation?.status === 'submitted' || evaluation?.status === 'skipped',
    'Candidate selection requires a submitted or explicitly skipped paired evaluation.')
  requireThat(selection.condition === review.display_order[selection.label],
    'Selected condition does not match its blinded display label.')
  const selectedOriginal = feedback.conditions[selection.condition].original
  requireThat(selectedOriginal !== null
    && selectedOriginal.provenance.run_id === selection.generation_run_id,
  'Selection must reference the exact immutable condition run.')
  const selectionEvents = session.events.filter(event => event.type === 'feedback_condition_selected')
  requireThat(selectionEvents.length === 1
    && selectionEvents[0].timestamp === selection.selected_at
    && canonicalJson(selectionEvents[0].details) === canonicalJson({
      label: selection.label,
      condition: selection.condition,
      generation_run_id: selection.generation_run_id,
    }),
  'Selection must match its single durable selection event.')

  const selectedReview = review.selected_review
  requireThat(selectedReview && Array.isArray(selectedReview.revisions),
    'Selection requires an initialized selected feedback trajectory.')
  const confirmedAnalytics = session.analytics?.reviewed
  requireThat(isRecord(confirmedAnalytics), 'Selected feedback requires confirmed analytics.')
  validateEditableFeedbackContent(selectedReview.draft, selectedOriginal, confirmedAnalytics)
  requireThat(selectedReview.revisions.length <= 500, 'Selected feedback revision history exceeds 500 snapshots.')
  for (const [index, revision] of selectedReview.revisions.entries()) {
    requireThat(revision.revision === index + 1,
      'Selected feedback revision numbers must be contiguous and ordered.')
    validateEditableFeedbackContent(revision.feedback, selectedOriginal, confirmedAnalytics)
  }

  const baseline = session.evaluations.filter(item => item.questionnaire_id === 'feedback_baseline')
  requireThat(baseline.length <= 1, 'Selected-original baseline can be recorded only once.')
  const baselineResolved = baseline.length === 1
    && (baseline[0].status === 'submitted' || baseline[0].status === 'skipped')
  if (selectedReview.baseline_reference) {
    validateSelectedFeedbackReference(selectedReview.baseline_reference, review)
    requireThat(selectedReview.baseline_reference.revision === 0
      && canonicalJson(selectedReview.baseline_reference) === canonicalJson(selectedRefFor(selection, 0)),
    'Baseline reference must bind the selected original R0.')
    requireThat(baseline.length === 1
      && (baseline[0].status === 'submitted' || baseline[0].status === 'skipped')
      && isSelectedFeedbackRef(baseline[0].artifact)
      && canonicalJson(baseline[0].artifact) === canonicalJson(selectedReview.baseline_reference),
    'Resolved baseline must match its selected-original reference.')
  } else {
    requireThat(!baselineResolved,
      'Resolved baseline requires an immutable selected-original reference.')
  }

  if (selectedReview.finalization?.assessment) {
    validateSelectedFeedbackReference(selectedReview.finalization.assessment.artifact, review)
  }
  if (selectedReview.finalization?.feedback) {
    validateSelectedFeedbackReference(selectedReview.finalization.feedback.artifact, review)
  }
  const latestCheckpoint = selectedRefFor(
    selection,
    selectedReview.revisions.at(-1)?.revision ?? 0,
  )
  for (const outcome of [
    selectedReview.finalization?.assessment,
    selectedReview.finalization?.feedback,
  ]) {
    if (outcome) {
      requireThat(canonicalJson(outcome.artifact) === canonicalJson(latestCheckpoint),
        'Active review outcomes must reference the exact current selected feedback checkpoint and latest selected feedback revision; new checkpoints invalidate outdated finalization outcomes.')
    }
  }
  const finalEvaluations = session.evaluations.filter(item => item.questionnaire_id === 'feedback_final')
  if (!baselineResolved) {
    requireThat(canonicalJson(selectedReview.draft) === canonicalJson(projectEditableFeedbackContent(selectedOriginal))
      && selectedReview.revisions.length === 0
      && finalEvaluations.length === 0
      && selectedReview.finalization === undefined
      && selectedReview.decision === undefined,
    'Selected review cannot change or finalize before the baseline is resolved.')
  }
  if (selectedReview.finalization) {
    requireThat(baselineResolved, 'Review outcomes require a resolved selected-original baseline.')
    for (const outcome of [selectedReview.finalization.assessment, selectedReview.finalization.feedback]) {
      if (outcome) validateSelectedFeedbackReference(outcome.artifact, review)
    }
  }
  const decision = selectedReview.decision
  if (decision) {
    requireThat(baselineResolved, 'A terminal decision requires a resolved selected-original baseline.')
    validateSelectedFeedbackReference(decision.artifact, review)
    const latestRevision = selectedReview.revisions.at(-1)?.revision ?? 0
    const latestContent = selectedReview.revisions.at(-1)?.feedback
      ?? projectEditableFeedbackContent(selectedOriginal)
    requireThat(decision.artifact.revision === latestRevision,
      'Terminal decision must reference the latest selected feedback revision.')
    requireThat(canonicalJson(selectedReview.draft) === canonicalJson(latestContent),
      'Terminal decision requires the exact latest durable feedback snapshot.')
    requireThat(session.stage === (decision.status === 'approved' ? 'approved' : 'feedback_rejected'),
      'Terminal decision and session stage must agree.')
    const latestRef = selectedRefFor(selection, latestRevision)
    requireThat(selectedReview.finalization?.assessment
      && selectedReview.finalization.feedback
      && canonicalJson(selectedReview.finalization.assessment.artifact) === canonicalJson(latestRef)
      && canonicalJson(selectedReview.finalization.feedback.artifact) === canonicalJson(latestRef),
    'Terminal decision requires both review outcomes bound to the latest selected revision.')
    requireThat(session.evaluations.some(item => item.questionnaire_id === 'feedback_final'
      && item.status !== 'draft'
      && isSelectedFeedbackRef(item.artifact)
      && canonicalJson(item.artifact) === canonicalJson(latestRef)),
    'Terminal decision requires a resolved final evaluation for the latest selected revision.')
    if (decision.status === 'approved') {
      const feedbackItems = Object.values(selectedReview.draft.feedback).flat()
      requireThat(feedbackItems.some(item => item.message.trim().length > 0)
        && feedbackItems.every(item => item.message.trim().length > 0),
      'Approval requires at least one nonblank feedback message and no blank retained messages.')
    } else {
      requireThat(decision.reasons.length > 0
        && new Set(decision.reasons).size === decision.reasons.length
        && decision.reasons.every(reason => ['CONTENT_ERROR', 'REFLECTION_REFERENCE', 'PEDAGOGICAL_FIT', 'TOO_GENERAL', 'REVISION_EFFORT', 'OTHER'].includes(reason)),
      'Rejection requires unique supported reason codes.')
      requireThat(decision.reasons.length !== 1 || decision.reasons[0] !== 'OTHER'
        || !!decision.explanation?.trim(),
      'A sole OTHER rejection reason requires a nonblank explanation.')
    }
    const terminalEvents = session.events.filter(event =>
      event.type === 'feedback_approved' || event.type === 'feedback_rejected')
    const expectedEventType = decision.status === 'approved' ? 'feedback_approved' : 'feedback_rejected'
    requireThat(terminalEvents.length === 1 && terminalEvents[0].type === expectedEventType,
      'A modern terminal decision requires exactly one matching decision event.')
    const terminalEvent = terminalEvents[0]
    const details = terminalEvent.details
    requireThat(isRecord(details)
      && terminalEvent.timestamp === decision.timestamp
      && details.feedback_revision === decision.artifact.revision
      && details.condition === decision.artifact.condition
      && details.generation_run_id === decision.artifact.generation_run_id
      && canonicalJson(details.artifact) === canonicalJson(decision.artifact),
    'Terminal decision event must bind the exact selected feedback reference and timestamp.')
    if (decision.status === 'rejected') {
      requireThat(canonicalJson(details.reason_codes) === canonicalJson(decision.reasons),
        'Rejection decision event must preserve the exact reason codes.')
    }
  } else {
    requireThat(!['approved', 'feedback_rejected'].includes(session.stage),
      'Modern terminal sessions require an exact selected feedback decision.')
    requireThat(!session.events.some(event =>
      event.type === 'feedback_approved' || event.type === 'feedback_rejected'),
    'Modern decision events require their exact selected feedback decision.')
  }
}

function validateFeedbackState(session: ResearchSession): void {
  if (!session.feedback) {
    requireThat(!['feedback_review', 'approved', 'feedback_rejected'].includes(session.stage), 
      'Feedback required for stages beyond analytics_confirmed.')
  }
  
  if (session.feedback) {
    requireThat(session.analytics?.confirmed_at, 'Feedback requires confirmed analytics.')
    if (session.feedback.format === 'paired_document_generation') {
      validatePairedFeedbackState(session, session.feedback)
      return
    }
    if (session.feedback.rejection) {
      requireThat(session.stage === 'feedback_rejected', 'Rejected feedback must be in feedback_rejected stage.')
    }
    if (session.feedback.approval) {
      requireThat(session.stage === 'approved', 'Approved feedback must be in approved stage.')
    }
    if (session.feedback.rejection) {
      requireThat(!session.feedback.rejection.reasons.includes('Sonstiges') || !!session.feedback.rejection.explanation?.trim(),
        'An explanation is required when Sonstiges is selected.')
      requireThat(Number.isInteger(session.feedback.rejection.feedback_revision) && session.feedback.rejection.feedback_revision >= 0,
        'Rejected feedback must reference a valid revision.')
      const feedbackContainer = session.feedback
      const rejection = session.feedback.rejection
      requireThat(rejection.feedback_revision === 0
        || feedbackContainer.revisions?.some(revision => revision.revision === rejection.feedback_revision),
        'Rejected feedback revision reference does not exist.')
      if (session.feedback.rejection.reason_codes) {
        requireThat(session.feedback.rejection.reason_codes.length === session.feedback.rejection.reasons.length,
          'Rejection reason codes must correspond to rejection reasons.')
      }
    }

    function validatePairedFeedbackState(session: ResearchSession, feedback: PairedFeedbackContainer): void {
      requireThat(session.schema_version === '1.2.0' || session.schema_version === '1.3.0' || session.schema_version === '1.4.0',
        'Paired feedback requires ResearchSession v1.2.0 or later.')
      requireThat(session.analytics?.locked_at, 'Paired feedback requires permanently locked analytics.')
      requireThat(session.feedback_request === undefined && session.feedback_attempt_ids === undefined,
        'Paired feedback cannot duplicate condition request state at the session level.')
      requireThat(isRecord(session.analytics.reviewed), 'Paired feedback requires a complete reviewed analytics artifact.')
      const confirmedAnalytics = session.analytics.reviewed
      const reference = validateConfirmedAnalyticsReference({
        type: 'analytics',
        revision: 0,
        state: 'confirmed',
        confirmed_at: session.analytics.confirmed_at,
      })
      const sessionAttempts = new Set<string>()
      const eventAttempts = new Map<string, {
        condition: FeedbackCondition
        requested?: ResearchEvent
        outcome?: ResearchEvent
      }>()
      for (const event of session.events) {
        if (!['feedback_requested', 'feedback_succeeded', 'feedback_failed', 'feedback_interrupted'].includes(event.type)) continue
        requireThat(isRecord(event.details), 'Paired feedback attempt events require details.')
        const condition = event.details.condition
        const attemptId = event.details.attempt_id
        requireThat(condition === 'G1' || condition === 'G1.1', 'Paired feedback attempt events require a condition.')
        requireThat(typeof attemptId === 'string' && ATTEMPT_ID.test(attemptId),
          'Paired feedback attempt events require a valid attempt identifier.')
        const key = `${condition}:${attemptId}`
        const entry = eventAttempts.get(key) ?? { condition }
        if (event.type === 'feedback_requested') {
          requireThat(!entry.requested && !entry.outcome, 'A feedback attempt can have only one request event before its outcome.')
          entry.requested = event
        } else {
          requireThat(entry.requested && !entry.outcome && event.sequence > entry.requested.sequence,
            'A feedback outcome must occur once and after its matching request.')
          entry.outcome = event
        }
        eventAttempts.set(key, entry)
      }
      let pendingCount = 0
      let firstRequest: ResearchEvent | undefined
      for (const condition of ['G1', 'G1.1'] as const) {
        const state = feedback.conditions[condition]
        requireThat(Array.isArray(state.attempt_ids), `Paired ${condition} attempt history is invalid.`)
        for (const [index, attemptId] of state.attempt_ids.entries()) {
          requireThat(ATTEMPT_ID.test(attemptId) && !sessionAttempts.has(attemptId),
            'Feedback attempt identifiers must be valid and unique across conditions.')
          sessionAttempts.add(attemptId)
          const events = eventAttempts.get(`${condition}:${attemptId}`)
          requireThat(events?.requested, `Paired ${condition} attempt history is missing its request event.`)
          const eventReference = isRecord(events.requested.details)
            ? events.requested.details.confirmed_analytics_reference
            : undefined
          requireThat(canonicalJson(validateConfirmedAnalyticsReference(eventReference)) === canonicalJson(reference),
            `Paired ${condition} request event does not use the exact locked analytics reference.`)
          requireThat(state.request.attempt_id !== attemptId || state.request.started_at === events.requested.timestamp,
            `Paired ${condition} current request start time must match its request event.`)
          if (!firstRequest || events.requested.sequence < firstRequest.sequence) firstRequest = events.requested
          const terminalEvents = events.outcome ? 1 : 0
          if (index > 0) {
            const previousEvents = eventAttempts.get(`${condition}:${state.attempt_ids[index - 1]}`)
            requireThat(previousEvents?.outcome
              && previousEvents.outcome.sequence < events.requested.sequence,
            `Paired ${condition} attempts must have ordered, terminal histories.`)
          }
          if (index < state.attempt_ids.length - 1) {
            requireThat(terminalEvents === 1,
              `A superseded paired ${condition} attempt must have exactly one terminal event.`)
          }
        }
        const request = state.request
        if (request.state === 'idle') {
          requireThat(request.attempt_id === null && state.attempt_ids.length === 0 && state.original === null,
            `Idle paired ${condition} state cannot have attempts or an artifact.`)
        } else {
          requireThat(request.attempt_id !== null
            && state.attempt_ids.at(-1) === request.attempt_id,
          `Paired ${condition} current request must match its latest attempt.`)
          const currentAttempt = eventAttempts.get(`${condition}:${request.attempt_id}`)
          requireThat(currentAttempt?.requested
            && (request.state === 'pending'
              ? currentAttempt.outcome === undefined
              : currentAttempt.outcome?.type === `feedback_${request.state}`),
          `Paired ${condition} request state does not match its event history.`)
          if (request.state !== 'pending') {
            requireThat(currentAttempt?.outcome?.timestamp === request.finished_at,
              `Paired ${condition} terminal time must match its outcome event.`)
            if (request.state === 'failed') {
              const details = currentAttempt?.outcome?.details
              requireThat(isRecord(details) && details.safe_error_category === request.safe_error_category,
                `Paired ${condition} failure category must match its outcome event.`)
            }
          }
          if (request.state === 'pending') pendingCount++
        }
        if (request.state === 'pending') {
          requireThat(state.original === null, `Pending paired ${condition} request cannot already have an artifact.`)
        } else if (request.state === 'succeeded') {
          requireThat(state.original !== null, `Successful paired ${condition} request requires its original artifact.`)
        } else {
          requireThat(state.original === null, `Failed or interrupted paired ${condition} request cannot have an artifact.`)
        }
        if (state.original) {
          validateFeedbackArtifact(state.original, {
            condition,
            documentId: session.reflection_id,
            confirmedAnalyticsReference: reference,
            confirmedAnalytics,
            allowSyntheticCommit: false,
          })
        }
      }
      requireThat(pendingCount <= 1, 'Only one paired feedback condition may be pending.')
      requireThat(eventAttempts.size === sessionAttempts.size,
        'Paired feedback events cannot be orphaned from condition attempt histories.')
      requireThat(firstRequest && session.analytics.locked_at === firstRequest.timestamp,
        'The permanent analytics lock must match the first legitimate paired request.')
      const comparison = compareFeedbackPair(feedback.conditions.G1.original, feedback.conditions['G1.1'].original)
      const expectedStage = comparison.comparable
        ? feedback.review?.selected_review?.decision?.status === 'approved'
          ? 'approved'
          : feedback.review?.selected_review?.decision?.status === 'rejected'
            ? 'feedback_rejected'
            : 'feedback_review'
        : 'analytics_confirmed'
      requireThat(session.stage === expectedStage,
        'Paired feedback stage must follow derived complete-pair comparability.')
      validateModernPairedReview(session, feedback)
    }
  }
}

function validateFeedbackRevisions(feedback: FeedbackContainer): void {
  const revisions = feedback.revisions || []
  const seen = new Set<number>()
  
  for (const rev of revisions) {
    requireThat(!seen.has(rev.revision), 'Feedback revision numbers must be unique.')
    requireThat(rev.revision >= 1, 'Feedback revisions must be numbered >= 1.')
    seen.add(rev.revision)
  }
}

function validateEvaluations(session: ResearchSession, preserveLegacyFinalHistory = false): void {
  const pairedFeedback = session.feedback?.format === 'paired_document_generation'
  const modernReview = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  const modernEvaluationReferences = new Set<string>()
  for (const evaluation of session.evaluations) {
    requireThat(questionnaireVersionValid(evaluation.questionnaire_id, evaluation.questionnaire_version), 'Unsupported questionnaire identity or version.')
    if (pairedFeedback && (evaluation.questionnaire_id === 'feedback_baseline' || evaluation.questionnaire_id === 'feedback_final')) {
      const identity = `${evaluation.questionnaire_id}:${canonicalJson(evaluation.artifact)}`
      requireThat(!modernEvaluationReferences.has(identity),
        'Modern paired evaluations cannot duplicate a questionnaire and selected-revision reference.')
      modernEvaluationReferences.add(identity)
    }
    // Validate that artifact references are consistent with session state
    if (evaluation.artifact.type === 'analytics') {
      requireThat(session.analytics, `Evaluation references analytics but session has none.`)
    }
    if (evaluation.artifact.type === 'feedback') {
      requireThat(session.feedback, `Evaluation references feedback but session has none.`)
    }
    const responses = evaluation.responses
    if (evaluation.status === 'submitted') {
      requireThat(responses !== null && responses !== undefined, 'Submitted evaluations require responses.')
    }
    if (evaluation.questionnaire_id === 'analytics_review') {
      requireThat(evaluation.artifact.type === 'analytics', 'analytics_review must evaluate analytics.')
      requireThat(evaluation.artifact.revision === 0, 'analytics_review must evaluate analytics revision 0.')
      requireThat(responses?.segmentation_quality == null || (responses.segmentation_quality >= 1 && responses.segmentation_quality <= 5),
        'Analytics segmentation response must be 1–5.')
      requireThat(responses?.classification_quality == null || (responses.classification_quality >= 1 && responses.classification_quality <= 5),
        'Analytics classification response must be 1–5.')
      requireThat(responses?.overall_quality == null && responses?.satisfaction == null, 'analytics_review has no overall/satisfaction items.')
    } else if (evaluation.questionnaire_id === 'feedback_baseline') {
      requireThat(evaluation.artifact.type === 'feedback', 'feedback_baseline must evaluate feedback.')
      if (pairedFeedback) {
        requireThat(modernReview?.selection, 'Paired feedback questionnaires require an explicit candidate selection.')
        validateSelectedFeedbackReference(evaluation.artifact, modernReview)
        requireThat(evaluation.artifact.revision === 0, 'feedback_baseline must evaluate selected feedback revision 0.')
        requireThat(evaluation.status === 'skipped' ? evaluation.responses == null : true,
          'Skipped feedback_baseline must not carry questionnaire responses.')
      } else {
        requireThat(!isSelectedFeedbackRef(evaluation.artifact) && evaluation.artifact.revision === 0,
          'feedback_baseline must evaluate feedback revision 0.')
        requireThat(session.feedback?.revisions?.some(item => item.revision === evaluation.artifact.revision) || evaluation.artifact.revision === 0,
          'feedback_baseline revision reference is invalid.')
      }
      requireThat(responses?.satisfaction == null && responses?.segmentation_quality == null && responses?.classification_quality == null,
        'feedback_baseline uses only overall_quality and comment.')
    } else if (evaluation.questionnaire_id === 'feedback_final') {
      requireThat(evaluation.artifact.type === 'feedback', 'feedback_final must evaluate feedback.')
      if (pairedFeedback) {
        requireThat(modernReview?.selection, 'Paired feedback questionnaires require an explicit candidate selection.')
        validateSelectedFeedbackReference(evaluation.artifact, modernReview)
        requireThat(evaluation.status !== 'skipped' || evaluation.responses == null,
          'Skipped feedback_final must not carry questionnaire responses.')
      } else if (session.schema_version === '1.3.0' || session.schema_version === '1.4.0' || preserveLegacyFinalHistory) {
        requireThat(!isSelectedFeedbackRef(evaluation.artifact),
          'Historical feedback_final references must retain their versioned artifact shape.')
      } else {
        requireThat(!isSelectedFeedbackRef(evaluation.artifact), 'Historical feedback_final reference shape is invalid.')
        const latestFeedbackRevision = session.feedback?.revisions?.reduce((maximum, item) => Math.max(maximum, item.revision), 0) ?? 0
        requireThat(evaluation.artifact.revision === latestFeedbackRevision,
          'feedback_final must reference the actual final feedback revision.')
      }
      requireThat(responses?.segmentation_quality == null && responses?.classification_quality == null,
        'feedback_final uses only overall_quality, satisfaction, and comment.')
    }
    requireThat(!responses?.comment || (evaluation.questionnaire_version === '1.1.0'
      ? Array.from(responses.comment).length : responses.comment.length) <= 5000, 'Evaluation comment exceeds 5000 characters.')
  }
  if (pairedFeedback && modernReview?.selection) {
    for (const evaluation of session.evaluations.filter(item =>
      item.questionnaire_id === 'feedback_baseline' || item.questionnaire_id === 'feedback_final')) {
      const matchingEvents = session.events.filter(event => isRecord(event.details)
        && event.details.questionnaire_id === evaluation.questionnaire_id
        && event.details.questionnaire_version === evaluation.questionnaire_version
        && canonicalJson(event.details.artifact) === canonicalJson(evaluation.artifact)
        && ['evaluation_submitted', 'evaluation_updated', 'evaluation_skipped'].includes(event.type))
      if (evaluation.status === 'draft') {
        requireThat(matchingEvents.length === 0, 'Draft questionnaire persistence cannot emit a resolution event.')
      } else {
        requireThat(evaluation.questionnaire_id !== 'feedback_baseline'
          || !matchingEvents.some(event => event.type === 'evaluation_updated'),
        'A resolved selected-original baseline cannot have an update event.')
        const latestEvent = matchingEvents.at(-1)
        const expectedType = evaluation.status === 'skipped' ? 'evaluation_skipped' : undefined
        requireThat(latestEvent
          && latestEvent.timestamp === evaluation.timestamp
          && (latestEvent.type === expectedType
            || (evaluation.status === 'submitted' && latestEvent.type === 'evaluation_submitted')
            || latestEvent.type === 'evaluation_updated'),
        evaluation.questionnaire_id === 'feedback_baseline'
          ? 'A resolved selected-original baseline evaluation is immutable and must match its latest durable event.'
          : 'A final questionnaire must match its latest durable evaluation event and current selected feedback checkpoint.')
      }
    }
    for (const event of session.events.filter(item =>
      ['evaluation_submitted', 'evaluation_updated', 'evaluation_skipped'].includes(item.type)
      && isRecord(item.details)
      && (item.details.questionnaire_id === 'feedback_baseline' || item.details.questionnaire_id === 'feedback_final'))) {
      requireThat(session.evaluations.some(evaluation =>
        evaluation.questionnaire_id === event.details?.questionnaire_id
        && evaluation.questionnaire_version === event.details?.questionnaire_version
        && canonicalJson(evaluation.artifact) === canonicalJson(event.details?.artifact)
        && evaluation.status !== 'draft'),
      'Modern questionnaire resolution events cannot be orphaned or point to drafts.')
    }
  }
}

function parseResearchSessionInternal(value: unknown, preserveLegacyFinalHistory = false): ResearchSession {
  const version = typeof value === 'object' && value !== null && 'schema_version' in value ? value.schema_version : undefined
  const validate = getResearchSessionValidator(version)
  requireThat(validate(value), `Invalid research session: ${ajv.errorsText(validate.errors)}`)
  
  const session = value as ResearchSession
  requireUUID(session.session_id, 'Session ID')
  requireUUID(session.bundle_id, 'Bundle ID')
  requireUUID(session.reflection_id, 'Reflection ID')
  if (session.bundle_position != null) requireThat(Number.isSafeInteger(session.bundle_position), 'Bundle position must be a safe integer.')
  
  // Domain validations
  validateAnalyticsState(session)
  validateFeedbackState(session)
  if (session.events.some(event =>
    event.type === 'feedback_comparison_assigned'
    || event.type === 'paired_feedback_evaluation_resolved'
    || event.type === 'feedback_condition_selected')) {
    requireThat(session.feedback?.format === 'paired_document_generation' && session.feedback.review,
      'M8 paired-review events require their paired feedback contract.')
  }
  
  if (session.feedback && session.feedback.format !== 'paired_document_generation') {
    validateFeedbackRevisions(session.feedback)
  }
  
  validateEvaluations(session, preserveLegacyFinalHistory)
  validateSessionEvents(session.events, session.schema_version)
  
  return structuredClone(session)
}

export function parseResearchSession(value: unknown): ResearchSession {
  return parseResearchSessionInternal(value)
}

function validateSessionConsistency(workspace: WorkspaceExport): void {
  const lecturerIds = new Set<string>()
  const sessionPairs = new Set<string>()
  const sessionIds = new Set<string>()
  const positions = new Set<string>()
  
  for (const session of workspace.sessions) {
    requireThat(!sessionIds.has(session.session_id), 'Session IDs must be unique within a workspace.')
    sessionIds.add(session.session_id)
    requireThat(session.lecturer_id === workspace.lecturer_id, 'All sessions must have same lecturer_id as workspace.')
    lecturerIds.add(session.lecturer_id)
    
    const pairKey = `${session.lecturer_id}::${session.reflection_id}`
    requireThat(!sessionPairs.has(pairKey), `Duplicate lecturer-reflection pair found: ${pairKey}`)
    sessionPairs.add(pairKey)
    if (session.bundle_position != null) {
      const positionKey = `${session.bundle_id}:${session.bundle_position}`
      requireThat(!positions.has(positionKey), 'Known bundle positions must be unique within a bundle.')
      positions.add(positionKey)
    }
  }
  
  requireThat(lecturerIds.size <= 1, 'All sessions must share the same lecturer_id.')
}

function parseWorkspaceExportInternal(value: unknown, preserveLegacyFinalHistory = false): WorkspaceExport {
  const version = typeof value === 'object' && value !== null && 'schema_version' in value ? value.schema_version : undefined
  const validate = getWorkspaceExportValidator(version)
  requireThat(validate(value), `Invalid workspace export: ${ajv.errorsText(validate.errors)}`)
  
  const workspace = value as WorkspaceExport
  if (workspace.schema_version === '1.5.0') parseFeedbackLetterConfiguration(workspace.letter_configuration)
  
  // Validate each session and consistency
  for (const session of workspace.sessions) {
    parseResearchSessionInternal(session, preserveLegacyFinalHistory)
  }
  
  validateSessionConsistency(workspace)
  
  return structuredClone(workspace)
}

export function parseWorkspaceExport(value: unknown): WorkspaceExport {
  return parseWorkspaceExportInternal(value)
}

export function migrateResearchSession(value: unknown): ResearchSession {
  const parsed = parseResearchSessionInternal(value, true)
  if (parsed.schema_version === '1.4.0') return parsed
  const version12 = migrateResearchSessionTo12(parsed)
  const version13 = version12.schema_version === '1.3.0' ? version12 : parseResearchSessionInternal({
    ...version12, schema_version: '1.3.0',
  }, true)
  const migrated = structuredClone(version13)
  if (migrated.feedback?.format === 'paired_document_generation') {
    const selectedReview = migrated.feedback.review?.selected_review
    const decision = selectedReview?.decision
    if (selectedReview && decision?.status === 'approved') {
      selectedReview.decision = { ...decision, student_content_scope: 'feedback_only' }
    }
  }
  return parseResearchSessionInternal({ ...migrated, schema_version: '1.4.0' }, true)
}

function migrateResearchSessionTo11(session: ResearchSession): ResearchSession {
  if (session.schema_version === '1.1.0'
    || session.schema_version === '1.2.0'
    || session.schema_version === '1.3.0' || session.schema_version === '1.4.0') return session
  return parseResearchSessionInternal({
    ...session,
    schema_version: '1.1.0',
    bundle_position: null,
    analytics: session.analytics ? { ...session.analytics, generation_backend_commit: null } : null,
  }, true)
}

function migrateResearchSessionTo12(session: ResearchSession): ResearchSession {
  if (session.schema_version === '1.2.0' || session.schema_version === '1.3.0' || session.schema_version === '1.4.0') return session
  const version11 = migrateResearchSessionTo11(session)
  const feedback = version11.feedback
    ? {
        ...version11.feedback,
        format: version11.feedback.format === 'document_generation' ? 'document_generation' as const : 'legacy' as const,
      }
    : null
  return parseResearchSessionInternal({
    ...version11,
    schema_version: '1.2.0',
    feedback,
  }, true)
}

export function migrateWorkspaceExport(value: unknown): CurrentWorkspaceExport {
  const parsed = parseWorkspaceExportInternal(value, true)
  if (parsed.schema_version === '1.5.0') return parsed
  const migrated = parseWorkspaceExportInternal({
    ...parsed,
    schema_version: '1.5.0',
    letter_configuration: defaultFeedbackLetterConfiguration(),
    sessions: parsed.sessions.map(migrateResearchSession),
  }, true)
  requireThat(migrated.schema_version === '1.5.0', 'Workspace migration failed.')
  return migrated
}

function requirePrefix<T>(before: T[], after: T[], message: string): void {
  requireThat(after.length >= before.length
    && before.every((value, index) => canonicalJson(value) === canonicalJson(after[index])), message)
}

function validateM8ProgressionTransition(
  previous: ResearchSession,
  next: ResearchSession,
  newlyAddedEvents: ResearchEvent[],
): void {
  const priorFeedback = previous.feedback
  const nextFeedback = next.feedback
  const m8Events = newlyAddedEvents.filter(event =>
    event.type === 'feedback_comparison_assigned'
    || event.type === 'paired_feedback_evaluation_resolved'
    || event.type === 'feedback_condition_selected')
  if (priorFeedback?.format !== 'paired_document_generation') {
    requireThat(m8Events.length === 0,
      'M8 progression events require an established paired-feedback predecessor.')
    return
  }
  requireThat(nextFeedback?.format === 'paired_document_generation',
    'Paired feedback format and condition records are immutable.')
  const before = priorFeedback.review
  const after = nextFeedback.review
  if (!before && after) {
    requireThat(previous.schema_version === '1.4.0'
      && previous.stage === 'feedback_review'
      && previous.analytics?.locked_at
      && previous.analytics.confirmed_at
      && priorFeedback.conditions.G1.original
      && priorFeedback.conditions['G1.1'].original
      && compareFeedbackPair(priorFeedback.conditions.G1.original, priorFeedback.conditions['G1.1'].original).comparable,
    'A new M8 assignment requires an established eligible comparable pair.')
    requireThat(!after.paired_evaluation
      && !after.selection
      && !after.selected_review
      && m8Events.length === 1
      && m8Events[0].type === 'feedback_comparison_assigned'
      && newlyAddedEvents.length === 1,
    'An ordinary transition may establish only the durable assignment gate.')
  }
  if (!before || !after) return

  const beforeEvaluation = before.paired_evaluation
  const afterEvaluation = after.paired_evaluation
  const resolutionEvents = newlyAddedEvents.filter(event => event.type === 'paired_feedback_evaluation_resolved')
  if ((!beforeEvaluation || beforeEvaluation.status === 'draft')
    && afterEvaluation
    && afterEvaluation.status !== 'draft') {
    requireThat(resolutionEvents.length === 1
      && !before.selection
      && !after.selection
      && !newlyAddedEvents.some(event => event.type === 'feedback_condition_selected'),
    'Paired evaluation resolution requires the assigned unresolved predecessor and its single resolution event.')
  } else {
    requireThat(resolutionEvents.length === 0,
      'A paired evaluation resolution event requires a new durable resolution.')
  }

  if (!before.selection && after.selection) {
    requireThat(beforeEvaluation?.status === 'submitted' || beforeEvaluation?.status === 'skipped',
      'Selection requires a durably resolved paired evaluation in the predecessor.')
    requireThat(!afterEvaluation || canonicalJson(afterEvaluation) === canonicalJson(beforeEvaluation),
      'Selection cannot resolve or change the paired evaluation in the same transition.')
    requireThat(m8Events.filter(event => event.type === 'feedback_condition_selected').length === 1
      && newlyAddedEvents.length === 1
      && canonicalJson(previous.evaluations) === canonicalJson(next.evaluations),
    'Selection must be an isolated gate transition before questionnaire resolution.')
  }

  const baselineResolvedNow = next.evaluations.some(evaluation =>
    evaluation.questionnaire_id === 'feedback_baseline'
    && (evaluation.status === 'submitted' || evaluation.status === 'skipped')
    && !previous.evaluations.some(prior => prior.questionnaire_id === 'feedback_baseline'
      && canonicalJson(prior.artifact) === canonicalJson(evaluation.artifact)
      && prior.status !== 'draft'))
  if (baselineResolvedNow) {
    requireThat(before.selection
      && !before.selected_review?.baseline_reference
      && before.paired_evaluation?.status !== 'draft'
      && canonicalJson(priorFeedback.review?.selection) === canonicalJson(nextFeedback.review?.selection)
      && canonicalJson(priorFeedback.review?.selected_review?.draft)
        === canonicalJson(nextFeedback.review?.selected_review?.draft)
      && canonicalJson(priorFeedback.review?.selected_review?.revisions)
        === canonicalJson(nextFeedback.review?.selected_review?.revisions)
      && !nextFeedback.review?.selected_review?.finalization
      && !next.evaluations.some(evaluation => evaluation.questionnaire_id === 'feedback_final'),
    'Baseline resolution requires an established selection and unresolved baseline predecessor.')
    requireThat(!newlyAddedEvents.some(event => event.type === 'feedback_revision_recorded'
      || event.type === 'feedback_condition_selected'),
    'Baseline resolution cannot be coalesced with another progression gate.')
  }
}

export function assertResearchSessionTransition(previousValue: ResearchSession, nextValue: ResearchSession): void {
  const previous = migrateResearchSession(previousValue)
  const next = migrateResearchSession(nextValue)
  requireThat(previous.session_id === next.session_id
    && previous.lecturer_id === next.lecturer_id
    && previous.bundle_id === next.bundle_id
    && previous.reflection_id === next.reflection_id
    && previous.reflection_label === next.reflection_label
    && previous.prepared_text === next.prepared_text,
  'Research session identity and prepared text are immutable.')
  requireThat(next.revision >= previous.revision
    && (next.revision !== previous.revision || canonicalJson(next) === canonicalJson(previous)),
  'A changed research session must have a higher revision.')
  if (terminalStages.includes(previous.stage)) {
    requireThat(canonicalJson(next) === canonicalJson(previous), 'Terminal sessions are read-only.')
  }
  requirePrefix(previous.events, next.events, 'Research events are append-only.')
  requirePrefix(previous.analytics_attempt_ids ?? [], next.analytics_attempt_ids ?? [], 'Analytics attempt history is append-only.')
  if (previous.feedback_attempt_ids) {
    requirePrefix(previous.feedback_attempt_ids, next.feedback_attempt_ids ?? [], 'Feedback attempt history is append-only.')
  }
  if (previous.analytics) {
    requireThat(next.analytics
      && canonicalJson(previous.analytics.original) === canonicalJson(next.analytics.original),
    'Original analytics are immutable.')
    if (previous.analytics.confirmed_at) {
      requireThat(next.analytics.confirmed_at === previous.analytics.confirmed_at,
        'Analytics confirmation is immutable.')
      requireThat(canonicalJson(previous.analytics.reviewed) === canonicalJson(next.analytics.reviewed),
        'Confirmed reviewed analytics are immutable.')
    }
    if (previous.analytics.locked_at) {
      requireThat(next.analytics.locked_at === previous.analytics.locked_at
        && canonicalJson(previous.analytics.reviewed) === canonicalJson(next.analytics.reviewed),
      'Locked confirmed analytics cannot be changed or unlocked.')
    }
  }
  if (!previous.analytics?.locked_at && next.analytics?.locked_at) {
    const firstRequest = next.events.find(event => event.type === 'feedback_requested')
    const newRequestEvents = next.events.slice(previous.events.length)
    const details = firstRequest?.details
    const matchingPending = next.feedback?.format === 'paired_document_generation'
      ? Object.values(next.feedback.conditions).some(condition =>
        condition.request.state === 'pending' && condition.request.attempt_id === (isRecord(details) ? details.attempt_id : undefined))
      : next.feedback_request?.state === 'pending'
        && next.feedback_request.attempt_id === (isRecord(details) ? details.attempt_id : undefined)
    requireThat(previous.analytics?.confirmed_at
      && firstRequest
      && newRequestEvents.includes(firstRequest)
      && firstRequest.timestamp === next.analytics.locked_at
      && matchingPending,
    'The permanent analytics lock must be established by the first legitimate pending feedback request.')
  }
  const priorFeedback = previous.feedback
  const nextFeedback = next.feedback
  const newlyAddedEvents = next.events.slice(previous.events.length)
  validateM8ProgressionTransition(previous, next, newlyAddedEvents)
  if (priorFeedback?.format === 'paired_document_generation'
    && priorFeedback.review?.selected_review
    && nextFeedback?.format === 'paired_document_generation'
    && nextFeedback.review?.selected_review?.decision
    && !priorFeedback.review.selected_review.decision) {
    const decision = nextFeedback.review.selected_review.decision
    if (decision.status === 'approved') {
      requireThat(decision.student_content_scope === 'annotated_reflection_and_feedback',
        'New approvals must cover annotated reflection and feedback.')
      projectSelectedAnnotatedStudentContent(previous)
    }
    const eligibility = selectedFeedbackFinalizationEligibility(previous)
    requireThat(previous.stage === 'feedback_review'
      && eligibility.common.length === 0
      && (decision.status !== 'approved' || eligibility.approval.length === 0),
    'Terminal commitment requires an eligible exact predecessor.')
    const normalized = structuredClone(next)
    if (normalized.feedback?.format !== 'paired_document_generation' || !normalized.feedback.review?.selected_review) {
      throw new Error('Terminal commitment requires selected review data.')
    }
    delete normalized.feedback.review.selected_review.decision
    normalized.stage = previous.stage
    normalized.revision = previous.revision
    normalized.updated_at = previous.updated_at
    normalized.events = structuredClone(previous.events)
    requireThat(next.revision === previous.revision + 1
      && next.updated_at === decision.timestamp
      && newlyAddedEvents.length === 1
      && canonicalJson(normalized) === canonicalJson(previous),
    'Terminal commitment must be an isolated decision with one event and revision.')
  }
  if (priorFeedback?.format === 'paired_document_generation') {
    requireThat(nextFeedback?.format === 'paired_document_generation',
      'Paired feedback format and condition records are immutable.')
    for (const condition of ['G1', 'G1.1'] as const) {
      const before = priorFeedback.conditions[condition]
      const after = nextFeedback.conditions[condition]
      requirePrefix(before.attempt_ids, after.attempt_ids, `Paired ${condition} attempt history is append-only.`)
      if (before.original) {
        requireThat(canonicalJson(before.original) === canonicalJson(after.original),
          `Successful ${condition} feedback original is immutable.`)
      }
    }
    if (priorFeedback.review) {
      requireThat(nextFeedback.review, 'An assigned M8 review cannot be removed.')
      requireThat(priorFeedback.review.protocol_id === nextFeedback.review.protocol_id
        && priorFeedback.review.protocol_version === nextFeedback.review.protocol_version
        && priorFeedback.review.assigned_at === nextFeedback.review.assigned_at
        && canonicalJson(priorFeedback.review.display_order) === canonicalJson(nextFeedback.review.display_order),
      'M8 assignment identity is immutable.')
      if (priorFeedback.review.paired_evaluation
        && priorFeedback.review.paired_evaluation.status !== 'draft') {
        requireThat(canonicalJson(priorFeedback.review.paired_evaluation)
          === canonicalJson(nextFeedback.review.paired_evaluation),
        'A resolved paired evaluation is immutable.')
      }
      if (priorFeedback.review.selection) {
        requireThat(canonicalJson(priorFeedback.review.selection)
          === canonicalJson(nextFeedback.review.selection),
        'M8 candidate selection is immutable.')
      }
      if (priorFeedback.review.selected_review) {
        requireThat(nextFeedback.review.selected_review,
          'An initialized selected feedback trajectory cannot be removed.')
        requirePrefix(priorFeedback.review.selected_review.revisions,
          nextFeedback.review.selected_review.revisions,
          'Selected feedback revision history is append-only.')
        if (priorFeedback.review.selected_review.baseline_reference) {
          requireThat(canonicalJson(priorFeedback.review.selected_review.baseline_reference)
            === canonicalJson(nextFeedback.review.selected_review.baseline_reference),
          'The selected-original baseline reference is immutable.')
        }
        if (priorFeedback.review.selected_review.decision) {
          requireThat(canonicalJson(priorFeedback.review.selected_review.decision)
            === canonicalJson(nextFeedback.review.selected_review.decision),
          'A terminal selected feedback decision is immutable.')
        }
      }
    }
    if (nextFeedback.review?.selected_review && nextFeedback.review.selection) {
      const beforeRevisions = priorFeedback.review?.selected_review?.revisions ?? []
      const afterReview = nextFeedback.review.selected_review
      const appendedRevisions = afterReview.revisions.slice(beforeRevisions.length)
      const appendedRevisionEvents = next.events.slice(previous.events.length)
        .filter(event => event.type === 'feedback_revision_recorded')
      if (appendedRevisions.length || appendedRevisionEvents.length) {
        const original = nextFeedback.conditions[nextFeedback.review.selection.condition].original
        requireThat(original, 'Selected feedback original is required for revision transitions.')
        let lastContent = beforeRevisions.at(-1)?.feedback ?? projectEditableFeedbackContent(original)
        requireThat(appendedRevisionEvents.length === appendedRevisions.length,
          'Each newly appended selected checkpoint requires exactly one revision event.')
        for (const [index, revision] of appendedRevisions.entries()) {
          requireThat(canonicalJson(lastContent) !== canonicalJson(revision.feedback),
            'New selected feedback checkpoints must differ from the previous checkpoint.')
          const event = appendedRevisionEvents[index]
          requireThat(event.timestamp === revision.timestamp
            && isRecord(event.details)
            && event.details.feedback_revision === revision.revision
            && event.details.trigger === revision.trigger,
          'Selected checkpoint must match its ordered revision event.')
          lastContent = revision.feedback
        }
        if (appendedRevisions.length) {
          const currentRevision = afterReview.revisions.at(-1)!.revision
          for (const outcome of [afterReview.finalization?.assessment, afterReview.finalization?.feedback]) {
            requireThat(!outcome || outcome.artifact.revision === currentRevision,
              'New checkpoints invalidate outdated finalization outcomes.')
          }
        }
      }
    }
    if (priorFeedback.review?.selection) {
      const appendedEvents = next.events.slice(previous.events.length)
      const previousCheckpoint = latestSelectedFeedbackCheckpoint(previous).artifact
      const nextCheckpoint = latestSelectedFeedbackCheckpoint(next).artifact
      const baselineWasResolved = priorFeedback.review?.selected_review?.baseline_reference
        && previous.evaluations.some(evaluation =>
          evaluation.questionnaire_id === 'feedback_baseline'
          && (evaluation.status === 'submitted' || evaluation.status === 'skipped')
          && canonicalJson(evaluation.artifact) === canonicalJson(priorFeedback.review?.selected_review?.baseline_reference))
      const finalEvaluationChanges = next.evaluations.filter(evaluation =>
        evaluation.questionnaire_id === 'feedback_final'
        && !previous.evaluations.some(prior => prior.questionnaire_id === 'feedback_final'
          && canonicalJson(prior.artifact) === canonicalJson(evaluation.artifact)
          && canonicalJson(prior) === canonicalJson(evaluation)))
      const checkpointAdvanced = canonicalJson(previousCheckpoint) !== canonicalJson(nextCheckpoint)
      const outcomeChanged = canonicalJson(priorFeedback.review?.selected_review?.finalization)
        !== canonicalJson(nextFeedback.review?.selected_review?.finalization)
      if (finalEvaluationChanges.length
        || (outcomeChanged && (!checkpointAdvanced
          || nextFeedback.review?.selected_review?.finalization !== undefined))) {
        requireThat(baselineWasResolved
          && !hasUncheckpointedSelectedFeedback(previous)
          && !checkpointAdvanced,
        'Final research records require a resolved baseline, no uncheckpointed changes, and the exact durable current checkpoint predecessor.')
      }
      for (const priorEvaluation of previous.evaluations) {
        const key = `${priorEvaluation.questionnaire_id}:${canonicalJson(priorEvaluation.artifact)}`
        const nextEvaluation = next.evaluations.find(item =>
          `${item.questionnaire_id}:${canonicalJson(item.artifact)}` === key)
        requireThat(nextEvaluation, 'Modern paired evaluation history cannot be removed or reassigned.')
        if (canonicalJson(nextEvaluation) === canonicalJson(priorEvaluation)) continue
        if (priorEvaluation.questionnaire_id === 'feedback_final') {
          const currentRevision = nextFeedback.review?.selected_review?.revisions.at(-1)?.revision ?? 0
          requireThat(isSelectedFeedbackRef(nextEvaluation.artifact)
            && nextEvaluation.artifact.revision === currentRevision,
          'Only the current selected feedback checkpoint can be changed.')
        }
        if (priorEvaluation.status === 'draft' && nextEvaluation.status === 'draft') {
          const hasResolutionEvent = appendedEvents.some(event =>
            ['evaluation_submitted', 'evaluation_updated', 'evaluation_skipped'].includes(event.type)
            && isRecord(event.details)
            && event.details.questionnaire_id === priorEvaluation.questionnaire_id
            && canonicalJson(event.details.artifact) === canonicalJson(priorEvaluation.artifact))
          requireThat(!hasResolutionEvent,
            'Draft-to-draft questionnaire persistence cannot emit a resolution event.')
          continue
        }
        if (priorEvaluation.questionnaire_id === 'feedback_baseline'
          && (priorEvaluation.status === 'submitted' || priorEvaluation.status === 'skipped')) {
          throw new Error('A resolved selected-original baseline evaluation is immutable.')
        }
        const eventType = priorEvaluation.status === 'draft'
          ? nextEvaluation.status === 'submitted' ? 'evaluation_submitted'
            : nextEvaluation.status === 'skipped' ? 'evaluation_skipped' : undefined
          : 'evaluation_updated'
        if (priorEvaluation.questionnaire_id === 'feedback_final'
          && priorEvaluation.status !== 'draft') {
          const previousLatestRevision = priorFeedback.review.selected_review?.revisions.at(-1)?.revision ?? 0
          const nextLatestRevision = nextFeedback.review?.selected_review?.revisions.at(-1)?.revision ?? 0
          requireThat(isSelectedFeedbackRef(priorEvaluation.artifact)
            && priorEvaluation.artifact.revision === previousLatestRevision
            && nextLatestRevision === previousLatestRevision,
          'Only the current selected feedback evaluation can be updated.')
        }
        const matchingEvent = eventType && appendedEvents.some(event => event.type === eventType
          && isRecord(event.details)
          && event.details.questionnaire_id === priorEvaluation.questionnaire_id
          && canonicalJson(event.details.artifact) === canonicalJson(priorEvaluation.artifact))
        requireThat(matchingEvent,
          'Modern paired evaluation changes require the matching resolution or same-reference update event.')
      }
      const previousEvaluationKeys = new Set(previous.evaluations.map(item =>
        `${item.questionnaire_id}:${canonicalJson(item.artifact)}`))
      for (const evaluation of next.evaluations) {
        if (evaluation.questionnaire_id !== 'feedback_final'
          || previousEvaluationKeys.has(`${evaluation.questionnaire_id}:${canonicalJson(evaluation.artifact)}`)) continue
        const currentRevision = nextFeedback.review?.selected_review?.revisions.at(-1)?.revision ?? 0
        requireThat(isSelectedFeedbackRef(evaluation.artifact)
          && evaluation.artifact.revision === currentRevision,
        'A new final evaluation must reference the current selected feedback checkpoint.')
      }
    }
  } else if (priorFeedback) {
    requireThat(nextFeedback && canonicalJson(priorFeedback) === canonicalJson(nextFeedback),
      'Historical feedback records are read-only during ordinary session updates.')
  } else {
    requireThat(!(nextFeedback && (nextFeedback.format === 'legacy' || nextFeedback.format === 'document_generation')),
      'Historical feedback cannot be introduced through an ordinary session update.')
  }
}

export function isAnalyticsReviewReadOnly(session: ResearchSession): boolean {
  const reviewed = session.analytics?.reviewed
  if (!reviewed || typeof reviewed !== 'object' || !('document_text' in reviewed)) return false
  return reviewed.document_text !== session.prepared_text
}

export function orderResearchSessions(sessions: ResearchSession[]): ResearchSession[] {
  const earliest = new Map<string, number>()
  for (const session of sessions) {
    const time = Date.parse(session.created_at)
    earliest.set(session.bundle_id, Math.min(earliest.get(session.bundle_id) ?? time, time))
  }
  const lexical = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
  return [...sessions].sort((a, b) => {
    const group = earliest.get(a.bundle_id)! - earliest.get(b.bundle_id)! || lexical(a.bundle_id, b.bundle_id)
    if (group) return group
    if (a.bundle_position != null && b.bundle_position != null) return a.bundle_position - b.bundle_position
    if (a.bundle_position != null) return -1
    if (b.bundle_position != null) return 1
    const aNumber = BigInt(a.reflection_label.slice(1))
    const bNumber = BigInt(b.reflection_label.slice(1))
    return (aNumber < bNumber ? -1 : aNumber > bNumber ? 1 : 0) || lexical(a.reflection_id, b.reflection_id)
  })
}

// ============================================================================
// Factory Functions
// ============================================================================

export function createReflectionBundle(
  reflections: Array<{ reflection_label: string; prepared_text: string }>,
  bundleId?: string,
  createdAt?: string
): ReflectionBundle {
  requireThat(reflections.length > 0 && reflections.length <= 1000, 'Reflection bundle must contain 1–1000 reflections.')
  if (bundleId) requireUUID(bundleId, 'Bundle ID')
  const labels = reflections.map((_, index) => `R${String(index + 1).padStart(3, '0')}`)
  const bundle: ReflectionBundle = {
    kind: 'prebi_reflection_bundle',
    schema_version: '1.0.0',
    bundle_id: brandUUID(bundleId || browserRandomUUID()),
    created_at: createdAt || new Date().toISOString(),
    reflections: reflections.map((r, index) => ({
      reflection_id: brandUUID(browserRandomUUID()),
      reflection_label: labels[index],
      prepared_text: r.prepared_text,
    })),
  }
  
  return parseReflectionBundle(bundle)
}

export function createResearchSession(
  lecturerId: LecturerId,
  bundleId: BundleId,
  reflection: Reflection,
  sessionId?: string,
  createdAt?: string,
  bundlePosition: number | null = null
): ResearchSession {
  if (sessionId) requireUUID(sessionId, 'Session ID')
  requireUUID(bundleId, 'Bundle ID')
  requireUUID(reflection.reflection_id, 'Reflection ID')
  const now = createdAt || new Date().toISOString()
  const idleRequest = (): TechnicalRequestState => ({ state: 'idle', attempt_id: null, started_at: null, finished_at: null, safe_error_category: null })
  
  const session: ResearchSession = {
    kind: 'prebi_research_session',
    schema_version: '1.4.0',
    session_id: brandUUID(sessionId || browserRandomUUID()),
    lecturer_id: lecturerId,
    bundle_id: bundleId,
    reflection_id: reflection.reflection_id,
    reflection_label: reflection.reflection_label,
    bundle_position: bundlePosition,
    prepared_text: reflection.prepared_text,
    revision: 0,
    created_at: now,
    updated_at: now,
    stage: 'prepared',
    analytics: null,
    feedback: null,
    analytics_request: idleRequest(),
    feedback_request: idleRequest(),
    analytics_attempt_ids: [],
    feedback_attempt_ids: [],
    evaluations: [],
    events: [{ sequence: 1, timestamp: now, type: 'reflection_prepared', details: { preparation_method: 'manual' } }],
  }
  
  return parseResearchSession(session)
}

// ============================================================================
// Pure Lifecycle Transitions
// ============================================================================

const terminalStages: SessionStage[] = ['approved', 'analytics_rejected', 'feedback_rejected']
function nextSession(session: ResearchSession, patch: Partial<ResearchSessionBase> & { analytics?: AnalyticsContainer | null }, timestamp = new Date().toISOString(), revisionIncrement = 1): ResearchSession {
  requireThat(!terminalStages.includes(session.stage), 'Terminal sessions are read-only.')
  const next = parseResearchSession(structuredClone({ ...session, ...patch, revision: session.revision + revisionIncrement, updated_at: timestamp }))
  assertResearchSessionTransition(session, next)
  return next
}

function appendEvent(session: ResearchSession, type: ResearchEventType, timestamp: string, details: Record<string, unknown> | null = null): ResearchEvent[] {
  const sequence = session.events.reduce((maximum, event) => Math.max(maximum, event.sequence), 0) + 1
  return [...session.events, { sequence, timestamp, type, ...(details === null ? { details: null } : { details }) }]
}

export function beginAnalyticsRequest(session: ResearchSession, attemptId: string, timestamp = new Date().toISOString(), analytics?: unknown): ResearchSession {
  requireThat(ATTEMPT_ID.test(attemptId), 'Attempt ID is invalid.')
  requireThat(['prepared', 'analytics_review'].includes(session.stage), 'Analytics request is not allowed from this source stage.')
  requireThat(session.analytics_request?.state !== 'pending', 'An analytics request is already pending.')
  requireThat(session.analytics_request?.state !== 'succeeded', 'Analytics generation already succeeded; no new analytics request is allowed.')
  requireThat(session.analytics?.locked_at == null, 'Analytics are locked and cannot be regenerated.')
  requireThat(!(session.analytics_attempt_ids ?? []).includes(attemptId), 'Analytics attempt identifier was already used.')
  const analyticsContainer = analytics === undefined ? session.analytics : session.analytics
  const attemptIds = [...(session.analytics_attempt_ids ?? []), attemptId]
  return nextSession(session, {
    stage: session.stage,
    analytics: analyticsContainer,
    analytics_request: { state: 'pending', attempt_id: attemptId, started_at: timestamp, finished_at: null, safe_error_category: null },
    analytics_attempt_ids: attemptIds,
    events: appendEvent(session, 'analytics_requested', timestamp, { attempt_id: attemptId }),
  }, timestamp)
}

export function finishAnalyticsRequest(session: ResearchSession, attemptId: string, result: 'succeeded' | 'failed' | 'interrupted', timestamp = new Date().toISOString(), analytics?: unknown, safeErrorCategory?: string): ResearchSession {
  requireThat(session.analytics_request?.attempt_id === attemptId, 'Attempt ID does not match the pending analytics request.')
  requireThat(session.analytics_request?.state === 'pending', 'No pending analytics request.')
  requireThat(['prepared', 'analytics_review'].includes(session.stage), 'Analytics request completion is not allowed from this stage.')
  requireThat(result !== 'succeeded' || analytics !== undefined, 'Successful analytics completion requires an analytics artifact.')
  if (result === 'succeeded' && session.schema_version === '1.1.0') {
    requireThat(typeof analytics === 'object' && analytics !== null && 'generation_backend_commit' in analytics
      && typeof analytics.generation_backend_commit === 'string' && /^[0-9a-f]{40}$/.test(analytics.generation_backend_commit),
    'Successful analytics requires a backend generation provenance commit in the expected format.')
  }
  const state = result
  const eventType: ResearchEventType = result === 'succeeded' ? 'analytics_succeeded' : result === 'failed' ? 'analytics_failed' : 'analytics_interrupted'
  const eventDetails = result === 'failed'
    ? { attempt_id: attemptId, safe_error_category: safeErrorCategory ?? 'unknown_error' }
    : { attempt_id: attemptId }
  const next = structuredClone({
    ...session,
    stage: result === 'succeeded' ? 'analytics_review' : 'prepared',
    ...(result === 'succeeded' && analytics !== undefined ? {
      analytics: {
        ...(analytics as AnalyticsContainer),
        source_commit: G1_BACKEND_COMMIT,
      },
    } : {}),
    analytics_request: { ...session.analytics_request, state, finished_at: timestamp, safe_error_category: safeErrorCategory ?? null },
    events: appendEvent(session, eventType, timestamp, eventDetails),
    updated_at: timestamp,
    revision: session.revision + 1,
  })
  return parseResearchSession(next)
}

function validateAnalyticsReviewSource(session: ResearchSession): void {
  requireThat(session.analytics, 'Analytics are required before review completion.')
  requireThat(session.stage === 'analytics_review', 'Analytics review completion is not allowed from this source stage.')
  requireThat(session.analytics_request?.state === 'succeeded', 'Analytics must complete successfully before review completion.')
  requireThat(session.analytics.locked_at == null, 'Locked analytics cannot be completed.')
  requireThat(session.analytics.confirmed_at == null, 'Analytics are already confirmed.')
  requireThat(session.analytics.rejection == null, 'Rejected analytics cannot be completed again.')
  requireThat(isRecord(session.analytics.original) && session.analytics.original.state === 'original',
    'Original analytics must be in the original state.')
  requireThat(session.analytics.reviewed == null
    || (isRecord(session.analytics.reviewed) && session.analytics.reviewed.state === 'working'),
    'Reviewed analytics must be in the working state.')
}

export function confirmAnalytics(session: ResearchSession, timestamp = new Date().toISOString()): ResearchSession {
  validateAnalyticsReviewSource(session)
  requireThat(session.analytics, 'Analytics are required before confirmation.')
  const analytics = structuredClone(session.analytics!)
  analytics.source_commit = G1_BACKEND_COMMIT
  const reviewedArtifact = structuredClone(analytics.reviewed ?? analytics.original)
  requireThat(isRecord(reviewedArtifact), 'Reviewed analytics must be an object.')
  requireThat(reviewedArtifact.state === 'working' || reviewedArtifact.state === 'original',
    'Reviewed analytics must be working or original before confirmation.')
  reviewedArtifact.state = 'confirmed'
  analytics.reviewed = reviewedArtifact
  analytics.confirmed_at = timestamp
  const next = nextSession(session, { analytics, stage: 'analytics_confirmed', events: appendEvent(session, 'analytics_confirmed', timestamp) }, timestamp)
  requireThat(next.analytics_request?.state === 'succeeded', 'Confirmed analytics must preserve successful request state.')
  return next
}

export function rejectAnalytics(session: ResearchSession, timestamp = new Date().toISOString(), explanation?: string): ResearchSession {
  validateAnalyticsReviewSource(session)
  const analytics = structuredClone(session.analytics!)
  analytics.rejection = { timestamp, ...(explanation !== undefined ? { explanation } : {}) }
  analytics.confirmed_at = null
  return nextSession(session, { analytics, feedback: null, stage: 'analytics_rejected', events: appendEvent(session, 'analytics_rejected', timestamp) }, timestamp)
}

export function beginFeedbackRequest(session: ResearchSession, attemptId: string, timestamp = new Date().toISOString(), feedback?: unknown): ResearchSession {
  requireThat(session.schema_version !== '1.2.0' && session.schema_version !== '1.3.0' && session.schema_version !== '1.4.0',
    'New feedback generation requires the paired G1/G1.1 lifecycle.')
  requireThat(ATTEMPT_ID.test(attemptId), 'Attempt ID is invalid.')
  requireThat(session.analytics?.confirmed_at, 'Feedback requires confirmed analytics.')
  requireThat(['analytics_confirmed', 'feedback_review'].includes(session.stage), 'Feedback request is not allowed from this source stage.')
  requireThat(session.feedback_request?.state !== 'pending', 'A feedback request is already pending.')
  requireThat(session.feedback_request?.state !== 'succeeded', 'Feedback generation already succeeded; no new feedback request is allowed.')
  requireThat(!(session.feedback_attempt_ids ?? []).includes(attemptId), 'Feedback attempt identifier was already used.')
  const analytics = structuredClone(session.analytics!)
  analytics.locked_at = analytics.locked_at ?? timestamp
  return nextSession(session, {
    stage: session.stage,
    analytics,
    feedback: feedback === undefined ? session.feedback : (feedback as FeedbackContainer),
    feedback_request: { state: 'pending', attempt_id: attemptId, started_at: timestamp, finished_at: null, safe_error_category: null },
    feedback_attempt_ids: [...(session.feedback_attempt_ids ?? []), attemptId],
    events: appendEvent(session, 'feedback_requested', timestamp, {
      attempt_id: attemptId,
      confirmed_analytics_reference: {
        type: 'analytics',
        revision: 0,
        state: 'confirmed',
        confirmed_at: session.analytics.confirmed_at,
      },
    }),
  }, timestamp)
}

export function finishFeedbackRequest(session: ResearchSession, attemptId: string, result: 'succeeded' | 'failed' | 'interrupted', timestamp = new Date().toISOString(), feedback?: unknown, safeErrorCategory?: string): ResearchSession {
  requireThat(session.schema_version !== '1.2.0' && session.schema_version !== '1.3.0' && session.schema_version !== '1.4.0',
    'New feedback generation requires the paired G1/G1.1 lifecycle.')
  requireThat(session.feedback_request?.attempt_id === attemptId, 'Attempt ID does not match the pending feedback request.')
  requireThat(session.feedback_request?.state === 'pending', 'No pending feedback request.')
  requireThat(['analytics_confirmed', 'feedback_review'].includes(session.stage), 'Feedback request completion is not allowed from this stage.')
  requireThat(result !== 'succeeded' || feedback !== undefined, 'Successful feedback completion requires feedback.')
  const eventType: ResearchEventType = result === 'succeeded' ? 'feedback_succeeded' : result === 'failed' ? 'feedback_failed' : 'feedback_interrupted'
  const eventDetails = result === 'failed'
    ? { attempt_id: attemptId, safe_error_category: safeErrorCategory ?? 'unknown_error' }
    : { attempt_id: attemptId }
  const next = structuredClone({
    ...session,
    ...(result === 'succeeded' && feedback !== undefined ? { feedback: feedback as FeedbackContainer } : {}),
    stage: result === 'succeeded' ? 'feedback_review' : 'analytics_confirmed',
    analytics: structuredClone(session.analytics),
    feedback_request: { ...session.feedback_request, state: result, finished_at: timestamp, safe_error_category: safeErrorCategory ?? null },
    updated_at: timestamp,
    revision: session.revision + 1,
    events: appendEvent(session, eventType, timestamp, eventDetails),
  })
  return parseResearchSession(next)
}

function emptyPairedFeedbackState(): PairedFeedbackContainer {
  const idleRequest = (): TechnicalRequestState => ({
    state: 'idle',
    attempt_id: null,
    started_at: null,
    finished_at: null,
    safe_error_category: null,
  })
  return {
    format: 'paired_document_generation',
    conditions: {
      G1: { request: idleRequest(), attempt_ids: [], original: null },
      'G1.1': { request: idleRequest(), attempt_ids: [], original: null },
    },
  }
}

export function beginPairedFeedbackRequest(
  session: ResearchSession,
  condition: FeedbackCondition,
  attemptId: string,
  timestamp = new Date().toISOString(),
): ResearchSession {
  requireThat(session.schema_version === '1.2.0' || session.schema_version === '1.3.0' || session.schema_version === '1.4.0',
    'Paired feedback requests require ResearchSession v1.2.0 or later.')
  requireThat(ATTEMPT_ID.test(attemptId), 'Attempt ID is invalid.')
  requireThat(session.stage === 'analytics_confirmed', 'Paired feedback requests require confirmed analytics.')
  const analytics = session.analytics
  const confirmedAt = analytics?.confirmed_at
  requireThat(typeof confirmedAt === 'string', 'Paired feedback requires confirmed analytics.')
  const reviewed = analytics?.reviewed
  const metadata = isRecord(reviewed) ? reviewed.metadata : undefined
  requireThat(analytics
    && analytics.rejection === null
    && isRecord(reviewed)
    && reviewed.state === 'confirmed'
    && reviewed.document_id === session.reflection_id
    && reviewed.original_text === session.prepared_text
    && reviewed.document_text === session.prepared_text
    && isRecord(metadata)
    && metadata.schema_version === '1.0.0'
    && metadata.codebook_version === '0.1.0'
    && !isAnalyticsReviewReadOnly(session),
  'Paired feedback requires supported, unmodified confirmed analytics.')
  requireThat(session.analytics_request?.state === 'succeeded'
    && !!session.analytics_request.attempt_id
    && session.analytics_attempt_ids?.includes(session.analytics_request.attempt_id)
    && session.events.some(event => event.type === 'analytics_succeeded'
      && isRecord(event.details)
      && event.details.attempt_id === session.analytics_request?.attempt_id)
    && session.events.some(event => event.type === 'analytics_confirmed'),
  'Paired feedback requires a complete successful analytics history.')
  const hasPairedHistory = session.feedback?.format === 'paired_document_generation'
  requireThat(hasPairedHistory
    ? session.feedback_request === undefined && session.feedback_attempt_ids === undefined
    : session.feedback_request?.state === 'idle' && (session.feedback_attempt_ids?.length ?? 0) === 0,
  'Historical single-generation feedback attempts cannot be reused for paired generation.')
  const currentFeedback = session.feedback ?? emptyPairedFeedbackState()
  requireThat(currentFeedback.format === 'paired_document_generation',
    'Historical single-generation or legacy feedback cannot be promoted to paired feedback.')
  const conditions = structuredClone(currentFeedback.conditions)
  const conditionState = conditions[condition]
  const otherCondition: FeedbackCondition = condition === 'G1' ? 'G1.1' : 'G1'
  requireThat(conditions[otherCondition].request.state !== 'pending',
    'Only one feedback condition request may be pending for a session.')
  requireThat(['idle', 'failed', 'interrupted'].includes(conditionState.request.state)
    && conditionState.original === null,
  `Feedback condition ${condition} is not eligible for another request.`)
  requireThat(!Object.values(conditions).some(state => state.attempt_ids.includes(attemptId)),
    'Feedback attempt identifier was already used.')
  const reference: ConfirmedAnalyticsReference = {
    type: 'analytics',
    revision: 0,
    state: 'confirmed',
    confirmed_at: confirmedAt,
  }
  conditions[condition] = {
    ...conditionState,
    request: {
      state: 'pending',
      attempt_id: attemptId,
      started_at: timestamp,
      finished_at: null,
      safe_error_category: null,
    },
    attempt_ids: [...conditionState.attempt_ids, attemptId],
  }
  const updatedAnalytics = structuredClone(analytics)
  updatedAnalytics.locked_at = updatedAnalytics.locked_at ?? timestamp
  const baseSession = structuredClone(session)
  delete baseSession.feedback_request
  delete baseSession.feedback_attempt_ids
  return nextSession(baseSession, {
    stage: 'analytics_confirmed',
    analytics: updatedAnalytics,
    feedback: { format: 'paired_document_generation', conditions },
    events: appendEvent(session, 'feedback_requested', timestamp, {
      attempt_id: attemptId,
      condition,
      confirmed_analytics_reference: reference,
    }),
  }, timestamp)
}

export function finishPairedFeedbackRequest(
  session: ResearchSession,
  condition: FeedbackCondition,
  attemptId: string,
  result: 'succeeded' | 'failed' | 'interrupted',
  timestamp = new Date().toISOString(),
  artifact?: FeedbackGenerationArtifact,
  safeErrorCategory?: string,
  responseBackendCommit?: string,
): ResearchSession {
  requireThat(session.stage === 'analytics_confirmed', 'Paired feedback completion requires analytics_confirmed stage.')
  const feedback = session.feedback
  requireThat(feedback?.format === 'paired_document_generation', 'Paired feedback state is missing.')
  const conditionState = feedback.conditions[condition]
  requireThat(conditionState.request.attempt_id === attemptId && conditionState.request.state === 'pending',
    'Attempt ID does not match the pending feedback condition.')
  requireThat(result !== 'succeeded' || artifact !== undefined, 'Successful feedback requires a complete artifact.')
  let original = conditionState.original
  if (result === 'succeeded') {
    requireThat(session.analytics?.reviewed && session.analytics.confirmed_at,
      'Successful feedback requires the locked confirmed analytics artifact.')
    const reference: ConfirmedAnalyticsReference = {
      type: 'analytics',
      revision: 0,
      state: 'confirmed',
      confirmed_at: session.analytics.confirmed_at,
    }
    original = validateFeedbackArtifact(artifact, {
      condition,
      documentId: session.reflection_id,
      confirmedAnalyticsReference: reference,
      confirmedAnalytics: session.analytics.reviewed as Record<string, unknown>,
      ...(responseBackendCommit ? { expectedBackendCommit: responseBackendCommit } : {}),
    })
  }
  const nextConditions = structuredClone(feedback.conditions)
  const nextRequest: TechnicalRequestState = {
    ...conditionState.request,
    state: result,
    finished_at: timestamp,
    safe_error_category: safeErrorCategory ?? null,
  }
  nextConditions[condition] = {
    ...conditionState,
    request: nextRequest,
    original: result === 'succeeded' ? original : conditionState.original,
  }
  const eventType: ResearchEventType = result === 'succeeded'
    ? 'feedback_succeeded'
    : result === 'failed' ? 'feedback_failed' : 'feedback_interrupted'
  const eventDetails = result === 'failed'
    ? { attempt_id: attemptId, condition, safe_error_category: safeErrorCategory ?? 'unknown_error' }
    : { attempt_id: attemptId, condition }
  const comparison = compareFeedbackPair(nextConditions.G1.original, nextConditions['G1.1'].original)
  return nextSession(session, {
    feedback: { format: 'paired_document_generation', conditions: nextConditions },
    stage: comparison.comparable ? 'feedback_review' : 'analytics_confirmed',
    events: appendEvent(session, eventType, timestamp, eventDetails),
  }, timestamp)
}

export function pairedFeedbackComparison(session: ResearchSession) {
  if (session.feedback?.format !== 'paired_document_generation') {
    return { complete: false, comparable: false, reasons: ['no_paired_feedback'] }
  }
  return compareFeedbackPair(session.feedback.conditions.G1.original, session.feedback.conditions['G1.1'].original)
}

function randomAssignmentBit(): 0 | 1 {
  const cryptoApi = globalThis.crypto
  requireThat(cryptoApi?.getRandomValues, 'Secure unbiased assignment randomness is unavailable.')
  const value = new Uint8Array(1)
  cryptoApi.getRandomValues(value)
  return (value[0] & 1) as 0 | 1
}

export function initializeFeedbackReview(
  sessionValue: ResearchSession,
  timestamp = new Date().toISOString(),
  randomBitSource?: () => 0 | 1,
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  requireThat(session.schema_version === '1.4.0'
    && session.stage === 'feedback_review'
    && session.analytics?.confirmed_at
    && session.analytics.locked_at
    && session.feedback?.format === 'paired_document_generation',
  'M8 assignment requires a modern feedback-review session with permanently locked confirmed analytics.')
  if (session.feedback.review) return session
  const { G1, 'G1.1': G11 } = session.feedback.conditions
  requireThat(G1.original && G11.original
    && G1.request.state === 'succeeded'
    && G11.request.state === 'succeeded'
    && compareFeedbackPair(G1.original, G11.original).comparable,
  'M8 assignment requires two complete comparable condition originals.')
  const bit = (randomBitSource ?? randomAssignmentBit)()
  requireThat(bit === 0 || bit === 1, 'The assignment bit source must return exactly 0 or 1.')
  const displayOrder = bit === 0
    ? { A: 'G1' as const, B: 'G1.1' as const }
    : { A: 'G1.1' as const, B: 'G1' as const }
  const feedback = structuredClone(session.feedback)
  feedback.review = {
    protocol_id: 'm8_paired_feedback_review',
    protocol_version: '1.0.0',
    display_order: displayOrder,
    assigned_at: timestamp,
  }
  return nextSession(session, {
    feedback,
    events: appendEvent(session, 'feedback_comparison_assigned', timestamp, {
      display_order: displayOrder,
    }),
  }, timestamp)
}

export function updatePairedFeedbackEvaluationDraft(
  sessionValue: ResearchSession,
  draft: PairedFeedbackDraft,
  timestamp = new Date().toISOString(),
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  requireThat(review, 'Paired feedback evaluation requires a durable assignment.')
  requireThat(!review.paired_evaluation || review.paired_evaluation.status === 'draft',
    'A resolved paired feedback evaluation is immutable.')
  const nextDraft: PairedFeedbackEvaluation = {
    status: 'draft',
    ...(draft.release_readiness ? { release_readiness: structuredClone(draft.release_readiness) } : {}),
    ...(draft.preference !== undefined ? { preference: draft.preference } : {}),
    ...(draft.comments ? { comments: structuredClone(draft.comments) } : {}),
  }
  if (review.paired_evaluation
    && canonicalJson(review.paired_evaluation) === canonicalJson(nextDraft)) return session
  const feedback = structuredClone(session.feedback)
  if (feedback?.format === 'paired_document_generation' && feedback.review) {
    feedback.review.paired_evaluation = nextDraft
  }
  return nextSession(session, { feedback }, timestamp)
}

export function resolvePairedFeedbackEvaluation(
  sessionValue: ResearchSession,
  timestamp = new Date().toISOString(),
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  requireThat(review, 'Paired feedback evaluation requires a durable assignment.')
  const draft = review.paired_evaluation
  requireThat(draft?.status === 'draft'
    && (draft.release_readiness?.A === 'ready' || draft.release_readiness?.A === 'edit' || draft.release_readiness?.A === 'reject')
    && (draft.release_readiness?.B === 'ready' || draft.release_readiness?.B === 'edit' || draft.release_readiness?.B === 'reject')
    && (draft.preference === 'A' || draft.preference === 'B' || draft.preference === 'tie'),
  'Submission requires both independent readiness judgments and an explicit preference.')
  const feedback = structuredClone(session.feedback)
  if (feedback?.format !== 'paired_document_generation' || !feedback.review) {
    throw new Error('Paired feedback evaluation requires a durable assignment.')
  }
  feedback.review.paired_evaluation = {
    status: 'submitted',
    release_readiness: { A: draft.release_readiness.A, B: draft.release_readiness.B },
    preference: draft.preference,
    ...(draft.comments ? { comments: structuredClone(draft.comments) } : {}),
    resolved_at: timestamp,
  }
  return nextSession(session, {
    feedback,
    events: appendEvent(session, 'paired_feedback_evaluation_resolved', timestamp, { status: 'submitted' }),
  }, timestamp)
}

export function skipPairedFeedbackEvaluation(
  sessionValue: ResearchSession,
  timestamp = new Date().toISOString(),
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  requireThat(review, 'Paired feedback evaluation requires a durable assignment.')
  if (review.paired_evaluation?.status === 'skipped') return session
  requireThat(!review.paired_evaluation || review.paired_evaluation.status === 'draft',
    'A resolved paired feedback evaluation is immutable.')
  const feedback = structuredClone(session.feedback)
  if (feedback?.format !== 'paired_document_generation' || !feedback.review) {
    throw new Error('Paired feedback evaluation requires a durable assignment.')
  }
  feedback.review.paired_evaluation = { status: 'skipped', skipped_at: timestamp }
  return nextSession(session, {
    feedback,
    events: appendEvent(session, 'paired_feedback_evaluation_resolved', timestamp, { status: 'skipped' }),
  }, timestamp)
}

export function discardPairedFeedbackEvaluationDraft(
  sessionValue: ResearchSession,
  explicitlyConfirmed: boolean,
  timestamp = new Date().toISOString(),
): ResearchSession {
  requireThat(explicitlyConfirmed, 'Discarding a partial paired evaluation requires explicit confirmation.')
  const session = parseResearchSession(sessionValue)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  requireThat(review, 'Paired feedback evaluation requires a durable assignment.')
  requireThat(!review.paired_evaluation || review.paired_evaluation.status === 'draft',
    'A resolved paired feedback evaluation is immutable.')
  if (!review.paired_evaluation) return session
  const feedback = structuredClone(session.feedback)
  if (feedback?.format === 'paired_document_generation' && feedback.review) {
    delete feedback.review.paired_evaluation
  }
  return nextSession(session, { feedback }, timestamp)
}

export function selectFeedbackCandidate(
  sessionValue: ResearchSession,
  label: CandidateLabel,
  timestamp = new Date().toISOString(),
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  const review = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.review
    : undefined
  requireThat(review, 'Candidate selection requires a durable assignment.')
  if (review.selection) {
    requireThat(review.selection.label === label,
      'A different candidate has already been selected; reselection is not permitted.')
    return session
  }
  requireThat(review.paired_evaluation?.status === 'submitted'
    || review.paired_evaluation?.status === 'skipped',
  'Candidate selection requires explicit resolution or whole-evaluation skip.')
  const condition = review.display_order[label]
  const original = session.feedback?.format === 'paired_document_generation'
    ? session.feedback.conditions[condition].original
    : null
  requireThat(original, 'The assigned candidate original is missing.')
  const feedback = structuredClone(session.feedback)
  if (feedback?.format !== 'paired_document_generation' || !feedback.review) {
    throw new Error('Candidate selection requires a durable assignment.')
  }
  feedback.review.selection = {
    label,
    condition,
    generation_run_id: original.provenance.run_id,
    selected_at: timestamp,
  }
  feedback.review.selected_review = initializeSelectedFeedbackReview(
    session,
    condition,
    original.provenance.run_id,
  )
  return nextSession(session, {
    feedback,
    events: appendEvent(session, 'feedback_condition_selected', timestamp, {
      label,
      condition,
      generation_run_id: original.provenance.run_id,
    }),
  }, timestamp)
}

export type SelectedCheckpointTrigger = 'field_blur' | 'item_added' | 'item_removed'
  | 'evidence_changed' | 'session_switched' | 'component_reset' | 'finalization_prepared'

function selectedOriginalFor(
  session: ResearchSession,
  condition: FeedbackCondition,
  generationRunId: string,
): FeedbackGenerationArtifact {
  requireThat((session.schema_version === '1.3.0' || session.schema_version === '1.4.0')
    && session.feedback?.format === 'paired_document_generation',
  'Selected feedback requires a modern paired session.')
  const pair = session.feedback.conditions
  requireThat(compareFeedbackPair(pair.G1.original, pair['G1.1'].original).comparable,
    'Selected feedback requires a complete comparable pair.')
  const original = pair[condition]?.original
  requireThat(original && original.provenance.condition === condition
    && original.provenance.run_id === generationRunId,
  'Selected feedback must identify the exact original condition and generation run.')
  return original
}

export function initializeSelectedFeedbackReview(
  sessionValue: ResearchSession,
  condition: FeedbackCondition,
  generationRunId: string,
): SelectedFeedbackReview {
  const session = parseResearchSession(sessionValue)
  const original = selectedOriginalFor(session, condition, generationRunId)
  return { draft: projectEditableFeedbackContent(original), revisions: [] }
}

function selectedContext(sessionValue: ResearchSession): {
  session: ResearchSession
  feedback: PairedFeedbackContainer
  review: FeedbackReview
  selectedReview: SelectedFeedbackReview
  original: FeedbackGenerationArtifact
} {
  const session = parseResearchSession(sessionValue)
  const feedback = session.feedback
  requireThat(feedback?.format === 'paired_document_generation' && feedback.review?.selection
    && feedback.review.selected_review,
  'An initialized modern selected feedback trajectory is required.')
  const review = feedback.review
  const selectedReview = review.selected_review!
  const selection = review.selection!
  const original = selectedOriginalFor(session, selection.condition, selection.generation_run_id)
  return { session, feedback, review, selectedReview, original }
}

export function resolveSelectedFeedbackOriginal(session: ResearchSession): FeedbackGenerationArtifact {
  return structuredClone(selectedContext(session).original)
}

export function selectedFeedbackOriginalProjection(session: ResearchSession): EditableFeedbackContent {
  return projectEditableFeedbackContent(selectedContext(session).original)
}

export function latestSelectedFeedbackCheckpoint(session: ResearchSession): {
  artifact: SelectedFeedbackRef
  feedback: EditableFeedbackContent
} {
  const context = selectedContext(session)
  const last = context.selectedReview.revisions.at(-1)
  return {
    artifact: selectedRefFor(context.review.selection!, last?.revision ?? 0),
    feedback: structuredClone(last?.feedback ?? projectEditableFeedbackContent(context.original)),
  }
}

export function projectSelectedAnnotatedStudentContent(sessionValue: ResearchSession) {
  const context = selectedContext(sessionValue)
  const analytics = context.session.analytics
  requireThat(analytics?.locked_at && analytics.confirmed_at && isRecord(analytics.reviewed),
    'Student content requires the exact locked confirmed analytics.')
  const checkpoint = latestSelectedFeedbackCheckpoint(context.session)
  return projectAnnotatedStudentFeedback(checkpoint.feedback.feedback, analytics.reviewed)
}

export function currentSelectedFeedbackDraft(session: ResearchSession): EditableFeedbackContent {
  return structuredClone(selectedContext(session).selectedReview.draft)
}

export function compareSelectedFeedbackComponents(session: ResearchSession): {
  original: EditableFeedbackContent
  current: EditableFeedbackContent
  assessmentChanged: boolean
  feedbackChanged: boolean
} {
  const context = selectedContext(session)
  const original = projectEditableFeedbackContent(context.original)
  const current = structuredClone(context.selectedReview.draft)
  return {
    original,
    current,
    assessmentChanged: canonicalJson(original.assessment) !== canonicalJson(current.assessment),
    feedbackChanged: canonicalJson(original.feedback) !== canonicalJson(current.feedback),
  }
}

export function hasUncheckpointedSelectedFeedback(session: ResearchSession): boolean {
  return canonicalJson(currentSelectedFeedbackDraft(session))
    !== canonicalJson(latestSelectedFeedbackCheckpoint(session).feedback)
}

export type FinalizationPrerequisite =
  | 'modern_review_required' | 'baseline_required' | 'checkpoint_required'
  | 'assessment_outcome_required' | 'feedback_outcome_required' | 'final_questionnaire_required'
  | 'nonblank_feedback_required' | 'rejection_reasons_required' | 'rejection_explanation_required'

export function selectedFeedbackFinalizationEligibility(
  sessionValue: ResearchSession,
  rejectionInput?: { reasons: RejectionReasonCode[]; explanation?: string | null },
): {
  common: FinalizationPrerequisite[]
  approval: FinalizationPrerequisite[]
  rejection: FinalizationPrerequisite[]
} {
  const session = parseResearchSession(sessionValue)
  const common: FinalizationPrerequisite[] = []
  const approval: FinalizationPrerequisite[] = []
  const rejection: FinalizationPrerequisite[] = []
  if (!rejectionInput) {
    rejection.push('rejection_reasons_required')
  } else {
    const reasons = rejectionInput.reasons
    if (!Array.isArray(reasons) || !reasons.length
      || new Set(reasons).size !== reasons.length
      || !reasons.every(reason => ['CONTENT_ERROR', 'REFLECTION_REFERENCE', 'PEDAGOGICAL_FIT', 'TOO_GENERAL', 'REVISION_EFFORT', 'OTHER'].includes(reason))) {
      rejection.push('rejection_reasons_required')
    } else if (reasons.length === 1 && reasons[0] === 'OTHER' && !rejectionInput.explanation?.trim()) {
      rejection.push('rejection_explanation_required')
    }
  }
  const feedback = session.feedback
  const review = feedback?.format === 'paired_document_generation' ? feedback.review : undefined
  if (session.stage !== 'feedback_review' || !review?.selection || !review.selected_review) {
    return { common: ['modern_review_required'], approval, rejection }
  }
  const selected = review.selected_review
  const checkpoint = latestSelectedFeedbackCheckpoint(session)
  if (!selected.baseline_reference
    || !session.evaluations.some(item => item.questionnaire_id === 'feedback_baseline'
      && (item.status === 'submitted' || item.status === 'skipped')
      && canonicalJson(item.artifact) === canonicalJson(selected.baseline_reference))) {
    common.push('baseline_required')
  }
  if (hasUncheckpointedSelectedFeedback(session)) common.push('checkpoint_required')
  if (!selected.finalization?.assessment
    || canonicalJson(selected.finalization.assessment.artifact) !== canonicalJson(checkpoint.artifact)) {
    common.push('assessment_outcome_required')
  }
  if (!selected.finalization?.feedback
    || canonicalJson(selected.finalization.feedback.artifact) !== canonicalJson(checkpoint.artifact)) {
    common.push('feedback_outcome_required')
  }
  if (!session.evaluations.some(item => item.questionnaire_id === 'feedback_final'
    && (item.status === 'submitted' || item.status === 'skipped')
    && canonicalJson(item.artifact) === canonicalJson(checkpoint.artifact))) {
    common.push('final_questionnaire_required')
  }
  const items = Object.values(checkpoint.feedback.feedback).flat()
  if (!items.length || items.some(item => !item.message.trim())) approval.push('nonblank_feedback_required')
  return { common, approval, rejection }
}

export function commitSelectedFeedbackDecision(
  sessionValue: ResearchSession,
  expectedArtifact: SelectedFeedbackRef,
  input: { status: 'approved' } | { status: 'rejected'; reasons: RejectionReasonCode[]; explanation?: string | null },
  timestamp = new Date().toISOString(),
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  const eligibility = selectedFeedbackFinalizationEligibility(session, input.status === 'rejected' ? input : undefined)
  requireThat(eligibility.common.length === 0
    && (input.status !== 'approved' || eligibility.approval.length === 0)
    && (input.status !== 'rejected' || eligibility.rejection.length === 0),
  'Terminal commitment requires an eligible exact predecessor.')
  const checkpoint = latestSelectedFeedbackCheckpoint(session)
  requireThat(canonicalJson(checkpoint.artifact) === canonicalJson(expectedArtifact),
    'Terminal confirmation does not match the current selected checkpoint.')
  const context = selectedContext(session)
  if (input.status === 'approved') {
    requireThat(session.schema_version === '1.4.0', 'New approvals require ResearchSession v1.4.0.')
    projectSelectedAnnotatedStudentContent(session)
  }
  const decision: SelectedFeedbackDecision = input.status === 'approved'
    ? { status: 'approved', artifact: checkpoint.artifact, timestamp, student_content_scope: 'annotated_reflection_and_feedback' }
    : { status: 'rejected', artifact: checkpoint.artifact, timestamp,
      reasons: structuredClone(input.reasons),
      ...(input.explanation === undefined ? {} : { explanation: input.explanation }) }
  context.selectedReview.decision = decision
  const details = {
    feedback_revision: checkpoint.artifact.revision,
    condition: checkpoint.artifact.condition,
    generation_run_id: checkpoint.artifact.generation_run_id,
    artifact: checkpoint.artifact,
    ...(decision.status === 'rejected' ? { reason_codes: decision.reasons } : {}),
  }
  return nextSession(session, {
    stage: decision.status === 'approved' ? 'approved' : 'feedback_rejected',
    feedback: context.feedback,
    events: appendEvent(session, decision.status === 'approved' ? 'feedback_approved' : 'feedback_rejected', timestamp, details),
  }, timestamp)
}

export function recordSelectedFeedbackOutcome(
  sessionValue: ResearchSession,
  kind: 'assessment' | 'feedback',
  outcome: SelectedReviewOutcome['outcome'] | null,
  explanation?: string | null,
  timestamp = new Date().toISOString(),
): ResearchSession {
  const session = parseResearchSession(sessionValue)
  requireThat(!terminalStages.includes(session.stage),
    'Terminal sessions cannot change selected feedback outcomes.')
  const context = selectedContext(session)
  const baseline = session.evaluations.find(item => item.questionnaire_id === 'feedback_baseline')
  requireThat(context.selectedReview.baseline_reference
    && baseline
    && (baseline.status === 'submitted' || baseline.status === 'skipped')
    && canonicalJson(baseline.artifact) === canonicalJson(context.selectedReview.baseline_reference),
  'Review outcomes require an exactly resolved selected-original baseline.')
  requireThat(!hasUncheckpointedSelectedFeedback(session),
    'Review outcomes require the exact current selected feedback checkpoint to be saved first.')
  const reference = latestSelectedFeedbackCheckpoint(session).artifact
  const current = context.selectedReview.finalization?.[kind]
  if (outcome === null) {
    if (!current) return session
    delete context.selectedReview.finalization?.[kind]
    if (context.selectedReview.finalization
      && !context.selectedReview.finalization.assessment
      && !context.selectedReview.finalization.feedback) {
      delete context.selectedReview.finalization
    }
  } else {
    requireThat(outcome === 'agree' || outcome === 'time_constraint' || outcome === 'other',
      'Review outcome is unsupported.')
    const nextOutcome: SelectedReviewOutcome = {
      outcome,
      artifact: reference,
      timestamp,
      ...(explanation === undefined ? {} : { explanation }),
    }
    if (current && canonicalJson(current) === canonicalJson(nextOutcome)) return session
    context.selectedReview.finalization = {
      ...context.selectedReview.finalization,
      [kind]: nextOutcome,
    }
  }
  return nextSession(session, { feedback: context.feedback }, timestamp)
}

function editableSelectedContext(session: ResearchSession): ReturnType<typeof selectedContext> {
  const context = selectedContext(session)
  requireThat(context.session.stage === 'feedback_review'
    && context.selectedReview.baseline_reference,
  'Selected feedback editing requires feedback review and a resolved baseline.')
  return context
}

export function updateSelectedFeedbackDraft(
  sessionValue: ResearchSession,
  content: EditableFeedbackContent,
  timestamp = new Date().toISOString(),
): ResearchSession {
  const context = editableSelectedContext(sessionValue)
  requireThat(isRecord(context.session.analytics?.reviewed), 'Confirmed analytics are required.')
  const draft = validateEditableFeedbackContent(content, context.original, context.session.analytics.reviewed)
  if (canonicalJson(draft) === canonicalJson(context.selectedReview.draft)) return context.session
  context.selectedReview.draft = draft
  return nextSession(sessionValue, { feedback: context.feedback }, timestamp)
}

function checkpointSelectedContent(
  sessionValue: ResearchSession,
  content: EditableFeedbackContent,
  trigger: SelectedCheckpointTrigger,
  timestamp: string,
): ResearchSession {
  const context = editableSelectedContext(sessionValue)
  requireThat(['field_blur', 'item_added', 'item_removed', 'evidence_changed', 'session_switched', 'component_reset', 'finalization_prepared'].includes(trigger),
    'Selected checkpoint trigger is unsupported.')
  requireThat(isRecord(context.session.analytics?.reviewed), 'Confirmed analytics are required.')
  const draft = validateEditableFeedbackContent(content, context.original, context.session.analytics.reviewed)
  const last = context.selectedReview.revisions.at(-1)
  const previousContent = last?.feedback ?? projectEditableFeedbackContent(context.original)
  if (canonicalJson(draft) === canonicalJson(previousContent)) {
    return updateSelectedFeedbackDraft(sessionValue, draft, timestamp)
  }
  requireThat(context.selectedReview.revisions.length < 500, 'Selected feedback revision history exceeds 500 snapshots.')
  requireThat(context.session.events.length < 10000, 'Research event history exceeds 10000 events.')
  const revision = (last?.revision ?? 0) + 1
  context.selectedReview.draft = structuredClone(draft)
  context.selectedReview.revisions.push({ revision, timestamp, trigger, feedback: structuredClone(draft) })
  delete context.selectedReview.finalization
  return nextSession(sessionValue, {
    feedback: context.feedback,
    events: appendEvent(context.session, 'feedback_revision_recorded', timestamp, {
      feedback_revision: revision,
      trigger,
    }),
  }, timestamp)
}

export function checkpointSelectedFeedback(
  session: ResearchSession,
  trigger: SelectedCheckpointTrigger = 'field_blur',
  timestamp = new Date().toISOString(),
): ResearchSession {
  const context = editableSelectedContext(session)
  return checkpointSelectedContent(session, context.selectedReview.draft, trigger, timestamp)
}

export function resetSelectedFeedbackComponent(
  session: ResearchSession,
  component: 'assessment' | 'feedback',
  timestamp = new Date().toISOString(),
): ResearchSession {
  const context = editableSelectedContext(session)
  requireThat(component === 'assessment' || component === 'feedback', 'Selected feedback component is unsupported.')
  const original = projectEditableFeedbackContent(context.original)
  if (canonicalJson(context.selectedReview.draft[component]) === canonicalJson(original[component])) return context.session
  const content = structuredClone(context.selectedReview.draft)
  if (component === 'assessment') content.assessment = original.assessment
  else content.feedback = original.feedback
  return checkpointSelectedContent(session, content, 'component_reset', timestamp)
}

export function recordFeedbackRevision(
  session: ResearchSession,
  _feedback: unknown,
  _trigger: FeedbackRevisionTrigger,
  _timestamp = new Date().toISOString(),
  _revision?: number,
): ResearchSession {
  requireThat(session.stage === 'feedback_review', 'Feedback revisions are only allowed during feedback review.')
  requireThat(session.feedback, 'Feedback is required before recording revisions.')
  throw new Error('Feedback editing and revision history are downstream work; stored feedback is read-only in WP5.')
}

export function approveFeedback(session: ResearchSession, _revision: number, _timestamp = new Date().toISOString()): ResearchSession {
  requireThat(session.stage === 'feedback_review', 'Feedback approval is not allowed from this source stage.')
  requireThat(session.feedback, 'Feedback is required for approval.')
  throw new Error('Feedback approval is downstream work; stored feedback is read-only in WP5.')
}

export function rejectFeedback(
  session: ResearchSession,
  _reasons: RejectionReason[],
  _timestamp = new Date().toISOString(),
  _explanation?: string,
): ResearchSession {
  requireThat(session.stage === 'feedback_review', 'Feedback rejection is not allowed from this source stage.')
  requireThat(session.feedback, 'Feedback is required for rejection.')
  throw new Error('Feedback rejection is downstream work; stored feedback is read-only in WP5.')
}

export function recordEvaluation(
  session: ResearchSession,
  evaluation: Evaluation,
  timestamp = new Date().toISOString(),
  status: 'draft' | 'submitted' | 'updated' | 'skipped' = evaluation.status === 'draft'
    ? 'draft'
    : evaluation.status === 'skipped' ? 'skipped' : 'submitted',
  options: { preserveHistory?: boolean } = {},
): ResearchSession {
  requireThat(!terminalStages.includes(session.stage), 'Terminal sessions are read-only; evaluations cannot be changed.')
  requireThat(evaluation.questionnaire_id !== 'analytics_review' || session.stage === 'analytics_review',
    'Analytics review evaluations cannot be changed after review completion.')
  requireThat((status === 'draft' && evaluation.status === 'draft')
    || (status === 'submitted' && evaluation.status === 'submitted')
    || (status === 'skipped' && evaluation.status === 'skipped')
    || (status === 'updated' && evaluation.status !== 'draft'),
  'Evaluation status and resolution event must agree.')
  const evaluations = structuredClone(session.evaluations)
  const modernPairedReview = session.feedback?.format === 'paired_document_generation'
    && session.feedback.review !== undefined
  const existingIndex = evaluations.findIndex(item => item.questionnaire_id === evaluation.questionnaire_id
    && (!modernPairedReview || canonicalJson(item.artifact) === canonicalJson(evaluation.artifact)))
  if (!options.preserveHistory
    && existingIndex >= 0
    && canonicalJson(evaluations[existingIndex]) === canonicalJson(evaluation)) {
    return parseResearchSession(session)
  }
  requireThat(!(modernPairedReview
    && evaluation.questionnaire_id === 'feedback_baseline'
    && existingIndex >= 0
    && (evaluations[existingIndex].status === 'submitted' || evaluations[existingIndex].status === 'skipped')),
  'A resolved selected-original baseline evaluation is immutable.')
  if (modernPairedReview && existingIndex >= 0 && !options.preserveHistory) {
    const previousEvaluation = evaluations[existingIndex]
    requireThat(previousEvaluation.status === 'draft'
      ? status !== 'updated'
      : status === 'updated',
    'Modern paired evaluation changes must use draft persistence, resolution, or an explicit same-reference update.')
    requireThat(previousEvaluation.status === 'draft' || evaluation.status !== 'draft',
      'A resolved modern paired evaluation cannot return to draft.')
  }
  requireThat(!modernPairedReview || status !== 'updated' || existingIndex >= 0,
    'A modern paired evaluation update requires an existing same-reference record.')
  requireThat(!modernPairedReview || !options.preserveHistory || existingIndex < 0,
    'Modern paired evaluation history cannot duplicate the same questionnaire reference.')
  if (modernPairedReview && evaluation.questionnaire_id === 'feedback_final') {
    const review = session.feedback?.format === 'paired_document_generation'
      ? session.feedback.review
      : undefined
    requireThat(review?.selection && review.selected_review,
      'A final evaluation requires a selected feedback checkpoint.')
    requireThat(review.selected_review.baseline_reference
      && evaluations.some(item => item.questionnaire_id === 'feedback_baseline'
        && (item.status === 'submitted' || item.status === 'skipped')
        && canonicalJson(item.artifact) === canonicalJson(review.selected_review?.baseline_reference)),
    'A final evaluation requires an exactly resolved selected-original baseline.')
    requireThat(!hasUncheckpointedSelectedFeedback(session),
      'A final evaluation requires the current selected feedback checkpoint to be saved first.')
    validateSelectedFeedbackReference(evaluation.artifact, review)
    const latestRevision = review.selected_review.revisions.at(-1)?.revision ?? 0
    requireThat(evaluation.artifact.revision === latestRevision,
      'A final evaluation must reference the current selected feedback checkpoint.')
  }
  let feedback = session.feedback
  if (modernPairedReview && evaluation.questionnaire_id === 'feedback_baseline'
    && (evaluation.status === 'submitted' || evaluation.status === 'skipped')) {
    requireThat(isSelectedFeedbackRef(evaluation.artifact) && evaluation.artifact.revision === 0,
      'A resolved baseline must reference the selected original.')
    feedback = structuredClone(session.feedback)
    if (feedback?.format === 'paired_document_generation' && feedback.review?.selected_review) {
      feedback.review.selected_review.baseline_reference = structuredClone(evaluation.artifact)
    }
  }
  if (existingIndex >= 0 && !options.preserveHistory) evaluations[existingIndex] = structuredClone(evaluation)
  else evaluations.push(structuredClone(evaluation))
  const eventType: ResearchEventType | undefined = status === 'draft'
    ? undefined
    : status === 'updated'
      ? 'evaluation_updated'
      : status === 'skipped'
        ? 'evaluation_skipped'
        : 'evaluation_submitted'
  const next = {
    ...session,
    feedback,
    evaluations,
    updated_at: timestamp,
    revision: session.revision + 1,
    events: eventType
      ? appendEvent(session, eventType, timestamp, {
        questionnaire_id: evaluation.questionnaire_id,
        questionnaire_version: evaluation.questionnaire_version,
        artifact: structuredClone(evaluation.artifact),
      })
      : session.events,
  }
  return parseResearchSession(next)
}

export function recoverInterruptedRequests(session: ResearchSession, timestamp = new Date().toISOString()): ResearchSession {
  let next = structuredClone(session)
  let changed = false
  if (next.analytics_request?.state === 'pending') {
    const attemptId = next.analytics_request.attempt_id
    next.analytics_request = { ...next.analytics_request, state: 'interrupted', finished_at: timestamp, safe_error_category: null }
    next.events = appendEvent(next, 'analytics_interrupted', timestamp, attemptId ? { attempt_id: attemptId } : null)
    changed = true
  }
  if (next.feedback_request?.state === 'pending') {
    const attemptId = next.feedback_request.attempt_id
    next.feedback_request = { ...next.feedback_request, state: 'interrupted', finished_at: timestamp, safe_error_category: null }
    next.events = appendEvent(next, 'feedback_interrupted', timestamp, attemptId ? { attempt_id: attemptId } : null)
    next.stage = next.analytics?.confirmed_at ? 'analytics_confirmed' : 'prepared'
    changed = true
  }
  if (next.feedback?.format === 'paired_document_generation') {
    for (const condition of ['G1', 'G1.1'] as const) {
      const state = next.feedback.conditions[condition]
      if (state.request.state !== 'pending') continue
      const attemptId = state.request.attempt_id
      requireThat(typeof attemptId === 'string', `Pending ${condition} feedback is missing its attempt identifier.`)
      state.request = { ...state.request, state: 'interrupted', finished_at: timestamp, safe_error_category: null }
      next.events = appendEvent(next, 'feedback_interrupted', timestamp, {
        attempt_id: attemptId,
        condition,
      })
      changed = true
    }
    if (changed) next.stage = 'analytics_confirmed'
  }
  if (!changed) return structuredClone(next)
  next.revision += 1
  next.updated_at = timestamp
  return parseResearchSession(next)
}

// ============================================================================
// Restoration & Conflict Detection
// ============================================================================

export type RestoreConflictType = 'empty-workspace' | 'identical' | 'different' | 'invalid' | 'unsupported'

export interface RestoreConflict {
  type: RestoreConflictType
  message: string
}

export function detectRestoreConflict(currentSessions: ResearchSession[], importedSession: ResearchSession): RestoreConflict | null {
  const normalizedImported = migrateResearchSession(importedSession)
  // Check if current workspace is empty
  if (currentSessions.length === 0) {
    return null // No conflict, can restore
  }
  
  // Find matching session by lecturer_id + reflection_id
  const matching = currentSessions.find(s => 
    s.lecturer_id === normalizedImported.lecturer_id &&
    s.reflection_id === normalizedImported.reflection_id
  )
  
  if (!matching) {
    return null // No existing session for this pair, no conflict
  }
  
  // Check if identical
  if (canonicalJson(migrateResearchSession(matching)) === canonicalJson(normalizedImported)) {
    return { type: 'identical', message: 'Imported session is identical to existing session' }
  }
  
  // Different content = conflict
  return { type: 'different', message: 'Different session content already exists for this lecturer-reflection pair' }
}

export type WorkspaceRestoreConflictType = 'empty-workspace' | 'identical-workspace' | 'different-workspace' | 'invalid' | 'unsupported'
export interface WorkspaceRestoreConflict {
  type: WorkspaceRestoreConflictType
  message: string
  replacement_confirmed: boolean
}

function canonicalWorkspace(workspace: WorkspaceExport): unknown {
  const sessions = workspace.sessions
    .map(session => structuredClone(session))
    .sort((a, b) => `${a.lecturer_id}:${a.reflection_id}`.localeCompare(`${b.lecturer_id}:${b.reflection_id}`))
  const canonicalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonicalize)
    if (value && typeof value === 'object') {
      return Object.keys(value as Record<string, unknown>).sort().reduce<Record<string, unknown>>((result, key) => {
        result[key] = canonicalize((value as Record<string, unknown>)[key])
        return result
      }, {})
    }
    return value
  }
  return canonicalize({ kind: workspace.kind, schema_version: workspace.schema_version, lecturer_id: workspace.lecturer_id, sessions, letter_configuration: workspace.letter_configuration })
}

export function classifyWorkspaceRestore(
  current: WorkspaceExport | ResearchSession[],
  imported: unknown,
  replacementConfirmed = false,
): WorkspaceRestoreConflict {
  if (typeof imported !== 'object' || imported === null) {
    return { type: 'invalid', message: 'Imported workspace is invalid.', replacement_confirmed: false }
  }
  const candidate = imported as Record<string, unknown>
  if (candidate.kind !== 'prebi_workspace_export') {
    return { type: 'invalid', message: 'Imported kind is invalid.', replacement_confirmed: false }
  }
  if (candidate.schema_version !== '1.0.0' && candidate.schema_version !== '1.1.0'
    && candidate.schema_version !== '1.2.0' && candidate.schema_version !== '1.3.0' && candidate.schema_version !== '1.4.0'
    && candidate.schema_version !== '1.5.0') {
    return { type: 'unsupported', message: 'Imported workspace schema version is unsupported.', replacement_confirmed: false }
  }
  let importedWorkspace: WorkspaceExport
  try {
    importedWorkspace = migrateWorkspaceExport(imported)
  } catch {
    return { type: 'invalid', message: 'Imported workspace is malformed.', replacement_confirmed: false }
  }

  const currentWorkspace: WorkspaceExport = Array.isArray(current)
    ? { kind: 'prebi_workspace_export', schema_version: '1.5.0', exported_at: new Date(0).toISOString(), lecturer_id: (current[0]?.lecturer_id ?? '') as LecturerId, application_version: 'unknown', sessions: current.map(migrateResearchSession), letter_configuration: defaultFeedbackLetterConfiguration() }
    : migrateWorkspaceExport(current)
  const currentCanonical = canonicalWorkspace(currentWorkspace)
  const importedCanonical = canonicalWorkspace(importedWorkspace)
  if (JSON.stringify(currentCanonical) === JSON.stringify(importedCanonical)) {
    return { type: 'identical-workspace', message: 'Imported and existing workspace contents are identical.', replacement_confirmed: false }
  }
  if (currentWorkspace.sessions.length === 0
    && canonicalJson(currentWorkspace.letter_configuration) === canonicalJson(defaultFeedbackLetterConfiguration())) {
    return { type: 'empty-workspace', message: 'Existing workspace is empty.', replacement_confirmed: false }
  }
  if (!replacementConfirmed) {
    return { type: 'different-workspace', message: 'Imported workspace differs; explicit replacement confirmation is required.', replacement_confirmed: false }
  }
  return { type: 'different-workspace', message: 'Imported workspace differs and replacement was confirmed.', replacement_confirmed: true }
}

export function validateImportedSession(value: unknown): ResearchSession {
  try {
    return parseResearchSession(value)
  } catch (e) {
    throw new Error(`Import failed: Invalid or unsupported session format: ${e instanceof Error ? e.message : String(e)}`)
  }
}

export function getQuestionnaireDefinition(questionnaireId: QuestionnaireId, version = questionnaireId === 'analytics_review' ? '1.1.0' : '1.0.0'): unknown {
  requireThat(questionnaireVersionValid(questionnaireId, version), 'Unsupported questionnaire identity or version.')
  if (questionnaireId === 'analytics_review') return structuredClone(version === '1.0.0' ? analyticsReviewQuestionnaire : analyticsReviewQuestionnaire11)
  if (questionnaireId === 'feedback_baseline') return structuredClone(feedbackBaselineQuestionnaire)
  return structuredClone(feedbackFinalQuestionnaire)
}

// Export utility functions
export { brandId, brandUUID }

// Export types for external use
export type { ValidateFunction } from 'ajv'
