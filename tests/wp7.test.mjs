import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { buildWp7WorkspaceExport } from './wp7/fixtures.mjs'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)

test('WP7 R001–R010 mixed-state workspace is valid, distinct, and semantically complete', () => {
  const workspace = buildWp7WorkspaceExport()
  assert.equal(workspace.schema_version, '1.4.0')
  assert.equal(workspace.sessions.length, 10)
  assert.equal(new Set(workspace.sessions.map(item => item.session_id)).size, 10)
  assert.equal(new Set(workspace.sessions.map(item => item.reflection_id)).size, 10)
  assert.ok(workspace.sessions.every(item => item.lecturer_id === workspace.lecturer_id))
  assert.ok(workspace.sessions.every(item => item.bundle_id === workspace.sessions[0].bundle_id))

  const [unassigned, pairedDraft, pairedResolved, selected, unfinished, revised, approved, rejected, historical, incomplete] = workspace.sessions
  assert.equal(unassigned.feedback.review, undefined)
  assert.equal(pairedDraft.feedback.review.paired_evaluation.status, 'draft')
  assert.equal(pairedResolved.feedback.review.paired_evaluation.status, 'submitted')
  assert.equal(pairedResolved.feedback.review.selection, undefined)
  assert.ok(selected.feedback.review.selection)
  assert.equal(selected.feedback.review.selected_review.baseline_reference, undefined)
  assert.equal(unfinished.feedback.review.selected_review.revisions.length, 0)
  assert.ok(domain.hasUncheckpointedSelectedFeedback(unfinished))
  const currentRevision = revised.feedback.review.selected_review.revisions.at(-1).revision
  assert.ok(revised.evaluations.some(item => item.questionnaire_id === 'feedback_final'
    && item.artifact.revision < currentRevision))
  assert.equal(approved.stage, 'approved')
  assert.equal(approved.feedback.review.selected_review.decision.student_content_scope, 'annotated_reflection_and_feedback')
  assert.equal(rejected.stage, 'feedback_rejected')
  assert.equal(historical.stage, 'approved')
  assert.equal(historical.feedback.review.selected_review.decision.student_content_scope, 'feedback_only')
  assert.equal(incomplete.feedback.conditions.G1.request.state, 'succeeded')
  assert.equal(incomplete.feedback.conditions['G1.1'].request.state, 'failed')
  assert.equal(incomplete.feedback.review, undefined)

  const multilabelSession = approved
  const projected = domain.projectSelectedAnnotatedStudentContent(multilabelSession)
  const source = multilabelSession.analytics.reviewed.segments[0]
  const first = projected.segments[0]
  assert.deepEqual(first.process_labels.map(item => item.label), source.process_labels.map(item => item.label))
  assert.equal(first.text, source.text)
  assert.equal(first.display_id, 'S1')
  assert.equal(first.process_labels.length, 2)

  const parsed = domain.parseWorkspaceExport(JSON.parse(JSON.stringify(workspace)))
  assert.deepEqual(parsed, workspace)
})

test('WP7 supplied synthetic workspace file validates all ten sessions', () => {
  const json = readFileSync(new URL('./wp7/synthetic-workspace.json', import.meta.url), 'utf8')
  const workspace = domain.parseWorkspaceExport(JSON.parse(json))
  assert.equal(workspace.schema_version, '1.4.0')
  assert.equal(workspace.sessions.length, 10)
  assert.deepEqual(workspace.sessions.map(session => session.reflection_label),
    Array.from({ length: 10 }, (_, index) => `R${String(index + 1).padStart(3, '0')}`))
})
