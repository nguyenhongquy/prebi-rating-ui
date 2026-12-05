import { useId, useMemo, useRef, useState, type MouseEvent } from 'react'
import {
  type ProcessLabel,
  type ReflectionAnalytics,
  type ReflectionProcessLabel,
  type SegmentAnalytics,
  type SegmentClassification,
  type SegmentEdit,
  type SegmentSnapshot,
} from './analyticsCorrectionDomain'
import {
  analyticsForReview,
  createClassificationDraft,
  createMergeDraft,
  createSplitDraft,
  resolveMergeConflict,
  resolveSegmentHistory,
  sentenceBoundarySuggestions,
  splitBoundaryData,
  updateSplitClassificationDraft,
  updateSplitClassificationReview,
  updateSplitPositionDraft,
  type AnalyticsReviewDraft,
  type AnalyticsReviewView,
  type SplitBoundaryData,
} from './analyticsReviewDraft'
import { validateCorrectionEligibility } from './analyticsSessionCorrection'
import type { ResearchSession } from './researchContracts'

const processLabels: ReflectionProcessLabel[] = ['SW', 'UA', 'HA']
const processLabelNames: Record<ReflectionProcessLabel, string> = {
  SW: 'Situation wahrnehmen',
  UA: 'Ursachen analysieren',
  HA: 'Handlungsalternativen entwickeln',
}
const scopeNames: Record<SegmentClassification['scope'], string> = {
  in_scope: 'Im Geltungsbereich',
  out_of_scope: 'Außerhalb des Geltungsbereichs',
  uncertain: 'Unklar',
}
const confidenceNames: Record<SegmentClassification['scope_confidence'], string> = {
  confirmed: 'Bestätigt',
  uncertain: 'Unsicher',
}
const operationLabels: Record<SegmentEdit['operation'], string> = {
  corrected_text: 'Text korrigiert',
  split: 'Segment geteilt',
  merged: 'Segmente zusammengeführt',
  relabeled: 'Label geändert',
  rescoped: 'Geltungsbereich geändert',
  reclassified: 'Klassifikation geändert',
}

function ClassificationSummary({ title, classification }: {
  title: string
  classification: SegmentClassification
}) {
  const labels = classification.process_labels.map(item =>
    `${item.label} · ${processLabelNames[item.label]} · ${confidenceNames[item.confidence]} · ${item.source === 'lecturer' ? 'Dozierendenbestätigung' : 'Automatische Analyse'}`)
  return <section className="analytics-classification-summary">
    <h5>{title}</h5>
    <p><strong>{scopeNames[classification.scope]}</strong> · Sicherheit: {confidenceNames[classification.scope_confidence]}</p>
    <p>{labels.length ? labels.join('; ') : 'Keine Prozessmerkmale zugeordnet'}</p>
    {(classification.scope_explanation || classification.boundary_uncertainty || classification.process_labels.some(item => item.explanation))
      && <details>
        <summary>Begründungen und Unsicherheiten</summary>
        {classification.scope_explanation && <p>Begründung des Geltungsbereichs: {classification.scope_explanation}</p>}
        {classification.boundary_uncertainty && <p>Grenzunsicherheit: {classification.boundary_uncertainty}</p>}
        {classification.process_labels.map(item => item.explanation && (
          <p key={item.label}>{item.label} · {processLabelNames[item.label]}: {item.explanation}</p>
        ))}
      </details>}
  </section>
}

function updateLabel(
  classification: SegmentClassification,
  label: ReflectionProcessLabel,
  change: Partial<ProcessLabel> | null,
): SegmentClassification {
  const current = classification.process_labels.find(item => item.label === label)
  const processLabels = classification.process_labels.filter(item => item.label !== label)
  if (change) {
    processLabels.push({
      ...(current ?? { label, source: 'lecturer' as const, confidence: 'confirmed' as const, explanation: null }),
      ...change,
      label,
    })
  }
  return { ...classification, process_labels: processLabels }
}

