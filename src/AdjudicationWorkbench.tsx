import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Check, Download, Upload } from 'lucide-react'
import { AppShell } from './AppShell'
import { AdjudicationFooter, AdjudicationSummary } from './AdjudicationProgress'
import { AdjudicationPersistence } from './adjudicationPersistence'
import { frozenRubricContext } from './frozenRubricContext'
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
  type SourceExport,
} from './adjudication'
import { nextUnfinishedReflection, reflectionProgress } from './adjudicationNavigation'
import { canonicalEvaluationJson, validateEvaluationBundle } from './pairwiseEvaluationValidation'
import type { CandidateLabel, GeneratedFeedback, PairKey, PairwiseInputBundle } from './pairwiseEvaluationTypes'
import './AdjudicationWorkbench.css'

type Stage = AdjudicationStage
type Inputs = {
  bundle: PairwiseInputBundle | null
  bundleHash: string
  sources: Partial<Record<ExpertRole, SourceExport>>
}
type InputCheck = { status: 'idle' | 'checking' | 'valid' | 'error'; summary?: Awaited<ReturnType<typeof validateAdjudicationInputs>>; message?: string }
type Option = { value: JudgmentValue; label: string }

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
  return <section className="adjudication-reflection" aria-label="Reflexion">
    <h2>Reflexion</h2>
    {evaluationCase.reflection.segments.map(segment => <article className="adjudication-segment" key={segment.segment_id}>
      <span>{segment.order + 1}</span><p>{segment.text}</p>
    </article>)}
  </section>
}

