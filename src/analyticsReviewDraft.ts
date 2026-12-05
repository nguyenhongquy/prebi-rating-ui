import { canonicalJson } from './ratingValidation'
import {
  codePointLength,
  classificationEquals,
  graphemeBoundaryData,
  isGraphemeBoundary,
  supportsGraphemeSegmentation,
  type GraphemeBoundaryData,
  type ReflectionProcessLabel,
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
import type { G11Workspace } from './g11Workspace'
import type { ResearchSession } from './researchContracts'

type DraftContext = {
  sessionId: string
  baseRevision: number
}

export type MergeConflictField =
  | 'scope'
  | 'scope_confidence'
  | 'scope_explanation'
  | 'boundary_uncertainty'
  | `label_${ReflectionProcessLabel}_membership`
  | `label_${ReflectionProcessLabel}_confidence`
  | `label_${ReflectionProcessLabel}_explanation`

export type MergeConflict = {
  field: MergeConflictField
  label: string
  firstValue: string
  secondValue: string
  choice: 'first' | 'second' | null
}

type MergeWorkspace = Pick<G11Workspace,
  | 'canEdit'
  | 'beginCorrectionApplyOperation'
  | 'listApplied'
  | 'load'
  | 'markUnsaved'
  | 'workspacePersistenceState'
>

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
    firstClassificationReviewed: boolean
    secondClassificationReviewed: boolean
  })
  | (DraftContext & {
    kind: 'merge'
    firstId: string
    secondId: string
    firstClassification: SegmentClassification
    secondClassification: SegmentClassification
    classification: SegmentClassification
    conflicts: MergeConflict[]
  })

export type AnalyticsReviewView = 'original' | 'working'
export type SplitBoundaryData = GraphemeBoundaryData & {
  sourceText: string
  available: boolean
  reason: string
}

export function sentenceBoundarySuggestions(data: SplitBoundaryData): number[] {
  if (!data.available) return []
  const graphemeBoundaries = new Set(data.boundaries)
  const punctuation = new Set(['.', '?', '!', '…'])
  const closingMarks = new Set(['"', '\'', '»', '”', '’', ')', ']'])
  const suggestions = new Set<number>()

  for (let index = 0; index < data.codePoints.length; index++) {
    if (!punctuation.has(data.codePoints[index])) continue
    let position = index + 1
    while (position < data.codePoints.length && closingMarks.has(data.codePoints[position])) position++
    if (position >= data.codePoints.length || !/\s/u.test(data.codePoints[position])) continue
    while (position < data.codePoints.length && /\s/u.test(data.codePoints[position])) position++
    if (position < data.codePoints.length && graphemeBoundaries.has(position)) suggestions.add(position)
  }
  return [...suggestions].sort((left, right) => left - right)
}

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

export function createSplitDraft(
  session: ResearchSession,
  segmentId: string,
  reusableBoundaryData?: SplitBoundaryData,
): AnalyticsReviewDraft {
  const analytics = editableAnalytics(session)
  const segment = segmentById(analytics, segmentId)
  const boundaryData = reusableBoundaryData?.sourceText === segment.text
    ? reusableBoundaryData
    : splitBoundaryData(segment.text)
  if (!boundaryData.available) throw new Error(boundaryData.reason)
  const choices = boundaryData.boundaries.filter(position =>
    position > 0 && position < boundaryData.codePoints.length)
  if (!choices.length) throw new Error('Segmentieren ist nicht möglich, weil es keine interne grapheme-sichere Teilungsstelle gibt.')
  const classification = copyClassification(segment)
  return {
    ...context(session),
    kind: 'split',
    segmentId,
    position: null,
    firstClassification: structuredClone(classification),
    secondClassification: structuredClone(classification),
    firstClassificationReviewed: false,
    secondClassificationReviewed: false,
  }
}

export function updateSplitPositionDraft(
  draft: AnalyticsReviewDraft,
  position: number | null,
  validPositions: readonly number[],
): AnalyticsReviewDraft {
  if (draft.kind !== 'split') return draft
  const nextPosition = position !== null && validPositions.includes(position) ? position : null
  if (draft.position === nextPosition) return draft
  return {
    ...draft,
    position: nextPosition,
    firstClassificationReviewed: false,
    secondClassificationReviewed: false,
  }
}

export function updateSplitClassificationDraft(
  draft: AnalyticsReviewDraft,
  side: 'first' | 'second',
  classification: SegmentClassification,
): AnalyticsReviewDraft {
  if (draft.kind !== 'split') return draft
  const currentClassification = side === 'first' ? draft.firstClassification : draft.secondClassification
  if (classificationEquals(currentClassification, classification)) return draft
  if (side === 'first') {
    return {
      ...draft,
      firstClassification: structuredClone(classification),
      firstClassificationReviewed: false,
    }
  }
  return {
    ...draft,
    secondClassification: structuredClone(classification),
    secondClassificationReviewed: false,
  }
}