function mergeConflictValueLabel(field: string, value: string): string {
  if (field === 'scope' && value in scopeNames) {
    return scopeNames[value as SegmentClassification['scope']]
  }
  if ((field === 'scope_confidence' || field.endsWith('_confidence')) && value in confidenceNames) {
    return confidenceNames[value as SegmentClassification['scope_confidence']]
  }
  return value
}

function ClassificationEditor({ value, onChange, title }: {
  value: SegmentClassification
  onChange: (value: SegmentClassification) => void
  title: string
}) {
  const id = useId()
  const [explanationNotices, setExplanationNotices] = useState<string[]>([])
  const noteExplanationRemoval = (notice: string) => {
    if (notice) setExplanationNotices(current => current.includes(notice) ? current : [...current, notice])
  }
  function setScope(scope: SegmentClassification['scope']) {
    const scopeConfidence = scope === 'uncertain' ? 'uncertain' : value.scope_confidence
    onChange({
      ...value,
      scope,
      scope_confidence: scopeConfidence,
      scope_explanation: scopeConfidence === 'uncertain' ? value.scope_explanation ?? '' : null,
    })
  }
  function setScopeConfidence(scope_confidence: SegmentClassification['scope_confidence']) {
    if (scope_confidence === 'confirmed' && value.scope_confidence === 'uncertain' && value.scope_explanation) {
      noteExplanationRemoval(`Die bisherige Begründung „${value.scope_explanation}“ wurde beim Wechsel zur bestätigten Sicherheit aus dem Entwurf entfernt.`)
    }
    onChange({
      ...value,
      scope_confidence,
      scope_explanation: scope_confidence === 'uncertain' ? value.scope_explanation ?? '' : null,
    })
  }
  return <fieldset className="analytics-classification-editor">
    <legend>{title}</legend>
    <label htmlFor={`${id}-scope`}>Geltungsbereich</label>
    <select id={`${id}-scope`} value={value.scope} onChange={event => setScope(event.target.value as SegmentClassification['scope'])}>
      <option value="in_scope">Im Geltungsbereich</option>
      <option value="out_of_scope">Außerhalb des Geltungsbereichs</option>
      <option value="uncertain">Unklar</option>
    </select>

    <label htmlFor={`${id}-scope-confidence`}>Sicherheit des Geltungsbereichs</label>
    <select
      id={`${id}-scope-confidence`}
      value={value.scope_confidence}
      onChange={event => setScopeConfidence(event.target.value as SegmentClassification['scope_confidence'])}
    >
      <option value="confirmed" disabled={value.scope === 'uncertain'}>Bestätigt</option>
      <option value="uncertain">Unsicher</option>
    </select>
    {value.scope_confidence === 'uncertain' && <label htmlFor={`${id}-scope-explanation`}>
      Begründung der Unsicherheit
      <textarea
        id={`${id}-scope-explanation`}
        value={value.scope_explanation ?? ''}
        onChange={event => onChange({ ...value, scope_explanation: event.target.value })}
      />
    </label>}

    <label htmlFor={`${id}-boundary`}>Grenzunsicherheit (optional)</label>
    <textarea
      id={`${id}-boundary`}
      value={value.boundary_uncertainty ?? ''}
      onChange={event => onChange({ ...value, boundary_uncertainty: event.target.value || null })}
    />

    <fieldset className="analytics-label-list">
      <legend>Prozesslabels (höchstens drei)</legend>
      {processLabels.map(label => {
        const selected = value.process_labels.find(item => item.label === label)
        const canAdd = Boolean(selected) || value.process_labels.length < processLabels.length
        return <div className="analytics-process-label" key={label}>
          <label className="analytics-label-choice">
            <input
              type="checkbox"
              checked={Boolean(selected)}
              disabled={!selected && !canAdd}
              onChange={event => {
                if (!event.target.checked && selected?.explanation) {
                  noteExplanationRemoval(`Die bisherige Begründung von ${label} „${selected.explanation}“ wurde beim Entfernen aus dem Entwurf entfernt.`)
                }
                onChange(updateLabel(value, label, event.target.checked
                  ? { source: 'lecturer', confidence: 'confirmed', explanation: null }
                  : null))
              }}
            />
            <span>{label} · {processLabelNames[label]}</span>
          </label>
          {selected && <>
            <label htmlFor={`${id}-label-${label}-confidence`}>Sicherheit: {label} · {processLabelNames[label]}</label>
            <select
              id={`${id}-label-${label}-confidence`}
              value={selected.confidence}
              onChange={event => {
                if (event.target.value === 'confirmed' && selected.confidence === 'uncertain' && selected.explanation) {
                  noteExplanationRemoval(`Die bisherige Begründung von ${label} „${selected.explanation}“ wurde beim Wechsel zur bestätigten Sicherheit aus dem Entwurf entfernt.`)
                }
                onChange(updateLabel(value, label, {
                  confidence: event.target.value as ProcessLabel['confidence'],
                  explanation: event.target.value === 'uncertain' ? selected.explanation ?? '' : null,
                }))
              }}
            >
              <option value="confirmed">Bestätigt</option>
              <option value="uncertain">Unsicher</option>
            </select>
            {selected.confidence === 'uncertain' && <label htmlFor={`${id}-label-${label}-explanation`}>
              Begründung der Unsicherheit: {label} · {processLabelNames[label]}
              <textarea
                id={`${id}-label-${label}-explanation`}
                value={selected.explanation ?? ''}
                onChange={event => onChange(updateLabel(value, label, { explanation: event.target.value }))}
              />
            </label>}
          </>}
        </div>
      })}
    </fieldset>
    {explanationNotices.map(notice => <p role="status" aria-live="polite" key={notice}>{notice}</p>)}
  </fieldset>
}

