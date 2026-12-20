import type { AdjudicationRecord, AdjudicationStage, JudgmentKind, stageProgress } from './adjudication'
import type { ReflectionProgress, UnsavedDraftItem } from './adjudicationNavigation'
import type { CandidateLabel } from './pairwiseEvaluationTypes'

type Props = {
  stage: AdjudicationStage
  progress: ReturnType<typeof stageProgress>
  records: AdjudicationRecord[]
  reflectionProgress: ReflectionProgress
  globalProgress: {
    complete: number
    total: number
    pending: number
    confirmedReflections: number
    reflectionTotal: number
  }
  finalizationReady: boolean
  finalized: boolean
}

const confirmationLabels = {
  current: 'aktuell',
  missing: 'fehlt',
  stale: 'veraltet',
} as const

function judgmentCounts(records: AdjudicationRecord[], kind: JudgmentKind) {
  const items = records.filter(record => record.judgment_type === kind)
  const agreed = items.filter(record => record.status === 'agreed_without_adjudication').length
  const consensus = items.filter(record => record.status === 'consensus').length
  const unresolved = items.filter(record => record.status === 'unresolved').length
  const pending = items.filter(record => record.status === 'pending').length
  return { total: items.length, agreed, consensus, unresolved, pending, complete: agreed + consensus + unresolved }
}

export function AdjudicationTaskProgress({ stage, records, caseId, position, dirty = false }: {
  stage: Exclude<AdjudicationStage, 'confirmation'>
  records: AdjudicationRecord[]
  caseId: string
  position: 'start' | 'end'
  dirty?: boolean
}) {
  const { kind, label } = ({
    reference: { kind: 'reference_score', label: 'Reflexionsbewertung' },
    readiness: { kind: 'release_readiness', label: 'Freigabebereitschaft' },
    pairwise: { kind: 'pairwise_preference', label: 'Paarpräferenz' },
  } as const)[stage]
  const scopes = [
    { label: 'Diese Reflexion', counts: judgmentCounts(records.filter(record => record.case_id === caseId), kind) },
    { label: 'Alle Reflexionen', counts: judgmentCounts(records, kind) },
  ]
  return <section className="adjudication-task-progress" aria-label={`${label}: Fortschritt ${position === 'start' ? 'vor' : 'nach'} den Entscheidungen`}>
    <h2>{label} · Fortschritt</h2>
    <div className="adjudication-task-progress-scopes">
      {scopes.map(({ label: scope, counts }) => {
        const status = counts.pending > 0 ? 'Offen' : dirty ? 'Änderungen offen' : 'Abgeschlossen'
        return <div key={scope} className={status === 'Abgeschlossen' ? 'is-complete' : 'is-open'}>
          <strong>{scope}: {counts.complete} von {counts.total} bearbeitet · {counts.pending} offen</strong>
          <span className="adjudication-progress-status">{status}</span>
          <progress value={counts.complete} max={counts.total} aria-label={`${scope}: ${counts.complete} von ${counts.total} bearbeitet, ${counts.pending} offen`} />
          <span>{counts.agreed} übernommen · {counts.consensus} Konsens · {counts.unresolved} ungelöst dokumentiert</span>
        </div>
      })}
    </div>
    <p>Übernommene Übereinstimmungen und als ungelöst dokumentierte Urteile zählen als bearbeitet.</p>
  </section>
}

export function StageBlockers({ stage, dirty, referenceConfirmed, readinessComplete, pairwiseComplete, position }: {
  stage: AdjudicationStage
  dirty: boolean
  referenceConfirmed: boolean
  readinessComplete: boolean
  pairwiseComplete: boolean
  position: 'header' | 'end'
}) {
  const blockers = dirty ? ['Ungespeicherte Eingaben speichern oder zurücksetzen.'] : [
    stage === 'reference' && !referenceConfirmed && 'Freigabe und Paarpräferenz benötigen beide Referenzbestätigungen.',
    stage === 'readiness' && !readinessComplete && 'Paarpräferenz ist gesperrt, bis alle drei Freigabeurteile dieser Reflexion gespeichert oder als ungelöst dokumentiert sind.',
    stage === 'pairwise' && !pairwiseComplete && 'Für diese Reflexion sind noch Paarpräferenzen offen. Speichern Sie einen Konsens oder dokumentieren Sie die Abweichung als ungelöst.',
  ].filter((blocker): blocker is string => Boolean(blocker))
  if (!blockers.length) return null
  return position === 'header'
    ? <p className="adjudication-stage-blockers">{blockers.join(' ')}</p>
    : <section className="adjudication-stage-blockers-end" aria-label="Hinweise zu weiteren Schritten">
      <h2>Hinweise zu weiteren Schritten</h2>
      <ul>{blockers.map(blocker => <li key={blocker}>{blocker}</li>)}</ul>
    </section>
}

