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

test('standard contracts reject demo synthetic generation evidence and pairs', () => {
  const session = createConfirmedSession()
  const pair = createPairArtifacts(session)
  for (const artifact of Object.values(pair)) {
    artifact.provenance.backend_commit = '0'.repeat(40)
    artifact.provenance.model_name = 'synthetic-fixture-model-no-provider'
    artifact.provenance.generation_parameters = { fixture_mode: 'synthetic-no-provider' }
  }
  const context = {
    condition: 'G1', documentId: session.reflection_id,
    confirmedAnalyticsReference: pair.G1.confirmed_analytics_reference,
    confirmedAnalytics: session.analytics.reviewed,
  }
  assert.throws(() => contracts.validateFeedbackArtifact(pair.G1, context), /Synthetic backend commit sentinel/)
  assert.ok(contracts.compareFeedbackPair(pair.G1, pair['G1.1']).reasons.includes('synthetic_provenance'))
})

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
  for (const timestamp of [
    '2026-12-01T10:00:00Z',
    '2026-12-01T10:00:00.000Z',
    '2026-12-01T10:00:00.001Z',
    '2026-12-01T10:00:00.123Z',
    '2026-12-01T10:00:00.999Z',
  ]) assert.equal(contracts.isUtcTimestamp(timestamp), true, timestamp)
  for (const timestamp of [
    '2026-02-29T10:00:00.001Z',
    '2026-12-01T25:00:00Z',
    '2026-12-01T10:00:00.12Z',
    '2026-12-01T10:00:00.1234Z',
    '2026-12-01T10:00:00.001+00:00',
  ]) assert.equal(contracts.isUtcTimestamp(timestamp), false, timestamp)
  assert.throws(() => contracts.validateConfirmedAnalyticsReference({
    type: 'analytics',
    revision: 0,
    state: 'confirmed',
    confirmed_at: '2026-12-01T10:00:00.001Z',
    extra: true,
  }), /invalid/)
  const timestampedReference = contracts.validateConfirmedAnalyticsReference({
    type: 'analytics',
    revision: 0,
    state: 'confirmed',
    confirmed_at: '2026-12-01T10:00:00.123Z',
  })
  assert.equal(timestampedReference.confirmed_at, '2026-12-01T10:00:00.123Z')
})