function Snapshot({ title, snapshot }: { title: string; snapshot: SegmentSnapshot }) {
  return <div className="analytics-history-snapshot">
    <h5>{title} · {snapshot.segment_id}</h5>
    <pre>{snapshot.text}</pre>
    <ClassificationSummary title="Klassifikation" classification={snapshot} />
  </div>
}

function History({ analytics, segmentId }: { analytics: ReflectionAnalytics; segmentId: string }) {
  const events = resolveSegmentHistory(analytics, segmentId)
  return <details className="analytics-history">
    <summary>Korrekturverlauf ({events.length})</summary>
    {events.length === 0
      ? <p>Für dieses Segment sind keine Korrekturen dokumentiert.</p>
      : <ol>{events.map((event, index) => <li key={`${event.timestamp}-${event.operation}-${index}`}>
        <p><strong>{operationLabels[event.operation]}</strong> · {event.timestamp} · {event.actor}</p>
        <p>Betroffene IDs: {[...new Set([...event.before, ...event.after].map(item => item.segment_id))].join(', ')}</p>
        <div className="analytics-history-snapshots">
          {event.before.map((snapshot, snapshotIndex) => <Snapshot key={`before-${snapshotIndex}`} title="Vorher" snapshot={snapshot} />)}
          {event.after.map((snapshot, snapshotIndex) => <Snapshot key={`after-${snapshotIndex}`} title="Nachher" snapshot={snapshot} />)}
        </div>
        {event.rationale && <p>Begründung: {event.rationale}</p>}
      </li>)}</ol>}
  </details>
}

