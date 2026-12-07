import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const contracts = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { createFeedbackReviewWorkflow } = require(process.env.PREBI_FEEDBACK_REVIEW_WORKFLOW_MODULE)
const disclosure = require(process.env.PREBI_FEEDBACK_REVIEW_DISCLOSURE_MODULE)

const entries = new Map()
const workspaces = new Set()
let writeFailure
let dropNextWrite = false
let afterWrite
let lastSessionWrite
let held = false

const storage = {
  async readSession(key) {
    return structuredClone(entries.get(key))
  },
  async writeSession(key, value) {
    if (key.startsWith('g1.1::session::')) lastSessionWrite = structuredClone(value)
    if (writeFailure) throw writeFailure
    if (!dropNextWrite) entries.set(key, structuredClone(value))
    dropNextWrite = false
    afterWrite?.()
    afterWrite = undefined
  },
  async writeSessionsAtomically(replacements) {
    if (writeFailure) throw writeFailure
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
  async listSessions(prefix) {
    return [...entries]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => ({ key, value: structuredClone(value) }))
  },
  async replaceSessions(prefix, replacements) {
    const next = new Map([...entries].filter(([key]) => !key.startsWith(prefix)))
    for (const entry of replacements) next.set(entry.key, structuredClone(entry.value))
    entries.clear()
    for (const [key, value] of next) entries.set(key, value)
  },
}

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    locks: {
      async request(_name, _options, callback) {
        if (held) return callback(null)
        held = true
        try { return await callback({}) }
        finally { held = false }
      },
    },
  },
})

afterEach(async () => {
  await Promise.all([...workspaces].map(workspace => workspace.releaseEditing()))
  workspaces.clear()
  entries.clear()
  writeFailure = undefined
  dropNextWrite = false
  afterWrite = undefined
})

function pair(lecturerId = 'wp3-synthetic-lecturer') {
  return confirmPair(createConfirmedSession({ lecturerId }))
}