export function updateSplitClassificationReview(
  draft: AnalyticsReviewDraft,
  side: 'first' | 'second',
  reviewed: boolean,
  validPositions: readonly number[],
): AnalyticsReviewDraft {
  if (draft.kind !== 'split') return draft
  if (reviewed && (draft.position === null || !validPositions.includes(draft.position))) return draft
  if (side === 'first') {
    if (draft.firstClassificationReviewed === reviewed) return draft
    return { ...draft, firstClassificationReviewed: reviewed }
  }
  if (draft.secondClassificationReviewed === reviewed) return draft
  return { ...draft, secondClassificationReviewed: reviewed }
}

export function splitAvailability(text: string): { available: boolean; reason: string } {
  const { available, reason } = splitBoundaryData(text)
  return { available, reason }
}

export function splitBoundaryData(text: string): SplitBoundaryData {
  if (!supportsGraphemeSegmentation()) {
    return {
      sourceText: text,
      available: false,
      reason: 'Segmentieren ist deaktiviert, weil Intl.Segmenter nicht verfügbar ist.',
      codePoints: [],
      boundaries: [],
    }
  }
  const boundaryData = graphemeBoundaryData(text)
  if (!boundaryData.boundaries.some(position => position > 0 && position < boundaryData.codePoints.length)) {
    return {
      ...boundaryData,
      sourceText: text,
      available: false,
      reason: 'Segmentieren ist nicht möglich, weil es keine interne grapheme-sichere Teilungsstelle gibt.',
    }
  }
  return { ...boundaryData, sourceText: text, available: true, reason: '' }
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
  const firstClassification = copyClassification(analytics.segments[firstIndex])
  const secondClassification = copyClassification(analytics.segments[firstIndex + 1])
  const conflicts = mergeConflicts(firstClassification, secondClassification)
  const matchingLabels = firstClassification.process_labels.filter(firstLabel =>
    secondClassification.process_labels.some(secondLabel => secondLabel.label === firstLabel.label))
  return {
    ...context(session),
    kind: 'merge',
    firstId,
    secondId,
    firstClassification,
    secondClassification,
    classification: {
      scope: firstClassification.scope,
      scope_confidence: firstClassification.scope_confidence,
      scope_explanation: firstClassification.scope_explanation,
      boundary_uncertainty: firstClassification.boundary_uncertainty,
      process_labels: structuredClone(matchingLabels),
    },
    conflicts,
  }
}

function displayNullable(value: string | null): string {
  return value ?? 'Keine Angabe'
}

function mergeConflicts(
  first: SegmentClassification,
  second: SegmentClassification,
): MergeConflict[] {
  const conflicts: MergeConflict[] = []
  const add = (field: MergeConflictField, label: string, firstRaw: unknown, secondRaw: unknown, firstValue: string, secondValue: string) => {
    if (canonicalJson(firstRaw) !== canonicalJson(secondRaw)) {
      conflicts.push({ field, label, firstValue, secondValue, choice: null })
    }
  }
  add('scope', 'Geltungsbereich', first.scope, second.scope, first.scope, second.scope)
  add('scope_confidence', 'Sicherheit des Geltungsbereichs', first.scope_confidence, second.scope_confidence, first.scope_confidence, second.scope_confidence)
  add('scope_explanation', 'Begründung des Geltungsbereichs', first.scope_explanation, second.scope_explanation, displayNullable(first.scope_explanation), displayNullable(second.scope_explanation))
  add('boundary_uncertainty', 'Grenzunsicherheit', first.boundary_uncertainty, second.boundary_uncertainty, displayNullable(first.boundary_uncertainty), displayNullable(second.boundary_uncertainty))

  const labels = new Set([
    ...first.process_labels.map(item => item.label),
    ...second.process_labels.map(item => item.label),
  ])
  for (const label of labels) {
    const firstLabel = first.process_labels.find(item => item.label === label)
    const secondLabel = second.process_labels.find(item => item.label === label)
    if (Boolean(firstLabel) !== Boolean(secondLabel)) {
      add(
        `label_${label}_membership`,
        `Prozesslabel ${label}`,
        Boolean(firstLabel),
        Boolean(secondLabel),
        firstLabel ? 'Enthalten' : 'Nicht enthalten',
        secondLabel ? 'Enthalten' : 'Nicht enthalten',
      )
      continue
    }
    if (!firstLabel || !secondLabel) continue
    add(
      `label_${label}_confidence`,
      `Sicherheit von ${label}`,
      firstLabel.confidence,
      secondLabel.confidence,
      firstLabel.confidence,
      secondLabel.confidence,
    )
    add(
      `label_${label}_explanation`,
      `Begründung von ${label}`,
      firstLabel.explanation,
      secondLabel.explanation,
      displayNullable(firstLabel.explanation),
      displayNullable(secondLabel.explanation),
    )
  }
  return conflicts
}

