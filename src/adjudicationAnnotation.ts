import type { AdjudicationRecord, RubricAmbiguityCategory } from './adjudication'
import { humanAnnotationBand } from './pairwiseEvaluationValidation'

export function adjudicationAnnotationLevel(level: string): string | null {
  return humanAnnotationBand(level) ?? (/^\s*Band\s+[ABC]\b/.test(level) ? level.trim() : null)
}

export function decisionSaveStatus(acknowledged: boolean, persistence: 'saving' | 'saved' | 'error'): string {
  if (!acknowledged) return ''
  if (persistence === 'saving') return 'Entscheidung übernommen; lokale Speicherung läuft …'
  if (persistence === 'error') return 'Entscheidung nicht lokal gespeichert. Beachten Sie den Speicherfehler.'
  return 'Entscheidung lokal gespeichert.'
}

export function decisionDisplayState(status: AdjudicationRecord['status'], dirty: boolean): 'open' | 'complete' | 'unresolved' {
  if (dirty || status === 'pending') return 'open'
  return status === 'unresolved' ? 'unresolved' : 'complete'
}

export function rubricMarkIsDirty(
  saved: AdjudicationRecord['rubric_ambiguity'],
  categories: ReadonlySet<RubricAmbiguityCategory>,
  explanation: string,
) {
  const savedCategories = saved?.categories ?? []
  return categories.size !== savedCategories.length
    || savedCategories.some(category => !categories.has(category))
    || explanation !== (saved?.explanation ?? '')
}

export function rubricMarkControls({ hasSavedMark, hasDraft, dirty, persistence }: {
  hasSavedMark: boolean
  hasDraft: boolean
  dirty: boolean
  persistence: 'saving' | 'saved' | 'error'
}) {
  const status = dirty ? 'Änderungen noch nicht übernommen.'
    : !hasSavedMark ? ''
      : persistence === 'saved' ? 'Markierung lokal gespeichert.'
        : persistence === 'error' ? 'Markierung nicht lokal gespeichert. Beachten Sie den Speicherfehler.'
          : 'Markierung übernommen; lokale Speicherung läuft …'
  return { canClear: hasSavedMark || hasDraft, removeSaved: hasSavedMark, status }
}