function DraftEditor({ draft, analytics, splitData, onChange }: {
  draft: AnalyticsReviewDraft
  analytics: ReflectionAnalytics
  splitData: SplitBoundaryData | null
  onChange: (draft: AnalyticsReviewDraft) => void
}) {
  const splitPosition = draft.kind === 'split' ? draft.position : null
  const splitBoundaryOptions = useMemo(() => splitData
    ? splitData.boundaries
      .filter(position => position > 0 && position < splitData.codePoints.length)
      .map(position => ({
        position,
        label: boundaryOptionLabel(splitData.codePoints, position),
      }))
    : [],
  [splitData])
  const sentenceSuggestions = useMemo(
    () => splitData ? sentenceBoundarySuggestions(splitData) : [],
    [splitData],
  )
  const validSplitPositions = splitBoundaryOptions.map(option => option.position)
  const validSplitPosition = splitPosition !== null && validSplitPositions.includes(splitPosition)
  const [pointerSelectionUnavailable, setPointerSelectionUnavailable] = useState(false)
  const splitPreview = useMemo(() => {
    if (!splitData || splitPosition === null) {
      return { first: '', second: '' }
    }
    return {
      first: splitData.codePoints.slice(0, splitPosition).join(''),
      second: splitData.codePoints.slice(splitPosition).join(''),
    }
  }, [splitData, splitPosition])
  const splitReconstructsSource = splitData !== null
    && splitPosition !== null
    && splitPreview.first + splitPreview.second === splitData.sourceText

  function setSplitPosition(position: number | null) {
    if (draft.kind === 'split') onChange(updateSplitPositionDraft(draft, position, validSplitPositions))
  }

  function chooseBoundaryFromPointer(event: MouseEvent<HTMLPreElement>) {
    if (draft.kind !== 'split' || !splitData || !splitBoundaryOptions.length) return
    const doc = event.currentTarget.ownerDocument as Document & {
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
      caretRangeFromPoint?: (x: number, y: number) => Range | null
    }
    const caret = doc.caretPositionFromPoint?.(event.clientX, event.clientY)
    const range = caret ? null : doc.caretRangeFromPoint?.(event.clientX, event.clientY)
    const node = caret?.offsetNode ?? range?.startContainer
    const offset = caret?.offset ?? range?.startOffset
    if (!node || offset === undefined || !event.currentTarget.contains(node)) {
      setPointerSelectionUnavailable(true)
      return
    }
    const prefix = doc.createRange()
    prefix.selectNodeContents(event.currentTarget)
    prefix.setEnd(node, offset)
    const clickedPosition = Array.from(prefix.toString()).length
    const position = splitBoundaryOptions.reduce((nearest, option) =>
      Math.abs(option.position - clickedPosition) < Math.abs(nearest - clickedPosition)
        ? option.position
        : nearest,
    splitBoundaryOptions[0].position)
    setSplitPosition(position)
  }

  return <div className="analytics-draft-editor">
    {draft.kind === 'classification' && <ClassificationEditor
      title="Klassifikation des Segments"
      value={draft.classification}
      onChange={classification => onChange({ ...draft, classification })}
    />}
    {draft.kind === 'split' && (() => {
      return <>
        <fieldset className="analytics-split-picker">
          <legend>Grapheme-sichere Teilungsstelle</legend>
          <p>Wählen Sie eine Satzgrenze oder klicken Sie im Text. Andere grapheme-sichere Stellen bleiben über die Auswahlliste erreichbar; der Text wird nicht verändert.</p>
          {splitData && sentenceSuggestions.length > 0 && <div className="analytics-sentence-suggestions" aria-label="Satzgrenzen">
            {sentenceSuggestions.map((position, index) => <button
              type="button"
              aria-pressed={draft.position === position}
              key={position}
              onClick={() => setSplitPosition(position)}
            >Satzvorschlag {index + 1}: {boundaryOptionLabel(splitData.codePoints, position)}</button>)}
          </div>}
          {splitData && <pre
            className="analytics-split-text"
            role="group"
            aria-label="Reflexionstext; durch Anklicken eine grapheme-sichere Teilungsstelle auswählen"
            tabIndex={0}
            onClick={chooseBoundaryFromPointer}
          >{splitData.sourceText}</pre>}
          {pointerSelectionUnavailable && <p role="status">Die direkte Textauswahl wird von diesem Browser nicht unterstützt. Verwenden Sie die Tastatur-Auswahlliste.</p>}
          {splitBoundaryOptions.length
            ? <label>Teilungsstelle auswählen
              <select
                value={draft.position ?? ''}
                onChange={event => setSplitPosition(event.target.value ? Number(event.target.value) : null)}
              >
                <option value="">Keine Teilungsstelle ausgewählt</option>
                {splitBoundaryOptions.map(({ position, label }) => <option value={position} key={position}>
                  {label}
                </option>)}
              </select>
            </label>
            : <p role="status">Für dieses Segment gibt es keine Teilungsstelle, die beide Teile nichtleer und grapheme-sicher hält.</p>}
          {draft.position === null
            ? <p role="status">Wählen Sie eine Teilungsstelle, um die Vorschau zu sehen.</p>
            : <div className="analytics-split-preview">
              <section><h5>Erstes Segment</h5><pre>{splitPreview.first}</pre></section>
              <section><h5>Zweites Segment</h5><pre>{splitPreview.second}</pre></section>
              <p role={splitReconstructsSource ? 'status' : 'alert'}>
                {splitReconstructsSource
                  ? 'Die beiden Textteile ergeben den Originaltext exakt.'
                  : 'Die Vorschau stimmt nicht exakt mit dem Originaltext überein.'}
              </p>
            </div>}
        </fieldset>
        <ClassificationEditor
          title="Klassifikation des ersten Segments"
          value={draft.firstClassification}
          onChange={firstClassification => onChange(updateSplitClassificationDraft(draft, 'first', firstClassification))}
        />
        <label className="analytics-inherited-review">
          <input
            type="checkbox"
            checked={draft.firstClassificationReviewed}
            disabled={!validSplitPosition}
            onChange={event => onChange(updateSplitClassificationReview(draft, 'first', event.target.checked, validSplitPositions))}
          />
          <span>Übernommene Klassifikation des ersten Segments ausdrücklich geprüft</span>
        </label>
        <ClassificationEditor
          title="Klassifikation des zweiten Segments"
          value={draft.secondClassification}
          onChange={secondClassification => onChange(updateSplitClassificationDraft(draft, 'second', secondClassification))}
        />
        <label className="analytics-inherited-review">
          <input
            type="checkbox"
            checked={draft.secondClassificationReviewed}
            disabled={!validSplitPosition}
            onChange={event => onChange(updateSplitClassificationReview(draft, 'second', event.target.checked, validSplitPositions))}
          />
          <span>Übernommene Klassifikation des zweiten Segments ausdrücklich geprüft</span>
        </label>
      </>
    })()}
    {draft.kind === 'merge' && (() => {
      const first = analytics.segments.find(item => item.segment_id === draft.firstId)
      const second = analytics.segments.find(item => item.segment_id === draft.secondId)
      const unresolved = draft.conflicts.some(conflict => conflict.choice === null)
      return <>
        {draft.conflicts.length === 0
          ? <section className="analytics-merge-preview">
            <h4>Segmente zusammenführen</h4>
            <pre>{(first?.text ?? '') + (second?.text ?? '')}</pre>
            <ClassificationSummary title="Gemeinsame Klassifikation" classification={draft.classification} />
          </section>
          : <div className="analytics-merge-sources">
            {first && <section>
              <h5>Erstes Segment</h5>
              <pre>{first.text}</pre>
              <ClassificationSummary title="Ausgangsklassifikation" classification={first} />
            </section>}
            {second && <section>
              <h5>Nächstes Segment</h5>
              <pre>{second.text}</pre>
              <ClassificationSummary title="Ausgangsklassifikation" classification={second} />
            </section>}
            {first && second && <section className="analytics-merge-preview">
              <h4>Zusammengeführter Text</h4>
              <pre>{first.text + second.text}</pre>
            </section>}
          </div>}
        <details className="analytics-technical-details">
          <summary>Segmentkennungen</summary>
          <p>Erstes Segment: {draft.firstId} · Nächstes Segment: {draft.secondId}</p>
        </details>
        {draft.conflicts.length > 0 && <fieldset className="analytics-merge-conflicts">
          <legend>Klassifikationskonflikte ausdrücklich lösen</legend>
          {draft.conflicts.map(conflict => <section key={conflict.field}>
            <h5>{conflict.label}</h5>
            <div className="analytics-merge-conflict-values">
              <div><strong>Erstes Segment</strong><pre>{mergeConflictValueLabel(conflict.field, conflict.firstValue)}</pre></div>
              <div><strong>Nächstes Segment</strong><pre>{mergeConflictValueLabel(conflict.field, conflict.secondValue)}</pre></div>
            </div>
            <label htmlFor={`merge-${conflict.field}`}>Übernehmen für {conflict.label}
              <select
                id={`merge-${conflict.field}`}
                value={conflict.choice ?? ''}
                onChange={event => onChange(resolveMergeConflict(
                  draft,
                  conflict.field,
                  event.target.value === 'first' || event.target.value === 'second' ? event.target.value : null,
                ))}
              >
                <option value="">Konflikt ungelöst</option>
                <option value="first">Wert aus dem ersten Segment</option>
                <option value="second">Wert aus dem nächsten Segment</option>
              </select>
            </label>
          </section>)}
        </fieldset>}
        {unresolved
          ? <p role="status">Die gemeinsame Klassifikation wird erst nach Auflösung aller Konflikte bearbeitbar.</p>
          : draft.conflicts.length === 0
            ? <p role="status">Klassifikation und Unsicherheiten stimmen überein. Die Segmente können direkt zusammengeführt werden.</p>
            : <ClassificationEditor
              title="Gemeinsame Klassifikation"
              value={draft.classification}
              onChange={classification => onChange({ ...draft, classification })}
            />}
      </>
    })()}
  </div>
}

