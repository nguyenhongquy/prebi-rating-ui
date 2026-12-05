import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const {
  createAnalyticsReviewEvaluationSummary,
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
      { session_id: 'session-c', analyticsRequestState: 'interrupted', persistenceState: 'failed' },
      { session_id: 'session-d', analyticsRequestState: 'pending', persistenceState: 'saved' },
    ],
  )

  assert.deepEqual(summary, {
    eligibleRequests: 4,
    completedRequests: 2,
    durableSuccesses: 1,
    failedRequests: 1,
    interruptedRequests: 1,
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
    { session_id: 'session-a', reflection_label: 'R001', bundle_id: 'bundle-aaaaaa', created_at: '2026-12-05T19:00:00.000Z' },
    { session_id: 'session-b', reflection_label: 'R001', bundle_id: 'bundle-bbbbbb', created_at: '2026-12-05T19:00:00.000Z' },
  ]

  const labels = createReflectionDisplayLabels(sessions)

  assert.equal(labels.get('session-a'), 'R001 · Paketkennung bundle-a')
  assert.equal(labels.get('session-b'), 'R001 · Paketkennung bundle-b')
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