function sentinelPair() {
  const session = confirmPair(createConfirmedSession({ text: 'Reflection with no condition metadata.' }))
  for (const [condition, runId] of [
    ['G1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
    ['G1.1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'],
  ]) {
    const original = session.feedback.conditions[condition].original
    original.provenance.run_id = runId
    original.provenance.model_name = 'INTERNAL_PROVENANCE_SENTINEL'
    original.provenance.generation_parameters.internal_marker = 'INTERNAL_PARAMETERS_SENTINEL'
  }
  return session
}

function baselineSelectedSession() {
  const confirmed = pair()
  const assigned = contracts.initializeFeedbackReview(confirmed, now, () => 0)
  const draft = contracts.updatePairedFeedbackEvaluationDraft(assigned, {
    release_readiness: { A: 'reject', B: 'ready' },
    preference: 'tie',
    comments: { A: 'A note', general: 'Preference remains separate.' },
  }, now)
  const resolved = contracts.resolvePairedFeedbackEvaluation(draft, now)
  const selected = contracts.selectFeedbackCandidate(resolved, 'A', now)
  const selection = selected.feedback.review.selection
  return contracts.recordEvaluation(selected, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: {
      type: 'feedback',
      condition: selection.condition,
      generation_run_id: selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
    responses: {},
  }, now)
}

async function newWorkspace(session) {
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(session.lecturer_id)
  await workspace.save(session)
  let currentSessionId = session.session_id
  let currentLecturerId = session.lecturer_id
  let consent = true
  let flushPending
  const workflow = createFeedbackReviewWorkflow(workspace, {
    currentSessionId: () => currentSessionId,
    currentLecturerId: () => currentLecturerId,
    hasResearchConsent: () => consent,
    flushPendingAutosave: async () => flushPending?.(),
  })
  return {
    workspace,
    workflow,
    setContext({ sessionId = currentSessionId, lecturerId = currentLecturerId, hasConsent = consent } = {}) {
      currentSessionId = sessionId
      currentLecturerId = lecturerId
      consent = hasConsent
    },
    setFlush(callback) {
      flushPending = callback
    },
  }
}

test('WP3-T01–T04: assignment is unbiased, idempotent, independent, and limited to eligible pairs', () => {
  assert.throws(() => disclosure.selectComparisonDisclosure(pair()), /persisted candidate assignment/)
  for (const [bit, expected] of [
    [0, { A: 'G1', B: 'G1.1' }],
    [1, { A: 'G1.1', B: 'G1' }],
  ]) {
    const source = pair()
    let draws = 0
    const assigned = contracts.initializeFeedbackReview(source, now, () => {
      draws++
      return bit
    })
    assert.deepEqual(assigned.feedback.review.display_order, expected)
    assert.equal(assigned.feedback.review.protocol_id, 'm8_paired_feedback_review')
    assert.equal(assigned.feedback.review.assigned_at, now)
    assert.equal(assigned.events.filter(event => event.type === 'feedback_comparison_assigned').length, 1)
    const restored = contracts.parseResearchSession(structuredClone(assigned))
    const repeated = contracts.initializeFeedbackReview(restored, '2026-12-02T00:00:00.000Z', () => {
      throw new Error('Assigned sessions must not redraw.')
    })
    assert.deepEqual(repeated, assigned)
    assert.equal(draws, 1)
  }

  const first = contracts.initializeFeedbackReview(pair(), now, () => 0)
  const comparison = disclosure.selectComparisonDisclosure(first)
  assert.deepEqual(comparison.candidates.map(candidate => Object.keys(candidate).sort()),
    [['label', 'qualitative_feedback'], ['label', 'qualitative_feedback']])
  const comparisonJson = JSON.stringify(comparison)
  for (const condition of ['G1', 'G1.1']) {
    assert.equal(comparisonJson.includes(first.feedback.conditions[condition].original.provenance.run_id), false)
  }
  assert.equal(comparisonJson.includes('provenance'), false)
  const second = contracts.initializeFeedbackReview(pair(), now, () => 1)
  assert.notEqual(first.session_id, second.session_id)
  assert.notDeepEqual(first.feedback.review.display_order, second.feedback.review.display_order)
  const fusedSource = pair()
  const fusedAssignment = contracts.initializeFeedbackReview(fusedSource, now, () => 0)
  const fusedResolution = contracts.skipPairedFeedbackEvaluation(fusedAssignment, now)
  assert.throws(
    () => contracts.assertResearchSessionTransition(fusedSource, fusedResolution),
    /only the durable assignment gate/,
  )
  const assigned = contracts.initializeFeedbackReview(pair(), now, () => 0)
  const submitted = contracts.resolvePairedFeedbackEvaluation(contracts.updatePairedFeedbackEvaluationDraft(assigned, {
    release_readiness: { A: 'ready', B: 'edit' },
    preference: 'A',
  }, now), now)
  const fusedSelection = contracts.selectFeedbackCandidate(submitted, 'A', now)
  assert.throws(
    () => contracts.assertResearchSessionTransition(assigned, fusedSelection),
    /Paired evaluation resolution requires/,
  )
  const terminal = structuredClone(first)
  terminal.stage = 'approved'
  assert.throws(() => contracts.initializeFeedbackReview(terminal, now, () => 0))
})

test('WP3-T06–T14: paired drafts remain partial until explicit submit/skip and exact recovery', () => {
  const assigned = contracts.initializeFeedbackReview(pair(), now, () => 0)
  const partial = contracts.updatePairedFeedbackEvaluationDraft(assigned, {
    release_readiness: { A: 'edit' },
    comments: { A: 'Still a draft.' },
  }, now)
  assert.equal(partial.feedback.review.paired_evaluation.status, 'draft')
  assert.equal(partial.events.filter(event => event.type === 'paired_feedback_evaluation_resolved').length, 0)
  assert.deepEqual(
    contracts.updatePairedFeedbackEvaluationDraft(partial, {
      release_readiness: { A: 'edit' },
      comments: { A: 'Still a draft.' },
    }, '2026-12-02T00:00:00.000Z'),
    partial,
  )
  assert.throws(() => contracts.resolvePairedFeedbackEvaluation(partial, now), /both independent/)
  assert.throws(() => contracts.discardPairedFeedbackEvaluationDraft(partial, false, now), /explicit confirmation/)

  const complete = contracts.updatePairedFeedbackEvaluationDraft(partial, {
    release_readiness: { A: 'reject', B: 'ready' },
    preference: 'tie',
    comments: { A: 'A-only note', B: 'B-only note', general: 'Tie is not a skip.' },
  }, now)
  const submitted = contracts.resolvePairedFeedbackEvaluation(complete, now)
  assert.deepEqual(submitted.feedback.review.paired_evaluation.release_readiness, { A: 'reject', B: 'ready' })
  assert.equal(submitted.feedback.review.paired_evaluation.preference, 'tie')
  assert.equal(submitted.events.at(-1).details.status, 'submitted')
  assert.throws(() => contracts.resolvePairedFeedbackEvaluation(submitted, now), /Submission requires/)

  const partialAgain = contracts.updatePairedFeedbackEvaluationDraft(assigned, {
    release_readiness: { A: 'edit' }, comments: { general: 'discard me' },
  }, now)
  const discarded = contracts.discardPairedFeedbackEvaluationDraft(partialAgain, true, now)
  assert.equal(discarded.feedback.review.paired_evaluation, undefined)
  assert.equal(discarded.events.length, partialAgain.events.length)
  const skipped = contracts.skipPairedFeedbackEvaluation(partialAgain, now)
  assert.deepEqual(skipped.feedback.review.paired_evaluation, { status: 'skipped', skipped_at: now })
  assert.equal(skipped.events.at(-1).details.status, 'skipped')
  assert.deepEqual(contracts.skipPairedFeedbackEvaluation(skipped, 'later'), skipped)
  assert.throws(() => contracts.updatePairedFeedbackEvaluationDraft(skipped, {}, now), /immutable/)
})

test('WP3-T15–T25: practical selection is independent and baseline disclosure follows exact resolution', () => {
  const assigned = contracts.initializeFeedbackReview(pair(), now, () => 1)
  const submitted = contracts.resolvePairedFeedbackEvaluation(contracts.updatePairedFeedbackEvaluationDraft(assigned, {
    release_readiness: { A: 'reject', B: 'reject' },
    preference: 'A',
  }, now), now)
  const selected = contracts.selectFeedbackCandidate(submitted, 'B', now)
  assert.equal(selected.feedback.review.selection.label, 'B')
  assert.equal(selected.feedback.review.selection.condition, 'G1')
  assert.equal(selected.feedback.review.selection.generation_run_id,
    selected.feedback.conditions.G1.original.provenance.run_id)
  assert.equal(selected.feedback.review.selected_review.revisions.length, 0)
  assert.equal(selected.feedback.review.selected_review.baseline_reference, undefined)
  assert.deepEqual(contracts.selectFeedbackCandidate(selected, 'B', 'later'), selected)
  assert.throws(() => contracts.selectFeedbackCandidate(selected, 'A', now), /reselection/)
  assert.throws(() => contracts.recordEvaluation(selected, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: {
      type: 'feedback',
      condition: selected.feedback.review.selection.condition,
      generation_run_id: selected.feedback.review.selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
  }, now), /resolved selected-original baseline/)

  const skipped = contracts.selectFeedbackCandidate(
    contracts.skipPairedFeedbackEvaluation(assigned, now),
    'A',
    now,
  )
  assert.ok(skipped.feedback.review.selection)
  const baselineBeforeResolution = disclosure.selectBaselineDisclosure(selected)
  assert.ok(baselineBeforeResolution.qualitative_feedback)
  assert.equal(Object.hasOwn(baselineBeforeResolution, 'assessment'), false)
  assert.equal(Object.hasOwn(baselineBeforeResolution, 'evidence_synthesis'), false)
  const baselineDraft = {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: {
      type: 'feedback',
      condition: selected.feedback.review.selection.condition,
      generation_run_id: selected.feedback.review.selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
    responses: { overall_quality: 2 },
  }
  const savedBaselineDraft = contracts.recordEvaluation(selected, baselineDraft, now)
  assert.deepEqual(contracts.recordEvaluation(savedBaselineDraft, baselineDraft, now), savedBaselineDraft)
  assert.throws(() => disclosure.selectInformedReviewDisclosure(savedBaselineDraft), /exactly resolved/)
  assert.equal(savedBaselineDraft.events.length, selected.events.length)
  const resolvedBaseline = baselineSelectedSession()
  const baselineCandidate = contracts.recordEvaluation(selected, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: {
      type: 'feedback',
      condition: selected.feedback.review.selection.condition,
      generation_run_id: selected.feedback.review.selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
    responses: {},
  }, now)
  const coalescedDraftEdit = structuredClone(baselineCandidate)
  coalescedDraftEdit.feedback.review.selected_review.draft.assessment.component_assessments[0].justification =
    'Forged edit during baseline resolution.'
  coalescedDraftEdit.revision++
  coalescedDraftEdit.updated_at = '2026-12-02T00:00:00.000Z'
  assert.throws(() => contracts.assertResearchSessionTransition(selected, coalescedDraftEdit),
    /Baseline resolution requires/)
  assert.throws(() => contracts.recordEvaluation(resolvedBaseline, {
    ...resolvedBaseline.evaluations.find(item => item.questionnaire_id === 'feedback_baseline'),
    responses: { overall_quality: 5 },
  }, now, 'updated'), /immutable/)
  assert.equal(contracts.getQuestionnaireDefinition('feedback_baseline').questionnaire_id, 'feedback_baseline')
  assert.equal(contracts.getQuestionnaireDefinition('feedback_baseline').questionnaire_version, '1.0.0')
  assert.deepEqual(disclosure.selectBaselineDisclosure(resolvedBaseline).qualitative_feedback.length >= 0, true)
  const informed = disclosure.selectInformedReviewDisclosure(resolvedBaseline)
  assert.ok(informed.editable_content.assessment)
  assert.ok(informed.evidence_synthesis)
  assert.equal(Object.hasOwn(informed, 'condition'), false)
  assert.equal(Object.hasOwn(informed, 'generation_run_id'), false)
  assert.equal(JSON.stringify(informed).includes(resolvedBaseline.feedback.review.selection.generation_run_id), false)
})

test('WP3-CR-R03: all disclosure selectors filter internal identity and provenance sentinels', () => {
  const session = sentinelPair()
  const assigned = contracts.initializeFeedbackReview(session, now, () => 0)
  const comparison = disclosure.selectComparisonDisclosure(assigned)
  const comparisonJson = JSON.stringify(comparison)
  assert.equal(Object.hasOwn(comparison, 'confirmed_analytics'), false)
  assert.deepEqual(comparison.reflection_segments.map(segment => segment.display_id), ['S1'])
  assert.equal(Object.hasOwn(comparison.reflection_segments[0], 'segment_id'), false)
  assert.deepEqual(comparison.candidates.map(candidate => candidate.label), ['A', 'B'])

  const selected = contracts.selectFeedbackCandidate(
    contracts.skipPairedFeedbackEvaluation(assigned, now),
    'A',
    now,
  )
  const baseline = disclosure.selectBaselineDisclosure(selected)
  const baselineJson = JSON.stringify(baseline)
  assert.deepEqual(Object.keys(baseline), ['display_label', 'reflection_segments', 'qualitative_feedback'])
  assert.deepEqual(baseline.qualitative_feedback, comparison.candidates[0].qualitative_feedback)
  assert.deepEqual(baseline.reflection_segments, comparison.reflection_segments)

  const selection = selected.feedback.review.selection
  const baselineResolved = contracts.recordEvaluation(selected, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: {
      type: 'feedback',
      condition: selection.condition,
      generation_run_id: selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
  }, now, 'skipped')
  const informed = disclosure.selectInformedReviewDisclosure(baselineResolved)
  const informedJson = JSON.stringify(informed)
  const original = baselineResolved.feedback.conditions.G1.original
  assert.deepEqual(informed.original_content.assessment, original.output.assessment)
  assert.deepEqual(informed.editable_content.assessment, original.output.assessment)
  assert.equal(informed.evidence_synthesis[0].demonstrated_depth[0].evidence_refs[0], 'S1')
  assert.equal(informed.reference_options[0].display_id, 'S1')
  assert.deepEqual(informed.original_content.feedback, original.output.feedback)

  const outputs = [comparisonJson, baselineJson, informedJson]
  for (const output of outputs) {
    for (const marker of [
      '"G1"',
      '"G1.1"',
      '"condition"',
      '"display_order"',
      '"generation_run_id"',
      '"provenance"',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      'INTERNAL_PROVENANCE_SENTINEL',
      'INTERNAL_PARAMETERS_SENTINEL',
    ]) assert.equal(output.includes(marker), false, `Disclosure leaked ${marker}.`)
  }
})

test('WP3-T26–T41: exact checkpoints sequence final questionnaires and preserve independent outcomes', () => {
  const session = baselineSelectedSession()
  const r1Draft = contracts.currentSelectedFeedbackDraft(session)
  r1Draft.assessment.component_assessments[0].justification = 'R1 checkpoint.'
  const r1Edited = contracts.updateSelectedFeedbackDraft(session, r1Draft, now)
  const r1Checkpoint = contracts.checkpointSelectedFeedback(r1Edited, 'field_blur', now)
  const r1Reference = contracts.latestSelectedFeedbackCheckpoint(r1Checkpoint).artifact
  const finalDraft = {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: r1Reference,
    timestamp: now,
    responses: { overall_quality: 4 },
  }
  const drafted = contracts.recordEvaluation(r1Checkpoint, finalDraft, now)
  const submitted = contracts.recordEvaluation(drafted, {
    ...finalDraft,
    status: 'submitted',
    responses: { overall_quality: 4 },
    timestamp: '2026-12-02T00:00:00.000Z',
  }, '2026-12-02T00:00:00.000Z', 'submitted')

  const r2Draft = contracts.currentSelectedFeedbackDraft(submitted)
  r2Draft.assessment.component_assessments[0].justification = 'R2 checkpoint.'
  const r2Edited = contracts.updateSelectedFeedbackDraft(submitted, r2Draft, '2026-12-03T00:00:00.000Z')
  const r2Checkpoint = contracts.checkpointSelectedFeedback(r2Edited, 'field_blur', '2026-12-03T00:00:01.000Z')
  assert.deepEqual(r2Checkpoint.evaluations.find(item => item.questionnaire_id === 'feedback_final'), submitted.evaluations.at(-1))
  assert.throws(() => contracts.recordEvaluation(r2Checkpoint, {
    ...submitted.evaluations.at(-1),
    responses: { overall_quality: 5 },
  }, '2026-12-03T00:00:02.000Z', 'updated'), /current selected feedback checkpoint/)

  const currentReference = contracts.latestSelectedFeedbackCheckpoint(r2Checkpoint).artifact
  const withAssessment = contracts.recordSelectedFeedbackOutcome(r2Checkpoint, 'assessment', 'agree', undefined, now)
  const withBoth = contracts.recordSelectedFeedbackOutcome(withAssessment, 'feedback', 'other', 'Explicitly independent.', now)
  const cleared = contracts.recordSelectedFeedbackOutcome(withBoth, 'assessment', null, undefined, '2026-12-04T00:00:00.000Z')
  assert.equal(cleared.feedback.review.selected_review.finalization.assessment, undefined)
  assert.equal(cleared.feedback.review.selected_review.finalization.feedback.outcome, 'other')
  assert.deepEqual(cleared.feedback.review.selected_review.finalization.feedback.artifact, currentReference)
  assert.equal(cleared.events.length, withBoth.events.length)
  const uncheckpointed = contracts.updateSelectedFeedbackDraft(cleared, {
    ...contracts.currentSelectedFeedbackDraft(cleared),
    assessment: {
      ...contracts.currentSelectedFeedbackDraft(cleared).assessment,
      component_assessments: contracts.currentSelectedFeedbackDraft(cleared).assessment.component_assessments.map((item, index) =>
        index === 0 ? { ...item, justification: 'Not checkpointed.' } : item),
    },
  }, '2026-12-05T00:00:00.000Z')
  assert.throws(() => contracts.recordSelectedFeedbackOutcome(uncheckpointed, 'assessment', 'agree', undefined, now),
    /checkpoint to be saved/)
})

test('WP3-CR-R02: direct transitions enforce final-record checkpoint boundaries', () => {
  const baseline = baselineSelectedSession()
  const makeUncheckpointedDraft = session => {
    const draft = contracts.currentSelectedFeedbackDraft(session)
    draft.assessment.component_assessments[0].justification = 'Uncheckpointed direct-transition edit.'
    return contracts.updateSelectedFeedbackDraft(session, draft, now)
  }
  const uncheckpointed = makeUncheckpointedDraft(baseline)
  const currentReference = contracts.latestSelectedFeedbackCheckpoint(baseline).artifact
  const finalDraft = {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: currentReference,
    timestamp: now,
    responses: { overall_quality: 4 },
  }
  const finalFromBaseline = contracts.recordEvaluation(baseline, finalDraft, now)
  const finalWithUncheckpointedPredecessor = structuredClone(uncheckpointed)
  finalWithUncheckpointedPredecessor.evaluations = structuredClone(finalFromBaseline.evaluations)
  finalWithUncheckpointedPredecessor.revision++
  finalWithUncheckpointedPredecessor.updated_at = '2026-12-02T10:00:00.000Z'
  assert.throws(() => contracts.assertResearchSessionTransition(
    uncheckpointed,
    finalWithUncheckpointedPredecessor,
  ), /Final research records require/)

  const initialOutcome = contracts.recordSelectedFeedbackOutcome(baseline, 'assessment', 'agree', undefined, now)
  const introducedOutcome = structuredClone(uncheckpointed)
  introducedOutcome.feedback.review.selected_review.finalization =
    structuredClone(initialOutcome.feedback.review.selected_review.finalization)
  introducedOutcome.revision++
  introducedOutcome.updated_at = '2026-12-02T10:00:00.000Z'
  assert.throws(() => contracts.assertResearchSessionTransition(uncheckpointed, introducedOutcome),
    /Final research records require/)

  const editedWithOutcome = makeUncheckpointedDraft(initialOutcome)
  const changedOutcome = contracts.recordSelectedFeedbackOutcome(
    initialOutcome,
    'assessment',
    'other',
    'Explicit correction.',
    '2026-12-02T10:00:00.000Z',
  )
  const changedOutcomeWithUncheckpointedPredecessor = structuredClone(editedWithOutcome)
  changedOutcomeWithUncheckpointedPredecessor.feedback.review.selected_review.finalization =
    structuredClone(changedOutcome.feedback.review.selected_review.finalization)
  changedOutcomeWithUncheckpointedPredecessor.revision++
  changedOutcomeWithUncheckpointedPredecessor.updated_at = '2026-12-02T10:00:00.000Z'
  assert.throws(() => contracts.assertResearchSessionTransition(
    editedWithOutcome,
    changedOutcomeWithUncheckpointedPredecessor,
  ), /Final research records require/)

  const edited = makeUncheckpointedDraft(baseline)
  const checkpoint = contracts.checkpointSelectedFeedback(edited, 'field_blur', '2026-12-02T10:00:00.000Z')
  assert.doesNotThrow(() => contracts.assertResearchSessionTransition(baseline, checkpoint))
  const checkpointReference = contracts.latestSelectedFeedbackCheckpoint(checkpoint).artifact
  const finalAfterCheckpoint = contracts.recordEvaluation(checkpoint, {
    ...finalDraft,
    artifact: checkpointReference,
    timestamp: '2026-12-02T10:00:01.000Z',
  }, '2026-12-02T10:00:01.000Z')
  assert.throws(() => contracts.assertResearchSessionTransition(baseline, finalAfterCheckpoint),
    /Final research records require/)
  const outcomeAfterCheckpoint = contracts.recordSelectedFeedbackOutcome(
    checkpoint,
    'feedback',
    'agree',
    undefined,
    '2026-12-02T10:00:01.000Z',
  )
  assert.throws(() => contracts.assertResearchSessionTransition(baseline, outcomeAfterCheckpoint),
    /Final research records require/)
})

test('WP3-T42–T50: workspace coordinator blocks overlays and recovers only exact durable candidates', async () => {
  const session = pair()
  const { workspace, workflow } = await newWorkspace(session)
  writeFailure = new Error('Synthetic IndexedDB quota failure')
  await assert.rejects(workflow.assign(session.session_id, session.revision, now), /Synthetic IndexedDB quota failure/)
  const failedAssignment = structuredClone(lastSessionWrite)
  assert.equal(workflow.hasPendingRecovery, true)
  assert.equal((await workspace.readDurableSession(session.session_id)).feedback.review, undefined)
  const emergencyExport = await workspace.exportWorkspace([], true)
  assert.deepEqual(emergencyExport.sessions.find(item => item.session_id === session.session_id), failedAssignment)
  await assert.rejects(workflow.comparisonDisclosure(session.session_id), /exact candidate/)
  writeFailure = undefined
  const retried = await workflow.retry()
  assert.deepEqual(retried, failedAssignment)
  assert.deepEqual(await workspace.readDurableSession(session.session_id), failedAssignment)
  assert.equal(retried.events.filter(event => event.type === 'feedback_comparison_assigned').length, 1)
  await assert.doesNotReject(workflow.comparisonDisclosure(session.session_id))

  const pairedDraft = await workflow.updatePairedDraft(session.session_id, retried.revision, {
    release_readiness: { A: 'ready', B: 'edit' },
    preference: 'B',
  }, now)
  writeFailure = new Error('Synthetic paired resolution write failure')
  await assert.rejects(workflow.resolvePaired(session.session_id, pairedDraft.revision, now),
    /Synthetic paired resolution write failure/)
  const failedResolution = structuredClone(lastSessionWrite)
  await assert.rejects(workflow.select(session.session_id, pairedDraft.revision, 'B', now), /retried/)
  assert.equal((await workspace.readDurableSession(session.session_id)).feedback.review.paired_evaluation.status, 'draft')
  writeFailure = undefined
  const resolved = await workflow.retry()
  assert.deepEqual(resolved, failedResolution)
  assert.equal(resolved.events.filter(event => event.type === 'paired_feedback_evaluation_resolved').length, 1)

  writeFailure = new Error('Synthetic selection write failure')
  await assert.rejects(workflow.select(session.session_id, resolved.revision, 'B', now),
    /Synthetic selection write failure/)
  const failedSelection = structuredClone(lastSessionWrite)
  await assert.rejects(workflow.baselineDisclosure(session.session_id), /awaits durable recovery/)
  writeFailure = undefined
  const selected = await workflow.retry()
  assert.deepEqual(selected, failedSelection)
  assert.equal(selected.events.filter(event => event.type === 'feedback_condition_selected').length, 1)
  assert.ok((await workflow.baselineDisclosure(session.session_id)).qualitative_feedback)

  const selection = selected.feedback.review.selection
  writeFailure = new Error('Synthetic baseline write failure')
  await assert.rejects(workflow.recordQuestionnaire(session.session_id, selected.revision, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: {
      type: 'feedback',
      condition: selection.condition,
      generation_run_id: selection.generation_run_id,
      revision: 0,
    },
    timestamp: now,
  }, now, 'skipped'), /Synthetic baseline write failure/)
  const failedBaseline = structuredClone(lastSessionWrite)
  await assert.rejects(workflow.informedReviewDisclosure(session.session_id), /awaits durable recovery/)
  writeFailure = undefined
  const baselineResolved = await workflow.retry()
  assert.deepEqual(baselineResolved, failedBaseline)
  assert.doesNotThrow(() => disclosure.selectInformedReviewDisclosure(baselineResolved))

  writeFailure = new Error('Synthetic outcome write failure')
  await assert.rejects(workflow.recordOutcome(session.session_id, baselineResolved.revision, 'assessment', 'agree', undefined, now),
    /Synthetic outcome write failure/)
  await assert.rejects(workflow.checkpoint(session.session_id, baselineResolved.revision, 'field_blur', now), /retried/)
  const failedOutcome = structuredClone(lastSessionWrite)
  writeFailure = undefined
  const recoveredOutcome = await workflow.retry()
  assert.deepEqual(recoveredOutcome, failedOutcome)
  assert.equal(recoveredOutcome.feedback.review.selected_review.finalization.assessment.outcome, 'agree')

  const incompleteSession = pair()
  const incompleteAssigned = contracts.initializeFeedbackReview(incompleteSession, now, () => 1)
  const incompleteDraft = contracts.updatePairedFeedbackEvaluationDraft(incompleteAssigned, {
    release_readiness: { A: 'edit' },
    comments: { general: 'Incomplete but valid trajectory.' },
  }, now)
  await workspace.save(incompleteSession)
  await workspace.save(incompleteAssigned)
  await workspace.save(incompleteDraft)
  const exported = await workspace.exportWorkspace()
  const exportedSession = exported.sessions.find(item => item.session_id === session.session_id)
  assert.deepEqual(exportedSession.feedback.review.display_order, selected.feedback.review.display_order)
  assert.ok(exportedSession.feedback.conditions[selection.condition].original.provenance.run_id)
  assert.deepEqual(exported.sessions.find(item => item.session_id === incompleteSession.session_id), incompleteDraft)
  await workspace.releaseEditing()
  workspaces.delete(workspace)
  entries.clear()
  const restoredWorkspace = new G11Workspace(storage)
  workspaces.add(restoredWorkspace)
  assert.equal(await restoredWorkspace.acquireEditing(), true)
  await restoredWorkspace.initialize(session.lecturer_id)
  assert.equal(await restoredWorkspace.restore(exported, false), 'restored')
  assert.deepEqual(await restoredWorkspace.list(), exported.sessions)
  await restoredWorkspace.releaseEditing()
  workspaces.delete(restoredWorkspace)

  const secondSession = pair()
  const second = await newWorkspace(secondSession)
  const applied = contracts.initializeFeedbackReview(secondSession, now, () => 0)
  second.workspace.markUnsaved(applied.session_id, applied)
  await assert.rejects(second.workflow.comparisonDisclosure(secondSession.session_id), /nicht dauerhaft gespeicherte Änderungen/)
  await second.workspace.save(applied)
  assert.ok(await second.workflow.comparisonDisclosure(secondSession.session_id))
  await second.workspace.releaseEditing()
  workspaces.delete(second.workspace)

  const thirdSession = pair()
  const third = await newWorkspace(thirdSession)
  dropNextWrite = true
  await assert.rejects(third.workflow.assign(thirdSession.session_id, thirdSession.revision, now), /not verified/)
  const supersededCandidate = structuredClone(lastSessionWrite)
  assert.equal(third.workflow.hasPendingRecovery, true)
  const recoveredAssignment = await third.workflow.retry()
  assert.deepEqual(recoveredAssignment, supersededCandidate)
  assert.deepEqual(lastSessionWrite, supersededCandidate)
  assert.deepEqual(await third.workspace.readDurableSession(thirdSession.session_id), supersededCandidate)
  assert.equal(recoveredAssignment.events.filter(event => event.type === 'feedback_comparison_assigned').length, 1)
})

test('WP3-CR-R01: exact recovery preserves newer and conflicting durable snapshots', async () => {
  const newerSession = pair()
  const newer = await newWorkspace(newerSession)
  writeFailure = new Error('Synthetic persistence failure before competitor write')
  await assert.rejects(newer.workflow.assign(newerSession.session_id, newerSession.revision, now),
    /Synthetic persistence failure/)
  const pendingCandidate = structuredClone(lastSessionWrite)
  const newerDurable = contracts.updatePairedFeedbackEvaluationDraft(pendingCandidate, {
    release_readiness: { A: 'ready' },
    preference: 'tie',
  }, '2026-12-02T10:00:00.000Z')
  entries.set(`g1.1::session::${newerSession.session_id}`, structuredClone(newerDurable))
  const emergency = await newer.workspace.exportWorkspace([], true)
  assert.deepEqual(emergency.sessions.find(item => item.session_id === newerSession.session_id), newerDurable)
  writeFailure = undefined
  await assert.rejects(newer.workflow.retry(), /neueren Stand|newer|exact retry/i)
  assert.deepEqual(await newer.workspace.readDurableSession(newerSession.session_id), newerDurable)
  assert.equal(newer.workflow.hasPendingRecovery, true)

  await newer.workspace.releaseEditing()
  workspaces.delete(newer.workspace)

  const conflictSession = pair()
  const conflict = await newWorkspace(conflictSession)
  writeFailure = new Error('Synthetic conflicting write failure')
  await assert.rejects(conflict.workflow.assign(conflictSession.session_id, conflictSession.revision, now),
    /Synthetic conflicting write failure/)
  const attemptedCandidate = structuredClone(lastSessionWrite)
  const alternateBit = attemptedCandidate.feedback.review.display_order.A === 'G1' ? 1 : 0
  const conflictingDurable = contracts.initializeFeedbackReview(conflictSession, now, () => alternateBit)
  assert.equal(conflictingDurable.revision, attemptedCandidate.revision)
  assert.notDeepEqual(conflictingDurable, attemptedCandidate)
  entries.set(`g1.1::session::${conflictSession.session_id}`, structuredClone(conflictingDurable))
  writeFailure = undefined
  await assert.rejects(conflict.workflow.retry(), /Versionskonflikt|conflict|changed|different|did not establish/i)
  assert.deepEqual(await conflict.workspace.readDurableSession(conflictSession.session_id), conflictingDurable)
  assert.equal(conflict.workflow.hasPendingRecovery, true)
})

test('WP3-T51: historical paired migration preserves records without fabricating M8 activity', () => {
  const historical = { ...pair(), schema_version: '1.2.0' }
  const original = structuredClone(historical)
  const migrated = contracts.migrateResearchSession(historical)
  assert.deepEqual(historical, original)
  assert.equal(migrated.schema_version, '1.4.0')
  assert.deepEqual(migrated.feedback.conditions, historical.feedback.conditions)
  assert.equal(migrated.feedback.review, undefined)
  assert.deepEqual(migrated.evaluations, historical.evaluations)
  assert.deepEqual(migrated.events, historical.events)
  assert.equal(migrated.events.some(event => [
    'feedback_comparison_assigned',
    'paired_feedback_evaluation_resolved',
    'feedback_condition_selected',
  ].includes(event.type)), false)
  assert.deepEqual(contracts.migrateResearchSession(migrated), migrated)
})

test('WP3-T44–T45: context, consent, generation, and stale revisions cannot disclose or advance', async () => {
  const session = pair()
  const { workspace, workflow, setContext, setFlush } = await newWorkspace(session)
  const activeOperation = workspace.beginReviewCompletionOperation()
  await assert.rejects(workflow.assign(session.session_id, session.revision, now), /Arbeitsbereichsvorgang läuft bereits/)
  activeOperation.release()
  setContext({ hasConsent: false })
  await assert.rejects(workflow.assign(session.session_id, session.revision, now), /consent/)
  setContext({ hasConsent: true })
  setFlush(() => setContext({ sessionId: 'stale-before-apply' }))
  await assert.rejects(workflow.assign(session.session_id, session.revision, now), /context/)
  assert.equal((await workspace.readDurableSession(session.session_id)).feedback.review, undefined)
  setContext({ sessionId: session.session_id })
  setFlush(undefined)

  const lease = workspace.beginGenerationLease()
  await assert.rejects(workflow.assign(session.session_id, session.revision, now), /generation state/)
  workspace.finishGenerationLease(lease)

  await assert.rejects(workflow.assign(session.session_id, session.revision + 1, now), /revision/)
  afterWrite = () => setContext({ sessionId: 'another-session' })
  await assert.rejects(workflow.assign(session.session_id, session.revision, now), /context/)
  const contextChangedCandidate = structuredClone(lastSessionWrite)
  assert.equal(workflow.hasPendingRecovery, true)
  assert.ok((await workspace.readDurableSession(session.session_id)).feedback.review)
  await assert.rejects(workflow.comparisonDisclosure(session.session_id), /awaits durable recovery/)
  setContext({ sessionId: session.session_id })
  assert.deepEqual(await workflow.retry(), contextChangedCandidate)
  await assert.doesNotReject(workflow.comparisonDisclosure(session.session_id))
})

test('WP3-T39–T40: WP2-N01 R1 evaluation is durable before R2 and cannot be retrospectively changed', async () => {
  const session = baselineSelectedSession()
  const { workspace, workflow } = await newWorkspace(session)
  const r1Draft = contracts.currentSelectedFeedbackDraft(session)
  r1Draft.assessment.component_assessments[0].justification = 'WP2-N01 R1.'
  const edited = await workflow.updateSelectedDraft(session.session_id, session.revision, r1Draft, now)
  const checkpoint = await workflow.checkpoint(session.session_id, edited.revision, 'field_blur', now)
  const reference = contracts.latestSelectedFeedbackCheckpoint(checkpoint).artifact
  const finalDraft = {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: reference,
    timestamp: now,
    responses: { overall_quality: 4 },
  }
  writeFailure = new Error('Synthetic R1 evaluation draft write failure')
  await assert.rejects(workflow.recordQuestionnaire(session.session_id, checkpoint.revision, finalDraft, now),
    /Synthetic R1 evaluation draft write failure/)
  await assert.rejects(workflow.checkpoint(session.session_id, checkpoint.revision, 'field_blur', now), /retried/)
  writeFailure = undefined
  const draftSaved = await workflow.retry()
  assert.deepEqual(draftSaved.evaluations.find(item => item.questionnaire_id === 'feedback_final'), finalDraft)

  writeFailure = new Error('Synthetic R1 evaluation resolution write failure')
  await assert.rejects(workflow.recordQuestionnaire(session.session_id, draftSaved.revision, {
    ...finalDraft,
    status: 'submitted',
    timestamp: '2026-12-02T00:00:00.000Z',
  }, '2026-12-02T00:00:00.000Z', 'submitted'), /Synthetic R1 evaluation resolution write failure/)
  writeFailure = undefined
  const resolved = await workflow.retry()
  assert.equal(resolved.events.filter(event =>
    event.type === 'evaluation_submitted'
    && event.details.questionnaire_id === 'feedback_final').length, 1)

  writeFailure = new Error('Synthetic R1 evaluation update write failure')
  const updateTimestamp = '2026-12-02T00:00:01.000Z'
  await assert.rejects(workflow.recordQuestionnaire(session.session_id, resolved.revision, {
    ...resolved.evaluations.find(item => item.questionnaire_id === 'feedback_final'),
    timestamp: updateTimestamp,
    responses: { overall_quality: 5 },
  }, updateTimestamp, 'updated'), /Synthetic R1 evaluation update write failure/)
  writeFailure = undefined
  const updatedR1 = await workflow.retry()
  assert.equal(updatedR1.events.filter(event => event.type === 'evaluation_updated').length, 1)

  const r2 = contracts.currentSelectedFeedbackDraft(updatedR1)
  r2.assessment.component_assessments[0].justification = 'WP2-N01 R2.'
  const r2Edited = await workflow.updateSelectedDraft(session.session_id, updatedR1.revision, r2, '2026-12-03T00:00:00.000Z')
  const r2Checkpoint = await workflow.checkpoint(session.session_id, r2Edited.revision, 'field_blur', '2026-12-03T00:00:01.000Z')
  const durable = await workspace.readDurableSession(session.session_id)
  assert.deepEqual(durable.evaluations.find(item => item.questionnaire_id === 'feedback_final'), updatedR1.evaluations.at(-1))
  assert.equal(durable.feedback.review.selected_review.revisions.at(-1).revision, 2)
  await assert.rejects(workflow.recordQuestionnaire(session.session_id, r2Checkpoint.revision, {
    ...updatedR1.evaluations.find(item => item.questionnaire_id === 'feedback_final'),
    timestamp: '2026-12-03T00:00:02.000Z',
    responses: { overall_quality: 3 },
  }, '2026-12-03T00:00:02.000Z', 'updated'), /current selected feedback checkpoint/)
})
