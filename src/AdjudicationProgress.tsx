import type { AdjudicationStage, stageProgress } from './adjudication'
import type { ReflectionProgress } from './adjudicationNavigation'

type Props = {
  stage: AdjudicationStage
  progress: ReturnType<typeof stageProgress>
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

export function AdjudicationSummary({ stage, progress, reflectionProgress, globalProgress, finalizationReady, finalized }: Props) {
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
    {(stage === 'pairwise' || stage === 'confirmation') && reflectionProgress.complete &&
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
