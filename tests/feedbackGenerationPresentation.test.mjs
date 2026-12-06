import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { confirmPair, createArtifact, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const contracts = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const { createFeedbackBatchSummary, createFeedbackPairPresentation, feedbackFailureGuidance } =
  require(process.env.PREBI_FEEDBACK_GENERATION_PRESENTATION_MODULE)

function partialPair(session) {
  const pendingG1 = contracts.beginPairedFeedbackRequest(session, 'G1', 'presentation-g1-attempt', now)
  const succeededG1 = contracts.finishPairedFeedbackRequest(
    pendingG1,
    'G1',
    'presentation-g1-attempt',
    'succeeded',
    now,
    createArtifact(session, 'G1'),
    undefined,
    'b'.repeat(40),
  )
  const pendingG11 = contracts.beginPairedFeedbackRequest(succeededG1, 'G1.1', 'presentation-g11-attempt', now)
  return contracts.finishPairedFeedbackRequest(
    pendingG11,
    'G1.1',
    'presentation-g11-attempt',
    'failed',
    now,
    undefined,
    'provider_failure',
  )
}

function emptyProgress(overrides = {}) {
  return {
    running: false,
    paused: false,
    selectedSessionIds: [],
    queueSessionIds: [],
    queueConditions: [],
    currentSessionId: null,
    currentCondition: null,
    outcomes: [],
    exclusions: {},
    message: '',
    ...overrides,
  }
}

test('partial success reports one durable original and identifies the failed attempt without exposing content', () => {
  const session = partialPair(createConfirmedSession())
  const progress = emptyProgress({
    outcomes: [{
      sessionId: session.session_id,
      condition: 'G1.1',
      attemptId: 'presentation-g11-attempt',
      state: 'failed',
      safeErrorCategory: 'provider_failure',
    }],
  })

  const presentation = createFeedbackPairPresentation(session, session, 'saved', progress)

  assert.equal(presentation.state, 'partial')
  assert.equal(presentation.durableOriginals, 1)
  assert.deepEqual(presentation.missingConditions, ['G1.1'])
  assert.equal(presentation.conditions[0].status, 'Erfolgreich (Original dauerhaft gespeichert)')
  assert.equal(presentation.conditions[1].currentAttempt, true)
  assert.equal(presentation.conditions[1].safeErrorCategory, 'provider_failure')
  assert.equal(JSON.stringify(presentation).includes('Synthetic reflection'), false)
  assert.match(feedbackFailureGuidance('provider_failure', 'failed'), /ausdrücklich erneut/)
  assert.doesNotMatch(feedbackFailureGuidance('provider_failure', 'failed'), /provider_failure/)
})

test('a comparable in-memory pair is not ready until the pair is durably saved', () => {
  const session = createConfirmedSession()
  const persisted = partialPair(session)
  let current = contracts.beginPairedFeedbackRequest(persisted, 'G1.1', 'retry-g11-attempt', now)
  current = contracts.finishPairedFeedbackRequest(
    current,
    'G1.1',
    'retry-g11-attempt',
    'succeeded',
    now,
    createArtifact(session, 'G1.1'),
    undefined,
    'b'.repeat(40),
  )

  const unsaved = createFeedbackPairPresentation(current, persisted, 'failed', emptyProgress())
  const saved = createFeedbackPairPresentation(current, current, 'saved', emptyProgress())

  assert.equal(unsaved.state, 'unsaved')
  assert.equal(unsaved.durableOriginals, 1)
  assert.equal(unsaved.ready, false)
  assert.equal(saved.state, 'ready')
  assert.equal(saved.durableOriginals, 2)
  assert.equal(saved.status, 'Bereit zum Rückmeldungsvergleich')
})

test('a complete noncomparable pair is preserved and historical formats remain distinct', () => {
  const session = createConfirmedSession()
  const g1 = createArtifact(session, 'G1')
  const g11 = createArtifact(session, 'G1.1')
  g11.provenance.model_name = 'different-model'
  const noncomparable = confirmPair(session, { G1: g1, 'G1.1': g11 })
  const preserved = createFeedbackPairPresentation(noncomparable, noncomparable, 'saved', emptyProgress())
  const historical = structuredClone(session)
  historical.feedback = { format: 'document_generation', original: { content: 'historical read-only' } }
  const historicalSingle = createFeedbackPairPresentation(historical, historical, 'saved', emptyProgress())
  historical.feedback = { format: 'legacy', original: { content: 'legacy read-only' } }
  const historicalLegacy = createFeedbackPairPresentation(historical, historical, 'saved', emptyProgress())

  assert.equal(preserved.state, 'noncomparable')
  assert.equal(preserved.durableOriginals, 2)
  assert.equal(preserved.ready, false)
  assert.equal(preserved.missingConditions.length, 0)
  assert.equal(historicalSingle.state, 'historical_single_generation')
  assert.equal(historicalSingle.durableOriginals, 0)
  assert.equal(historicalLegacy.state, 'historical_legacy')
})

test('batch summary counts only persisted outcomes and separates pair-level measures', () => {
  const first = partialPair(createConfirmedSession())
  const second = createConfirmedSession()
  const summary = createFeedbackBatchSummary(
    [first.session_id, second.session_id],
    3,
    emptyProgress({
      outcomes: [
        {
          sessionId: first.session_id,
          condition: 'G1.1',
          attemptId: first.feedback.conditions['G1.1'].request.attempt_id,
          state: 'failed',
          safeErrorCategory: 'provider_failure',
        },
        {
          sessionId: second.session_id,
          condition: 'G1',
          attemptId: 'not-persisted',
          state: 'succeeded',
          safeErrorCategory: null,
        },
      ],
      exclusions: { [second.session_id]: 'Historischer Datensatz' },
    }),
    [first, second],
  )

  assert.deepEqual(summary, {
    selectedReflections: 2,
    missingConditionTasks: 3,
    persistedTerminalOutcomes: 1,
    durableSuccessfulOriginals: 1,
    comparablePairs: 0,
    exclusions: 1,
  })
})