function StageGuidance({ instruction, question, choices }: {
  instruction: string
  question?: string
  choices?: string[]
}) {
  return <section className={`adjudication-guidance${question ? ' with-question' : ''}`} aria-label="Hinweise zur Adjudikation">
    <div className="adjudication-guidance-instruction">
      <h2>Vorgehen</h2>
      <p>{instruction}</p>
    </div>
    {question && <div className="adjudication-guidance-question">
      <h2>Ursprüngliche Bewertungsfrage</h2>
      <p>{question}</p>
      {choices && <ul aria-label="Ursprüngliche Antwortmöglichkeiten">{choices.map(choice => <li key={choice}>{choice}</li>)}</ul>}
    </div>}
  </section>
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

function reasonLabel(record: AdjudicationRecord): string | undefined {
  if (!record.primary_reason || record.status !== 'consensus') return undefined
  const value = record.consensus_value
  const reasons: Record<string, string> | undefined = record.judgment_type === 'release_readiness' && (value === 'ready' || value === 'edit' || value === 'reject')
    ? readinessReasons[value]
    : record.judgment_type === 'pairwise_preference' && (value === 'first' || value === 'second' || value === 'tie')
      ? pairwiseReasons(value) : undefined
  return reasons?.[record.primary_reason]
}

function DecisionEditor({ record, options, onSave, onAmbiguity, onDirty }: {
  record: AdjudicationRecord
  options: Option[]
  onSave: (status: 'consensus' | 'unresolved', value: JudgmentValue | undefined, rationale: string, reason?: PrimaryReason) => void
  onAmbiguity: (ambiguity: AdjudicationRecord['rubric_ambiguity']) => void
  onDirty: (unitId: string, dirty: boolean) => void
}) {
  const [selected, setSelected] = useState(record.status === 'consensus' ? String(record.consensus_value) : '')
  const [rationale, setRationale] = useState(record.rationale ?? (record.judgment_type === 'reference_score' ? REFERENCE_RATIONALE_STARTER : ''))
  const [primaryReason, setPrimaryReason] = useState<PrimaryReason | ''>(record.primary_reason ?? '')
  const [ambiguityChecked, setAmbiguityChecked] = useState(Boolean(record.rubric_ambiguity))
  const [ambiguityExplanation, setAmbiguityExplanation] = useState(record.rubric_ambiguity?.explanation ?? '')
  const [message, setMessage] = useState('')

  const save = (status: 'consensus' | 'unresolved') => {
    try {
      const option = options.find(item => String(item.value) === selected)
      onSave(status, status === 'consensus' ? option?.value : undefined, rationale, status === 'consensus' && primaryReason ? primaryReason : undefined)
      if (status === 'unresolved') {
        setSelected('')
        setPrimaryReason('')
      }
      onDirty(`${record.unit_id}:outcome`, false)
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
  const consensusNeedsText = reference || primaryReason === 'other'
  const markDirty = (part: 'outcome' | 'ambiguity') => onDirty(`${record.unit_id}:${part}`, true)
  const reset = () => {
    setSelected(record.status === 'consensus' ? String(record.consensus_value) : '')
    setRationale(record.rationale ?? (record.judgment_type === 'reference_score' ? REFERENCE_RATIONALE_STARTER : ''))
    setPrimaryReason(record.primary_reason ?? '')
    setAmbiguityChecked(Boolean(record.rubric_ambiguity))
    setAmbiguityExplanation(record.rubric_ambiguity?.explanation ?? '')
    setMessage('')
    onDirty(`${record.unit_id}:outcome`, false)
    onDirty(`${record.unit_id}:ambiguity`, false)
  }
  return <article className={`adjudication-decision ${record.status === 'agreed_without_adjudication' ? 'agreed' : 'disagreement'}`}>
    <header><strong>{record.status === 'agreed_without_adjudication' ? 'Übereinstimmung übernommen' : record.status === 'pending' ? 'Abweichung zu adjudizieren' : record.status === 'unresolved' ? 'Als ungelöst markiert' : 'Konsens dokumentiert'}</strong></header>
    <div className="adjudication-originals"><p><b>E01</b>{ValueLabel(record, record.original_e01)}</p><p><b>E02</b>{ValueLabel(record, record.original_e02)}</p></div>
    {record.status === 'agreed_without_adjudication' ? <p className="adjudication-carry">Unverändert übernommen: <strong>{ValueLabel(record, record.original_e01)}</strong></p> : <>
    <label className="adjudication-select">Konsensentscheidung<select value={selected} onChange={event => {
      const next = event.target.value
      if (next !== selected && record.judgment_type !== 'reference_score') {
        setPrimaryReason('')
        setRationale('')
      }
      setSelected(next)
      markDirty('outcome')
    }}>
      <option value="">Bitte auswählen</option>
      {options.map(option => <option key={`${option.value}`} value={`${option.value}`}>{option.label}</option>)}
    </select></label>
    {reasons && <label className="adjudication-select">Hauptgrund<select value={primaryReason} onChange={event => { setPrimaryReason(event.target.value as PrimaryReason | ''); markDirty('outcome') }}>
      <option value="">Bitte auswählen</option>
      {Object.entries(reasons).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select></label>}
    <label className="adjudication-rationale">Kriteriumsbezogene Begründung <span>{reference
      ? 'Für jede Abweichung erforderlich.'
      : 'Bei „Sonstiger Grund“ und für ungelöste Urteile erforderlich; ansonsten optional.'}</span>
      <textarea rows={3} value={rationale} onChange={event => { setRationale(event.target.value); markDirty('outcome') }} placeholder="Bezug zur Rubrik oder zu den Kategorien nennen; sonstigen Grund erläutern." />
    </label>
    <div className="adjudication-editor-actions">
      <button className="submit-button" disabled={!selected || (!reference && !primaryReason) || (consensusNeedsText && !rationale.trim())} onClick={() => save('consensus')}>Konsens speichern</button>
      <button className="icon-button" disabled={!rationale.trim()} onClick={() => save('unresolved')}>Ungelöst speichern</button>
    </div>
    </>}
    {reference && <fieldset className="adjudication-ambiguity">
      <legend>Hinweis zur Rubrik</legend>
      <p>Ist die Rubrik für diese Dimension unklar, fehlerhaft oder unlogisch?</p>
      <p className="adjudication-ambiguity-help">Die Markierung ist unabhängig vom Ergebnis und ändert die Bewertung nicht.</p>
      <label className="adjudication-ambiguity-check"><input type="checkbox" checked={ambiguityChecked} onChange={event => { setAmbiguityChecked(event.target.checked); markDirty('ambiguity') }} />
        <span>Ja, Unklarheit für {record.dimension_id} markieren</span>
      </label>
      {ambiguityChecked && <label className="adjudication-ambiguity-explanation">Erläuterung (optional)<textarea rows={2} value={ambiguityExplanation} onChange={event => { setAmbiguityExplanation(event.target.value); markDirty('ambiguity') }} /></label>}
      <button className="icon-button" onClick={() => {
        try {
          if (ambiguityChecked && !record.dimension_id) throw new Error('Die Referenzdimension fehlt.')
          onAmbiguity(ambiguityChecked && record.dimension_id ? { dimension_id: record.dimension_id, ...(ambiguityExplanation.trim() ? { explanation: ambiguityExplanation.trim() } : {}) } : undefined)
          if (!ambiguityChecked) setAmbiguityExplanation('')
          onDirty(`${record.unit_id}:ambiguity`, false)
          setMessage('')
        } catch (reason) { setMessage(errorText(reason)) }
      }}>Unklarheit speichern</button>
    </fieldset>}
    <button className="icon-button" onClick={reset}>Ungespeicherte Eingaben verwerfen</button>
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
    ['confirmation', '4 · Gemeinsame Bestätigung'],
  ]
  return <nav className="adjudication-stage-tabs" aria-label="Adjudikationsschritte">
    {tabs.map(([key, title]) => <button key={key} className={stage === key ? 'active' : ''} disabled={!unlocked[key]} aria-current={stage === key ? 'step' : undefined} onClick={() => onChange(key)}>{title}</button>)}
  </nav>
}

export default function AdjudicationWorkbench() {
  const [inputs, setInputs] = useState<Inputs>({ bundle: null, bundleHash: '', sources: {} })
  const [check, setCheck] = useState<InputCheck>({ status: 'idle' })
  const [recovered, setRecovered] = useState<AdjudicationSession | null>(null)
  const [recoveryError, setRecoveryError] = useState('')
  const [researcherId, setResearcherId] = useState('')
  const [mappingConfirmed, setMappingConfirmed] = useState(false)
  const [frozenEvidenceConfirmed, setFrozenEvidenceConfirmed] = useState(false)
  const [session, setSession] = useState<AdjudicationSession | null>(null)
  const [activeStage, setActiveStage] = useState<Stage>('reference')
  const [activeCaseIndex, setActiveCaseIndex] = useState(0)
  const [correctionReason, setCorrectionReason] = useState('')
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [dirtyEditors, setDirtyEditors] = useState<Set<string>>(new Set())
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const persistenceRef = useRef<{ key: string; storage: AdjudicationPersistence } | null>(null)
  const skipSaveFingerprintRef = useRef<string | null>(null)

  const sourcePair = useMemo(() => inputs.sources.E01 && inputs.sources.E02
    ? { E01: inputs.sources.E01, E02: inputs.sources.E02 }
    : null, [inputs.sources.E01, inputs.sources.E02])
  const persistenceFor = (key: string) => {
    if (persistenceRef.current?.key !== key) persistenceRef.current = { key, storage: new AdjudicationPersistence(key) }
    return persistenceRef.current.storage
  }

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
          if (active) setRecovered(restored)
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
    const fingerprint = canonicalEvaluationJson(session)
    if (skipSaveFingerprintRef.current === fingerprint) return
    skipSaveFingerprintRef.current = null
    setSaveStatus('saving')
    setSaveError('')
    void persistenceFor(sessionKey(session)).save(session).then(() => setSaveStatus('saved')).catch(() => {
      setSaveStatus('error')
      setSaveError('Der lokale Adjudikationsstand konnte nicht gespeichert werden. Exportieren Sie eine Sitzungssicherung, bevor Sie die Seite schließen.')
    })
  }, [session])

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
      setSaveError('')
      if (!restoration.shouldPersist) {
        skipSaveFingerprintRef.current = canonicalEvaluationJson(restored)
        setSaveStatus('saved')
      } else {
        skipSaveFingerprintRef.current = null
      }
      setSession(restored)
      setActiveStage(restored.finalized_at ? 'confirmation' : 'reference')
      setActiveCaseIndex(0)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const begin = (next: AdjudicationSession) => {
    setSession(next)
    setDirtyEditors(new Set())
    setActiveStage(next.finalized_at ? 'confirmation' : 'reference')
    setActiveCaseIndex(0)
    setError('')
  }

  const attestAndBegin = async () => {
    if (!inputs.bundle || !sourcePair || !check.summary) return
    if (recoveryError) {
      setError('Der vorhandene lokale Stand kann nicht sicher ersetzt werden. Bewahren Sie ihn auf und klären Sie die Wiederherstellung.')
      return
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(researcherId.trim())) {
      setError('Geben Sie eine pseudonyme Forschungs-ID ein (1–64 Zeichen, ohne Leerzeichen).')
      return
    }
    if (!mappingConfirmed || !frozenEvidenceConfirmed) {
      setError('Bestätigen Sie ausdrücklich die E01/E02-Zuordnung und den eingefrorenen Evidenzstand.')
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
      begin(created)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const restoreSaved = () => {
    if (recovered) begin(recovered)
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
    if (!session) return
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
      setSession(await createCorrectionRevision(session, correctionReason))
      setCorrectionReason('')
      setActiveStage('reference')
      setError('')
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  if (!session) return <AppShell workflow="Blinded adjudication">
    <main className="evaluation-start">
      <section className="start-content adjudication-start">
        <h1>Blinde Expertenadjudikation</h1>
        <p className="start-description">Laden Sie das eingefrorene Evaluationspaket und die beiden unabhängigen Expert:innenexporte. Die Quellen werden lokal validiert; die Originalurteile bleiben unverändert.</p>
        <section className="adjudication-import" aria-labelledby="import-title">
          <h2 id="import-title">1 · Import</h2>
          <FileButton primary label="Eingabepaket öffnen" onChange={event => void setBundleFile(event)} icon={<Upload size={18} />} />
          <p>{inputs.bundle ? `${inputs.bundle.cases.length} Fälle · SHA-256 ${inputs.bundleHash}` : 'Kein Eingabepaket geladen.'}</p>
          {roles.map(role => <div className="adjudication-source-upload" key={role}>
            <FileButton label={`${role}-Export laden`} onChange={event => void setSourceFile(role, event)} icon={<Upload size={16} />} />
            <p>{inputs.sources[role]
              ? `Bewertungs-ID ${inputs.sources[role]!.evaluator_id} · SHA-256 ${inputs.sources[role]!.sha256}`
              : `Kein ${role}-Export geladen.`}</p>
          </div>)}
          <FileButton label="Sitzungssicherung wiederherstellen" onChange={event => void restoreBackup(event)} icon={<Upload size={16} />} />
        </section>
        {check.status === 'checking' && <p role="status">Bundle-Verknüpfung und 162 Urteileinheiten werden geprüft …</p>}
        {check.status === 'error' && <p className="adjudication-inline-error" role="alert">{check.message}</p>}
        {check.status === 'valid' && check.summary && <section className="adjudication-attestation" aria-labelledby="attestation-title">
          <h2 id="attestation-title">2 · Validieren und attestieren</h2>
          <dl>
            <div><dt>Baseline</dt><dd>{ADJUDICATION_BASELINE_ID}</dd></div>
            <div><dt>Abgleich</dt><dd>{check.summary.case_count} Fälle · {check.summary.judgment_count} übereinstimmende Urteileinheiten je Expert:in</dd></div>
            <div><dt>E01</dt><dd>{check.summary.evaluator_mapping.E01} · SHA-256 {check.summary.source_export_sha256.E01}</dd></div>
            <div><dt>E02</dt><dd>{check.summary.evaluator_mapping.E02} · SHA-256 {check.summary.source_export_sha256.E02}</dd></div>
          </dl>
          <p className="adjudication-attestation-note">Die Validierung belegt die Übereinstimmung der Dateien und Metadaten, nicht die Herkunft aus der Baseline. Die folgende Attestierung ist eine Forschungsbestätigung und keine kryptografische Verifikation.</p>
          <label className="annotator-field">Pseudonyme Forschungs-ID<input value={researcherId} onChange={event => setResearcherId(event.target.value)} autoComplete="off" /></label>
          <label className="adjudication-checkbox"><input type="checkbox" checked={mappingConfirmed} onChange={event => setMappingConfirmed(event.target.checked)} />
            Ich bestätige die oben angezeigte Zuordnung der geladenen Dateien zu E01 und E02.
          </label>
          <label className="adjudication-checkbox"><input type="checkbox" checked={frozenEvidenceConfirmed} onChange={event => setFrozenEvidenceConfirmed(event.target.checked)} />
            Ich bestätige für Baseline {ADJUDICATION_BASELINE_ID}, dass genau diese beiden anhand ihrer SHA-256-Prüfsummen bezeichneten Exporte abgeschlossene, eingefrorene unabhängige Bewertungsevidenz sind.
          </label>
          <button className="submit-button" disabled={Boolean(recoveryError) || !mappingConfirmed || !frozenEvidenceConfirmed || !researcherId.trim()} onClick={() => void attestAndBegin()}>Attestieren und adjudizieren</button>
        </section>}
        {recoveryError && <p className="adjudication-inline-error" role="alert">{recoveryError}</p>}
        {recovered && <section className="adjudication-recovery">
          <h2>Lokaler Stand gefunden</h2>
          <p>Für genau dieses Bundle und diese beiden Exportdateien existiert eine lokal gespeicherte Sitzung.</p>
          <button className="submit-button" onClick={restoreSaved}>Gespeicherte Sitzung fortsetzen</button>
        </section>}
        {error && <div className="rating-error" role="alert">{error}</div>}
        <p className="local-storage-note">Entwürfe werden ausschließlich lokal in einem eigenen Adjudikations-Namensraum gespeichert. Die unabhängigen Evaluationssitzungen werden nicht verändert.</p>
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
    ? 'confirmation'
    : !refConfirmed
      ? 'reference'
      : activeStage === 'pairwise' && !releaseDone
        ? 'readiness'
        : activeStage === 'confirmation' && !allDone
          ? releaseDone ? 'pairwise' : 'readiness'
          : activeStage
  const visibleFeedback = blindedFeedbackForStage(session.input_bundle, activeCase.case_id, displayStage)
  const stagesUnlocked: Record<Stage, boolean> = {
    reference: !session.finalized_at,
    readiness: !session.finalized_at && refConfirmed,
    pairwise: !session.finalized_at && refConfirmed && releaseDone,
    confirmation: session.finalized_at !== null || (refConfirmed && allDone),
  }
  const progress = stageProgress(session, displayStage, activeCase.case_id)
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
    stage: displayStage,
    progress,
    reflectionProgress: selectedReflectionProgress,
    globalProgress,
    finalizationReady: allDone,
    finalized: Boolean(session.finalized_at),
  }
  const statusText = session.finalized_at ? 'Finalisiert · schreibgeschützt' : saveStatus === 'saving' ? 'Speichert …' : saveStatus === 'saved' ? 'Lokal gespeichert' : saveStatus === 'error' ? 'Speicherfehler' : 'Entwurf'
  const hasDirtyEditors = dirtyEditors.size > 0
  const nextReflection = nextUnfinishedReflection(session, activeCaseIndex)

  return <AppShell workflow="Blinded adjudication" context={<><span>Baseline {session.baseline_id} · Revision {session.revision.number}</span><span>{session.attestation.researcher_id} · {statusText}</span></>}>
    {error && <div className="rating-error" role="alert">{error}</div>}
    <header className="adjudication-toolbar">
      <div><strong>Blinde Expertenadjudikation</strong></div>
      <div className="adjudication-toolbar-actions">
        <span className={`adjudication-save save-${saveStatus}`} role="status">{statusText}</span>
        <button className="icon-button" disabled={hasDirtyEditors} onClick={() => downloadJson('prebi-wp04-session-backup.json', session)}><Download size={16} />Sitzung sichern</button>
        {session.finalized_at && <button className="submit-button" onClick={() => void exportFinal()}><Download size={16} />Adjudikationsexport herunterladen</button>}
        <button className="icon-button" disabled={hasDirtyEditors} onClick={() => { setSession(null); setSaveStatus('idle') }}>Sitzung schließen</button>
      </div>
    </header>
    {saveError && <div className="pairwise-save-error" role="alert">{saveError}</div>}
    {hasDirtyEditors && <p id="adjudication-unsaved-notice" className="adjudication-unsaved-notice" role="status">Bitte speichern oder verwerfen Sie alle ungespeicherten Eingaben vor Navigation oder Bestätigung.</p>}
    <StageTabs stage={displayStage} onChange={setActiveStage} unlocked={hasDirtyEditors ? { reference: false, readiness: false, pairwise: false, confirmation: false } : stagesUnlocked} />
    <AdjudicationSummary {...progressProps} />
    <div className="adjudication-case-picker">
      <label>Reflexion<select disabled={hasDirtyEditors} value={activeCaseIndex} onChange={event => setActiveCaseIndex(Number(event.target.value))}>
        {cases.map((item, index) => <option key={item.case_id} value={index}>Reflexion {index + 1} · {item.case_id}</option>)}
      </select></label>
      <div className="adjudication-case-navigation">
        <span>{activeCaseIndex + 1} von {cases.length}</span>
        <button
          className="icon-button"
          type="button"
          disabled={hasDirtyEditors || !nextReflection || Boolean(session.finalized_at)}
          aria-describedby={hasDirtyEditors ? 'adjudication-unsaved-notice' : !nextReflection ? 'adjudication-next-complete' : undefined}
          onClick={() => {
            if (!nextReflection || hasDirtyEditors) return
            setActiveCaseIndex(nextReflection.caseIndex)
            setActiveStage(nextReflection.stage)
            setError('')
          }}
        >Nächste offene Reflexion</button>
      </div>
    </div>
    {!nextReflection && <p id="adjudication-next-complete" className="adjudication-navigation-complete" role="status">Alle Reflexionen sind abgeschlossen. Wechseln Sie zur gemeinsamen Endbestätigung.</p>}

    {displayStage === 'reference' && <main className="adjudication-stage-content">
      <h1>1 · Reflexionsbewertung</h1>
      <StageGuidance instruction="Vergleichen Sie die unabhängigen Referenzwerte anhand der eingefrorenen Rubrik. Dokumentieren Sie bei Abweichungen einen Konsens oder markieren Sie das Urteil als ungelöst. Feedbackkandidaten und Feedbackurteile werden in diesem Schritt nicht angezeigt." />
      <details><summary>Ursprünglicher Bewertungsleitfaden</summary><pre>{session.input_bundle.reference_scoring.human_protocol}</pre></details>
      <details><summary>Vollständige eingefrorene Rubrik</summary><pre>{JSON.stringify(frozenRubricContext, null, 2)}</pre>{session.input_bundle.reference_scoring.dimensions.map(dimension => <section key={dimension.dimension_id}>
        <h3>{dimension.dimension_id} · {dimension.name}</h3><p>{dimension.description}</p>
        <dl>{Object.entries(dimension.bands).map(([score, description]) => <div key={score}><dt>{score}</dt><dd>{description}</dd></div>)}</dl>
      </section>)}</details>
      <Reflection evaluationCase={activeCase} />
      <div className="adjudication-units">
        {referenceRecords.map(record => {
          const dimension = session.input_bundle.reference_scoring.dimensions.find(item => item.dimension_id === record.dimension_id)!
          return <section className="adjudication-unit" key={record.unit_id}>
            <h2>{dimension.dimension_id} · {dimension.name}</h2>
            <p>{dimension.description}</p>
            <dl className="adjudication-rubric">{Object.entries(dimension.bands).map(([score, description]) => <div key={score}><dt>{score}</dt><dd>{description}</dd></div>)}</dl>
            <DecisionEditor key={record.unit_id} record={record} options={scoreOptions} onSave={(status, value, rationale, reason) => updateDecision(record, status, value, rationale, reason)} onAmbiguity={ambiguity => updateAmbiguity(record, ambiguity)} onDirty={updateDirty} />
          </section>
        })}
      </div>
      {caseReferenceDone && <section className="adjudication-confirm-panel">
        <h2>Gemeinsame Bestätigung der Referenzbewertung</h2>
        <p>Feedback für diesen Fall wird erst freigegeben, wenn E01 und E02 denselben vollständigen Referenzstand bestätigt haben.</p>
        {roles.map(role => <button className={session.reference_confirmations[activeCase.case_id]?.[role]?.decision_version === session.reference_revisions[activeCase.case_id] ? 'icon-button confirmed' : 'submit-button'} key={role} onClick={() => confirmReference(role)} disabled={Boolean(session.finalized_at) || hasDirtyEditors}>
          {session.reference_confirmations[activeCase.case_id]?.[role]?.decision_version === session.reference_revisions[activeCase.case_id] ? <Check size={16} /> : null}{role} bestätigt Reflexion {activeCaseIndex + 1}
        </button>)}
      </section>}
    </main>}

    {displayStage === 'readiness' && <main className="adjudication-stage-content">
      <h1>2 · Freigabebereitschaft</h1>
      <StageGuidance
        instruction="Vergleichen Sie die unabhängigen Urteile zu jedem verblindeten Feedback. Dokumentieren Sie bei Abweichungen einen Konsens oder markieren Sie das Urteil als ungelöst. Die Zuordnung zu experimentellen Bedingungen bleibt verborgen."
        question="Würden Sie diese Rückmeldung an die studierende Person weitergeben?"
        choices={readinessOptions.map(option => option.label)}
      />
      <Reflection evaluationCase={activeCase} />
      {labels.map(label => {
        const candidateId = activeCase.display_order[label]
        const candidate = visibleFeedback?.find(item => item.label === label)
        const record = readinessRecords.find(item => item.candidate_id === candidateId)!
        return <section className="adjudication-candidate" key={label}>
          {candidate && <FeedbackCard feedback={candidate.feedback} label={label} />}
          <DecisionEditor key={record.unit_id} record={record} options={readinessOptions} onSave={(status, value, rationale, reason) => updateDecision(record, status, value, rationale, reason)} onAmbiguity={ambiguity => updateAmbiguity(record, ambiguity)} onDirty={updateDirty} />
        </section>
      })}
      {releaseDone && <p className="adjudication-stage-ready" role="status"><Check size={16} />Alle Freigabeurteile sind dokumentiert. Paarvergleiche sind freigegeben.</p>}
    </main>}

    {displayStage === 'pairwise' && <main className="adjudication-stage-content">
      <h1>3 · Paarpräferenz</h1>
      <StageGuidance
        instruction="Vergleichen Sie die unabhängigen Präferenzen für jedes Feedbackpaar. Dokumentieren Sie bei Abweichungen einen Konsens oder markieren Sie das Urteil als ungelöst. Die Reihenfolge A/B, A/C und B/C bleibt unverändert. „Keine wesentliche Präferenz“ ist ein Ergebnis und keine ungelöste Abweichung."
        question="Welche der beiden Rückmeldungen würden Sie der studierenden Person bevorzugt geben?"
      />
      <Reflection evaluationCase={activeCase} />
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
          <DecisionEditor key={record.unit_id} record={record} options={options} onSave={(status, value, rationale, reason) => updateDecision(record, status, value, rationale, reason)} onAmbiguity={ambiguity => updateAmbiguity(record, ambiguity)} onDirty={updateDirty} />
        </section>
      })}
    </main>}

    {displayStage === 'confirmation' && <main className="adjudication-stage-content">
      <h1>4 · Gemeinsame Bestätigung und Export</h1>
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
            {record.rubric_ambiguity && <span>Rubrik-Unklarheit: {record.rubric_ambiguity.dimension_id} {record.rubric_ambiguity.explanation}</span>}
            {record.rationale && <p>{record.rationale}</p>}
          </li>)}</ol>
        </details>)}
        {session.finalized_at ? <p className="adjudication-finalized" role="status">Finalisiert am {new Date(session.finalized_at).toLocaleString()} · Revision {session.revision.number}</p> : roles.map(role => <button className={session.final_confirmations[role]?.decision_version === session.decision_revision ? 'icon-button confirmed' : 'submit-button'} key={role} disabled={!allDone} onClick={() => confirmFinal(role)}>
          {session.final_confirmations[role]?.decision_version === session.decision_revision ? <Check size={16} /> : null}{role} bestätigt Ergebnisse und Begründungen (Revision {session.decision_revision})
        </button>)}
      </section>
      {session.finalized_at && <section className="adjudication-correction">
        <h2>Korrektur nach Finalisierung</h2>
        <p>Die finale Version bleibt unverändert. Eine Korrektur startet eine neue, verknüpfte Revision und erfordert erneut beide Bestätigungen.</p>
        <label>Grund der Korrektur<textarea rows={3} value={correctionReason} onChange={event => setCorrectionReason(event.target.value)} /></label>
        <button className="icon-button" disabled={!correctionReason.trim()} onClick={() => void startCorrection()}>Verknüpfte Korrekturversion beginnen</button>
      </section>}
    </main>}

    <AdjudicationFooter {...progressProps} />
  </AppShell>
}