export function ReadinessGate({ pendingLabels, dirty = false }: { pendingLabels: CandidateLabel[]; dirty?: boolean }) {
  if (!pendingLabels.length) return dirty
    ? <p className="adjudication-readiness-blocker" role="status">Alle drei Freigabeurteile sind dokumentiert. Speichern oder verwerfen Sie zuerst die ungespeicherten Eingaben, um zu den Paarvergleichen zu wechseln.</p>
    : <p className="adjudication-stage-ready" role="status">Alle drei Freigabeurteile dieser Reflexion sind dokumentiert. Paarvergleiche sind freigegeben.</p>
  return <p className="adjudication-readiness-blocker" role="status">
    Paarpräferenz ist noch gesperrt. Offen: {pendingLabels.map(label => `Feedback ${label}`).join(', ')}.
    {' '}Speichern Sie für jedes offene Feedback einen Konsens oder dokumentieren Sie die Abweichung als ungelöst.
    Erst danach sind Paarvergleiche für diese Reflexion verfügbar.
  </p>
}

export function UnsavedDraftNotice({ items }: { items: UnsavedDraftItem[] }) {
  if (!items.length) return null
  return <section className="adjudication-draft-warning" role="status" aria-label="Ungespeicherte Eingaben">
    <h2>Weitergehen noch nicht möglich: Eingaben speichern oder zurücksetzen</h2>
    <p>Ein Entwurf ist auch bei lokaler Zwischenspeicherung noch keine übernommene Entscheidung. Öffnen Sie die betroffenen Eingaben und speichern oder verwerfen Sie jede Änderung:</p>
    <ul>{items.map(item => <li key={item.id}>
      <a href={`#${encodeURIComponent(item.id)}`} onClick={() => {
        const unit = document.getElementById(item.id)?.closest('details.adjudication-unit')
        if (unit instanceof HTMLDetailsElement) unit.open = true
      }}>{item.label}</a>
      {' · '}{[item.outcome && 'Konsens speichern, ungelöst dokumentieren oder Eingaben zurücksetzen', item.ambiguity && 'Rubrikmarkierung speichern oder Änderung rückgängig machen'].filter(Boolean).join('; ')}
    </li>)}</ul>
  </section>
}

export function ReferenceContinuation({ confirmed, disabled, hasNextReflection, onNextReflection, onReadiness }: {
  confirmed: boolean
  disabled: boolean
  hasNextReflection: boolean
  onNextReflection: () => void
  onReadiness: () => void
}) {
  if (!confirmed) return null
  return <div className="adjudication-reference-continuation">
    <p>Referenzbewertung bestätigt. Wie möchten Sie fortfahren?</p>
    <button className="icon-button" type="button" disabled={disabled || !hasNextReflection} onClick={onNextReflection}>Nächste Reflexion</button>
    <button className="submit-button" type="button" disabled={disabled} onClick={onReadiness}>Zur Freigabebereitschaft</button>
    {!hasNextReflection && <p>Dies ist die letzte Reflexion.</p>}
  </div>
}

export function PairwiseContinuation({ reflectionComplete, dirty, finalizationReady, pendingJudgments, unconfirmedReflections, nextReflectionNumber, onNextReflection }: {
  reflectionComplete: boolean
  dirty: boolean
  finalizationReady: boolean
  pendingJudgments: number
  unconfirmedReflections: number
  nextReflectionNumber: number | null
  onNextReflection: () => void
}) {
  if (!reflectionComplete || dirty || finalizationReady) return null
  return <section className="adjudication-pairwise-continuation" aria-labelledby="pairwise-continuation-title">
    <h2 id="pairwise-continuation-title">Diese Reflexion ist abgeschlossen</h2>
    <p>Die gemeinsame Endbestätigung gilt für alle Reflexionen. Dafür ist noch Folgendes offen:</p>
    <ul>
      {pendingJudgments > 0 && <li>{pendingJudgments} {pendingJudgments === 1 ? 'Urteil' : 'Urteile'} über alle Reflexionen hinweg.</li>}
      {unconfirmedReflections > 0 && <li>In {unconfirmedReflections} {unconfirmedReflections === 1 ? 'Reflexion' : 'Reflexionen'} sind die Referenzbewertungen noch nicht von beiden bestätigt.</li>}
    </ul>
    {nextReflectionNumber === null
      ? <p className="adjudication-inline-error" role="alert">Die nächste offene Reflexion konnte nicht ermittelt werden. Bitte sichern Sie die Sitzung und laden Sie die Seite neu.</p>
      : <button className="submit-button" type="button" onClick={onNextReflection}>Nächste offene Reflexion · {nextReflectionNumber}</button>}
  </section>
}

