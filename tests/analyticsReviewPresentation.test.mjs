import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const {
  createAnalyticsReviewEvaluationSummary,
  createCurrentGenerationOutcomeSessionIds,
  createGenerationOutcomeSummary,
  createReflectionDisplayLabels,
  analyticsFailureGuidance,
} = require(process.env.PREBI_ANALYTICS_REVIEW_PRESENTATION_MODULE)

test('generation summary distinguishes persisted outcomes from durable successes and failures', () => {
  const summary = createGenerationOutcomeSummary(
    ['session-a', 'session-b', 'session-c', 'session-d'],
    ['session-a', 'session-b'],
    [
      { session_id: 'session-a', analyticsRequestState: 'succeeded', persistenceState: 'saved' },
      { session_id: 'session-b', analyticsRequestState: 'failed', persistenceState: 'saved' },
      { session_id: 'session-c', analyticsRequestState: 'interrupted', analyticsAttemptId: 'attempt-c', persistenceState: 'failed' },
      { session_id: 'session-d', analyticsRequestState: 'pending', persistenceState: 'saved' },
    ],
    'session-c',
    'attempt-c',
  )

  assert.deepEqual(summary, {
    eligibleRequests: 4,
    completedRequests: 2,
    durableSuccesses: 1,
    failedRequests: 1,
    interruptedRequests: 1,
  })
})

test('generation summary excludes prior failures while retrying and counts an active interruption before persistence', () => {
  const queue = ['historical-failure', 'historical-interruption', 'active-retry', 'current-failure', 'durable-success', 'save-pending']
  const sessions = [
    { session_id: 'historical-failure', analyticsRequestState: 'failed' },
    { session_id: 'historical-interruption', analyticsRequestState: 'interrupted' },
    { session_id: 'active-retry', analyticsRequestState: 'pending' },
    { session_id: 'current-failure', analyticsRequestState: 'failed' },
    { session_id: 'durable-success', analyticsRequestState: 'succeeded' },
    { session_id: 'save-pending', analyticsRequestState: 'succeeded' },
  ]
  const summary = createGenerationOutcomeSummary(
    queue,
    ['current-failure', 'durable-success'],
    sessions,
    'active-retry',
  )

  assert.deepEqual(summary, {
    eligibleRequests: 6,
    completedRequests: 2,
    durableSuccesses: 1,
    failedRequests: 1,
    interruptedRequests: 0,
  })

  assert.deepEqual(createGenerationOutcomeSummary(
    ['active-interruption'],
    [],
    [{ session_id: 'active-interruption', analyticsRequestState: 'interrupted', analyticsAttemptId: 'active-attempt' }],
    'active-interruption',
    'active-attempt',
  ), {
    eligibleRequests: 1,
    completedRequests: 0,
    durableSuccesses: 0,
    failedRequests: 0,
    interruptedRequests: 1,
  })

  assert.deepEqual(createGenerationOutcomeSummary(
    ['failure-a', 'failure-b'],
    ['failure-a', 'failure-b'],
    [
      { session_id: 'failure-a', analyticsRequestState: 'failed' },
      { session_id: 'failure-b', analyticsRequestState: 'interrupted' },
    ],
  ), {
    eligibleRequests: 2,
    completedRequests: 2,
    durableSuccesses: 0,
    failedRequests: 1,
    interruptedRequests: 1,
  })

  assert.deepEqual(
    [...createCurrentGenerationOutcomeSessionIds(
      ['queued', 'current'],
      ['completed', 'queued'],
      'current',
      'current-attempt',
      [{ session_id: 'current', analyticsRequestState: 'failed', analyticsAttemptId: 'current-attempt' }],
    )].sort(),
    ['current', 'queued'],
  )

  assert.deepEqual(createGenerationOutcomeSummary(
    ['retrying'],
    [],
    [{ session_id: 'retrying', analyticsRequestState: 'failed', analyticsAttemptId: 'prior-attempt' }],
    'retrying',
    'new-attempt',
  ), {
    eligibleRequests: 1,
    completedRequests: 0,
    durableSuccesses: 0,
    failedRequests: 0,
    interruptedRequests: 0,
  })
})

