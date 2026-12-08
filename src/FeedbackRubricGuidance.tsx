import { useEffect, useState } from 'react'
import type { FeedbackGenerationArtifact } from './feedbackContracts'
import rubric from '../rubrics/g1.1/unterrichtsreflexion-expert-1.3.0.json'
import rubricBytes from '../rubrics/g1.1/unterrichtsreflexion-expert-1.3.0.json?raw'

const rubricSha256 = 'a44919040b64274985d3a086441ac41f07e58d716175336b4825c64f5d2fbcc0'
type Provenance = FeedbackGenerationArtifact['provenance']

export default function FeedbackRubricGuidance({ provenance }: { provenance: Provenance }) {
  const [status, setStatus] = useState<'checking' | 'unavailable' | 'verified' | 'error'>('checking')
  const matches = provenance.rubric_id === rubric.rubric_id
    && provenance.rubric_version === rubric.version
    && provenance.rubric_artifact_sha256 === rubricSha256

  useEffect(() => {
    let active = true
    setStatus(matches ? 'checking' : 'unavailable')
    if (matches) {
      void Promise.resolve().then(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(rubricBytes))).then(bytes => {
        const digest = Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('')
        if (active) setStatus(digest === rubricSha256 ? 'verified' : 'error')
      }).catch(() => { if (active) setStatus('error') })
    }
    return () => { active = false }
  }, [matches, provenance.rubric_id, provenance.rubric_version, provenance.rubric_artifact_sha256])

  if (!matches || status === 'unavailable') {
    return <p>Für die Rubrik der ausgewählten Rückmeldung liegt kein überprüfbarer Bewertungsleitfaden vor.</p>
  }
  if (status === 'error') {
    return <p role="alert">Die Rubrikdatei konnte nicht anhand ihrer Prüfsumme überprüft werden. Bewertungsanker werden nicht angezeigt.</p>
  }
  if (status !== 'verified') return <p role="status">Die Rubrik wird anhand ihrer Herkunft überprüft.</p>

  const principles = rubric.assessment_principles
  return <details>
    <summary>Rubrikanker und Bewertungshinweise</summary>
    <p>Generierungsrubrik: {rubric.rubric_id} · Version {rubric.version} · SHA-256 {rubricSha256}</p>
    <p>{rubric.scale.interpretation}</p>
    <p>{principles.unit}</p>
    <p>{principles.segment_evidence}</p>
    <p>{principles.decision_rule}</p>
    <p>{principles.evidence_requirements}</p>
    <p>{principles.scoring_precision}</p>
    <h4>Zwischenwerte</h4>
    {Object.entries(principles.intermediate_score_rule).map(([key, text]) => <p key={key}>{key}: {text}</p>)}
    <h4>Synthesekriterien</h4>
    {Object.entries(principles.synthesis_criteria).map(([key, text]) => <p key={key}>{text}</p>)}
    {rubric.dimensions.map(dimension => <section key={dimension.dimension_id}>
      <h4>{dimension.dimension_id} – {dimension.name}</h4>
      <p>{dimension.description}</p>
      <dl>{Object.entries(dimension.bands).map(([band, text]) => <div key={band}>
        <dt>{band}</dt><dd>{text}</dd>
      </div>)}</dl>
    </section>)}
    <h4>Glossar</h4>
    <dl>{Object.entries(rubric.glossary).map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl>
  </details>
}
