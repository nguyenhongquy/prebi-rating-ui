import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
const { createAnalyticsReviewEvaluationSummary } = require(process.env.PREBI_ANALYTICS_REVIEW_PRESENTATION_MODULE)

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