test('generation recovery guidance uses safe categories and flags uncertain outcomes without raw details', () => {
  assert.match(analyticsFailureGuidance('credentials_unavailable', 'failed'), /Administration/)
  assert.match(analyticsFailureGuidance('timeout', 'interrupted'), /Ausgang des letzten Versuchs ist ungewiss/)
  assert.match(analyticsFailureGuidance('dispatch_guard_failed', 'interrupted'), /wurde nicht gesendet/)
  assert.doesNotMatch(analyticsFailureGuidance('provider_failure', 'failed'), /502|Provider|credential/i)
})

test('reflection labels remain recognizable and collisions use stable existing import metadata', () => {
  const sessions = [
    { session_id: 'session-a', reflection_label: 'R001', bundle_id: 'bundle-aaaaaa', created_at: '2026-12-05T19:00:00.000Z' },
    { session_id: 'session-b', reflection_label: 'R001', bundle_id: 'bundle-bbbbbb', created_at: '2026-12-05T20:00:00.000Z' },
    { session_id: 'session-c', reflection_label: 'R002', bundle_id: 'bundle-cccccc', created_at: '2026-12-05T20:00:00.000Z' },
  ]

  const labels = createReflectionDisplayLabels(sessions)

  assert.equal(labels.get('session-a'), 'R001 · importiert 05.12.26, 20:00')
  assert.equal(labels.get('session-b'), 'R001 · importiert 05.12.26, 21:00')
  assert.equal(labels.get('session-c'), 'R002')
  assert.equal([...labels.values()].some(label => label.includes('session-')), false)
})

test('reflection label collisions with identical import timestamps use stable bundle identifiers', () => {
  const sessions = [
    { session_id: 'session-a', reflection_id: 'reflection-a', bundle_position: null, reflection_label: 'R001', bundle_id: 'bundle-aaaaaa', created_at: '2026-12-05T19:00:00.000Z' },
    { session_id: 'session-b', reflection_id: 'reflection-b', bundle_position: null, reflection_label: 'R001', bundle_id: 'bundle-bbbbbb', created_at: '2026-12-05T19:00:00.000Z' },
  ]

  const labels = createReflectionDisplayLabels(sessions)

  assert.equal(labels.get('session-a'), 'R001 · importiert 05.12.26, 20:00 · Paketkennung bundle-a')
  assert.equal(labels.get('session-b'), 'R001 · importiert 05.12.26, 20:00 · Paketkennung bundle-b')
})

test('reflection labels use unique bundle positions when collision metadata is shared', () => {
  const sessions = [
    { session_id: 'session-a', reflection_id: 'reflection-a', bundle_position: 0, reflection_label: 'R001', bundle_id: 'same-bundle', created_at: '2026-12-05T19:00:00.000Z' },
    { session_id: 'session-b', reflection_id: 'reflection-b', bundle_position: 1, reflection_label: 'R001', bundle_id: 'same-bundle', created_at: '2026-12-05T19:00:00.000Z' },
  ]

  const labels = createReflectionDisplayLabels(sessions)

  assert.equal(labels.get('session-a'), 'R001 · importiert 05.12.26, 20:00 · Position 1')
  assert.equal(labels.get('session-b'), 'R001 · importiert 05.12.26, 20:00 · Position 2')
})

