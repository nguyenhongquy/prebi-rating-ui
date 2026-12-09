import { generateAnalytics, AnalyticsApiError } from './analyticsApi'
import { generateFeedback, FeedbackApiError } from './feedbackApi'
import type { ConfirmedAnalyticsReference, FeedbackCondition } from './feedbackContracts'
import { isDemoReflection } from './demoFixtures'
import g1Fixture from '../schemas/g1.1/fixtures/feedback-generation/1.1.0/g1-artifact.json'
import g11Fixture from '../schemas/g1.1/fixtures/feedback-generation/1.1.0/g11-artifact.json'

const sentinel = '0'.repeat(40)
const timestamp = '2026-12-01T10:00:00.000Z'
const response = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { 'Content-Type': 'application/json', 'X-PReBi-Backend-Commit': sentinel },
})

export async function generateDemoAnalytics(id: string, text: string) {
  if (!isDemoReflection(id, text)) {
    throw new AnalyticsApiError('invalid_request', 'continue', 'Nur die gebündelten synthetischen Reflexionen werden unterstützt.')
  }
  return generateAnalytics(id, text, { fetcher: async () => response({
    document_id: id,
    original_text: text,
    document_text: text,
    segments: [{
      scope: 'in_scope', scope_confidence: 'confirmed', scope_explanation: null, boundary_uncertainty: null,
      process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
      segment_id: 's1', text, char_offset_start: 0, char_offset_end: Array.from(text).length,
      order: 0, edit_history: [],
    }],
    state: 'original',
    metadata: {
      schema_version: '1.0.0', codebook_version: '0.1.0', prompt_version: '1.1.0',
      model_identifier: 'synthetic-demo-no-provider', analysis_timestamp: timestamp,
    },
    next_segment_number: 2,
  }) })
}

export async function generateDemoFeedback(
  condition: FeedbackCondition,
  analytics: Record<string, unknown>,
  reference: ConfirmedAnalyticsReference,
) {
  if ((condition !== 'G1' && condition !== 'G1.1')
    || !analytics || typeof analytics !== 'object'
    || typeof analytics.document_id !== 'string' || typeof analytics.document_text !== 'string'
    || !isDemoReflection(analytics.document_id, analytics.document_text)
    || !Array.isArray(analytics.segments) || !analytics.segments.length
    || !reference || typeof reference.confirmed_at !== 'string') {
    throw new FeedbackApiError('invalid_request', 'continue', 'Nur bestätigte gebündelte synthetische Reflexionen werden unterstützt.')
  }
  const first: unknown = analytics.segments[0]
  if (!first || typeof first !== 'object' || !('segment_id' in first) || typeof first.segment_id !== 'string') {
    throw new FeedbackApiError('invalid_request', 'continue', 'Der Segmentbezug ist ungültig.')
  }
  const artifact = structuredClone(condition === 'G1' ? g1Fixture : g11Fixture)
  artifact.document_id = analytics.document_id
  artifact.confirmed_analytics_reference.confirmed_at = reference.confirmed_at
  for (const dimension of artifact.output.evidence_synthesis) {
    for (const field of ['demonstrated_depth', 'development', 'integrative_coherence', 'limitations', 'uncertainty'] as const) {
      for (const claim of dimension[field]) {
        claim.interpretation = 'Synthetische Beispielaussage zur Reflexion.'
        claim.evidence_refs = [first.segment_id]
      }
    }
  }
  for (const assessment of artifact.output.assessment.component_assessments) {
    assessment.justification = 'Synthetische Beispielbewertung mit Bezug zum Segment.'
    assessment.evidence_segment_ids = [first.segment_id]
    assessment.intermediate_score_explanation = 'Der untere Anker ist erfüllt; einzelne Merkmale des nächsten Ankers sind erkennbar.'
  }
  artifact.output.feedback.strengths[0].message = 'Die Reflexion enthält eine konkrete Beobachtung.'
  artifact.output.feedback.strengths[0].evidence_segment_ids = [first.segment_id]
  artifact.output.feedback.suggestions[0].message = condition === 'G1'
    ? 'Prüfen Sie mögliche nächste Schritte anhand weiterer Beobachtungen.'
    : 'Verknüpfen Sie Ihre nächste Handlung mit der beobachteten Situation.'
  artifact.output.feedback.suggestions[0].evidence_segment_ids = [first.segment_id]
  return generateFeedback(condition, analytics, reference, { fetcher: async () => response(artifact) })
}
