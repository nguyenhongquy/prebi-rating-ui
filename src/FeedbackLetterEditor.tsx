import { useEffect, useState } from 'react'
import { parseFeedbackLetterConfiguration, type FeedbackLetterConfiguration } from './feedbackLetterConfiguration'

export default function FeedbackLetterEditor({ configuration, disabled, onSave }: {
  configuration: FeedbackLetterConfiguration
  disabled: boolean
  onSave(value: FeedbackLetterConfiguration): Promise<void>
}) {
  const [draft, setDraft] = useState(configuration)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savedConfiguration = JSON.stringify(configuration)
  useEffect(() => { setDraft(parseFeedbackLetterConfiguration(JSON.parse(savedConfiguration))) }, [savedConfiguration])
  async function save() {
    setSaving(true)
    setError('')
    try { await onSave(parseFeedbackLetterConfiguration(draft)) }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Die Briefvorlage konnte nicht gespeichert werden.') }
    finally { setSaving(false) }
  }
  const fields = [
    ['title', 'Titel'],
    ['salutation', 'Anrede'],
    ['introduction', 'Einleitung'],
    ['reflection_heading', 'Überschrift der Reflexion'],
    ['closing', 'Schlussformel'],
    ['signature', 'Unterschrift'],
  ] as const
  return <details className="g11-letter-editor">
    <summary>Briefvorlage bearbeiten</summary>
    <p>Nur gespeicherte Änderungen werden für Vorschau und PDF verwendet. Der KI-Hinweis ist fest vorgegeben.</p>
    {fields.map(([key, label]) => <label key={key}>{label}
      <textarea value={draft[key]} disabled={disabled || saving}
        onChange={event => setDraft(current => ({ ...current, [key]: event.target.value }))} />
    </label>)}
    {([
      ['strengths', 'Überschrift Stärken'],
      ['weaknesses', 'Überschrift Anregungen'],
      ['suggestions', 'Überschrift nächste Schritte'],
    ] as const).map(([key, label]) => <label key={key}>{label}
      <input value={draft.section_headings[key]} disabled={disabled || saving}
        onChange={event => setDraft(current => ({ ...current, section_headings: { ...current.section_headings, [key]: event.target.value } }))} />
    </label>)}
    <button type="button" disabled={disabled || saving} onClick={() => void save()}>{saving ? 'Wird gespeichert …' : 'Briefvorlage speichern'}</button>
    {error && <p role="alert">{error}</p>}
  </details>
}