function boundaryOptionLabel(codePoints: string[], position: number): string {
  const length = codePoints.length
  const start = Math.max(0, position - 8)
  const end = Math.min(length, position + 8)
  const before = codePoints.slice(start, position).join('').replace(/\s+/g, ' ')
  const after = codePoints.slice(position, end).join('').replace(/\s+/g, ' ')
  return `Nach „${start > 0 ? '…' : ''}${before.trimEnd()}“ vor „${after.trimStart()}${end < length ? '…' : ''}“`
}

function SegmentCard({ segment, index, analytics, view, draft, canEdit, busy, segmentHeadingRef, onStartDraft, onDraftChange }: {
  segment: SegmentAnalytics
  index: number
  analytics: ReflectionAnalytics
  view: AnalyticsReviewView
  draft: AnalyticsReviewDraft | null
  canEdit: boolean
  busy: boolean
  segmentHeadingRef: (element: HTMLHeadingElement | null) => void
  onStartDraft: (kind: 'classification' | 'split' | 'merge', firstId: string, secondId?: string, splitData?: SplitBoundaryData) => void
  onDraftChange: (draft: AnalyticsReviewDraft | null) => void
}) {
  const draftForSegment = draft && (
    (draft.kind === 'merge' && draft.firstId === segment.segment_id)
    || (draft.kind !== 'merge' && draft.segmentId === segment.segment_id)
  )
  const next = analytics.segments[index + 1]
  const reusableSplitData = useMemo(() => splitBoundaryData(segment.text), [segment.text])
  return <article className="analytics-segment">
    <header>
      <h4 ref={segmentHeadingRef} tabIndex={-1}>Segment {index + 1}</h4>
      <details className="analytics-technical-details">
        <summary>Weitere Segmentinformationen</summary>
        <dl>
          <div><dt>Segment-ID</dt><dd>{segment.segment_id}</dd></div>
          <div><dt>Codepoint-Offsets</dt><dd>{segment.char_offset_start}–{segment.char_offset_end}</dd></div>
        </dl>
      </details>
    </header>
    <pre>{segment.text}</pre>
    <ClassificationSummary title="Klassifikation" classification={segment} />
    <History analytics={analytics} segmentId={segment.segment_id} />
    {view === 'working' && canEdit && <div className="analytics-correction-actions">
      <button
        type="button"
        disabled={busy || Boolean(draft)}
        onClick={() => onStartDraft('classification', segment.segment_id)}
      >Zuordnung bearbeiten</button>
      <button
        type="button"
        disabled={busy || Boolean(draft) || !reusableSplitData.available}
        onClick={() => onStartDraft('split', segment.segment_id, undefined, reusableSplitData)}
      >Segment teilen</button>
      {next && <button
        type="button"
        disabled={busy || Boolean(draft)}
        onClick={() => onStartDraft('merge', segment.segment_id, next.segment_id)}
      >Segmente zusammenführen</button>}
    </div>}
    {view === 'working' && canEdit && !reusableSplitData.available && <p role="status">{reusableSplitData.reason}</p>}
    {draftForSegment && draft && <div className="analytics-inline-draft">
      <h5>{draft.kind === 'classification' ? 'Klassifikation bearbeiten' : draft.kind === 'split' ? 'Segment teilen' : 'Segmente zusammenführen'}</h5>
      <DraftEditor draft={draft} analytics={analytics} splitData={reusableSplitData} onChange={onDraftChange} />
    </div>}
  </article>
}