test('generation timestamps preserve valid UTC precision without relaxing confirmed references', () => {
  const valid = [
    '0001-01-01T00:00:00Z', '9999-12-31T23:59:59Z',
    '2024-02-29T23:59:59.1Z', '2024-02-29T23:59:59.12Z',
    '2024-02-29T23:59:59.123Z', '2024-02-29T23:59:59.1230Z',
    '2024-02-29T23:59:59.12300Z', '2024-02-29T23:59:59.123000Z',
    '2026-12-06T22:09:43.700653Z',
  ]
  const invalid = [
    '0000-01-01T00:00:00Z', '1900-02-29T00:00:00Z',
    '2026-02-29T00:00:00Z', '2024-04-31T00:00:00Z',
    '2024-13-01T00:00:00Z', '2024-01-00T00:00:00Z',
    '2024-01-01T24:00:00Z', '2024-01-01T00:60:00Z',
    '2024-01-01T00:00:60Z', '2024-01-01T00:00:00',
    '2024-01-01T00:00:00+00:00', '2024-01-01t00:00:00z',
    '2024-01-01T00:00:00.1234567Z', '2024-01-01T00:00:00.Z',
    '', null, 123,
  ]
  for (const timestamp of valid) assert.equal(contracts.isGenerationUtcTimestamp(timestamp), true, timestamp)
  for (const timestamp of invalid) assert.equal(contracts.isGenerationUtcTimestamp(timestamp), false, String(timestamp))
  assert.throws(() => contracts.validateConfirmedAnalyticsReference({
    type: 'analytics', revision: 0, state: 'confirmed', confirmed_at: '2024-02-29T23:59:59.123000Z',
  }), /invalid/)

  const session = createConfirmedSession()
  for (const condition of ['G1', 'G1.1']) {
    const artifact = createArtifact(session, condition)
    artifact.provenance.generation_timestamp = '2026-12-06T22:09:43.700653Z'
    const validated = contracts.validateFeedbackArtifact(artifact, {
      condition, documentId: session.reflection_id,
      confirmedAnalyticsReference: artifact.confirmed_analytics_reference,
      confirmedAnalytics: session.analytics.reviewed,
    })
    assert.equal(validated.provenance.generation_timestamp, artifact.provenance.generation_timestamp)
  }
  const historical = readJson(new URL('artifact.json', fixtures10))
  historical.provenance.generation_timestamp = '2026-12-06T22:09:43.700653Z'
  assert.equal(contracts.isHistoricalFeedbackArtifact(historical), true)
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

test('editable projection is independent and accepts manual score changes without changing generated originals', () => {
  const session = createConfirmedSession()
  const artifact = createArtifact(session, 'G1')
  const generatedOriginal = structuredClone(artifact)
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
  const manualEvidence = structuredClone(draft)
  manualEvidence.assessment.component_assessments[0].evidence_segment_ids = ['s1']
  manualEvidence.assessment.component_assessments[0].intermediate_score_explanation = null
  assert.deepEqual(
    contracts.validateEditableFeedbackContent(manualEvidence, artifact, session.analytics.reviewed),
    manualEvidence,
  )
  for (const evidenceIds of [['unknown-segment'], ['s1', 's1']]) {
    const invalidEvidence = structuredClone(manualEvidence)
    invalidEvidence.assessment.component_assessments[0].evidence_segment_ids = evidenceIds
    assert.throws(() => contracts.validateEditableFeedbackContent(invalidEvidence, artifact, session.analytics.reviewed), /known and unique/)
  }
  const manualScores = structuredClone(draft)
  const scores = [0, 0.5, 1, 1.5, 2, 2.5, 3]
  for (const score of scores) {
    manualScores.assessment.component_assessments[0].band = score
    manualScores.assessment.component_assessments[0].intermediate_score_explanation = 'Retained explanation'
    assert.deepEqual(
      contracts.validateEditableFeedbackContent(manualScores, artifact, session.analytics.reviewed).assessment.component_assessments[0].band,
      score,
    )
  }
  assert.deepEqual(artifact, generatedOriginal)

  for (const score of [-0.5, 3.5, 1.25, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
    const invalid = structuredClone(draft)
    invalid.assessment.component_assessments[0].band = score
    assert.throws(() => contracts.validateEditableFeedbackContent(invalid, artifact, session.analytics.reviewed), /half-step scores/)
  }
  const missingDimension = structuredClone(draft)
  missingDimension.assessment.component_assessments.pop()
  assert.throws(() => contracts.validateEditableFeedbackContent(missingDimension, artifact, session.analytics.reviewed), /exactly one SW/)
  const duplicateDimension = structuredClone(draft)
  duplicateDimension.assessment.component_assessments[0].dimension_id = duplicateDimension.assessment.component_assessments[1].dimension_id
  assert.throws(() => contracts.validateEditableFeedbackContent(duplicateDimension, artifact, session.analytics.reviewed), /exactly one SW/)
  const unsupportedDimension = structuredClone(draft)
  unsupportedDimension.assessment.component_assessments[0].dimension_id = 'OTHER'
  assert.throws(() => contracts.validateEditableFeedbackContent(unsupportedDimension, artifact, session.analytics.reviewed), /exactly one SW/)
  const invalidExplanation = structuredClone(draft)
  invalidExplanation.assessment.component_assessments[0].intermediate_score_explanation = 3
  assert.throws(() => contracts.validateEditableFeedbackContent(invalidExplanation, artifact, session.analytics.reviewed), /strings or null/)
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

  const configurationMismatches = [
    provenance => { provenance.model_name = 'different-model' },
    provenance => { provenance.generation_parameters.fixture_mode = 'different-parameters' },
    provenance => { provenance.rubric_id = 'different-rubric' },
    provenance => { provenance.rubric_version = 'different-version' },
    provenance => { provenance.rubric_artifact_sha256 = 'f'.repeat(64) },
    provenance => { provenance.pipeline_version = 'different-pipeline' },
    provenance => { provenance.backend_commit = 'c'.repeat(40) },
  ]
  for (const change of configurationMismatches) {
    const changed = structuredClone(pair['G1.1'])
    change(changed.provenance)
    assert.ok(contracts.compareFeedbackPair(pair.G1, changed).reasons.includes('configuration_mismatch'))
  }
})
