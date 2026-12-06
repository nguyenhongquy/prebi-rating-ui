import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import {
  createArtifact,
  createConfirmedSession,
  createPairArtifacts,
} from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const contracts = require(process.env.PREBI_FEEDBACK_CONTRACTS_MODULE)

const fixtures10 = new URL('../schemas/g1.1/fixtures/feedback-generation/1.0.0/', import.meta.url)
const fixtures11 = new URL('../schemas/g1.1/fixtures/feedback-generation/1.1.0/', import.meta.url)
const readJson = path => JSON.parse(readFileSync(path, 'utf8'))

test('both authoritative Draft 2020-12 schemas compile and their request/artifact fixtures validate', () => {
  for (const [version, directory, requestNames, artifactNames] of [
    ['1.0.0', fixtures10, ['request.json'], ['artifact.json']],
    ['1.1.0', fixtures11, ['g1-request.json', 'g11-request.json'], ['g1-artifact.json', 'g11-artifact.json']],
  ]) {
    const validate = contracts.getFeedbackArtifactValidator(version)
    for (const name of requestNames) {
      const request = readJson(new URL(name, directory))
      if (version === '1.0.0') {
        assert.deepEqual(Object.keys(request).sort(), ['confirmed_analytics', 'confirmed_analytics_reference'])
      } else {
        assert.equal(contracts.validateFeedbackGenerationRequest(request).condition, request.condition)
      }
    }
    for (const name of artifactNames) {
      assert.equal(validate(readJson(new URL(name, directory))), true)
    }
  }
})

test('paired artifact semantic validation binds condition, source, UTC timestamp and evidence without mutation', () => {
  const session = createConfirmedSession()
  const pair = createPairArtifacts(session)
  const source = session.analytics.reviewed
  for (const condition of ['G1', 'G1.1']) {
    const original = pair[condition]
    const validated = contracts.validateFeedbackArtifact(original, {
      condition,
      documentId: session.reflection_id,
      confirmedAnalyticsReference: {
        type: 'analytics',
        revision: 0,
        state: 'confirmed',
        confirmed_at: session.analytics.confirmed_at,
      },
      confirmedAnalytics: source,
      expectedBackendCommit: original.provenance.backend_commit,
    })
    assert.deepEqual(validated, original)
    assert.notEqual(validated, original)
  }

  const unknownEvidence = structuredClone(pair.G1)
  unknownEvidence.output.assessment.component_assessments[0].evidence_segment_ids = ['not-a-segment']
  assert.throws(() => contracts.validateFeedbackArtifact(unknownEvidence, {
    condition: 'G1',
    documentId: session.reflection_id,
    confirmedAnalyticsReference: {
      type: 'analytics',
      revision: 0,
      state: 'confirmed',
      confirmed_at: session.analytics.confirmed_at,
    },
    confirmedAnalytics: source,
  }), /known and unique/)

  const wrongHeader = structuredClone(pair.G1)
  assert.throws(() => contracts.validateFeedbackArtifact(wrongHeader, {
    condition: 'G1',
    documentId: session.reflection_id,
    confirmedAnalyticsReference: wrongHeader.confirmed_analytics_reference,
    confirmedAnalytics: source,
    expectedBackendCommit: 'c'.repeat(40),
  }), /response header/)

  assert.equal(contracts.isUtcTimestamp('2026-02-29T10:00:00Z'), false)
  assert.equal(contracts.isUtcTimestamp('2026-12-01T10:00:00.000Z'), true)
})

test('condition prompt composition and generated-output semantics fail closed', () => {
  const session = createConfirmedSession()
  const valid = createArtifact(session, 'G1')
  const context = {
    condition: 'G1',
    documentId: session.reflection_id,
    confirmedAnalyticsReference: {
      type: 'analytics',
      revision: 0,
      state: 'confirmed',
      confirmed_at: session.analytics.confirmed_at,
    },
    confirmedAnalytics: session.analytics.reviewed,
  }

  const wrongCondition = structuredClone(valid)
  wrongCondition.provenance.condition = 'G1.1'
  assert.throws(() => contracts.validateFeedbackArtifact(wrongCondition, context), /condition/)

  const wrongPrompt = structuredClone(valid)
  wrongPrompt.provenance.prompt_components.push({
    artifact_id: 'generation_g11_confirmed_analytics',
    version: '1.0.0',
    sha256: '1'.repeat(64),
  })
  assert.throws(() => contracts.validateFeedbackArtifact(wrongPrompt, context), /prompt components/)

  const integerExplanation = structuredClone(valid)
  integerExplanation.output.assessment.component_assessments[0].band = 1
  assert.throws(() => contracts.validateFeedbackArtifact(integerExplanation, context), /Integer feedback scores/)

  const fakeProviderRun = structuredClone(valid)
  fakeProviderRun.provenance.backend_commit = '0'.repeat(40)
  assert.throws(() => contracts.validateFeedbackArtifact(fakeProviderRun, context), /Synthetic backend commit/)
  assert.equal(contracts.getFeedbackArtifactValidator('1.1.0')(fakeProviderRun), true)
})

test('editable projection is independent and permits incomplete drafts without changing generated scores', () => {
  const session = createConfirmedSession()
  const artifact = createArtifact(session, 'G1')
  const draft = contracts.projectEditableFeedbackContent(artifact)
  assert.notEqual(draft, artifact.output)
  assert.notEqual(draft.assessment, artifact.output.assessment)
  draft.assessment.component_assessments.forEach(item => {
    item.justification = ''
    item.evidence_segment_ids = []
    delete item.intermediate_score_explanation
  })
  draft.feedback = { strengths: [], weaknesses: [], suggestions: [] }

  assert.deepEqual(contracts.validateEditableFeedbackContent(draft, artifact, session.analytics.reviewed), draft)
  assert.notEqual(artifact.output.assessment.component_assessments[0].justification, '')
  assert.notEqual(artifact.output.assessment.component_assessments[0].evidence_segment_ids.length, 0)

  const changedScore = structuredClone(draft)
  changedScore.assessment.component_assessments[0].band = 2
  assert.throws(() => contracts.validateEditableFeedbackContent(changedScore, artifact, session.analytics.reviewed), /cannot change/)
})

test('pair comparison ignores condition-specific rendered hashes and timestamps but detects mismatched shared configuration', () => {
  const session = createConfirmedSession()
  const pair = createPairArtifacts(session)
  pair.G1.provenance.backend_commit = 'a'.repeat(40)
  pair['G1.1'].provenance.backend_commit = 'a'.repeat(40)
  pair.G1.provenance.generation_timestamp = '2026-12-01T10:01:00Z'
  pair['G1.1'].provenance.generation_timestamp = '2026-12-01T10:02:00Z'
  pair.G1.provenance.rendered_prompt_sha256 = 'a'.repeat(64)
  pair['G1.1'].provenance.rendered_prompt_sha256 = 'b'.repeat(64)
  assert.deepEqual(contracts.compareFeedbackPair(pair.G1, pair['G1.1']), {
    complete: true,
    comparable: true,
    reasons: [],
  })

  const mismatch = structuredClone(pair['G1.1'])
  mismatch.provenance.generation_parameters = { different: true }
  const result = contracts.compareFeedbackPair(pair.G1, mismatch)
  assert.equal(result.complete, true)
  assert.equal(result.comparable, false)
  assert.ok(result.reasons.includes('configuration_mismatch'))

  const sameRun = structuredClone(pair['G1.1'])
  sameRun.provenance.run_id = pair.G1.provenance.run_id
  assert.ok(contracts.compareFeedbackPair(pair.G1, sameRun).reasons.includes('run_id_collision'))
})