export default function AnalyticsReviewPanel({
  session,
  view,
  draft,
  writable,
  persistenceReady,
  busy = false,
  onViewChange,
  onDraftChange,
  onError,
  onApply,
}: {
  session: ResearchSession
  view: AnalyticsReviewView
  draft: AnalyticsReviewDraft | null
  writable: boolean
  persistenceReady: boolean
  busy?: boolean
  onViewChange: (view: AnalyticsReviewView) => void
  onDraftChange: (draft: AnalyticsReviewDraft | null) => void
  onError: (error: unknown) => void
  onApply: () => Promise<void>
}) {
  const original = session.analytics?.original as ReflectionAnalytics | undefined
  const analytics = analyticsForReview(session, view)
  const ineligibleReason = useMemo(() => {
    try { validateCorrectionEligibility(session); return '' }
    catch (error) { return error instanceof Error ? error.message : 'Sitzung ist nicht korrekturfähig.' }
  }, [session])
  const canEdit = writable && persistenceReady && !ineligibleReason && view === 'working'
  const activeDraft = draft?.sessionId === session.session_id ? draft : null
  const draftIsStale = Boolean(activeDraft && activeDraft.baseRevision !== session.revision)
  const hasWorkingCopy = Boolean(session.analytics?.reviewed)
  const completedReview = session.stage === 'analytics_confirmed' || session.stage === 'analytics_rejected'
  const segmentHeadings = useRef(new Map<string, HTMLHeadingElement>())

  function focusAffectedSegment(segmentId: string) {
    requestAnimationFrame(() => segmentHeadings.current.get(segmentId)?.focus())
  }

  function startDraft(kind: 'classification' | 'split' | 'merge', firstId: string, secondId?: string, splitData?: SplitBoundaryData) {
    try {
      const next = kind === 'classification'
        ? createClassificationDraft(session, firstId)
        : kind === 'split'
          ? createSplitDraft(session, firstId, splitData)
          : secondId
            ? createMergeDraft(session, firstId, secondId)
            : null
      if (next) onDraftChange(next)
    } catch (error) {
      onError(error)
    }
  }

  async function applyDraft() {
    if (!activeDraft) return
    const segmentId = activeDraft.kind === 'merge' ? activeDraft.firstId : activeDraft.segmentId
    await onApply()
    focusAffectedSegment(segmentId)
  }

  function cancelDraft() {
    if (!activeDraft) return
    const segmentId = activeDraft.kind === 'merge' ? activeDraft.firstId : activeDraft.segmentId
    onDraftChange(null)
    focusAffectedSegment(segmentId)
  }

  return <section id="g11-analytics-review" className="analytics-review" aria-label="Analytikprüfung und Korrektur">
    <h2>Analytikprüfung und Korrektur</h2>
    {!session.analytics || !original || !analytics
      ? <p role="status">Für diese Sitzung liegt keine prüfbare Analytik vor.</p>
      : <>
        <div className="analytics-review-views" aria-label="Analytikansicht">
          <button type="button" aria-pressed={view === 'original'} onClick={() => onViewChange('original')}>Originalanalyse ansehen</button>
          <button type="button" aria-pressed={view === 'working'} onClick={() => onViewChange('working')}>Analyse bearbeiten</button>
        </div>
        <p>
          {view === 'original'
            ? 'Unveränderte Originalanalyse (schreibgeschützt).'
            : hasWorkingCopy
              ? 'Aktuelle Arbeitsversion.'
              : 'Noch keine Arbeitskopie vorhanden. Die Originalanalyse wird als Ausgangswert angezeigt; eine Arbeitskopie entsteht erst bei einer wirksamen Korrektur.'}
        </p>
        {completedReview && view === 'working' && <p role="status">Die Analytikprüfung ist abgeschlossen; diese Ansicht ist schreibgeschützt.</p>}
        {!canEdit && view === 'working' && !completedReview && <p role="status">
          {ineligibleReason || (!writable
            ? 'Der Arbeitsbereich ist schreibgeschützt.'
            : !persistenceReady
              ? 'Korrekturen sind gesperrt, bis alle bekannten Arbeitsstände gespeichert sind.'
              : 'Die Arbeitsversion ist schreibgeschützt.')}
        </p>}
        <details className="analytics-technical-details">
          <summary>Details zur Analyse</summary>
          <dl className="analytics-metadata">
            <div><dt>Analysezustand</dt><dd>{analytics.state === 'original' ? 'Originalanalyse' : analytics.state === 'working' ? 'Arbeitsversion' : 'Bestätigt'}</dd></div>
            <div><dt>Modellkennung</dt><dd>{analytics.metadata.model_identifier}</dd></div>
            <div><dt>Codebuchversion</dt><dd>{analytics.metadata.codebook_version}</dd></div>
            <div><dt>Analysedatum</dt><dd>{analytics.metadata.analysis_timestamp}</dd></div>
          </dl>
        </details>
        <details className="analytics-document">
          <summary>Dokumenttext der Analyse</summary>
          <pre>{analytics.document_text}</pre>
        </details>
        {activeDraft && <section className="analytics-draft" aria-label="Nicht gespeicherter Korrekturentwurf">
          <h3>Vorläufiger Entwurf · nicht gespeichert</h3>
          {draftIsStale && <p role="alert">Die Sitzung wurde seit Beginn des Entwurfs geändert. Der Entwurf kann nicht angewendet werden.</p>}
          <p>Der Entwurf ist nur im aktuellen Browserfenster vorhanden und wird nicht exportiert.</p>
        </section>}
        <div className="analytics-segments">
          <h3>Segmente ({analytics.segments.length})</h3>
          {analytics.segments.map((segment, index) => <SegmentCard
            key={segment.segment_id}
            segment={segment}
            index={index}
            analytics={analytics}
            view={view}
            draft={activeDraft}
            canEdit={canEdit}
            busy={busy}
            segmentHeadingRef={element => {
              if (element) segmentHeadings.current.set(segment.segment_id, element)
              else segmentHeadings.current.delete(segment.segment_id)
            }}
            onStartDraft={startDraft}
            onDraftChange={onDraftChange}
          />)}
        </div>
        {activeDraft && <div className="analytics-draft-actions">
          <button
            type="button"
            disabled={!canEdit || busy || draftIsStale
              || (activeDraft.kind === 'merge' && activeDraft.conflicts.some(conflict => conflict.choice === null))
              || (activeDraft.kind === 'split' && (activeDraft.position === null
                || !activeDraft.firstClassificationReviewed
                || !activeDraft.secondClassificationReviewed))}
            onClick={() => void applyDraft()}
          >{activeDraft.kind === 'classification'
            ? 'Zuordnung speichern'
            : activeDraft.kind === 'split' ? 'Segment teilen' : 'Segmente zusammenführen'}</button>
          <button type="button" disabled={busy} onClick={cancelDraft}>Abbrechen</button>
        </div>}
      </>}
  </section>
}
