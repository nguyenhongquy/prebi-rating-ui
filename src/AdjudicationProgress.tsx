import type { AdjudicationStage, stageProgress } from './adjudication'

type Props = {
  stage: AdjudicationStage
  progress: ReturnType<typeof stageProgress>
  referenceConfirmedCases: number
  finalized: boolean
}

export function AdjudicationSummary({ stage, progress, referenceConfirmedCases }: Props) {
  const label = {
    reference: 'Referenz',
    readiness: 'Freigabe dieses Falls',
    pairwise: 'Paarpräferenz dieses Falls',
    confirmation: 'Gesamt',
  }[stage]
  return <div className="adjudication-summary" aria-label="Fortschritt">
    <span>{label} {progress.complete}/{progress.total}</span>
    {stage === 'reference' && <span>Gemeinsam bestätigt {referenceConfirmedCases}/18 Fälle</span>}
    <span>Übereinstimmungen {progress.agreed}</span>
  </div>
}

export function AdjudicationFooter({ progress, finalized }: Props) {
  return <footer className="adjudication-footer">
    <span>{progress.unresolved} ungelöst · {progress.pending} offen · {progress.agreed} automatisch übernommen</span>
    {finalized && <span>Originalexporte und Entscheidungen sind schreibgeschützt.</span>}
  </footer>
}