test('reflection labels disambiguate rendered same-minute collisions and remain stable across order changes', () => {
  const sessions = [
    { session_id: 'session-a', reflection_id: 'reflection-a', bundle_position: null, reflection_label: 'R001', bundle_id: 'bundle-aaaaaa-one', created_at: '2026-12-05T19:00:01.000Z' },
    { session_id: 'session-b', reflection_id: 'reflection-b', bundle_position: null, reflection_label: 'R001', bundle_id: 'bundle-aaaaaa-two', created_at: '2026-12-05T19:00:59.000Z' },
  ]

  const labels = createReflectionDisplayLabels(sessions)
  const reversedLabels = createReflectionDisplayLabels([...sessions].reverse())
  const output = [...labels.values()]

  assert.equal(new Set(output).size, 2)
  assert.ok(output.every(label => label.startsWith('R001 · importiert 05.12.26, 20:00 · Paketkennung ')))
  assert.ok(output.every(label => label.length > 'R001 · importiert 05.12.26, 20:00 · Paketkennung bundle-'.length))
  assert.deepEqual([...labels.entries()].sort(), [...reversedLabels.entries()].sort())
})

test('reflection labels gracefully disambiguate valid legacy collisions without exposing UUIDs', () => {
  const sessions = [
    { session_id: 'session-a', reflection_id: '00000000-0000-4000-8000-000000000002', bundle_position: null, reflection_label: 'R001', bundle_id: 'same-bundle', created_at: '2026-12-05T19:00:00.000Z' },
    { session_id: 'session-b', reflection_id: '00000000-0000-4000-8000-000000000001', bundle_position: null, reflection_label: 'R001', bundle_id: 'same-bundle', created_at: '2026-12-05T19:00:30.000Z' },
  ]

  const labels = createReflectionDisplayLabels(sessions)
  const reversedLabels = createReflectionDisplayLabels([...sessions].reverse())
  assert.equal(labels.get('session-a'), 'R001 · importiert 05.12.26, 20:00 · Eintrag 2 von 2')
  assert.equal(labels.get('session-b'), 'R001 · importiert 05.12.26, 20:00 · Eintrag 1 von 2')
  assert.deepEqual([...labels.entries()].sort(), [...reversedLabels.entries()].sort())
  assert.ok([...labels.values()].every(label => !label.includes('00000000-0000')))
})

test('historical analytics review summaries use the recorded questionnaire version without rewriting responses', () => {
  const timestamp10 = '2024-06-01T10:00:00.000Z'
  const evaluation10 = {
    questionnaire_id: 'analytics_review',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: { type: 'analytics', revision: 0 },
    timestamp: timestamp10,
    responses: { segmentation_quality: 4, classification_quality: null, comment: 'Historical comment' },
  }
  const timestamp11 = '2026-12-01T10:00:00.000Z'
  const evaluation11 = {
    questionnaire_id: 'analytics_review',
    questionnaire_version: '1.1.0',
    status: 'skipped',
    artifact: { type: 'analytics', revision: 0 },
    timestamp: timestamp11,
    responses: { segmentation_quality: null, classification_quality: null, comment: null },
  }

  const summary10 = createAnalyticsReviewEvaluationSummary(evaluation10)
  const summary11 = createAnalyticsReviewEvaluationSummary(evaluation11)

  assert.equal(summary10.status, 'submitted')
  assert.equal(summary10.timestamp, timestamp10)
  assert.equal(summary10.scaleItems[0].label, 'Wie angemessen ist die ursprüngliche automatische Segmentierung der Reflexion?')
  assert.equal(summary10.scaleItems[0].value, '4 · Eher angemessen')
  assert.equal(summary10.scaleItems[1].value, 'Keine Angabe')
  assert.equal(summary10.commentLabel, 'Optionaler Kommentar')
  assert.equal(summary10.comment, 'Historical comment')

  assert.equal(summary11.status, 'skipped')
  assert.equal(summary11.timestamp, timestamp11)
  assert.equal(summary11.scaleItems[0].label, summary10.scaleItems[0].label)
  assert.equal(summary11.scaleItems[0].value, 'Keine Angabe')
  assert.equal(summary11.commentLabel, 'Optionaler allgemeiner Kommentar zur automatischen Analyse und deren Überprüfung')
  assert.equal(summary11.comment, null)
  assert.equal(evaluation10.responses.comment, 'Historical comment')
})
