import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

const fixtureRoot = new URL('../schemas/g1.1/fixtures/feedback-generation/1.1.0/', import.meta.url)
const g1Fixture = JSON.parse(readFileSync(new URL('g1-artifact.json', fixtureRoot), 'utf8'))
const g11Fixture = JSON.parse(readFileSync(new URL('g11-artifact.json', fixtureRoot), 'utf8'))
const historicalFixture = JSON.parse(readFileSync(new URL('../schemas/g1.1/fixtures/feedback-generation/1.0.0/artifact.json', import.meta.url), 'utf8'))

export const now = '2026-12-01T10:00:00.000Z'

export function useEligibleHistoricalProvenance(artifact) {
  for (const field of ['prompt_components', 'rubric_id', 'rubric_version', 'pipeline_version']) {
    artifact.provenance[field] = structuredClone(historicalFixture.provenance[field])
  }
  artifact.provenance.model_name = 'gemini-3.5-flash-lite'
}

export function createConfirmedSession({
  text = 'Synthetic reflection for paired generation.',
  sessionId = randomUUID(),
  reflectionId = randomUUID(),
  bundleId = randomUUID(),
  lecturerId = 'synthetic-lecturer',
} = {}) {
  const session = domain.createResearchSession(
    domain.brandId(lecturerId),
    domain.brandUUID(bundleId),
    {
      reflection_id: domain.brandUUID(reflectionId),
      reflection_label: 'R001',
      prepared_text: text,
    },
    sessionId,
    now,
    0,
  )
  const length = Array.from(text).length
  const original = {
    document_id: reflectionId,
    original_text: text,
    document_text: text,
    segments: [{
      scope: 'in_scope',
      scope_confidence: 'confirmed',
      scope_explanation: null,
      boundary_uncertainty: null,
      process_labels: [{ label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null }],
      segment_id: 's1',
      text,
      char_offset_start: 0,
      char_offset_end: length,
      order: 0,
      edit_history: [],
    }],
    state: 'original',
    metadata: {
      schema_version: '1.0.0',
      codebook_version: '0.1.0',
      prompt_version: '1.1.0',
      model_identifier: 'gemini-3.5-flash-lite',
      analysis_timestamp: now,
    },
    next_segment_number: 2,
  }
  const analytics = {
    original,
    reviewed: null,
    confirmed_at: null,
    locked_at: null,
    rejection: null,
    source_schema_version: '1.0.0',
    source_model_version: 'gemini-3.5-flash-lite',
    source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
    generation_backend_commit: '1'.repeat(40),
  }
  const pending = domain.beginAnalyticsRequest(session, 'analytics-attempt')
  const succeeded = domain.finishAnalyticsRequest(
    pending,
    'analytics-attempt',
    'succeeded',
    now,
    analytics,
  )
  return domain.confirmAnalytics(succeeded, now)
}

export function createArtifact(session, condition, overrides = {}) {
  const fixture = structuredClone(condition === 'G1' ? g1Fixture : g11Fixture)
  fixture.document_id = session.reflection_id
  fixture.confirmed_analytics_reference.confirmed_at = session.analytics.confirmed_at
  fixture.provenance.run_id = randomUUID()
  fixture.provenance.backend_commit = 'b'.repeat(40)
  fixture.provenance.generation_timestamp = now
  fixture.provenance.model_name = 'gemini-3.5-flash-lite'
  fixture.provenance.generation_parameters = { temperature: 0.3 }
  Object.assign(fixture, overrides)
  return fixture
}

export function createPairArtifacts(session) {
  return {
    G1: createArtifact(session, 'G1'),
    'G1.1': createArtifact(session, 'G1.1'),
  }
}

export function confirmPair(session, artifacts = createPairArtifacts(session)) {
  let paired = domain.beginPairedFeedbackRequest(session, 'G1', randomUUID(), now)
  paired = domain.finishPairedFeedbackRequest(
    paired,
    'G1',
    paired.feedback.conditions.G1.request.attempt_id,
    'succeeded',
    now,
    artifacts.G1,
    undefined,
    artifacts.G1.provenance.backend_commit,
  )
  paired = domain.beginPairedFeedbackRequest(paired, 'G1.1', randomUUID(), now)
  return domain.finishPairedFeedbackRequest(
    paired,
    'G1.1',
    paired.feedback.conditions['G1.1'].request.attempt_id,
    'succeeded',
    now,
    artifacts['G1.1'],
    undefined,
    artifacts['G1.1'].provenance.backend_commit,
  )
}
