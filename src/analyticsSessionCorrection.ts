/**
 * Session-level analytics correction transition
 * 
 * Guards and applies corrections to the current research session:
 * - Validates session state and eligibility
 * - Lazy working-artifact initialization
 * - Increments revision and updates timestamp
 * - Preserves complete correction history
 * - Maintains immutability of originals and metadata
 */

import {
  type ResearchSession,
  parseResearchSession,
  isAnalyticsReviewReadOnly,
} from './researchContracts'
import {
  type ReflectionAnalytics,
  type SegmentClassification,
  validateAnalytics,
  transitionToWorking,
  updateClassification,
  splitSegment,
  mergeSegments,
} from './analyticsCorrectionDomain'

export interface CorrectionContext {
  actor: string
  rationale?: string | null
}

export class AnalyticsCorrrectionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnalyticsCorrrectionError'
  }
}

/**
 * Verifies a session is eligible for analytics corrections.
 * Rejects if:
 * - Session stage is not 'analytics_review'
 * - Analytics request did not succeed
 * - Original analytics are missing or invalid
 * - Prepared text does not match exactly across all references
 * - Reviewed artifact exists and is read-only (document_text diverged from prepared)
 * - Reviewed artifact not in 'working' state if present
 * - Analytics are confirmed, rejected, or locked
 * - Historically incompatible artifacts
 */
