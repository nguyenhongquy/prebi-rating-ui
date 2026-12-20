import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { ArrowRight, BookOpenCheck, Check, ChevronDown, CircleHelp, Download, EyeOff, MessageSquare, RotateCcw, Save, Upload } from 'lucide-react'
import { AppShell } from './AppShell'
import { AdjudicationFooter, AdjudicationSummary, AdjudicationTaskProgress, PairwiseContinuation, ReadinessGate, ReferenceContinuation, StageBlockers, UnsavedDraftNotice } from './AdjudicationProgress'
import { AdjudicationPersistence } from './adjudicationPersistence'
import { adjudicationAnnotationLevel, decisionDisplayState, decisionSaveStatus, rubricMarkControls, rubricMarkIsDirty } from './adjudicationAnnotation'
import { ambiguityBaseline, outcomeBaseline, validateAdjudicationDrafts, type AdjudicationDrafts, type EditorDraft } from './adjudicationDrafts'
import { frozenRubricContext } from './frozenRubricContext'
import { listSessions } from './localSessions'
import {
  ADJUDICATION_BASELINE_ID,
  REFERENCE_RATIONALE_STARTER,
  blindedFeedbackForStage,
  createAdjudicationExport,
  createAdjudicationSession,
  createCorrectionRevision,
  confirmFinalStage,
  confirmReferenceStage,
  adjudicationComplete,
  readinessStageComplete,
  referenceStageComplete,
  referenceStageConfirmed,
  readinessReasons,
  pairwiseReasons,
  EXPECTED_JUDGMENT_COUNT,
  originalReadinessComments,
  originalReferenceComments,
  setAdjudicationOutcome,
  setRubricAmbiguity,
  sha256Text,
  stageProgress,
  validateAdjudicationExport,
  validateAdjudicationInputs,
  validateAdjudicationSession,
  type AdjudicationRecord,
  type AdjudicationSession,
  type AdjudicationStage,
  type ExpertRole,
  type JudgmentValue,
  type PrimaryReason,
  type RubricAmbiguityCategory,
  type SourceExport,
} from './adjudication'
import { adjudicationEditorId, nextUnfinishedReflection, pendingReadinessLabels, reflectionProgress, stageForSelectedReflection, unsavedDraftItems } from './adjudicationNavigation'
import { canonicalEvaluationJson, validateEvaluationBundle } from './pairwiseEvaluationValidation'
import type { CandidateLabel, GeneratedFeedback, PairKey, PairwiseInputBundle } from './pairwiseEvaluationTypes'
import './SourceComparison.css'
import './AdjudicationWorkbench.css'

type Stage = Exclude<AdjudicationStage, 'confirmation'>
type Inputs = {
  bundle: PairwiseInputBundle | null
  bundleHash: string
  sources: Partial<Record<ExpertRole, SourceExport>>
}
type InputCheck = { status: 'idle' | 'checking' | 'valid' | 'error'; summary?: Awaited<ReturnType<typeof validateAdjudicationInputs>>; message?: string }
type Option = { value: JudgmentValue; label: string }
type SavedSessionChoice = { key: string; session: AdjudicationSession } | { key: string; error: string }

const roles: ExpertRole[] = ['E01', 'E02']
const labels: CandidateLabel[] = ['A', 'B', 'C']
const pairs: PairKey[] = ['A-B', 'A-C', 'B-C']
const readinessNames = { ready: 'Ohne Änderungen freigeben', edit: 'Nach Bearbeitung freigeben', reject: 'Nicht freigeben' } as const
const preferenceNames = { first: 'Erster Kandidat bevorzugt', second: 'Zweiter Kandidat bevorzugt', tie: 'Keine wesentliche Präferenz' } as const
const scoreOptions: Option[] = Array.from({ length: 7 }, (_, index) => ({ value: index * 0.5, label: (index * 0.5).toFixed(1) }))
const readinessOptions: Option[] = [
  { value: 'ready', label: readinessNames.ready },
  { value: 'edit', label: readinessNames.edit },
  { value: 'reject', label: readinessNames.reject },
]
const ambiguityOptions: Array<{ value: RubricAmbiguityCategory; label: string }> = [
  { value: 'unclear', label: 'Unklar' },
  { value: 'incorrect', label: 'Fehlerhaft' },
  { value: 'illogical', label: 'Unlogisch' },
]

