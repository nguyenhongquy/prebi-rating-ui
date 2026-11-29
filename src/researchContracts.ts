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

export interface EvaluationResponses {
  segmentation_quality?: number | null
  classification_quality?: number | null
  overall_quality?: number | null
  satisfaction?: number | null
  comment?: string | null
}

export interface Evaluation {
  questionnaire_id: QuestionnaireId
  questionnaire_version: '1.0.0'
  status: EvaluationStatus
  artifact: ArtifactReference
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
  explanation?: string | null
}

export interface FeedbackContainer {
  original: unknown // Immutable originally generated feedback
  draft?: unknown | null
  revisions?: FeedbackRevision[]
  approval?: FeedbackApproval | null
  rejection?: FeedbackRejection | null
}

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
}

export interface ResearchSession {
  kind: 'prebi_research_session'
  schema_version: '1.0.0'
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
  analytics: AnalyticsContainer | null
  feedback: FeedbackContainer | null
  evaluations: Evaluation[]
  events: ResearchEvent[]
}

export interface WorkspaceExport {
  kind: 'prebi_workspace_export'
  schema_version: '1.0.0'
  exported_at: string // ISO 8601 UTC
  lecturer_id: LecturerId
  application_version: string
  sessions: ResearchSession[]
}

// ============================================================================
// Validation & Parsing
// ============================================================================

const ajv = new Ajv({ allErrors: true, strictSchema: false })
addFormats(ajv)

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function brandUUID<T>(value: string): T {
  return value as unknown as T
}

function brandId<T>(value: string): T {
  return value as unknown as T
}

// Lazy-load schemas
let reflectionBundleValidator: ValidateFunction<ReflectionBundle> | undefined
let researchSessionValidator: ValidateFunction<ResearchSession> | undefined
let workspaceExportValidator: ValidateFunction<WorkspaceExport> | undefined

function getReflectionBundleValidator(): ValidateFunction<ReflectionBundle> {
  if (!reflectionBundleValidator) {
    // Load schema at runtime; support both dev (src/) and test (compiled in temp) locations
    let schema
    try {
      schema = require('../schemas/g1.1/reflection-bundle-1.0.0.schema.json')
    } catch {
      // Fall back to __dirname-relative path for compiled tests in temp directories
      const path = require('path')
      schema = require(path.join(__dirname, '..', '..', 'schemas', 'g1.1', 'reflection-bundle-1.0.0.schema.json'))
    }
    reflectionBundleValidator = ajv.compile(schema) as ValidateFunction<ReflectionBundle>
  }
  return reflectionBundleValidator!
}

function getResearchSessionValidator(): ValidateFunction<ResearchSession> {
  if (!researchSessionValidator) {
    let schema
    try {
      schema = require('../schemas/g1.1/research-session-1.0.0.schema.json')
    } catch {
      const path = require('path')
      schema = require(path.join(__dirname, '..', '..', 'schemas', 'g1.1', 'research-session-1.0.0.schema.json'))
    }
    researchSessionValidator = ajv.compile(schema) as ValidateFunction<ResearchSession>
  }
  return researchSessionValidator!
}

function getWorkspaceExportValidator(): ValidateFunction<WorkspaceExport> {
  if (!workspaceExportValidator) {
    let schema
    try {
      schema = require('../schemas/g1.1/workspace-export-1.0.0.schema.json')
    } catch {
      const path = require('path')
      schema = require(path.join(__dirname, '..', '..', 'schemas', 'g1.1', 'workspace-export-1.0.0.schema.json'))
    }
    workspaceExportValidator = ajv.compile(schema) as ValidateFunction<WorkspaceExport>
  }
  return workspaceExportValidator!
}