function selectedClassification(draft: Extract<AnalyticsReviewDraft, { kind: 'merge' }>, choice: 'first' | 'second') {
  return choice === 'first' ? draft.firstClassification : draft.secondClassification
}

export function resolveMergeConflict(
  draft: Extract<AnalyticsReviewDraft, { kind: 'merge' }>,
  field: MergeConflictField,
  choice: 'first' | 'second' | null,
): Extract<AnalyticsReviewDraft, { kind: 'merge' }> {
  const conflict = draft.conflicts.find(item => item.field === field)
  if (!conflict) throw new Error('Der Klassifikationskonflikt ist nicht mehr vorhanden.')
  const conflicts = draft.conflicts.map(item => item.field === field ? { ...item, choice } : item)
  if (choice === null) return { ...draft, conflicts }

  const source = selectedClassification(draft, choice)
  const classification = structuredClone(draft.classification)
  if (field === 'scope') classification.scope = source.scope
  else if (field === 'scope_confidence') classification.scope_confidence = source.scope_confidence
  else if (field === 'scope_explanation') classification.scope_explanation = source.scope_explanation
  else if (field === 'boundary_uncertainty') classification.boundary_uncertainty = source.boundary_uncertainty
  else {
    const [, label, attribute] = field.match(/^label_(SW|UA|HA)_(membership|confidence|explanation)$/) ?? []
    if (!label || !attribute) throw new Error('Das Konfliktfeld ist ungültig.')
    const processLabel = label as ReflectionProcessLabel
    const sourceLabel = source.process_labels.find(item => item.label === processLabel)
    if (attribute === 'membership') {
      classification.process_labels = classification.process_labels.filter(item => item.label !== processLabel)
      if (sourceLabel) classification.process_labels.push(structuredClone(sourceLabel))
    } else {
      if (!sourceLabel) throw new Error('Das ausgewählte Segment enthält dieses Prozesslabel nicht.')
      classification.process_labels = classification.process_labels.map(item => item.label !== processLabel
        ? item
        : {
          ...item,
          [attribute === 'confidence' ? 'confidence' : 'explanation']: sourceLabel[attribute as 'confidence' | 'explanation'],
        })
    }
  }
  return { ...draft, conflicts, classification }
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
  const context = { actor, rationale: null }
  const options = timestamp ? { timestamp } : undefined

  if (draft.kind === 'classification') {
    return applyClassificationCorrection(session, draft.segmentId, draft.classification, context, options)
  }
  if (draft.kind === 'split') {
    const analytics = editableAnalytics(session)
    const source = segmentById(analytics, draft.segmentId)
    if (!draft.firstClassificationReviewed || !draft.secondClassificationReviewed) {
      throw new Error('Prüfen und bestätigen Sie die übernommenen Klassifikationen für beide Segmente.')
    }
    if (draft.position === null
      || draft.position <= 0
      || draft.position >= codePointLength(source.text)
      || !isGraphemeBoundary(source.text, draft.position)) {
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
  const unresolved = draft.conflicts.filter(conflict => conflict.choice === null)
  if (unresolved.length) {
    throw new Error(`Lösen Sie zuerst alle Klassifikationskonflikte: ${unresolved.map(conflict => conflict.label).join(', ')}.`)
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

export async function applyCorrectionDraftToWorkspace(
  workspace: MergeWorkspace,
  draft: AnalyticsReviewDraft,
  actor: string,
  isContextCurrent: () => boolean,
  onApplied: (session: ResearchSession) => void,
): Promise<ResearchSession> {
  const operation = workspace.beginCorrectionApplyOperation()
  const assertCurrent = () => {
    if (!operation.isCurrent() || !workspace.canEdit || !isContextCurrent()) {
      throw new Error('Der Arbeitsbereich oder Korrekturentwurf wurde während des Anwendens geändert.')
    }
  }
  try {
    assertCurrent()
    const sessions = await workspace.listApplied()
    assertCurrent()
    const sessionIds = sessions.map(session => session.session_id)
    if (workspace.workspacePersistenceState(sessionIds) !== 'saved') {
      throw new Error('Korrekturen sind gesperrt, bis alle bekannten Arbeitsstände gespeichert sind.')
    }
    const latest = await workspace.load(draft.sessionId)
    if (!latest) throw new Error('Die Sitzung ist nicht mehr im Arbeitsbereich vorhanden.')
    assertCurrent()
    if (workspace.workspacePersistenceState(sessionIds) !== 'saved') {
      throw new Error('Korrekturen sind gesperrt, bis alle bekannten Arbeitsstände gespeichert sind.')
    }
    const updated = applyAnalyticsReviewDraft(latest, draft, actor)
    assertCurrent()
    if (updated !== latest) {
      workspace.markUnsaved(updated.session_id, updated)
      onApplied(updated)
    }
    return updated
  } finally {
    operation.release()
  }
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