function sessionKey(session: Pick<AdjudicationSession, 'source_bundle_sha256' | 'source_exports'>): string {
  return `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
}

function downloadJson(filename: string, value: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

async function readFile(file: File): Promise<string> {
  return file.text()
}

function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : 'Der Vorgang konnte nicht abgeschlossen werden.'
}

function FileButton({ label, onChange, icon, accept = 'application/json,.json', primary = false }: {
  label: string
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
  icon: ReactNode
  accept?: string
  primary?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return <>
    <input ref={inputRef} className="adjudication-file-input" type="file" accept={accept} onChange={onChange} tabIndex={-1} aria-hidden="true" />
    <button className={primary ? 'submit-button open-packet-button' : 'icon-button'} onClick={() => inputRef.current?.click()}>{icon}{label}</button>
  </>
}

function Reflection({ evaluationCase }: { evaluationCase: PairwiseInputBundle['cases'][number] }) {
  const [expanded, setExpanded] = useState(true)
  const summaryRef = useRef<HTMLElement>(null)
  return <details className="adjudication-reflection" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary ref={summaryRef}><strong>Reflexion</strong><span>{evaluationCase.reflection.segments.length} Abschnitte</span><span className="adjudication-reflection-action">{expanded ? 'Einklappen' : 'Ausklappen'}</span><ChevronDown size={18} aria-hidden="true" /></summary>
    <p className="annotation-source-note">Segmentannotationen sind Kontext und keine Dokumentbewertung.</p>
    {evaluationCase.reflection.segments.map(segment => {
      const annotations = evaluationCase.human_annotations
        .filter(annotation => annotation.segment_id === segment.segment_id)
        .map(annotation => ({ ...annotation, band: adjudicationAnnotationLevel(annotation.level) }))
        .filter(annotation => annotation.band !== null)
      return <article className="adjudication-segment" key={segment.segment_id}>
        <span>{segment.order + 1}</span><div><p>{segment.text}</p>
          {annotations.length > 0 && <ul className="segment-annotations human-segment-annotations" aria-label={`Menschliche Annotationen zu Reflexionssegment ${segment.order + 1}`}>{annotations.map((annotation, index) => <li className={`annotation-${annotation.dimension_id.toLowerCase()}`} key={`${annotation.dimension_id}-${annotation.skill_label}-${index}`}><strong>{annotation.skill_label}</strong><small>{annotation.band}</small></li>)}</ul>}
        </div>
      </article>
    })}
    <button className="icon-button adjudication-reflection-collapse" type="button" onClick={() => { setExpanded(false); summaryRef.current?.focus() }}>Reflexion einklappen</button>
  </details>
}

function StageGuidance({ steps, question, choices }: {
  steps: Array<{ text: string; icon: ReactNode; hint?: boolean }>
  question?: string
  choices?: string[]
}) {
  return <section className={`adjudication-guidance${question ? ' with-question' : ''}`} aria-label="Hinweise zur Adjudikation">
    <div className="adjudication-guidance-instruction">
      <h2>Vorgehen</h2>
      <ol className="adjudication-guidance-steps">
        {steps.map((step, index) => <li key={`${index}-${step.text}`}>
          <span aria-hidden="true">{step.icon}</span><p><strong>{step.hint ? 'Hinweis' : `Schritt ${steps.slice(0, index + 1).filter(item => !item.hint).length}`}</strong>{step.text}</p>
        </li>)}
      </ol>
    </div>
    {question && <div className="adjudication-guidance-question">
      <h2>Ursprüngliche Bewertungsfrage</h2>
      <p>{question}</p>
      {choices && <ul aria-label="Ursprüngliche Antwortmöglichkeiten">{choices.map(choice => <li key={choice}>{choice}</li>)}</ul>}
    </div>}
  </section>
}

function ProtocolText({ text }: { text: string }) {
  const paragraphs = text.trim().split(/\n\s*\n/)
  return <div className="adjudication-protocol-copy">
    {paragraphs.map((paragraph, index) => {
      const heading = index === 0 ? paragraph.match(/^#\s+(.+)$/) : null
      return heading
        ? <h3 key={paragraph}>{heading[1]}</h3>
        : <p key={`${index}-${paragraph}`}>{paragraph}</p>
    })}
  </div>
}

function EvidenceTable({ rows, firstColumn = 'Angabe', secondColumn = 'Festlegung' }: {
  rows: ReadonlyArray<readonly [string, string]>
  firstColumn?: string
  secondColumn?: string
}) {
  return <div className="adjudication-evidence-table-wrap">
    <table className="adjudication-evidence-table">
      <colgroup><col /><col /></colgroup>
      <thead><tr><th scope="col">{firstColumn}</th><th scope="col">{secondColumn}</th></tr></thead>
      <tbody>{rows.map(([label, description]) => <tr key={label}>
        <th scope="row">{label}</th><td>{description}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

function RubricContextDisplay() {
  const { scale, glossary, assessment_principles: principles } = frozenRubricContext
  return <div className="adjudication-rubric-context">
    <section>
      <h3>Skala und Version</h3>
      <EvidenceTable rows={[
        ['Rubrik', `${frozenRubricContext.rubric_id} · Version ${frozenRubricContext.version}`],
        ['Bewertungsebene', 'Gesamtes Reflexionsdokument'],
        ['Wertebereich', `${scale.min} bis ${scale.max}`],
        ['Hauptanker', scale.anchors.join(', ')],
        ['Schrittweite', scale.step.toLocaleString('de-DE')],
        ['Zulässige Werte', scale.allowed_scores.map(score => score.toLocaleString('de-DE')).join(', ')],
        ['Zwischenwerte', scale.intermediate_scores.map(score => score.toLocaleString('de-DE')).join(', ')],
        ['Interpretation', scale.interpretation],
      ]} />
    </section>
    <section>
      <h3>Begriffe</h3>
      <EvidenceTable firstColumn="Begriff" secondColumn="Definition" rows={[
        ['Bedeutsame und reflexionsrelevante Situation', glossary.bedeutsame_und_reflexionsrelevante_situation],
        ['Tiefenstrukturen und Ursachenanalyse', glossary.tiefenstrukturen_und_ursachenanalyse],
        ['Handlungsalternativen', glossary.handlungsalternativen],
        ['Core reflections', glossary.core_reflections],
        ['Analyse und Reflexion', glossary.analyse_und_reflexion],
      ]} />
    </section>
    <section>
      <h3>Bewertungsprinzipien</h3>
      <EvidenceTable secondColumn="Vorgabe" rows={[
        ['Bewertungseinheit', principles.unit],
        ['Segmenthinweise', principles.segment_evidence],
        ['Entscheidungsregel', principles.decision_rule],
        ['Evidenz und Begründung', principles.evidence_requirements],
        ['Bewertungsgenauigkeit', principles.scoring_precision],
      ]} />
    </section>
    <section>
      <h3>Kriterien für die Zusammenführung</h3>
      <EvidenceTable firstColumn="Kriterium" secondColumn="Leitfrage" rows={[
        ['Belegte Tiefe', principles.synthesis_criteria.demonstrated_depth],
        ['Ausarbeitung', principles.synthesis_criteria.development],
        ['Zusammenhang', principles.synthesis_criteria.integrative_coherence],
      ]} />
    </section>
    <section>
      <h3>Zwischenwerte begründen</h3>
      <EvidenceTable firstColumn="Wert" secondColumn="Begründung" rows={[
        ['0,5', principles.intermediate_score_rule['0.5']],
        ['1,5', principles.intermediate_score_rule['1.5']],
        ['2,5', principles.intermediate_score_rule['2.5']],
        ['Begründung', principles.intermediate_score_rule.justification],
      ]} />
    </section>
  </div>
}

function ValueLabel(record: AdjudicationRecord, value: JudgmentValue): string {
  if (record.judgment_type === 'reference_score') return Number(value).toFixed(1)
  if (record.judgment_type === 'release_readiness') return readinessNames[value as keyof typeof readinessNames]
  const [first, second] = (record.pair_key ?? 'A-B').split('-')
  return value === 'tie' ? preferenceNames.tie : value === 'first' ? `${first}: Feedback bevorzugt` : `${second}: Feedback bevorzugt`
}

function recordLabel(record: AdjudicationRecord, bundle: PairwiseInputBundle): string {
  const evaluationCase = bundle.cases.find(item => item.case_id === record.case_id)
  if (!evaluationCase) return record.case_id
  if (record.judgment_type === 'reference_score') {
    const dimension = bundle.reference_scoring.dimensions.find(item => item.dimension_id === record.dimension_id)
    return `${evaluationCase.reflection_id} · ${dimension?.name ?? record.dimension_id}`
  }
  if (record.judgment_type === 'release_readiness') {
    const label = labels.find(candidateLabel => evaluationCase.display_order[candidateLabel] === record.candidate_id)
    return `${evaluationCase.reflection_id} · Feedback ${label ?? 'unbekannt'}`
  }
  return `${evaluationCase.reflection_id} · ${record.pair_key?.replace('-', '–') ?? 'Paarvergleich'}`
}

function scoreAnchorKeys(score: JudgmentValue | undefined): Set<string> {
  if (typeof score !== 'number' || !Number.isFinite(score)) return new Set()
  return new Set(Number.isInteger(score) ? [String(score)] : [String(Math.floor(score)), String(Math.ceil(score))])
}

function referenceRubricAnchors(record: AdjudicationRecord): Set<string> {
  return new Set([...scoreAnchorKeys(record.original_e01), ...scoreAnchorKeys(record.original_e02)])
}

function reasonLabel(record: AdjudicationRecord): string | undefined {
  if (!record.primary_reason || record.status !== 'consensus') return undefined
  const value = record.consensus_value
  const reasons: Record<string, string> | undefined = record.judgment_type === 'release_readiness' && (value === 'ready' || value === 'edit' || value === 'reject')
    ? readinessReasons[value]
    : record.judgment_type === 'pairwise_preference' && (value === 'first' || value === 'second' || value === 'tie')
      ? pairwiseReasons(value) : undefined
  return reasons?.[record.primary_reason]
}

function rubricAmbiguityLabel(record: AdjudicationRecord): string | undefined {
  const ambiguity = record.rubric_ambiguity
  if (!ambiguity) return undefined
  const categories = ambiguity.categories === undefined
    ? 'ohne erfasste Kategorie'
    : ambiguity.categories.map(category => ambiguityOptions.find(option => option.value === category)?.label ?? category).join(', ')
  return `${ambiguity.dimension_id} · ${categories}${ambiguity.explanation?.trim() ? ` · ${ambiguity.explanation.trim()}` : ''}`
}

function DecisionEditor({ record, options, originalComments, draft, onSave, onAmbiguity, onDirty, onDraft, onSelectionChange, outcomeDirty, ambiguityDirty, persistence }: {
  record: AdjudicationRecord
  options: Option[]
  originalComments?: Partial<Record<ExpertRole, string>>
  draft?: EditorDraft
  onSave: (status: 'consensus' | 'unresolved', value: JudgmentValue | undefined, rationale: string, reason?: PrimaryReason) => void
  onAmbiguity: (ambiguity: AdjudicationRecord['rubric_ambiguity']) => void
  onDirty: (unitId: string, dirty: boolean) => void
  onDraft: (unitId: string, part: 'outcome' | 'ambiguity', draft: EditorDraft) => void
  onSelectionChange?: (unitId: string, selected: string) => void
  outcomeDirty: boolean
  ambiguityDirty: boolean
  persistence: 'saving' | 'saved' | 'error'
}) {
  const [selected, setSelected] = useState(draft?.outcome?.selected ?? (record.status === 'consensus' ? String(record.consensus_value) : ''))
  const [rationale, setRationale] = useState(draft?.outcome?.rationale ?? record.rationale ?? (record.judgment_type === 'reference_score' ? REFERENCE_RATIONALE_STARTER : ''))
  const [primaryReason, setPrimaryReason] = useState<PrimaryReason | ''>(draft?.outcome?.primaryReason ?? record.primary_reason ?? '')
  const [ambiguityCategories, setAmbiguityCategories] = useState<Set<RubricAmbiguityCategory>>(new Set(draft?.ambiguity?.categories ?? record.rubric_ambiguity?.categories ?? []))
  const [ambiguityExplanation, setAmbiguityExplanation] = useState(draft?.ambiguity?.explanation ?? record.rubric_ambiguity?.explanation ?? '')
  const [message, setMessage] = useState('')
  const [outcomeAcknowledged, setOutcomeAcknowledged] = useState(false)

  const save = (status: 'consensus' | 'unresolved') => {
    try {
      const option = options.find(item => String(item.value) === selected)
      onSave(status, status === 'consensus' ? option?.value : undefined, rationale, status === 'consensus' && primaryReason ? primaryReason : undefined)
      if (status === 'unresolved') {
        setSelected('')
        setPrimaryReason('')
        onSelectionChange?.(record.unit_id, '')
      }
      onDirty(`${record.unit_id}:outcome`, false)
      setOutcomeAcknowledged(true)
      setMessage('')
    } catch (reason) {
      setMessage(errorText(reason))
    }
  }

  const reasons = record.judgment_type === 'release_readiness' && (selected === 'ready' || selected === 'edit' || selected === 'reject')
    ? readinessReasons[selected]
    : record.judgment_type === 'pairwise_preference' && (selected === 'first' || selected === 'second' || selected === 'tie')
      ? pairwiseReasons(selected) : null
  const reference = record.judgment_type === 'reference_score'
  const legacyAmbiguity = Boolean(record.rubric_ambiguity && record.rubric_ambiguity.categories === undefined)
  const consensusNeedsText = reference || primaryReason === 'other'
  const consensusBlocker = !selected ? 'Wählen Sie eine Konsensentscheidung.'
    : !reference && !primaryReason ? 'Wählen Sie einen Hauptgrund.'
      : consensusNeedsText && !rationale.trim() ? 'Ergänzen Sie eine Begründung.' : ''
  const ambiguityControls = rubricMarkControls({
    hasSavedMark: Boolean(record.rubric_ambiguity),
    hasDraft: Boolean(ambiguityCategories.size || ambiguityExplanation),
    dirty: ambiguityDirty,
    persistence,
  })
  const updateOutcomeDraft = (nextSelected: string, nextRationale: string, nextReason: PrimaryReason | '') => {
    setOutcomeAcknowledged(false)
    onDraft(record.unit_id, 'outcome', { outcome: { baseline: outcomeBaseline(record), selected: nextSelected, rationale: nextRationale, primaryReason: nextReason } })
    onDirty(`${record.unit_id}:outcome`, true)
  }
  const updateAmbiguityDraft = (categories: Set<RubricAmbiguityCategory>, explanation: string) => {
    const dirty = rubricMarkIsDirty(record.rubric_ambiguity, categories, explanation)
    if (dirty) onDraft(record.unit_id, 'ambiguity', { ambiguity: { baseline: ambiguityBaseline(record), categories: [...categories], explanation } })
    onDirty(`${record.unit_id}:ambiguity`, dirty)
  }
  const reset = () => {
    const savedSelection = record.status === 'consensus' ? String(record.consensus_value) : ''
    setSelected(savedSelection)
    onSelectionChange?.(record.unit_id, savedSelection)
    setRationale(record.rationale ?? (record.judgment_type === 'reference_score' ? REFERENCE_RATIONALE_STARTER : ''))
    setPrimaryReason(record.primary_reason ?? '')
    setAmbiguityCategories(new Set(record.rubric_ambiguity?.categories ?? []))
    setAmbiguityExplanation(record.rubric_ambiguity?.explanation ?? '')
    setMessage('')
    setOutcomeAcknowledged(false)
    onDirty(`${record.unit_id}:outcome`, false)
    onDirty(`${record.unit_id}:ambiguity`, false)
  }
  return <article id={adjudicationEditorId(record.unit_id)} tabIndex={-1} className={`adjudication-decision is-${decisionDisplayState(record.status, outcomeDirty || ambiguityDirty)}`}>
    <header><strong>{record.status === 'agreed_without_adjudication' ? 'Übereinstimmung übernommen' : record.status === 'pending' ? 'Abweichung zu adjudizieren' : record.status === 'unresolved' ? 'Als ungelöst markiert' : 'Konsens dokumentiert'}</strong></header>
    {(outcomeDirty || ambiguityDirty) && <p className="adjudication-draft-inline" role="status">Ungespeicherte {outcomeDirty && ambiguityDirty ? 'Entscheidung und Rubrikmarkierung' : outcomeDirty ? 'Entscheidung' : 'Rubrikmarkierung'}: Bitte unten speichern oder zurücksetzen.</p>}
    <div className="adjudication-originals">{(['E01', 'E02'] as const).map(role => {
      const value = role === 'E01' ? record.original_e01 : record.original_e02
      const comment = originalComments?.[role]
      return <section className="adjudication-original" aria-label={`${role} Originalurteil`} key={role}>
        <p><b>{role}</b>{ValueLabel(record, value)}</p>
        {comment && <p className="adjudication-original-comment"><b>{record.judgment_type === 'release_readiness' ? 'Ursprüngliche Begründung' : 'Originalkommentar'}</b><span>{comment}</span>{record.judgment_type === 'release_readiness' && value === 'ready' && <small>Diese Begründung kann aus einer früheren Freigabeentscheidung stammen.</small>}</p>}
      </section>
    })}</div>
    {record.status === 'agreed_without_adjudication' ? <p className="adjudication-carry">Unverändert übernommen: <strong>{ValueLabel(record, record.original_e01)}</strong></p> : <>
    {reference || record.judgment_type === 'release_readiness'
      ? <fieldset className="adjudication-score-options">
        <legend>Konsensentscheidung</legend>
        <div className={reference ? 'adjudication-score-option-list' : 'adjudication-readiness-option-list'}>
          {options.map(option => {
            const value = String(option.value)
            return <label className={`adjudication-score-option${selected === value ? ' selected' : ''}`} key={value}>
              <input
                type="radio"
                name={`consensus-${record.unit_id}`}
                value={value}
                checked={selected === value}
                onChange={() => {
                  const nextReason = reference || value === selected ? primaryReason : ''
                  setSelected(value)
                  setPrimaryReason(nextReason)
                  onSelectionChange?.(record.unit_id, value)
                  updateOutcomeDraft(value, rationale, nextReason)
                }}
              />
              <span>{option.label}</span>
            </label>
          })}
        </div>
      </fieldset>
      : <label className="adjudication-select">Konsensentscheidung<select value={selected} onChange={event => {
      const next = event.target.value
      if (next !== selected) {
        setPrimaryReason('')
      }
      setSelected(next)
      updateOutcomeDraft(next, rationale, next !== selected ? '' : primaryReason)
    }}>
      <option value="">Bitte auswählen</option>
      {options.map(option => <option key={`${option.value}`} value={`${option.value}`}>{option.label}</option>)}
    </select></label>}
    {reasons && <label className="adjudication-select">Hauptgrund<select value={primaryReason} onChange={event => { const next = event.target.value as PrimaryReason | ''; setPrimaryReason(next); updateOutcomeDraft(selected, rationale, next) }}>
      <option value="">Bitte auswählen</option>
      {Object.entries(reasons).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select></label>}
    <label className="adjudication-rationale">Kriteriumsbezogene Begründung <span>{reference
      ? 'Für jede Abweichung erforderlich.'
      : 'Bei „Sonstiger Grund“ und für ungelöste Urteile erforderlich; ansonsten optional.'}</span>
      <textarea rows={3} value={rationale} onChange={event => { const next = event.target.value; setRationale(next); updateOutcomeDraft(selected, next, primaryReason) }} placeholder="Bezug zur Rubrik oder zu den Kategorien nennen; sonstigen Grund erläutern." />
    </label>
    <div className="adjudication-editor-actions">
      <button className="submit-button" disabled={!selected || (!reference && !primaryReason) || (consensusNeedsText && !rationale.trim())} onClick={() => save('consensus')}>
        <Save size={16} aria-hidden="true" />Konsens speichern
      </button>
      <button className="icon-button" title="Dokumentiert die Abweichung als ungelöst, ohne einen Konsenswert festzulegen." disabled={!rationale.trim()} onClick={() => save('unresolved')}>
        <CircleHelp size={16} aria-hidden="true" />Abweichung ungelöst dokumentieren
      </button>
      <button className="icon-button adjudication-reset-button" title="Setzt alle Eingabefelder auf den zuletzt gespeicherten Stand zurück." onClick={reset}>
        <RotateCcw size={16} aria-hidden="true" />Eingaben zurücksetzen
      </button>
    </div>
    {consensusBlocker && <p className="adjudication-inline-help">{consensusBlocker}</p>}
    {outcomeAcknowledged && <p className="adjudication-decision-status" role="status">{decisionSaveStatus(outcomeAcknowledged, persistence)}</p>}
    </>}
    {reference && <fieldset className="adjudication-ambiguity">
      <legend>Rubrikproblematik melden (optional) · {record.dimension_id}</legend>
      <p className="adjudication-ambiguity-help">Falls keine Problematik vorliegt, ist keine Auswahl erforderlich. Mehrfachauswahl möglich. Die Angabe ändert die Bewertung nicht. Änderungen müssen vor dem Wechsel gespeichert oder verworfen werden.</p>
      {legacyAmbiguity && <p className="adjudication-ambiguity-legacy">Diese vorhandene Markierung enthält keine Kategorie. Es wurde keine nachträglich abgeleitet.</p>}
      <div className="adjudication-ambiguity-options">
        {ambiguityOptions.map(option => <label className="adjudication-ambiguity-check" key={option.value}>
          <input type="checkbox" checked={ambiguityCategories.has(option.value)} onChange={event => {
            const next = new Set(ambiguityCategories)
            if (event.target.checked) next.add(option.value)
            else next.delete(option.value)
            setAmbiguityCategories(next)
            updateAmbiguityDraft(next, ambiguityExplanation)
          }} />
          <span>{option.label}</span>
        </label>)}
      </div>
      <label className="adjudication-ambiguity-explanation">Kommentar (optional)<textarea rows={2} value={ambiguityExplanation} onChange={event => {
        const next = event.target.value
        setAmbiguityExplanation(next)
        updateAmbiguityDraft(ambiguityCategories, next)
      }} /></label>
      <div className="adjudication-ambiguity-actions">
        <button className="icon-button" disabled={!ambiguityDirty || (!ambiguityCategories.size && !legacyAmbiguity)} onClick={() => {
        try {
          if (!record.dimension_id) throw new Error('Die Referenzdimension fehlt.')
          const categories = [...ambiguityCategories]
          const ambiguity = categories.length
            ? { dimension_id: record.dimension_id, categories, ...(ambiguityExplanation.trim() ? { explanation: ambiguityExplanation.trim() } : {}) }
            : legacyAmbiguity
              ? { dimension_id: record.dimension_id, ...(ambiguityExplanation.trim() ? { explanation: ambiguityExplanation.trim() } : {}) }
              : undefined
          onAmbiguity(ambiguity)
          setAmbiguityExplanation(ambiguityExplanation.trim())
          onDirty(`${record.unit_id}:ambiguity`, false)
          setMessage('')
        } catch (reason) { setMessage(errorText(reason)) }
        }}><Save size={16} aria-hidden="true" />Auswahl speichern</button>
        <button className="icon-button" type="button" disabled={!ambiguityControls.canClear} title={ambiguityControls.removeSaved ? 'Entfernt die gespeicherte Markierung.' : 'Verwirft die noch nicht gespeicherte Auswahl.'} onClick={() => {
          try {
            if (ambiguityControls.removeSaved) onAmbiguity(undefined)
            setAmbiguityCategories(new Set())
            setAmbiguityExplanation('')
            onDirty(`${record.unit_id}:ambiguity`, false)
            setMessage('')
          } catch (reason) { setMessage(errorText(reason)) }
        }}><RotateCcw size={16} aria-hidden="true" />Markierung entfernen</button>
      </div>
      {ambiguityControls.status && <p className="adjudication-ambiguity-status" role="status">{ambiguityControls.status}</p>}
    </fieldset>}
    {message && <p className="adjudication-inline-error" role="alert">{message}</p>}
  </article>
}

function FeedbackCard({ feedback, label }: { feedback: GeneratedFeedback; label: string }) {
  return <section className="adjudication-feedback" aria-label={`Feedback ${label}`}>
    <h3>Feedback {label}</h3>
    {(['strengths', 'weaknesses', 'suggestions'] as const).map(component => {
      const items = feedback[component]
      if (!items?.length) return null
      return <section key={component}><h4>{component === 'strengths' ? 'Stärken' : component === 'weaknesses' ? 'Schwächen' : 'Vorschläge'}</h4>
        <ul>{items.map((item, index) => <li key={index}>{item.text}</li>)}</ul>
      </section>
    })}
  </section>
}

function StageTabs({ stage, onChange, unlocked }: { stage: Stage; onChange: (stage: Stage) => void; unlocked: Record<Stage, boolean> }) {
  const tabs: Array<[Stage, string]> = [
    ['reference', '1 · Reflexionsbewertung'],
    ['readiness', '2 · Freigabebereitschaft'],
    ['pairwise', '3 · Paarpräferenz'],
  ]
  return <nav className="adjudication-stage-tabs" aria-label="Adjudikationsschritte">
    {tabs.map(([key, title]) => <button key={key} className={stage === key ? 'active' : ''} disabled={!unlocked[key]} aria-current={stage === key ? 'step' : undefined} onClick={() => onChange(key)}>{title}</button>)}
  </nav>
}

export default function AdjudicationWorkbench() {
  const [inputs, setInputs] = useState<Inputs>({ bundle: null, bundleHash: '', sources: {} })
  const [check, setCheck] = useState<InputCheck>({ status: 'idle' })
  const [savedSessions, setSavedSessions] = useState<SavedSessionChoice[]>([])
  const [savedSessionsLoading, setSavedSessionsLoading] = useState(true)
  const [savedSessionsError, setSavedSessionsError] = useState('')
  const [newSessionExpanded, setNewSessionExpanded] = useState(true)
  const [recovered, setRecovered] = useState<AdjudicationSession | null>(null)
  const [recoveryError, setRecoveryError] = useState('')
  const [researcherId, setResearcherId] = useState('')
  const [session, setSession] = useState<AdjudicationSession | null>(null)
  const [activeStage, setActiveStage] = useState<Stage>('reference')
  const [activeCaseIndex, setActiveCaseIndex] = useState(0)
  const [pendingConsensusValues, setPendingConsensusValues] = useState<Record<string, string>>({})
  const [correctionReason, setCorrectionReason] = useState('')
  const [previousExportJson, setPreviousExportJson] = useState<string | undefined>()
  const [previousExportName, setPreviousExportName] = useState('')
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [dirtyEditors, setDirtyEditors] = useState<Set<string>>(new Set())
  const [drafts, setDrafts] = useState<AdjudicationDrafts | undefined>()
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null)
  const persistenceRef = useRef<{ key: string; storage: AdjudicationPersistence } | null>(null)
  const skipSaveFingerprintRef = useRef<string | null>(null)

  const sourcePair = useMemo(() => inputs.sources.E01 && inputs.sources.E02
    ? { E01: inputs.sources.E01, E02: inputs.sources.E02 }
    : null, [inputs.sources.E01, inputs.sources.E02])
  const currentSessionFingerprint = useMemo(() => session ? canonicalEvaluationJson({ session, drafts: drafts ?? null }) : null, [session, drafts])
  const originalCommentsBySource = useMemo(
    () => session ? originalReferenceComments(session) : new Map<string, Map<string, Partial<Record<ExpertRole, string>>>>(),
    [session?.source_exports],
  )
  const readinessCommentsBySource = useMemo(
    () => session ? originalReadinessComments(session) : new Map<string, Map<string, Partial<Record<ExpertRole, string>>>>(),
    [session?.source_exports],
  )
  const persistenceFor = (key: string) => {
    if (persistenceRef.current?.key !== key) persistenceRef.current = { key, storage: new AdjudicationPersistence(key) }
    return persistenceRef.current.storage
  }

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const entries = await listSessions<unknown>('adjudication::')
        const choices: SavedSessionChoice[] = []
        for (const entry of entries) {
          try {
            const restored = await validateAdjudicationSession(entry.value)
            if (entry.key !== sessionKey(restored)) throw new Error('Der lokale Sitzungsschlüssel passt nicht zu den Quelldateien.')
            choices.push({ key: entry.key, session: restored })
          } catch (reason) {
            choices.push({ key: entry.key, error: errorText(reason) })
          }
        }
        choices.sort((first, second) => {
          const firstValid = 'session' in first
          const secondValid = 'session' in second
          if (firstValid !== secondValid) return firstValid ? -1 : 1
          const firstUpdated = firstValid ? first.session.updated_at : ''
          const secondUpdated = secondValid ? second.session.updated_at : ''
          return secondUpdated.localeCompare(firstUpdated)
        })
        if (active) setSavedSessions(current => [
          ...current,
          ...choices.filter(choice => !current.some(existing => existing.key === choice.key)),
        ])
      } catch (reason) {
        if (active) setSavedSessionsError(`Gespeicherte Sitzungen konnten nicht geprüft werden: ${errorText(reason)}`)
      } finally {
        if (active) setSavedSessionsLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!inputs.bundle || !inputs.bundleHash || !sourcePair) {
      setCheck({ status: 'idle' })
      setRecovered(null)
      return
    }
    let active = true
    setCheck({ status: 'checking' })
    setRecoveryError('')
    void validateAdjudicationInputs(inputs.bundle, inputs.bundleHash, sourcePair).then(async summary => {
      if (!active) return
      try {
        const key = `adjudication::${summary.source_bundle_sha256}::${summary.source_export_sha256.E01}::${summary.source_export_sha256.E02}`
        const stored = await persistenceFor(key).load()
        if (stored !== undefined) {
          const restored = await validateAdjudicationSession(stored)
          if (active) {
            setRecovered(restored)
            setSavedSessions(current => {
              const next = current.filter(choice => choice.key !== key)
              next.push({ key, session: restored })
              next.sort((first, second) => {
                if (('session' in first) !== ('session' in second)) return 'session' in first ? -1 : 1
                return ('session' in second ? second.session.updated_at : '').localeCompare('session' in first ? first.session.updated_at : '')
              })
              return next
            })
          }
        }
      } catch (reason) {
        if (active) setRecoveryError(`Der lokale Wiederaufnahmestand ist nicht verfügbar: ${errorText(reason)}`)
      }
      if (active) setCheck({ status: 'valid', summary })
    }).catch(reason => {
      if (active) setCheck({ status: 'error', message: errorText(reason) })
    })
    return () => { active = false }
  }, [inputs.bundle, inputs.bundleHash, sourcePair])

  useEffect(() => {
    if (!session) return
    const fingerprint = canonicalEvaluationJson({ session, drafts: drafts ?? null })
    if (skipSaveFingerprintRef.current === fingerprint) return
    let active = true
    skipSaveFingerprintRef.current = null
    setSaveStatus('saving')
    setSaveError('')
    void persistenceFor(sessionKey(session)).saveWithDraft(session, drafts).then(() => {
      if (!active) return
      const key = sessionKey(session)
      setSavedSessions(current => [{ key, session }, ...current.filter(choice => choice.key !== key)])
      setRecovered(current => current && sessionKey(current) === key ? session : current)
      setSavedFingerprint(fingerprint)
      setSaveStatus('saved')
    }).catch(reason => {
      if (!active) return
      setSaveStatus('error')
      setSaveError(`Der lokale Adjudikationsstand oder Entwurf konnte nicht gespeichert werden: ${errorText(reason)} Kopieren Sie nicht übernommene Eingaben, bevor Sie die Seite schließen.`)
    })
    return () => { active = false }
  }, [session, drafts])

  useEffect(() => {
    if (!session || (dirtyEditors.size === 0 && saveStatus !== 'saving' && saveStatus !== 'error')) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [session, dirtyEditors, saveStatus])

  const setSourceFile = async (role: ExpertRole, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setInputs(current => ({ ...current, sources: { ...current.sources, [role]: undefined } }))
    try {
      const rawJson = await readFile(file)
      const parsed = JSON.parse(rawJson) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || typeof (parsed as Record<string, unknown>).evaluator_id !== 'string') {
        throw new Error(`${role}-Datei muss eine unabhängige Bewertung mit Bewertungs-ID enthalten.`)
      }
      const source: SourceExport = {
        evaluator_id: (parsed as Record<string, unknown>).evaluator_id as string,
        sha256: await sha256Text(rawJson),
        raw_json: rawJson,
      }
      setInputs(current => ({ ...current, sources: { ...current.sources, [role]: source } }))
      setSession(null)
      setRecovered(null)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const setBundleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setInputs(current => ({ ...current, bundle: null, bundleHash: '' }))
    try {
      const parsed = JSON.parse(await readFile(file)) as unknown
      const bundle = validateEvaluationBundle(parsed)
      const bundleHash = await sha256Text(canonicalEvaluationJson(bundle))
      setInputs(current => ({ ...current, bundle, bundleHash }))
      setSession(null)
      setRecovered(null)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const restoreBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    try {
      const backup = await validateAdjudicationSession(JSON.parse(await readFile(file)) as unknown)
      const restoration = await persistenceFor(sessionKey(backup))
        .restoreBackup(backup, validateAdjudicationSession)
      const restored = restoration.session
      const restoredDrafts = validateAdjudicationDrafts(restoration.draft, restored)
      setSaveError('')
      if (!restoration.shouldPersist) {
        skipSaveFingerprintRef.current = canonicalEvaluationJson({ session: restored, drafts: restoredDrafts ?? null })
        setSavedFingerprint(skipSaveFingerprintRef.current)
        setSaveStatus('saved')
      } else {
        skipSaveFingerprintRef.current = null
      }
      begin(restored, restoredDrafts)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const begin = (next: AdjudicationSession, restoredDrafts?: AdjudicationDrafts) => {
    setSession(next)
    setPreviousExportJson(undefined)
    setPreviousExportName('')
    setCorrectionReason('')
    setDrafts(restoredDrafts)
    const dirty = new Set<string>()
    const selections: Record<string, string> = {}
    for (const [unitId, draft] of Object.entries(restoredDrafts?.entries ?? {})) {
      if (draft.outcome) {
        dirty.add(`${unitId}:outcome`)
        selections[unitId] = draft.outcome.selected
      }
      if (draft.ambiguity) dirty.add(`${unitId}:ambiguity`)
    }
    setDirtyEditors(dirty)
    setPendingConsensusValues(selections)
    setActiveStage(restoredDrafts?.stage ?? (next.finalized_at ? 'pairwise' : 'reference'))
    setActiveCaseIndex(restoredDrafts ? next.input_bundle.cases.findIndex(item => item.case_id === restoredDrafts.caseId) : 0)
    setError('')
  }

  const beginNewSession = async () => {
    if (!inputs.bundle || !sourcePair || !check.summary) return
    if (savedSessionsLoading) {
      setError('Gespeicherte Sitzungen werden noch geprüft.')
      return
    }
    if (recoveryError) {
      setError('Der vorhandene lokale Stand kann nicht sicher ersetzt werden. Bewahren Sie ihn auf und klären Sie die Wiederherstellung.')
      return
    }
    const existingKey = `adjudication::${check.summary.source_bundle_sha256}::${check.summary.source_export_sha256.E01}::${check.summary.source_export_sha256.E02}`
    if (recovered || savedSessions.some(choice => choice.key === existingKey)) {
      setError('Für diese Dateien ist bereits eine Sitzung gespeichert. Wählen Sie sie oben zum Fortsetzen aus.')
      return
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(researcherId.trim())) {
      setError('Geben Sie eine pseudonyme Forschungs-ID ein (1–64 Zeichen, ohne Leerzeichen).')
      return
    }
    try {
      const attestation = {
        baseline_id: ADJUDICATION_BASELINE_ID,
        researcher_id: researcherId.trim(),
        source_export_sha256: check.summary.source_export_sha256,
        evaluator_mapping: check.summary.evaluator_mapping,
        attests_completed_frozen_evidence: true as const,
        attested_at: new Date().toISOString(),
      }
      const created = await createAdjudicationSession(inputs.bundle, inputs.bundleHash, sourcePair, attestation)
      const key = sessionKey(created)
      setSavedSessions(current => [
        { key, session: created },
        ...current.filter(choice => choice.key !== key),
      ])
      begin(created)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const resumeSavedSession = async (candidate: AdjudicationSession) => {
    setError('')
    try {
      const key = sessionKey(candidate)
      const restoration = await persistenceFor(key).resume(async value => {
        const restored = await validateAdjudicationSession(value)
        if (sessionKey(restored) !== key) throw new Error('Der lokale Sitzungsschlüssel passt nicht zu den Quelldateien.')
        return restored
      })
      const restored = restoration.session
      const restoredDrafts = validateAdjudicationDrafts(restoration.draft, restored)
      setSaveError('')
      skipSaveFingerprintRef.current = canonicalEvaluationJson({ session: restored, drafts: restoredDrafts ?? null })
      setSavedFingerprint(skipSaveFingerprintRef.current)
      setSaveStatus('saved')
      setSavedSessions(current => [{ key, session: restored }, ...current.filter(choice => choice.key !== key)])
      setRecovered(current => current && sessionKey(current) === key ? restored : current)
      begin(restored, restoredDrafts)
    } catch (reason) {
      setError(`Die gespeicherte Sitzung konnte nicht sicher fortgesetzt werden: ${errorText(reason)} Der lokale Stand wurde nicht überschrieben.`)
    }
  }

  const updateDecision = (record: AdjudicationRecord, status: 'consensus' | 'unresolved', value: JudgmentValue | undefined, rationale: string, reason?: PrimaryReason) => {
    if (!session) throw new Error('Keine Adjudikationssitzung geöffnet.')
    setSession(setAdjudicationOutcome(session, record.unit_id, status, value, rationale, undefined, reason))
    setError('')
  }
  const updateAmbiguity = (record: AdjudicationRecord, ambiguity: AdjudicationRecord['rubric_ambiguity']) => {
    if (!session) throw new Error('Keine Adjudikationssitzung geöffnet.')
    setSession(setRubricAmbiguity(session, record.unit_id, ambiguity))
    setError('')
  }
  const updateDirty = (id: string, dirty: boolean) => {
    setDirtyEditors(current => {
      const next = new Set(current)
      if (dirty) next.add(id)
      else next.delete(id)
      return next
    })
    if (!dirty) {
      const split = id.lastIndexOf(':')
      const unitId = id.slice(0, split)
      const part = id.slice(split + 1)
      setDrafts(current => {
        if (!current?.entries[unitId]) return current
        const entry = { ...current.entries[unitId] }
        if (part === 'outcome') delete entry.outcome
        if (part === 'ambiguity') delete entry.ambiguity
        const entries = { ...current.entries }
        if (entry.outcome || entry.ambiguity) entries[unitId] = entry
        else delete entries[unitId]
        return Object.keys(entries).length ? { ...current, entries } : undefined
      })
    }
  }

  const updateDraft = (unitId: string, part: 'outcome' | 'ambiguity', next: EditorDraft) => {
    setDrafts(current => ({
      version: 1,
      caseId: activeCase.case_id,
      stage: displayStage,
      entries: { ...current?.entries, [unitId]: { ...current?.entries[unitId], [part]: next[part] } },
    }))
  }

  const confirmReference = (expert: ExpertRole) => {
    if (!session || !activeCase) return
    try {
      setSession(confirmReferenceStage(session, activeCase.case_id, expert))
      setError('')
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const confirmFinal = (expert: ExpertRole) => {
    if (!session || dirtyEditors.size > 0) return
    try {
      setSession(confirmFinalStage(session, expert))
      setError('')
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const exportFinal = async () => {
    if (!session) return
    try {
      const output = createAdjudicationExport(session)
      await validateAdjudicationExport(JSON.parse(JSON.stringify(output)) as unknown)
      downloadJson(`prebi-wp04-adjudication-v${output.revision.number}.json`, output)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const startCorrection = async () => {
    if (!session) return
    try {
      setSession(await createCorrectionRevision(session, correctionReason, undefined, previousExportJson))
      setCorrectionReason('')
      setPreviousExportJson(undefined)
      setPreviousExportName('')
      setActiveStage('reference')
      setError('')
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const savedSessionsByKey = new Map<string, { key: string; session: AdjudicationSession }>()
  for (const choice of savedSessions) {
    if ('session' in choice) savedSessionsByKey.set(choice.key, choice)
  }
  if (recovered) {
    const key = sessionKey(recovered)
    savedSessionsByKey.set(key, { key, session: recovered })
  }
  const resumableSessions = [...savedSessionsByKey.values()]
    .sort((first, second) => second.session.updated_at.localeCompare(first.session.updated_at))
  const invalidSavedSessions = savedSessions.filter((choice): choice is { key: string; error: string } => 'error' in choice)
  useEffect(() => {
    if (!savedSessionsLoading) setNewSessionExpanded(resumableSessions.length === 0)
  }, [savedSessionsLoading, resumableSessions.length])

  if (!session) return <AppShell workflow="Blinded adjudication">
    <main className="evaluation-start">
      <section className="start-content adjudication-start">
        <h1>Blinde Expertenadjudikation</h1>
        <p className="start-description">Setzen Sie eine vorhandene Sitzung fort oder starten Sie mit drei Dateien neu. Originalurteile bleiben unverändert.</p>
        {savedSessionsLoading && <p className="adjudication-saved-loading" role="status">Gespeicherte Sitzungen werden gesucht …</p>}
        {savedSessionsError && <p className="adjudication-inline-error" role="alert">{savedSessionsError}</p>}
        {(resumableSessions.length > 0 || invalidSavedSessions.length > 0) && <section className="adjudication-recovery" aria-labelledby="saved-sessions-title">
          <h2 id="saved-sessions-title">{resumableSessions.length ? 'Gespeicherte Sitzungen' : 'Gespeicherte Sitzungsdaten'}</h2>
          <p>{resumableSessions.length
            ? 'Wählen Sie eine Sitzung, um ohne erneutes Laden der Quelldateien fortzufahren.'
            : 'Vorhandene lokale Daten konnten nicht automatisch geöffnet werden. Sie wurden nicht verändert.'}</p>
          <div className="adjudication-saved-list">{resumableSessions.map(({ key, session: saved }) => <article className="adjudication-saved-item" key={key}>
            <div>
              <strong>{saved.attestation.researcher_id}</strong>
              <span>{saved.finalized_at ? 'Finalisiert' : 'In Bearbeitung'} · zuletzt gespeichert {new Date(saved.updated_at).toLocaleString()}</span>
            </div>
            <button className="submit-button" type="button" onClick={() => void resumeSavedSession(saved)}>Fortsetzen</button>
          </article>)}</div>
          {invalidSavedSessions.map(choice => <p className="adjudication-inline-error" role="alert" key={choice.key}>Eine gespeicherte Sitzung kann nicht geöffnet werden: {choice.error}</p>)}
        </section>}
        {!savedSessionsLoading && !resumableSessions.length && !savedSessionsError && !invalidSavedSessions.length
          && <p className="adjudication-no-sessions">Keine gespeicherte Sitzung gefunden. Laden Sie drei Dateien, um zu beginnen.</p>}
        <details className="adjudication-new-session" open={newSessionExpanded} onToggle={event => setNewSessionExpanded(event.currentTarget.open)}>
          <summary>Neue Sitzung mit drei Dateien starten</summary>
          <section className="adjudication-import" aria-labelledby="import-title">
            <h2 id="import-title">1 · Drei Dateien auswählen</h2>
            <FileButton primary label={inputs.bundle ? 'Eingabepaket ersetzen' : 'Eingabepaket auswählen'} onChange={event => void setBundleFile(event)} icon={<Upload size={18} />} />
            <p>{inputs.bundle ? `Eingabepaket geladen · ${inputs.bundle.cases.length} Fälle` : '1 von 3 · Eingefrorenes Evaluationspaket'}</p>
            {roles.map(role => <div className="adjudication-source-upload" key={role}>
              <FileButton label={`${role}-Export auswählen`} onChange={event => void setSourceFile(role, event)} icon={<Upload size={16} />} />
              <p>{inputs.sources[role] ? `${role}-Export geladen.` : `${role === 'E01' ? '2' : '3'} von 3 · Unabhängiger ${role}-Export`}</p>
            </div>)}
          </section>
          {check.status === 'checking' && <p role="status">Die drei Dateien werden geprüft …</p>}
          {check.status === 'error' && <p className="adjudication-inline-error" role="alert">{check.message}</p>}
          {recoveryError && <p className="adjudication-inline-error" role="alert">{recoveryError}</p>}
          {check.status === 'valid' && check.summary && <section className="adjudication-attestation" aria-labelledby="attestation-title">
            <h2 id="attestation-title">2 · Prüfung bestanden</h2>
            <p className="adjudication-validation-summary">Alle drei Dateien stimmen überein: {check.summary.case_count} Fälle und {check.summary.judgment_count} Urteilseinheiten je Expert:in.</p>
            <details className="adjudication-validation-details">
              <summary>Prüfdetails ansehen</summary>
              <dl>
                <div><dt>Baseline</dt><dd>{ADJUDICATION_BASELINE_ID}</dd></div>
                <div><dt>Abgleich</dt><dd>{check.summary.case_count} Fälle · {check.summary.judgment_count} übereinstimmende Urteilseinheiten je Expert:in</dd></div>
                <div><dt>E01</dt><dd>{check.summary.evaluator_mapping.E01} · SHA-256 {check.summary.source_export_sha256.E01}</dd></div>
                <div><dt>E02</dt><dd>{check.summary.evaluator_mapping.E02} · SHA-256 {check.summary.source_export_sha256.E02}</dd></div>
                <div><dt>Eingabepaket</dt><dd>SHA-256 {inputs.bundleHash}</dd></div>
              </dl>
              <p className="adjudication-attestation-note">Die Prüfung vergleicht Dateien und Metadaten; sie weist nicht kryptografisch nach, dass die Dateien aus der Baseline stammen.</p>
            </details>
            <label className="annotator-field">Pseudonyme Forschungs-ID
              <input value={researcherId} onChange={event => setResearcherId(event.target.value)} autoComplete="off" aria-describedby="researcher-id-help" />
              <span id="researcher-id-help" className="adjudication-id-help">ID nach Studienkonvention; keine direkt identifizierenden Angaben. Beispiel: Researcher-01.</span>
            </label>
            <p className="adjudication-attestation-instruction">Mit dem Start werden diese ID, die geprüfte Zuordnung und die Datei-Prüfsummen für die Forschungsbestätigung dokumentiert.</p>
            <button className="submit-button" disabled={Boolean(recoveryError) || savedSessionsLoading} onClick={() => void beginNewSession()}>Adjudikation starten</button>
          </section>}
        </details>
        <details className="adjudication-backup-import">
          <summary>Oder eine Sitzungssicherung importieren</summary>
          <p>Nur nötig, wenn Sie eine zuvor exportierte Sitzungssicherung wiederherstellen möchten.</p>
          <FileButton label="Sitzungssicherung auswählen" onChange={event => void restoreBackup(event)} icon={<Upload size={16} />} />
        </details>
        {error && <div className="rating-error" role="alert">{error}</div>}
        <p className="local-storage-note">Sitzungen werden nur in diesem Browser gespeichert; Browserdaten können verloren gehen. Sichern Sie Ihre Arbeit und schützen Sie Sicherungsdateien vor unbefugtem Zugriff. Unabhängige Bewertungen bleiben unverändert.</p>
      </section>
    </main>
  </AppShell>

  const cases = session.input_bundle.cases
  const activeCase = cases[activeCaseIndex]
  const activeRecords = session.records.filter(record => record.case_id === activeCase.case_id)
  const referenceRecords = activeRecords.filter(record => record.judgment_type === 'reference_score')
  const readinessRecords = activeRecords.filter(record => record.judgment_type === 'release_readiness')
  const pairRecords = activeRecords.filter(record => record.judgment_type === 'pairwise_preference')
  const selectedReflectionProgress = reflectionProgress(session, activeCase.case_id)
  const refConfirmed = referenceStageConfirmed(session, activeCase.case_id)
  const caseReferenceDone = referenceStageComplete(session, activeCase.case_id)
  const releaseDone = readinessStageComplete(session, activeCase.case_id)
  const allDone = adjudicationComplete(session)
  const displayStage: Stage = session.finalized_at
    ? 'pairwise'
    : !refConfirmed
      ? 'reference'
      : activeStage === 'pairwise' && !releaseDone
        ? 'readiness'
        : activeStage
  const visibleFeedback = blindedFeedbackForStage(session.input_bundle, activeCase.case_id, displayStage)
  const stagesUnlocked: Record<Stage, boolean> = {
    reference: !session.finalized_at,
    readiness: !session.finalized_at && refConfirmed,
    pairwise: Boolean(session.finalized_at) || (refConfirmed && releaseDone),
  }
  const progressStage: AdjudicationStage = session.finalized_at ? 'confirmation' : displayStage
  const progress = stageProgress(session, progressStage, activeCase.case_id)
  const referenceConfirmedCases = cases.filter(item => referenceStageConfirmed(session, item.case_id)).length
  const completedJudgments = session.records.filter(record => record.status !== 'pending').length
  const globalProgress = {
    complete: completedJudgments,
    total: EXPECTED_JUDGMENT_COUNT,
    pending: session.records.filter(record => record.status === 'pending').length,
    confirmedReflections: referenceConfirmedCases,
    reflectionTotal: cases.length,
  }
  const progressProps = {
    stage: progressStage,
    progress,
    records: session.records,
    reflectionProgress: selectedReflectionProgress,
    globalProgress,
    finalizationReady: allDone,
    finalized: Boolean(session.finalized_at),
  }
  const hasDirtyEditors = dirtyEditors.size > 0
  const blockerProps = { stage: displayStage, dirty: hasDirtyEditors, referenceConfirmed: refConfirmed, readinessComplete: releaseDone, pairwiseComplete: pairRecords.every(record => record.status !== 'pending') }
  const persistence = saveStatus === 'error' ? 'error' : saveStatus === 'saved' && savedFingerprint === currentSessionFingerprint ? 'saved' : 'saving'
  const statusText = persistence === 'error' ? 'Speicherfehler' : session.finalized_at ? persistence === 'saving' ? 'Finalisiert · lokale Speicherung läuft …' : 'Finalisiert · schreibgeschützt' : hasDirtyEditors ? persistence === 'saved' ? 'Entwurf lokal gespeichert · Entscheidung nicht übernommen' : 'Entwurf wird lokal gespeichert …' : persistence === 'saving' ? 'Speichert …' : 'Lokal gespeichert'
  const nextReflection = nextUnfinishedReflection(session, activeCaseIndex)
  const draftItems = unsavedDraftItems(session, activeCase.case_id, dirtyEditors)
  const goToNextUnfinishedReflection = () => {
    if (!nextReflection || hasDirtyEditors || session.finalized_at) return
    setActiveCaseIndex(nextReflection.caseIndex)
    setActiveStage(nextReflection.stage)
    setError('')
    window.requestAnimationFrame(() => window.scrollTo({ top: 0 }))
  }

  return <AppShell workflow="Blinded adjudication" context={<><span>Baseline {session.baseline_id} · Revision {session.revision.number}</span><span>{session.attestation.researcher_id} · {statusText}</span></>}>
    {error && <div className="rating-error" role="alert">{error}</div>}
    <header className="adjudication-toolbar">
      <div><strong>Blinde Expertenadjudikation</strong></div>
      <div className="adjudication-toolbar-actions">
        <span className={`adjudication-save save-${saveStatus}`} role="status">{statusText}</span>
        <button className="icon-button" disabled={hasDirtyEditors} onClick={() => downloadJson('prebi-wp04-session-backup.json', session)}><Download size={16} />Sitzung sichern</button>
        {session.finalized_at && <button className="submit-button" onClick={() => void exportFinal()}><Download size={16} />Adjudikationsexport herunterladen</button>}
        <button className="icon-button" disabled={hasDirtyEditors || persistence === 'saving'} onClick={() => { setSession(null); setSaveStatus('idle') }}>Sitzung schließen</button>
      </div>
    </header>
    {saveError && <div className="pairwise-save-error" role="alert">{saveError}</div>}
    {hasDirtyEditors && <p id="adjudication-unsaved-notice" className="adjudication-unsaved-notice" role="status">Der Entwurf ist keine übernommene Entscheidung. Bitte speichern oder verwerfen Sie Ihre Eingaben vor Navigation oder Bestätigung. Entwürfe werden nicht in Sitzungssicherungen exportiert.</p>}
    <StageTabs stage={displayStage} onChange={setActiveStage} unlocked={hasDirtyEditors ? { reference: false, readiness: false, pairwise: false } : stagesUnlocked} />
    <StageBlockers {...blockerProps} position="header" />
    <AdjudicationSummary {...progressProps} />
    {!session.finalized_at && <div className="adjudication-case-picker">
      <label>Reflexion<select disabled={hasDirtyEditors} value={activeCaseIndex} onChange={event => {
        const index = Number(event.target.value)
        setActiveCaseIndex(index)
        setActiveStage(stageForSelectedReflection(session, cases[index].case_id, activeStage))
      }}>
        {cases.map((item, index) => <option key={item.case_id} value={index}>Reflexion {index + 1}</option>)}
      </select></label>
      <div className="adjudication-case-navigation">
        <span>{activeCaseIndex + 1} von {cases.length}</span>
        <button
          className="icon-button"
          type="button"
          disabled={hasDirtyEditors || !nextReflection || Boolean(session.finalized_at)}
          aria-describedby={hasDirtyEditors ? 'adjudication-unsaved-notice' : !nextReflection ? 'adjudication-next-complete' : undefined}
          onClick={goToNextUnfinishedReflection}
        ><ArrowRight size={16} aria-hidden="true" />Nächste offene Reflexion</button>
      </div>
    </div>}
    {!nextReflection && !session.finalized_at && <div id="adjudication-next-complete" className="adjudication-navigation-complete" role="status">
      Alle Reflexionen sind abgeschlossen. Die gemeinsame Endbestätigung befindet sich am Ende von Schritt 3.
      <button className="icon-button" type="button" disabled={hasDirtyEditors} onClick={() => {
        if (hasDirtyEditors || !allDone) return
        setActiveStage('pairwise')
        window.requestAnimationFrame(() => document.getElementById('adjudication-final-review')?.scrollIntoView())
      }}>Zur Endbestätigung</button>
    </div>}

    {displayStage === 'reference' && <main className="adjudication-stage-content">
      <h1>1 · Reflexionsbewertung</h1>
      <AdjudicationTaskProgress stage="reference" records={session.records} caseId={activeCase.case_id} position="start" dirty={hasDirtyEditors} />
      <StageGuidance steps={[
        { icon: <BookOpenCheck size={18} />, text: 'Vergleichen Sie die unabhängigen Referenzwerte anhand der eingefrorenen Rubrik.' },
        { icon: <MessageSquare size={18} />, text: 'Dokumentieren Sie bei Abweichungen einen Konsens oder markieren Sie das Urteil als ungelöst.' },
        { icon: <EyeOff size={18} />, text: 'Feedbackkandidaten und Feedbackurteile werden in diesem Schritt nicht angezeigt.', hint: true },
      ]} />
      <p className="adjudication-rubric-key">Markierte Anker passen zu den Originalwerten; bei halben Punkten sind beide Nachbaranker markiert.</p>
      <details className="adjudication-reference-details">
        <summary>Ursprünglicher Bewertungsleitfaden</summary>
        <ProtocolText text={session.input_bundle.reference_scoring.human_protocol} />
        <details className="adjudication-raw-source">
          <summary>Leitfaden im Originalformat anzeigen</summary>
          <pre>{session.input_bundle.reference_scoring.human_protocol}</pre>
        </details>
      </details>
      <details className="adjudication-reference-details">
        <summary>Vollständige eingefrorene Rubrik</summary>
        <RubricContextDisplay />
        <details className="adjudication-raw-source">
          <summary>Rubrikdaten im Originalformat (JSON)</summary>
          <pre>{JSON.stringify(frozenRubricContext, null, 2)}</pre>
        </details>
        <div className="adjudication-rubric-dimensions">
          {session.input_bundle.reference_scoring.dimensions.map(dimension => <section key={dimension.dimension_id}>
            <h3>{dimension.dimension_id} · {dimension.name}</h3>
            <p>{dimension.description}</p>
            <EvidenceTable
              firstColumn="Punktzahl"
              secondColumn="Ankerbeschreibung"
              rows={Object.entries(dimension.bands).map(([score, description]) => [score, description] as const)}
            />
          </section>)}
        </div>
      </details>
      <Reflection key={activeCase.case_id} evaluationCase={activeCase} />
      <div className="adjudication-units">
        {referenceRecords.map(record => {
          const dimension = session.input_bundle.reference_scoring.dimensions.find(item => item.dimension_id === record.dimension_id)!
          const highlightedAnchors = referenceRubricAnchors(record)
          const consensusSelection = pendingConsensusValues[record.unit_id] ??
            (record.status === 'consensus' ? String(record.consensus_value) : '')
          const consensusAnchors = consensusSelection ? scoreAnchorKeys(Number(consensusSelection)) : new Set<string>()
          return <details className="adjudication-unit" key={record.unit_id} open>
            <summary><strong>{dimension.dimension_id} · {dimension.name}</strong><span>{record.status === 'pending' ? 'Offen' : record.status === 'unresolved' ? 'Ungelöst' : record.status === 'consensus' ? 'Konsens' : 'Übernommen'}</span></summary>
            <p>{dimension.description}</p>
            <dl className="adjudication-rubric">{Object.entries(dimension.bands).map(([score, description]) => {
              const isConsensus = consensusAnchors.has(score)
              const rowClass = [
                highlightedAnchors.has(score) && 'highlighted',
                isConsensus && 'consensus-highlighted',
              ].filter(Boolean).join(' ')
              return <div className={rowClass || undefined} key={score}>
                <dt>{score}{isConsensus && <span className="adjudication-rubric-consensus-marker">Konsens</span>}</dt>
                <dd>{description}</dd>
              </div>
            })}</dl>
            <DecisionEditor
              key={record.unit_id}
              record={record}
              options={scoreOptions}
              draft={drafts?.entries[record.unit_id]}
              originalComments={originalCommentsBySource.get(record.case_id)?.get(record.dimension_id ?? '')}
              onSave={(status, value, rationale, reason) => updateDecision(record, status, value, rationale, reason)}
              onAmbiguity={ambiguity => updateAmbiguity(record, ambiguity)}
              onDirty={updateDirty}
              onDraft={updateDraft}
              onSelectionChange={(unitId, selected) => setPendingConsensusValues(current => ({ ...current, [unitId]: selected }))}
              outcomeDirty={dirtyEditors.has(`${record.unit_id}:outcome`)}
              ambiguityDirty={dirtyEditors.has(`${record.unit_id}:ambiguity`)}
              persistence={persistence}
            />
          </details>
        })}
      </div>
      <UnsavedDraftNotice items={draftItems} />
      <section className="adjudication-confirm-panel">
        <h2>Gemeinsame Bestätigung der Referenzbewertung</h2>
        <p>Feedback für diesen Fall wird erst freigegeben, wenn E01 und E02 denselben vollständigen Referenzstand bestätigt haben.</p>
        {!caseReferenceDone && <p className="adjudication-readiness-blocker" role="status">Bestätigung noch nicht möglich: {referenceRecords.filter(record => record.status === 'pending').length} offene Referenzurteile. Speichern Sie für jedes offene Urteil einen Konsens oder dokumentieren Sie es als ungelöst.</p>}
        {caseReferenceDone && <>
        {roles.map(role => <button className={session.reference_confirmations[activeCase.case_id]?.[role]?.decision_version === session.reference_revisions[activeCase.case_id] ? 'icon-button confirmed' : 'submit-button'} key={role} onClick={() => confirmReference(role)} disabled={Boolean(session.finalized_at) || hasDirtyEditors}>
          {session.reference_confirmations[activeCase.case_id]?.[role]?.decision_version === session.reference_revisions[activeCase.case_id] ? <Check size={16} /> : null}{role} bestätigt Reflexion {activeCaseIndex + 1}
        </button>)}
        <ReferenceContinuation
          confirmed={refConfirmed}
          disabled={hasDirtyEditors || Boolean(session.finalized_at)}
          hasNextReflection={activeCaseIndex + 1 < cases.length}
          onNextReflection={() => { setActiveCaseIndex(activeCaseIndex + 1); setActiveStage('reference'); setError(''); window.scrollTo({ top: 0 }) }}
          onReadiness={() => { setActiveStage('readiness'); setError(''); window.scrollTo({ top: 0 }) }}
        />
        </>}
      </section>
      <AdjudicationTaskProgress stage="reference" records={session.records} caseId={activeCase.case_id} position="end" dirty={hasDirtyEditors} />
      <StageBlockers {...blockerProps} position="end" />
    </main>}

    {displayStage === 'readiness' && <main className="adjudication-stage-content">
      <h1>2 · Freigabebereitschaft</h1>
      <AdjudicationTaskProgress stage="readiness" records={session.records} caseId={activeCase.case_id} position="start" dirty={hasDirtyEditors} />
      <StageGuidance
        steps={[
          { icon: <BookOpenCheck size={18} />, text: 'Vergleichen Sie die unabhängigen Urteile zu jedem verblindeten Feedback.' },
          { icon: <MessageSquare size={18} />, text: 'Dokumentieren Sie bei Abweichungen einen Konsens oder markieren Sie das Urteil als ungelöst.' },
          { icon: <EyeOff size={18} />, text: 'Die Zuordnung zu experimentellen Bedingungen bleibt verborgen.', hint: true },
        ]}
        question="Würden Sie diese Rückmeldung an die studierende Person weitergeben?"
        choices={readinessOptions.map(option => option.label)}
      />
      <Reflection key={activeCase.case_id} evaluationCase={activeCase} />
      {labels.map(label => {
        const candidateId = activeCase.display_order[label]
        const candidate = visibleFeedback?.find(item => item.label === label)
        const record = readinessRecords.find(item => item.candidate_id === candidateId)!
        return <section className="adjudication-candidate" key={label}>
          {candidate && <FeedbackCard feedback={candidate.feedback} label={label} />}
          <DecisionEditor key={record.unit_id} record={record} options={readinessOptions} originalComments={readinessCommentsBySource.get(record.case_id)?.get(candidateId)} draft={drafts?.entries[record.unit_id]} onSave={(status, value, rationale, reason) => updateDecision(record, status, value, rationale, reason)} onAmbiguity={ambiguity => updateAmbiguity(record, ambiguity)} onDirty={updateDirty} onDraft={updateDraft} outcomeDirty={dirtyEditors.has(`${record.unit_id}:outcome`)} ambiguityDirty={dirtyEditors.has(`${record.unit_id}:ambiguity`)} persistence={persistence} />
        </section>
      })}
      <UnsavedDraftNotice items={draftItems} />
      <ReadinessGate pendingLabels={pendingReadinessLabels(session, activeCase.case_id)} dirty={hasDirtyEditors} />
      <AdjudicationTaskProgress stage="readiness" records={session.records} caseId={activeCase.case_id} position="end" dirty={hasDirtyEditors} />
      <StageBlockers {...blockerProps} position="end" />
    </main>}

    {displayStage === 'pairwise' && <main className="adjudication-stage-content">
      {!session.finalized_at && <>
      <h1>3 · Paarpräferenz</h1>
      <AdjudicationTaskProgress stage="pairwise" records={session.records} caseId={activeCase.case_id} position="start" dirty={hasDirtyEditors} />
      <StageGuidance
        steps={[
          { icon: <BookOpenCheck size={18} />, text: 'Vergleichen Sie die unabhängigen Präferenzen für jedes Feedbackpaar.' },
          { icon: <MessageSquare size={18} />, text: 'Dokumentieren Sie bei Abweichungen einen Konsens oder markieren Sie das Urteil als ungelöst.' },
          { icon: <EyeOff size={18} />, text: 'Die Reihenfolge A/B, A/C und B/C bleibt unverändert.', hint: true },
          { icon: <Check size={18} />, text: '„Keine wesentliche Präferenz“ ist ein Ergebnis und keine ungelöste Abweichung.', hint: true },
        ]}
        question="Welche der beiden Rückmeldungen würden Sie der studierenden Person bevorzugt geben?"
      />
      <Reflection key={activeCase.case_id} evaluationCase={activeCase} />
      {pairs.map(pairKey => {
        const [firstLabel, secondLabel] = pairKey.split('-') as [CandidateLabel, CandidateLabel]
        const record = pairRecords.find(item => item.pair_key === pairKey)!
        const options: Option[] = [
          { value: 'first', label: `Feedback ${firstLabel} bevorzugen` },
          { value: 'tie', label: 'Keine wesentliche Präferenz' },
          { value: 'second', label: `Feedback ${secondLabel} bevorzugen` },
        ]
        return <section className="adjudication-pair" key={pairKey}>
          <h2>{pairKey.replace('-', '–')}</h2>
          <div className="adjudication-feedback-pair">
            {visibleFeedback?.filter(item => item.label === firstLabel).map(item => <FeedbackCard key={item.label} feedback={item.feedback} label={firstLabel} />)}
            {visibleFeedback?.filter(item => item.label === secondLabel).map(item => <FeedbackCard key={item.label} feedback={item.feedback} label={secondLabel} />)}
          </div>
          <DecisionEditor key={record.unit_id} record={record} options={options} draft={drafts?.entries[record.unit_id]} onSave={(status, value, rationale, reason) => updateDecision(record, status, value, rationale, reason)} onAmbiguity={ambiguity => updateAmbiguity(record, ambiguity)} onDirty={updateDirty} onDraft={updateDraft} outcomeDirty={dirtyEditors.has(`${record.unit_id}:outcome`)} ambiguityDirty={dirtyEditors.has(`${record.unit_id}:ambiguity`)} persistence={persistence} />
        </section>
      })}
      <UnsavedDraftNotice items={draftItems} />
      <AdjudicationTaskProgress stage="pairwise" records={session.records} caseId={activeCase.case_id} position="end" dirty={hasDirtyEditors} />
      <StageBlockers {...blockerProps} position="end" />
      <PairwiseContinuation
        reflectionComplete={selectedReflectionProgress.complete}
        dirty={hasDirtyEditors}
        finalizationReady={allDone}
        pendingJudgments={globalProgress.pending}
        unconfirmedReflections={globalProgress.reflectionTotal - globalProgress.confirmedReflections}
        nextReflectionNumber={nextReflection ? nextReflection.caseIndex + 1 : null}
        onNextReflection={goToNextUnfinishedReflection}
      />
      </>}
      {allDone && !hasDirtyEditors && <section id="adjudication-final-review" aria-labelledby="adjudication-final-review-title">
      {session.finalized_at
        ? <h1 id="adjudication-final-review-title">Gemeinsame Endbestätigung und Export</h1>
        : <h2 id="adjudication-final-review-title">Gemeinsame Endbestätigung und Export</h2>}
      <p>Bestätigen Sie gemeinsam dieselbe Entscheidungsrevision. Ungelöste Urteile bleiben ausdrücklich ausgewiesen und sind exportierbar, sofern sie begründet sind.</p>
      <section className="adjudication-confirm-panel">
        <h2>Vollständigkeitsprüfung</h2>
        <ul>
          <li>{session.records.length === 162 ? '162 Urteileinheiten vorhanden' : 'Urteileinheiten fehlen'}</li>
          <li>{session.records.every(record => record.status !== 'pending') ? 'Alle Urteile abgeschlossen' : 'Es gibt offene Urteile'}</li>
          <li>{referenceStageConfirmed(session) ? 'Referenzbewertung aller Fälle durch E01 und E02 bestätigt' : 'Referenzbestätigungen fehlen oder sind veraltet'}</li>
          <li>{session.records.filter(record => record.status === 'unresolved').length} Urteile ausdrücklich ungelöst</li>
        </ul>
        {([
          ['reference_score', 'Referenzbewertungen'],
          ['release_readiness', 'Freigabebereitschaft'],
          ['pairwise_preference', 'Paarpräferenzen'],
        ] as const).map(([kind, title]) => <details className="adjudication-review-list" key={kind}>
          <summary>{title} prüfen ({session.records.filter(record => record.judgment_type === kind).length})</summary>
          <ol>{session.records.filter(record => record.judgment_type === kind).map(record => <li key={record.unit_id}>
            <strong>{recordLabel(record, session.input_bundle)}</strong>
            <span>E01: {ValueLabel(record, record.original_e01)} · E02: {ValueLabel(record, record.original_e02)}</span>
            <span>{record.status === 'agreed_without_adjudication' ? `Übereinstimmung: ${ValueLabel(record, record.original_e01)}` : record.status === 'consensus' ? `Konsens: ${ValueLabel(record, record.consensus_value!)}` : record.status === 'unresolved' ? 'Ungelöst' : 'Offen'}</span>
            {record.primary_reason && <span>Hauptgrund: {reasonLabel(record) ?? record.primary_reason}</span>}
            {record.rubric_ambiguity && <span>Rubrikhinweis: {rubricAmbiguityLabel(record)}</span>}
            {record.rationale && <p>{record.rationale}</p>}
          </li>)}</ol>
        </details>)}
        {session.finalized_at ? <p className="adjudication-finalized" role="status">Finalisiert am {new Date(session.finalized_at).toLocaleString()} · Revision {session.revision.number}</p> : roles.map(role => <button className={session.final_confirmations[role]?.decision_version === session.decision_revision ? 'icon-button confirmed' : 'submit-button'} key={role} disabled={!allDone || hasDirtyEditors} onClick={() => confirmFinal(role)}>
          {session.final_confirmations[role]?.decision_version === session.decision_revision ? <Check size={16} /> : null}{role} bestätigt Ergebnisse und Begründungen (Revision {session.decision_revision})
        </button>)}
      </section>
      {session.finalized_at && <section className="adjudication-correction">
        <h2>Korrektur nach Finalisierung</h2>
        <p>Die finale Version bleibt unverändert. Eine Korrektur startet eine neue, verknüpfte Revision und erfordert erneut beide Bestätigungen.</p>
        {session.schema_version === '1.2.0' && <>
          <p>Wählen Sie den ursprünglich heruntergeladenen Adjudikationsexport dieser Version, damit die Korrektur auf genau diese Datei verweist.</p>
          <FileButton label="Ursprünglichen Adjudikationsexport auswählen" icon={<Upload size={16} />} onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setPreviousExportJson(undefined)
            setPreviousExportName('')
            void file.arrayBuffer().then(bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)).then(content => {
              setPreviousExportJson(content)
              setPreviousExportName(file.name)
              setError('')
            }).catch(reason => setError(`Der ursprüngliche Export konnte nicht gelesen werden: ${errorText(reason)}`))
          }} />
          {previousExportName && <p>Ausgewählt: {previousExportName}</p>}
        </>}
        <label>Grund der Korrektur<textarea rows={3} value={correctionReason} onChange={event => setCorrectionReason(event.target.value)} /></label>
        <button className="icon-button" disabled={!correctionReason.trim() || (session.schema_version === '1.2.0' && previousExportJson === undefined)} onClick={() => void startCorrection()}>Verknüpfte Korrekturversion beginnen</button>
      </section>}
      </section>}
    </main>}

    <AdjudicationFooter {...progressProps} />
  </AppShell>
}