function validateUniqueReflections(bundle: ReflectionBundle): void {
  const ids = new Set<string>()
  const labels = new Set<string>()
  
  for (const reflection of bundle.reflections) {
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

function validateSessionEvents(events: ResearchEvent[]): void {
  const sequences = new Set<number>()
  let lastSequence = 0
  
  for (const event of events) {
    requireThat(!sequences.has(event.sequence), 'Event sequences must be unique.')
    requireThat(event.sequence > lastSequence, 'Event sequences must be monotonically increasing.')
    sequences.add(event.sequence)
    lastSequence = event.sequence
  }
}

function validateAnalyticsState(session: ResearchSession): void {
  if (!session.analytics) {
    requireThat(!['analytics_review', 'analytics_confirmed', 'analytics_rejected', 'feedback_review', 'approved', 'feedback_rejected'].includes(session.stage), 
      'Analytics required for stages beyond prepared.')
  }
  
  if (session.analytics) {
    if (session.analytics.rejection) {
      requireThat(session.stage === 'analytics_rejected', 'Rejected analytics must be in analytics_rejected stage.')
    }
    if (session.analytics.confirmed_at) {
      requireThat(['analytics_confirmed', 'feedback_review', 'approved', 'feedback_rejected'].includes(session.stage), 
        'Confirmed analytics requires appropriate stage.')
    }
  }
}

function validateFeedbackState(session: ResearchSession): void {
  if (!session.feedback) {
    requireThat(!['feedback_review', 'approved', 'feedback_rejected'].includes(session.stage), 
      'Feedback required for stages beyond analytics_confirmed.')
  }
  
  if (session.feedback) {
    requireThat(session.analytics?.confirmed_at, 'Feedback requires confirmed analytics.')
    if (session.feedback.rejection) {
      requireThat(session.stage === 'feedback_rejected', 'Rejected feedback must be in feedback_rejected stage.')
    }
    if (session.feedback.approval) {
      requireThat(session.stage === 'approved', 'Approved feedback must be in approved stage.')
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

function validateEvaluations(session: ResearchSession): void {
  for (const evaluation of session.evaluations) {
    // Validate that artifact references are consistent with session state
    if (evaluation.artifact.type === 'analytics') {
      requireThat(session.analytics, `Evaluation references analytics but session has none.`)
    }
    if (evaluation.artifact.type === 'feedback') {
      requireThat(session.feedback, `Evaluation references feedback but session has none.`)
    }
  }
}

export function parseResearchSession(value: unknown): ResearchSession {
  const validate = getResearchSessionValidator()
  requireThat(validate(value), `Invalid research session: ${ajv.errorsText(validate.errors)}`)
  
  const session = value as ResearchSession
  
  // Domain validations
  validateAnalyticsState(session)
  validateFeedbackState(session)
  
  if (session.feedback) {
    validateFeedbackRevisions(session.feedback)
  }
  
  validateEvaluations(session)
  validateSessionEvents(session.events)
  
  return structuredClone(session)
}

function validateSessionConsistency(workspace: WorkspaceExport): void {
  const lecturerIds = new Set<string>()
  const sessionPairs = new Set<string>()
  
  for (const session of workspace.sessions) {
    requireThat(session.lecturer_id === workspace.lecturer_id, 'All sessions must have same lecturer_id as workspace.')
    lecturerIds.add(session.lecturer_id)
    
    const pairKey = `${session.lecturer_id}::${session.reflection_id}`
    requireThat(!sessionPairs.has(pairKey), `Duplicate lecturer-reflection pair found: ${pairKey}`)
    sessionPairs.add(pairKey)
  }
  
  requireThat(lecturerIds.size <= 1, 'All sessions must share the same lecturer_id.')
}

export function parseWorkspaceExport(value: unknown): WorkspaceExport {
  const validate = getWorkspaceExportValidator()
  requireThat(validate(value), `Invalid workspace export: ${ajv.errorsText(validate.errors)}`)
  
  const workspace = value as WorkspaceExport
  
  // Validate each session and consistency
  for (const session of workspace.sessions) {
    parseResearchSession(session)
  }
  
  validateSessionConsistency(workspace)
  
  return structuredClone(workspace)
}

// ============================================================================
// Factory Functions
// ============================================================================

export function createReflectionBundle(
  reflections: Array<{ reflection_label: string; prepared_text: string }>,
  bundleId?: string,
  createdAt?: string
): ReflectionBundle {
  const crypto = require('crypto')
  
  const bundle: ReflectionBundle = {
    kind: 'prebi_reflection_bundle',
    schema_version: '1.0.0',
    bundle_id: brandUUID(bundleId || crypto.randomUUID()),
    created_at: createdAt || new Date().toISOString(),
    reflections: reflections.map(r => ({
      reflection_id: brandUUID(crypto.randomUUID()),
      reflection_label: r.reflection_label,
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
  createdAt?: string
): ResearchSession {
  const crypto = require('crypto')
  const now = createdAt || new Date().toISOString()
  
  const session: ResearchSession = {
    kind: 'prebi_research_session',
    schema_version: '1.0.0',
    session_id: brandUUID(sessionId || crypto.randomUUID()),
    lecturer_id: lecturerId,
    bundle_id: bundleId,
    reflection_id: reflection.reflection_id,
    reflection_label: reflection.reflection_label,
    prepared_text: reflection.prepared_text,
    revision: 0,
    created_at: now,
    updated_at: now,
    stage: 'prepared',
    analytics: null,
    feedback: null,
    evaluations: [],
    events: [],
  }
  
  return parseResearchSession(session)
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
  // Check if current workspace is empty
  if (currentSessions.length === 0) {
    return null // No conflict, can restore
  }
  
  // Find matching session by lecturer_id + reflection_id
  const matching = currentSessions.find(s => 
    s.lecturer_id === importedSession.lecturer_id && 
    s.reflection_id === importedSession.reflection_id
  )
  
  if (!matching) {
    return null // No existing session for this pair, no conflict
  }
  
  // Check if identical
  if (JSON.stringify(matching) === JSON.stringify(importedSession)) {
    return { type: 'identical', message: 'Imported session is identical to existing session' }
  }
  
  // Different content = conflict
  return { type: 'different', message: 'Different session content already exists for this lecturer-reflection pair' }
}

export function validateImportedSession(value: unknown): ResearchSession {
  try {
    return parseResearchSession(value)
  } catch (e) {
    throw new Error(`Import failed: Invalid or unsupported session format: ${e instanceof Error ? e.message : String(e)}`)
  }
}

// Export utility functions
export { brandId, brandUUID }

// Export types for external use
export type { ValidateFunction } from 'ajv'
