import { useId, useMemo, useState } from 'react'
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
  splitBoundaryData,
  type AnalyticsReviewDraft,
  type AnalyticsReviewView,
  type SplitBoundaryData,
} from './analyticsReviewDraft'
import { validateCorrectionEligibility } from './analyticsSessionCorrection'
import type { ResearchSession } from './researchContracts'

const processLabels: ReflectionProcessLabel[] = ['SW', 'UA', 'HA']
const operationLabels: Record<SegmentEdit['operation'], string> = {
  corrected_text: 'Text korrigiert',
  split: 'Segment geteilt',
  merged: 'Segmente zusammengeführt',
  relabeled: 'Label geändert',
  rescoped: 'Geltungsbereich geändert',
  reclassified: 'Klassifikation geändert',
}

function classificationText(classification: SegmentClassification) {
  const labels = classification.process_labels.length
    ? classification.process_labels.map(item => `${item.label} (${item.source}, ${item.confidence})`).join(', ')
    : 'Keine Prozesslabels'
  return `${classification.scope} · ${classification.scope_confidence} · ${labels}`
}

function ClassificationSummary({ title, classification }: {
  title: string
  classification: SegmentClassification
}) {
  return <section className="analytics-classification-summary">
    <h5>{title}</h5>
    <p>{classificationText(classification)}</p>
    {classification.scope_explanation && <p>Begründung: {classification.scope_explanation}</p>}
    {classification.boundary_uncertainty && <p>Grenzunsicherheit: {classification.boundary_uncertainty}</p>}
    {classification.process_labels.map(item => item.explanation && (
      <p key={item.label}>{item.label}: {item.explanation}</p>
    ))}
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
            <span>{label}</span>
          </label>
          {selected && <>
            <label htmlFor={`${id}-label-${label}-confidence`}>Sicherheit von {label}</label>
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
              Begründung der Unsicherheit für {label}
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
    <summary>Korrekturverlauf für {segmentId} ({events.length})</summary>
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
  const splitPreview = useMemo(() => {
    if (!splitData || splitPosition === null) {
      return { first: '', second: '' }
    }
    return {
      first: splitData.codePoints.slice(0, splitPosition).join(''),
      second: splitData.codePoints.slice(splitPosition).join(''),
    }
  }, [splitData, splitPosition])

  return <div className="analytics-draft-editor">
    {draft.kind === 'classification' && <ClassificationEditor
      title={`Klassifikation für ${draft.segmentId}`}
      value={draft.classification}
      onChange={classification => onChange({ ...draft, classification })}
    />}
    {draft.kind === 'split' && (() => {
      return <>
        <fieldset className="analytics-split-picker">
          <legend>Grapheme-sichere Teilungsstelle</legend>
          {splitBoundaryOptions.length
            ? <label>Teilung nach Codepoint-Offset
              <select
                value={draft.position ?? ''}
                onChange={event => onChange({ ...draft, position: Number(event.target.value) })}
              >
                {splitBoundaryOptions.map(({ position, label }) => <option value={position} key={position}>
                  {label}
                </option>)}
              </select>
            </label>
            : <p role="status">Für dieses Segment gibt es keine Teilungsstelle, die beide Teile nichtleer und grapheme-sicher hält.</p>}
          <div className="analytics-split-preview">
            <section><h5>Erstes Segment</h5><pre>{splitPreview.first}</pre></section>
            <section><h5>Zweites Segment</h5><pre>{splitPreview.second}</pre></section>
          </div>
        </fieldset>
        <ClassificationEditor
          title="Klassifikation des ersten Segments"
          value={draft.firstClassification}
          onChange={firstClassification => onChange({ ...draft, firstClassification })}
        />
        <ClassificationEditor
          title="Klassifikation des zweiten Segments"
          value={draft.secondClassification}
          onChange={secondClassification => onChange({ ...draft, secondClassification })}
        />
      </>
    })()}
    {draft.kind === 'merge' && (() => {
      const first = analytics.segments.find(item => item.segment_id === draft.firstId)
      const second = analytics.segments.find(item => item.segment_id === draft.secondId)
      const unresolved = draft.conflicts.some(conflict => conflict.choice === null)
      return <>
        <div className="analytics-merge-sources">
          {first && <section>
            <h5>Quellsegment {first.segment_id}</h5>
            <pre>{first.text}</pre>
            <ClassificationSummary title="Ausgangsklassifikation" classification={first} />
          </section>}
          {second && <section>
            <h5>Quellsegment {second.segment_id}</h5>
            <pre>{second.text}</pre>
            <ClassificationSummary title="Ausgangsklassifikation" classification={second} />
          </section>}
        </div>
        {first && second && <section className="analytics-merge-preview">
          <h4>Exakte Verkettung</h4>
          <pre>{first.text + second.text}</pre>
        </section>}
        {draft.conflicts.length > 0 && <fieldset className="analytics-merge-conflicts">
          <legend>Klassifikationskonflikte ausdrücklich lösen</legend>
          {draft.conflicts.map(conflict => <section key={conflict.field}>
            <h5>{conflict.label}</h5>
            <div className="analytics-merge-conflict-values">
              <div><strong>{draft.firstId}</strong><pre>{conflict.firstValue}</pre></div>
              <div><strong>{draft.secondId}</strong><pre>{conflict.secondValue}</pre></div>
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
                <option value="first">Wert aus {draft.firstId}</option>
                <option value="second">Wert aus {draft.secondId}</option>
              </select>
            </label>
          </section>)}
        </fieldset>}
        {unresolved
          ? <p role="status">Die gemeinsame Klassifikation wird erst nach Auflösung aller Konflikte bearbeitbar.</p>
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
  return `Offset ${position}: ${start > 0 ? '…' : ''}${before}│${after}${end < length ? '…' : ''}`
}

function SegmentCard({ segment, index, analytics, view, draft, canEdit, busy, onStartDraft, onDraftChange }: {
  segment: SegmentAnalytics
  index: number
  analytics: ReflectionAnalytics
  view: AnalyticsReviewView
  draft: AnalyticsReviewDraft | null
  canEdit: boolean
  busy: boolean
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
      <h4>Segment {segment.segment_id} · {index + 1}</h4>
      <span>Codepoint-Offsets {segment.char_offset_start}–{segment.char_offset_end}</span>
    </header>
    <pre>{segment.text}</pre>
    <ClassificationSummary title="Klassifikation" classification={segment} />
    {segment.boundary_uncertainty && <p>Grenzunsicherheit: {segment.boundary_uncertainty}</p>}
    <History analytics={analytics} segmentId={segment.segment_id} />
    {view === 'working' && canEdit && <div className="analytics-correction-actions">
      <button
        type="button"
        disabled={busy || Boolean(draft)}
        onClick={() => onStartDraft('classification', segment.segment_id)}
      >Klassifikation bearbeiten</button>
      <button
        type="button"
        disabled={busy || Boolean(draft) || !reusableSplitData.available}
        onClick={() => onStartDraft('split', segment.segment_id, undefined, reusableSplitData)}
      >Segment teilen</button>
      {next && <button
        type="button"
        disabled={busy || Boolean(draft)}
        onClick={() => onStartDraft('merge', segment.segment_id, next.segment_id)}
      >Mit nächstem Segment zusammenführen</button>}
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
  onApply: () => void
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

  return <section className="analytics-review" aria-label="Analytikprüfung und Korrektur">
    <h2>Analytikprüfung und Korrektur</h2>
    {!session.analytics || !original || !analytics
      ? <p role="status">Für diese Sitzung liegt keine prüfbare Analytik vor.</p>
      : <>
        <div className="analytics-review-views" aria-label="Analytikansicht">
          <button type="button" aria-pressed={view === 'original'} onClick={() => onViewChange('original')}>Original anzeigen</button>
          <button type="button" aria-pressed={view === 'working'} onClick={() => onViewChange('working')}>Arbeitsversion anzeigen</button>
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
        <dl className="analytics-metadata">
          <div><dt>Analysezustand</dt><dd>{analytics.state}</dd></div>
          <div><dt>Modell</dt><dd>{analytics.metadata.model_identifier}</dd></div>
          <div><dt>Codebuchversion</dt><dd>{analytics.metadata.codebook_version}</dd></div>
          <div><dt>Analysedatum</dt><dd>{analytics.metadata.analysis_timestamp}</dd></div>
        </dl>
        <div className="analytics-document">
          <h3>Dokumenttext</h3>
          <pre>{analytics.document_text}</pre>
        </div>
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
            onStartDraft={startDraft}
            onDraftChange={onDraftChange}
          />)}
        </div>
        {activeDraft && <div className="analytics-draft-actions">
          <button
            type="button"
            disabled={!canEdit || busy || draftIsStale
              || (activeDraft.kind === 'merge' && activeDraft.conflicts.some(conflict => conflict.choice === null))}
            onClick={onApply}
          >Korrektur anwenden</button>
          <button type="button" disabled={busy} onClick={() => onDraftChange(null)}>Entwurf verwerfen</button>
        </div>}
      </>}
  </section>
}
