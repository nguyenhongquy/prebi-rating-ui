import type { AdjudicationRecord, RubricAmbiguityCategory } from './adjudication'
import { humanAnnotationBand } from './pairwiseEvaluationValidation'

export function adjudicationAnnotationLevel(level: string): string {
  return humanAnnotationBand(level) ?? level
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