export function validateCorrectionEligibility(session: ResearchSession): void {
  if (session.stage !== 'analytics_review') {
    throw new AnalyticsCorrrectionError(
      `Session stage must be 'analytics_review', got '${session.stage}'.`
    )
  }

  if (!session.analytics_request || session.analytics_request.state !== 'succeeded') {
    throw new AnalyticsCorrrectionError(
      'Analytics request must have succeeded before corrections can be applied.'
    )
  }

  if (!session.analytics) {
    throw new AnalyticsCorrrectionError('Original analytics are missing.')
  }

  if (session.analytics.confirmed_at !== undefined && session.analytics.confirmed_at !== null) {
    throw new AnalyticsCorrrectionError('Analytics have been confirmed and cannot be corrected.')
  }

  if (session.analytics.locked_at !== undefined && session.analytics.locked_at !== null) {
    throw new AnalyticsCorrrectionError('Analytics are locked and cannot be corrected.')
  }

  if (session.analytics.rejection) {
    throw new AnalyticsCorrrectionError('Analytics have been rejected and cannot be corrected.')
  }

  // Validate prepared text presence and consistency
  if (!session.prepared_text || session.prepared_text.trim().length === 0) {
    throw new AnalyticsCorrrectionError('Session prepared_text must be non-empty.')
  }

  // Validate original analytics
  try {
    const original = session.analytics.original as ReflectionAnalytics
    validateAnalytics(original)
    
    // Exact text correspondence: prepared_text == original_text
    if (original.original_text !== session.prepared_text) {
      throw new AnalyticsCorrrectionError(
        'Original analytics original_text does not match session prepared_text.'
      )
    }
    
    // In original state, document_text must equal original_text
    if (original.document_text !== original.original_text) {
      throw new AnalyticsCorrrectionError(
        'Original analytics document_text must equal original_text in original state.'
      )
    }
  } catch (error) {
    throw new AnalyticsCorrrectionError(
      `Invalid original analytics: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  // Validate reviewed analytics if present
  if (session.analytics.reviewed !== undefined && session.analytics.reviewed !== null) {
    try {
      const reviewed = session.analytics.reviewed as ReflectionAnalytics
      validateAnalytics(reviewed)
      
      // Check for read-only status (document_text diverged from prepared)
      if (isAnalyticsReviewReadOnly(session)) {
        throw new AnalyticsCorrrectionError(
          'Reviewed analytics are read-only: document_text has diverged from prepared_text. ' +
          'Corrections cannot be applied to read-only artifacts.'
        )
      }
      
      // Reviewed artifact must be in 'working' state for corrections
      if (reviewed.state === 'confirmed') {
        throw new AnalyticsCorrrectionError(
          'Reviewed artifact is confirmed and cannot be corrected.'
        )
      }
      
      if (reviewed.state === 'original') {
        throw new AnalyticsCorrrectionError(
          'Reviewed artifact is in original state; corrections cannot be applied to ' +
          'historically incompatible artifacts.'
        )
      }
      
      // Exact correspondence: reviewed original_text == prepared_text
      if (reviewed.original_text !== session.prepared_text) {
        throw new AnalyticsCorrrectionError(
          'Reviewed analytics original_text does not match session prepared_text.'
        )
      }
    } catch (error) {
      if (error instanceof AnalyticsCorrrectionError) throw error
      throw new AnalyticsCorrrectionError(
        `Invalid reviewed analytics: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
}

/**
 * Lazily initializes working artifact on first substantive correction.
 * - If no reviewed artifact exists, derives working from original
 * - If working artifact exists, uses it
 * - Does not persist; caller must save through normal channels
 */
function getOrInitializeWorkingAnalytics(analytics: ResearchSession['analytics']): ReflectionAnalytics {
  if (!analytics) {
    throw new AnalyticsCorrrectionError('Analytics container is missing.')
  }

  if (analytics.reviewed !== undefined && analytics.reviewed !== null) {
    return analytics.reviewed as ReflectionAnalytics
  }

  // Initialize working from original
  const original = analytics.original as ReflectionAnalytics
  return transitionToWorking(original)
}

/**
 * Applies a classification correction to a session segment.
 * - Validates session eligibility
 * - Lazily initializes working artifact
 * - Applies correction
 * - For true semantic no-ops: returns unchanged session (no revision increment)
 * - For substantive changes: increments revision, updates timestamp
 * - Returns corrected session
 * - Does not persist
 */
export function applyClassificationCorrection(
  session: ResearchSession,
  segmentId: string,
  classification: SegmentClassification,
  context: CorrectionContext,
  options?: { timestamp?: string }
): ResearchSession {
  validateCorrectionEligibility(session)
  
  const working = getOrInitializeWorkingAnalytics(session.analytics)
  
  const corrected = updateClassification(working, segmentId, classification, {
    actor: context.actor,
    rationale: context.rationale ?? undefined,
  })
  
  validateAnalytics(corrected)
  
  // Detect no-op: if artifact unchanged, return session unmodified
  if (corrected === working) {
    return session
  }
  
  // Substantive change: increment revision and update timestamp
  const timestamp = options?.timestamp ?? new Date().toISOString()
  
  const updated = {
    ...session,
    revision: session.revision + 1,
    updated_at: timestamp,
    analytics: {
      ...session.analytics!,
      reviewed: corrected,
    },
  }
  
  // Parse to ensure validity
  return parseResearchSession(updated)
}

/**
 * Applies a segment split correction to a session.
 * - Validates session eligibility
 * - Lazily initializes working artifact
 * - Applies correction with explicit classifications
 * - Increments session revision
 * - Updates timestamp
 * - Returns corrected session
 * - Does not persist
 */
export function applySplitCorrection(
  session: ResearchSession,
  segmentId: string,
  position: number,
  firstClassification: SegmentClassification,
  secondClassification: SegmentClassification,
  context: CorrectionContext,
  options?: { timestamp?: string }
): ResearchSession {
  validateCorrectionEligibility(session)
  
  const working = getOrInitializeWorkingAnalytics(session.analytics)
  
  const corrected = splitSegment(
    working,
    segmentId,
    position,
    firstClassification,
    secondClassification,
    {
      actor: context.actor,
      rationale: context.rationale ?? undefined,
    }
  )
  
  validateAnalytics(corrected)
  
  // Detect no-op
  if (corrected === working) {
    return session
  }
  
  // Substantive change
  const timestamp = options?.timestamp ?? new Date().toISOString()
  
  const updated = {
    ...session,
    revision: session.revision + 1,
    updated_at: timestamp,
    analytics: {
      ...session.analytics!,
      reviewed: corrected,
    },
  }
  
  // Parse to ensure validity
  return parseResearchSession(updated)
}

/**
 * Applies a segment merge correction to a session.
 * - Validates session eligibility
 * - Lazily initializes working artifact
 * - Applies correction with explicit classification
 * - Increments session revision
 * - Updates timestamp
 * - Returns corrected session
 * - Does not persist
 */
export function applyMergeCorrection(
  session: ResearchSession,
  firstId: string,
  secondId: string,
  classification: SegmentClassification,
  context: CorrectionContext,
  options?: { timestamp?: string }
): ResearchSession {
  validateCorrectionEligibility(session)
  
  const working = getOrInitializeWorkingAnalytics(session.analytics)
  
  const corrected = mergeSegments(
    working,
    firstId,
    secondId,
    classification,
    {
      actor: context.actor,
      rationale: context.rationale ?? undefined,
    }
  )
  
  validateAnalytics(corrected)
  
  // Detect no-op
  if (corrected === working) {
    return session
  }
  
  // Substantive change
  const timestamp = options?.timestamp ?? new Date().toISOString()
  
  const updated = {
    ...session,
    revision: session.revision + 1,
    updated_at: timestamp,
    analytics: {
      ...session.analytics!,
      reviewed: corrected,
    },
  }
  
  // Parse to ensure validity
  return parseResearchSession(updated)
}
