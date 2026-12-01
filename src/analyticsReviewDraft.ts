import { canonicalJson } from './ratingValidation'
import {
  codePointLength,
  graphemeBoundaries,
  isGraphemeBoundary,
  type ReflectionAnalytics,
  type SegmentAnalytics,
  type SegmentClassification,
  type SegmentEdit,
} from './analyticsCorrectionDomain'
import {
  applyClassificationCorrection,
  applyMergeCorrection,
  applySplitCorrection,
  validateCorrectionEligibility,
} from './analyticsSessionCorrection'
import type { ResearchSession } from './researchContracts'

type DraftContext = {
  sessionId: string
  baseRevision: number
  rationale: string
}

export type AnalyticsReviewDraft =
  | (DraftContext & {
    kind: 'classification'
    segmentId: string
    classification: SegmentClassification
  })
  | (DraftContext & {
    kind: 'split'
    segmentId: string
    position: number | null
    firstClassification: SegmentClassification
    secondClassification: SegmentClassification
  })
  | (DraftContext & {
    kind: 'merge'
    firstId: string
    secondId: string
    classification: SegmentClassification
    conflictReviewed: boolean
  })

export type AnalyticsReviewView = 'original' | 'working'

export function analyticsForReview(
  session: ResearchSession,
  view: AnalyticsReviewView,
): ReflectionAnalytics | null {
  if (!session.analytics) return null
  return view === 'original'
    ? session.analytics.original as ReflectionAnalytics
    : (session.analytics.reviewed ?? session.analytics.original) as ReflectionAnalytics
}

function editableAnalytics(session: ResearchSession): ReflectionAnalytics {
  validateCorrectionEligibility(session)
  return (session.analytics!.reviewed ?? session.analytics!.original) as ReflectionAnalytics
}

function segmentById(analytics: ReflectionAnalytics, segmentId: string): SegmentAnalytics {
  const segment = analytics.segments.find(item => item.segment_id === segmentId)
  if (!segment) throw new Error('Das Segment ist in der aktuellen Arbeitsversion nicht mehr vorhanden.')
  return segment
}

function copyClassification(segment: SegmentClassification): SegmentClassification {
  return {
    scope: segment.scope,
    scope_confidence: segment.scope_confidence,
    scope_explanation: segment.scope_explanation,
    boundary_uncertainty: segment.boundary_uncertainty,
    process_labels: structuredClone(segment.process_labels),
  }
}

function context(session: ResearchSession): DraftContext {
  return {
    sessionId: session.session_id,
    baseRevision: session.revision,
    rationale: '',
  }
}

export function createClassificationDraft(session: ResearchSession, segmentId: string): AnalyticsReviewDraft {
  const analytics = editableAnalytics(session)
  return {
    ...context(session),
    kind: 'classification',
    segmentId,
    classification: copyClassification(segmentById(analytics, segmentId)),
  }
}

export function createSplitDraft(session: ResearchSession, segmentId: string): AnalyticsReviewDraft {
  const analytics = editableAnalytics(session)
  const segment = segmentById(analytics, segmentId)
  const choices = graphemeBoundaries(segment.text).filter(position =>
    position > 0 && position < codePointLength(segment.text))
  const midpoint = codePointLength(segment.text) / 2
  const position = choices.reduce<number | null>((nearest, candidate) =>
    nearest === null || Math.abs(candidate - midpoint) < Math.abs(nearest - midpoint)
      ? candidate
      : nearest, null)
  const classification = copyClassification(segment)
  return {
    ...context(session),
    kind: 'split',
    segmentId,
    position,
    firstClassification: structuredClone(classification),
    secondClassification: structuredClone(classification),
  }
}

export function createMergeDraft(
  session: ResearchSession,
  firstId: string,
  secondId: string,
): AnalyticsReviewDraft {
  const analytics = editableAnalytics(session)
  const firstIndex = analytics.segments.findIndex(item => item.segment_id === firstId)
  if (firstIndex < 0 || analytics.segments[firstIndex + 1]?.segment_id !== secondId) {
    throw new Error('Nur unmittelbar benachbarte Segmente in Leserichtung können zusammengeführt werden.')
  }
  return {
    ...context(session),
    kind: 'merge',
    firstId,
    secondId,
    classification: copyClassification(analytics.segments[firstIndex]),
    conflictReviewed: false,
  }
}

export function applyAnalyticsReviewDraft(
  session: ResearchSession,
  draft: AnalyticsReviewDraft,
  actor: string,
  timestamp?: string,
): ResearchSession {
  if (session.session_id !== draft.sessionId) {
    throw new Error('Der Korrekturentwurf gehört zu einer anderen Sitzung.')
  }
  if (session.revision !== draft.baseRevision) {
    throw new Error('Die Sitzung wurde seit Beginn des Entwurfs geändert. Verwerfen Sie den Entwurf und prüfen Sie die aktuelle Arbeitsversion.')
  }
  validateCorrectionEligibility(session)
  const context = { actor, rationale: draft.rationale.trim() || null }
  const options = timestamp ? { timestamp } : undefined

  if (draft.kind === 'classification') {
    return applyClassificationCorrection(session, draft.segmentId, draft.classification, context, options)
  }
  if (draft.kind === 'split') {
    const analytics = editableAnalytics(session)
    const source = segmentById(analytics, draft.segmentId)
    if (draft.position === null || !isGraphemeBoundary(source.text, draft.position)) {
      throw new Error('Wählen Sie eine gültige grapheme-sichere Teilungsstelle.')
    }
    return applySplitCorrection(
      session,
      draft.segmentId,
      draft.position,
      draft.firstClassification,
      draft.secondClassification,
      context,
      options,
    )
  }
  if (!draft.conflictReviewed) {
    throw new Error('Prüfen und bestätigen Sie die gemeinsame Klassifikation beider Segmente.')
  }
  return applyMergeCorrection(
    session,
    draft.firstId,
    draft.secondId,
    draft.classification,
    context,
    options,
  )
}

function eventKey(event: SegmentEdit): string {
  return canonicalJson({
    timestamp: event.timestamp,
    actor: event.actor,
    operation: event.operation,
    before: event.before,
    after: event.after,
    rationale: event.rationale,
  })
}

export function resolveSegmentHistory(
  analytics: ReflectionAnalytics,
  segmentId: string,
): SegmentEdit[] {
  const events = new Map<string, SegmentEdit>()
  for (const segment of analytics.segments) {
    for (const event of segment.edit_history) events.set(eventKey(event), event)
  }

  const relatedIds = new Set([segmentId])
  const relatedEvents = new Set<string>()
  let changed = true
  while (changed) {
    changed = false
    for (const [key, event] of events) {
      if (relatedEvents.has(key)) continue
      const snapshots = [...event.before, ...event.after]
      if (!snapshots.some(snapshot => relatedIds.has(snapshot.segment_id))) continue
      relatedEvents.add(key)
      for (const snapshot of snapshots) {
        if (!relatedIds.has(snapshot.segment_id)) {
          relatedIds.add(snapshot.segment_id)
          changed = true
        }
      }
    }
  }

  return [...relatedEvents]
    .map(key => events.get(key)!)
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp)
      || left.operation.localeCompare(right.operation))
}