export function AdjudicationSummary({ stage, progress, records, reflectionProgress, globalProgress, finalizationReady, finalized }: Props) {
  const label = {
    reference: 'Referenz',
    readiness: 'Freigabe dieses Falls',
    pairwise: 'Paarpräferenz dieses Falls',
    confirmation: 'Gesamt',
  }[stage]
  const reflectionLabel = {
    reference: 'Referenz',
    readiness: 'Freigabe',
    pairwise: 'Paarpräferenz',
    confirmation: 'Gesamt',
  }[stage]
  const reflectionStageProgress = stage === 'reference'
    ? reflectionProgress.reference
    : stage === 'readiness'
      ? reflectionProgress.readiness
      : stage === 'pairwise'
        ? reflectionProgress.pairwise
        : undefined
  return <section className="adjudication-summary" aria-label="Fortschritt">
    <div className="adjudication-summary-current">
      <span>{label} {progress.complete}/{progress.total}</span>
      <span>Übereinstimmungen {progress.agreed}</span>
    </div>
    <div className="adjudication-progress-types" aria-label="Gesamtfortschritt nach Urteilsart">
      {([
        ['reference_score', 'Referenz'],
        ['release_readiness', 'Freigabe'],
        ['pairwise_preference', 'Paarpräferenz'],
      ] as const).map(([kind, name]) => {
        const { total, agreed, consensus, unresolved, pending, complete } = judgmentCounts(records, kind)
        return <div key={kind}>
          <strong>{name}: {complete}/{total} abgeschlossen</strong>
          <progress value={complete} max={total} aria-label={`${name}: ${complete} von ${total} abgeschlossen`} />
          <span>{agreed} übernommen · {consensus} Konsens · {unresolved} ungelöst · {pending} offen</span>
        </div>
      })}
    </div>
    <div className="adjudication-summary-reflection" aria-label="Fortschritt dieser Reflexion">
      {reflectionStageProgress
        ? <span>{reflectionLabel} {reflectionStageProgress.complete}/{reflectionStageProgress.total}</span>
        : <>
          <span>Referenz {reflectionProgress.reference.complete}/{reflectionProgress.reference.total}</span>
          <span>Freigabe {reflectionProgress.readiness.complete}/{reflectionProgress.readiness.total}</span>
          <span>Paarpräferenz {reflectionProgress.pairwise.complete}/{reflectionProgress.pairwise.total}</span>
        </>}
    </div>
    {(stage === 'reference' || stage === 'confirmation') &&
      <div className="adjudication-summary-reflection" aria-label="Referenzbestätigungen dieser Reflexion">
        <span>E01 Referenzbestätigung: {confirmationLabels[reflectionProgress.confirmations.E01]}</span>
        <span>E02 Referenzbestätigung: {confirmationLabels[reflectionProgress.confirmations.E02]}</span>
      </div>}
    {stage === 'reference' && <div className="adjudication-summary-global" aria-label="Referenzbestätigungen">
      <span>Referenzbestätigungen {globalProgress.confirmedReflections}/{globalProgress.reflectionTotal} Reflexionen</span>
    </div>}
    {reflectionProgress.complete &&
      <p className="adjudication-reflection-complete" role="status">Alle 9 Urteile für diese Reflexion sind abgeschlossen.</p>}
    {stage === 'confirmation' && <>
      <div className="adjudication-summary-global" aria-label="Gesamtfortschritt">
        <span>Urteile abgeschlossen {globalProgress.complete}/{globalProgress.total}</span>
        <span>{globalProgress.pending} offen</span>
        <span>Referenzbestätigungen {globalProgress.confirmedReflections}/{globalProgress.reflectionTotal} Reflexionen</span>
      </div>
      {finalizationReady && !finalized && <p className="adjudication-reflection-complete" role="status">
        Alle 162 Urteile und Referenzbewertungen sind abgeschlossen. E01 und E02 müssen dieselbe Entscheidungsrevision bestätigen.
      </p>}
    </>}
    {!finalizationReady && !finalized && <p className="adjudication-finalization-lock" role="status">
      Die gemeinsame Endbestätigung ist erst verfügbar, wenn alle Urteile abgeschlossen und sämtliche Referenzbewertungen von E01 und E02 bestätigt sind.
    </p>}
  </section>
}

export function AdjudicationFooter({ progress, finalized }: Props) {
  return <footer className="adjudication-footer">
    <span>{progress.unresolved} ungelöst · {progress.pending} offen · {progress.agreed} automatisch übernommen</span>
    {finalized && <span>Originalexporte und Entscheidungen sind schreibgeschützt.</span>}
  </footer>
}
