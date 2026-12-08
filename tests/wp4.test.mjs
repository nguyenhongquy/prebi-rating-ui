import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'
import { confirmPair, createConfirmedSession, createPairArtifacts, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const finalization = require(process.env.PREBI_FEEDBACK_FINALIZATION_MODULE)
const { projectStudentFeedback } = require(process.env.PREBI_STUDENT_FEEDBACK_PROJECTION_MODULE)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { createFeedbackReviewWorkflow } = require(process.env.PREBI_FEEDBACK_REVIEW_WORKFLOW_MODULE)

const entries = new Map()
const workspaces = new Set()
let failure
let drop = false
let held = false
let lastWrite
let afterWrite
let afterRead
let sessionWrites = 0
let sessionCommits = 0
let replaceFailure
const storage = {
  async readSession(key) {
    const value = structuredClone(entries.get(key))
    afterRead?.(key)
    return value
  },
  async writeSession(key, value) {
    if (key.startsWith('g1.1::session::')) {
      lastWrite = structuredClone(value)
      sessionWrites++
    }
    if (failure) throw failure
    if (!drop) {
      entries.set(key, structuredClone(value))
      if (key.startsWith('g1.1::session::')) sessionCommits++
    }
    drop = false
    afterWrite?.()
    afterWrite = undefined
  },
  async writeSessionsAtomically(replacements) {
    if (failure) throw failure
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
  async listSessions(prefix) {
    return [...entries].filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => ({ key, value: structuredClone(value) }))
  },
  async replaceSessions(prefix, replacements) {
    if (replaceFailure) throw replaceFailure
    for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key)
    for (const entry of replacements) entries.set(entry.key, structuredClone(entry.value))
  },
}
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { locks: { async request(_name, _options, callback) {
    if (held) return callback(null)
    held = true
    try { return await callback({}) } finally { held = false }
  } } },
})
afterEach(async () => {
  await Promise.all([...workspaces].map(workspace => workspace.releaseEditing()))
  workspaces.clear()
  entries.clear()
  failure = undefined
  drop = false
  lastWrite = undefined
  afterWrite = undefined
  afterRead = undefined
  sessionWrites = 0
  sessionCommits = 0
  replaceFailure = undefined
})

function baseline(label = 'A', bit = 0) {
  let session = confirmPair(createConfirmedSession())
  session = domain.initializeFeedbackReview(session, now, () => bit)
  session = domain.skipPairedFeedbackEvaluation(session, now)
  session = domain.selectFeedbackCandidate(session, label, now)
  const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  return domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_baseline', questionnaire_version: '1.0.0',
    status: 'skipped', artifact, timestamp: now,
  }, now, 'skipped')
}

function ready(session = baseline(), status = 'skipped') {
  session = domain.recordSelectedFeedbackOutcome(session, 'assessment', 'agree', undefined, now)
  session = domain.recordSelectedFeedbackOutcome(session, 'feedback', 'other', 'Explicit', now)
  const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  return domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0',
    status, artifact, timestamp: now,
    ...(status === 'submitted' ? { responses: {} } : {}),
  }, now, status)
}

test('CR01 migration preserves historical approval and restore never broadens its content', async () => {
  const session = ready()
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  const modern = domain.commitSelectedFeedbackDecision(session, ref, { status: 'approved' }, now)
  const historical = structuredClone(modern)
  historical.schema_version = '1.3.0'
  delete historical.feedback.review.selected_review.decision.student_content_scope
  assert.doesNotThrow(() => domain.parseResearchSession(historical))
  const migrated = domain.migrateResearchSession(historical)
  assert.equal(migrated.schema_version, '1.4.0')
  assert.equal(migrated.feedback.review.selected_review.decision.student_content_scope, 'feedback_only')
  assert.deepEqual(migrated.events, historical.events)
  assert.deepEqual(migrated.evaluations, historical.evaluations)
  assert.equal(migrated.revision, historical.revision)
  assert.equal(migrated.updated_at, historical.updated_at)
  assert.deepEqual(domain.migrateResearchSession(migrated), migrated)
  const content = finalization.resolveApprovedStudentContent(migrated)
  assert.equal(content.scope, 'feedback_only')
  assert.deepEqual(content.sections, projectStudentFeedback(session.feedback.review.selected_review.draft.feedback))
  assert.equal('segments' in content, false)
  assert.equal(JSON.stringify(content).includes('references'), false)

  const { workspace, workflow } = await workspaceFor(session)
  const historicalWorkspace = {
    kind: 'prebi_workspace_export', schema_version: '1.3.0', exported_at: now,
    lecturer_id: session.lecturer_id, application_version: 'synthetic', sessions: [historical],
  }
  assert.equal(await workspace.restore(historicalWorkspace, true), 'restored')
  assert.deepEqual(await workflow.approvedStudentContent(session.session_id), content)
  const exported = await workspace.exportWorkspace()
  assert.equal(exported.schema_version, '1.5.0')
  assert.deepEqual(exported.sessions[0], migrated)
  const mutated = structuredClone(migrated)
  mutated.revision++
  assert.throws(() => domain.assertResearchSessionTransition(migrated, mutated), /read.only/i)
})

test('CR01 requires scope and rejects stale or forged expanded approval sources', () => {
  const session = ready()
  const preview = finalization.previewSelectedStudentContent(session)
  assert.equal(preview.content.scope, 'annotated_reflection_and_feedback')
  const approved = domain.commitSelectedFeedbackDecision(session, preview.artifact, { status: 'approved' }, now)
  assert.equal(approved.feedback.review.selected_review.decision.student_content_scope, 'annotated_reflection_and_feedback')
  assert.deepEqual(finalization.resolveApprovedStudentContent(approved), preview.content)
  for (const scope of [undefined, 'unsupported']) {
    const invalid = structuredClone(approved)
    if (scope === undefined) delete invalid.feedback.review.selected_review.decision.student_content_scope
    else invalid.feedback.review.selected_review.decision.student_content_scope = scope
    assert.throws(() => domain.parseResearchSession(invalid))
    assert.throws(() => finalization.resolveApprovedStudentContent(invalid))
  }
  const forged = structuredClone(approved)
  forged.feedback.review.selected_review.decision.student_content_scope = 'feedback_only'
  assert.throws(() => domain.assertResearchSessionTransition(session, forged), /New approvals/)
  const wrongAnalytics = structuredClone(session)
  wrongAnalytics.analytics.reviewed.document_id = crypto.randomUUID()
  assert.throws(() => finalization.previewSelectedStudentContent(wrongAnalytics))
  assert.throws(() => domain.commitSelectedFeedbackDecision(wrongAnalytics, preview.artifact, { status: 'approved' }, now))
  const wrongReference = { ...preview.artifact, generation_run_id: crypto.randomUUID() }
  assert.throws(() => domain.commitSelectedFeedbackDecision(session, wrongReference, { status: 'approved' }, now), /checkpoint/)
  const other = ready()
  const wrongReflection = structuredClone(session)
  const selected = wrongReflection.feedback.review.selection.condition
  wrongReflection.feedback.conditions[selected].original = structuredClone(other.feedback.conditions[selected].original)
  assert.throws(() => finalization.previewSelectedStudentContent(wrongReflection))
  assert.throws(() => domain.commitSelectedFeedbackDecision(wrongReflection, preview.artifact, { status: 'approved' }, now))
})

async function workspaceFor(session, flushPendingAutosave = async () => {}) {
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(session.lecturer_id)
  await workspace.save(session)
  let consent = true
  let current = session.session_id
  let lecturer = session.lecturer_id
  const workflow = createFeedbackReviewWorkflow(workspace, {
    currentSessionId: () => current,
    currentLecturerId: () => lecturer,
    hasResearchConsent: () => consent,
    flushPendingAutosave,
  })
  return {
    workspace, workflow,
    setConsent(value) { consent = value },
    setCurrent(value) { current = value },
    setLecturer(value) { lecturer = value },
  }
}

test('WP4 eligibility, preparation and preview enforce current prerequisites', () => {
  const start = baseline()
  assert.deepEqual(domain.selectedFeedbackFinalizationEligibility(start).common.sort(),
    ['assessment_outcome_required', 'feedback_outcome_required', 'final_questionnaire_required'])
  const draft = domain.currentSelectedFeedbackDraft(start)
  draft.feedback.strengths[0].message = '  Präzise Rückmeldung  '
  const edited = domain.updateSelectedFeedbackDraft(start, draft, now)
  assert.ok(domain.selectedFeedbackFinalizationEligibility(edited).common.includes('checkpoint_required'))
  assert.throws(() => finalization.previewSelectedStudentContent(edited), /checkpoint/)
  const prepared = domain.checkpointSelectedFeedback(edited, 'finalization_prepared', now)
  assert.equal(prepared.feedback.review.selected_review.revisions.length, 1)
  assert.equal(prepared.events.at(-1).details.trigger, 'finalization_prepared')
  assert.deepEqual(domain.checkpointSelectedFeedback(prepared, 'finalization_prepared', now), prepared)
  assert.equal(finalization.previewSelectedStudentContent(prepared).content.sections[0].items[0].message, '  Präzise Rückmeldung  ')
})

test('WP4 approval and rejection preserve exact checkpoint and decision semantics', () => {
  for (const [label, bit, status] of [['A', 0, 'skipped'], ['B', 0, 'submitted']]) {
    const session = ready(baseline(label, bit), status)
    const preview = finalization.previewSelectedStudentContent(session)
    const approved = domain.commitSelectedFeedbackDecision(session, preview.artifact, { status: 'approved' }, now)
    assert.equal(approved.stage, 'approved')
    assert.equal(approved.revision, session.revision + 1)
    assert.equal(approved.events.at(-1).type, 'feedback_approved')
    assert.deepEqual(finalization.resolveApprovedStudentContent(approved), preview.content)
    assert.throws(() => domain.commitSelectedFeedbackDecision(approved, preview.artifact, { status: 'approved' }, now))
    assert.throws(() => domain.commitSelectedFeedbackDecision(session, { ...preview.artifact, revision: 1 }, { status: 'approved' }, now), /checkpoint/)
    for (const reason of ['CONTENT_ERROR', 'REFLECTION_REFERENCE', 'PEDAGOGICAL_FIT', 'TOO_GENERAL', 'REVISION_EFFORT', 'OTHER']) {
      const rejected = domain.commitSelectedFeedbackDecision(session, preview.artifact,
        { status: 'rejected', reasons: [reason], explanation: reason === 'OTHER' ? 'Reason' : undefined }, now)
      assert.equal(rejected.stage, 'feedback_rejected')
      assert.deepEqual(rejected.events.at(-1).details.reason_codes, [reason])
      assert.throws(() => finalization.resolveApprovedStudentContent(rejected))
    }
    assert.throws(() => domain.commitSelectedFeedbackDecision(session, preview.artifact,
      { status: 'rejected', reasons: ['OTHER'] }, now))
    assert.throws(() => domain.commitSelectedFeedbackDecision(session, preview.artifact,
      { status: 'rejected', reasons: ['CONTENT_ERROR', 'CONTENT_ERROR'] }, now))
  }
})

test('WP4 rejects forged coalesced terminal transitions and permits ordinary edits', () => {
  const session = ready()
  const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  const approved = domain.commitSelectedFeedbackDecision(session, artifact, { status: 'approved' }, now)
  const forged = structuredClone(approved)
  forged.feedback.review.selected_review.draft.feedback.strengths[0].message = 'forged'
  assert.throws(() => domain.assertResearchSessionTransition(session, forged))
  const draft = domain.currentSelectedFeedbackDraft(session)
  draft.feedback.strengths[0].message = 'Changed after research outcomes.'
  const edited = domain.updateSelectedFeedbackDraft(session, draft, now)
  assert.doesNotThrow(() => domain.assertResearchSessionTransition(session, edited))
  assert.throws(() => domain.assertResearchSessionTransition(edited, approved))
  const checkpoint = domain.checkpointSelectedFeedback(edited, 'finalization_prepared', now)
  const laterReady = ready(checkpoint)
  const laterApproved = domain.commitSelectedFeedbackDecision(laterReady,
    domain.latestSelectedFeedbackCheckpoint(laterReady).artifact, { status: 'approved' }, now)
  assert.throws(() => domain.assertResearchSessionTransition(session, laterApproved), /isolated decision/)
})

test('WP4 approval rejects blank content while rejection permits it', () => {
  let session = baseline()
  const draft = domain.currentSelectedFeedbackDraft(session)
  draft.feedback = { strengths: [{ message: '  ' }], suggestions: [{ message: 'valid' }] }
  session = domain.updateSelectedFeedbackDraft(session, draft, now)
  session = domain.checkpointSelectedFeedback(session, 'finalization_prepared', now)
  session = ready(session)
  const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  assert.deepEqual(domain.selectedFeedbackFinalizationEligibility(session).approval, ['nonblank_feedback_required'])
  assert.throws(() => domain.commitSelectedFeedbackDecision(session, artifact, { status: 'approved' }, now))
  const rejected = domain.commitSelectedFeedbackDecision(session, artifact,
    { status: 'rejected', reasons: ['OTHER', 'CONTENT_ERROR'] }, now)
  assert.equal(rejected.feedback.review.selected_review.decision.reasons.length, 2)
})

test('WP4 exact revised preview and approval preserve student text and isolate metadata', () => {
  let session = baseline()
  const draft = domain.currentSelectedFeedbackDraft(session)
  draft.feedback = {
    strengths: [{ message: '  Unicode ✓  ' }, { message: '  Unicode ✓  ' }],
    weaknesses: [],
    suggestions: [{ message: 'Next step' }],
  }
  session = domain.updateSelectedFeedbackDraft(session, draft, now)
  session = domain.checkpointSelectedFeedback(session, 'finalization_prepared', now)
  session = ready(session)
  const preview = finalization.previewSelectedStudentContent(session)
  const approved = domain.commitSelectedFeedbackDecision(session, preview.artifact, { status: 'approved' }, now)
  assert.deepEqual(finalization.resolveApprovedStudentContent(approved).sections, [
    { category: 'strengths', items: [{ message: '  Unicode ✓  ', references: [] }, { message: '  Unicode ✓  ', references: [] }] },
    { category: 'suggestions', items: [{ message: 'Next step', references: [] }] },
  ])
  assert.deepEqual(finalization.resolveApprovedStudentContent(approved), preview.content)
  assert.equal(JSON.stringify(preview.content).includes('provenance'), false)
  assert.equal(JSON.stringify(preview.content).includes('generation_run_id'), false)
})

test('WP4 durable approval failure, retry and restored eligibility', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const preview = await workflow.previewFinalization(session.session_id)
  failure = new Error('synthetic terminal write failure')
  await assert.rejects(workflow.commitDecision(session.session_id, preview.sessionRevision, preview.artifact,
    { status: 'approved' }, now), /synthetic terminal/)
  const candidate = structuredClone(lastWrite)
  assert.equal(workflow.hasPendingRecovery, true)
  await assert.rejects(workflow.approvedStudentContent(session.session_id), /recovery/)
  const emergency = await workspace.exportWorkspace([], true)
  assert.deepEqual(emergency.sessions.find(item => item.session_id === session.session_id), candidate)
  failure = undefined
  assert.deepEqual(await workflow.retry(), candidate)
  assert.deepEqual(await workflow.approvedStudentContent(session.session_id), preview.content)
  await workspace.releaseEditing()
  workspaces.delete(workspace)
  entries.clear()
  const restored = new G11Workspace(storage)
  workspaces.add(restored)
  assert.equal(await restored.acquireEditing(), true)
  await restored.initialize(session.lecturer_id)
  assert.equal(await restored.restore(emergency, false), 'restored')
  const restoredWorkflow = createFeedbackReviewWorkflow(restored, {
    currentSessionId: () => session.session_id,
    currentLecturerId: () => session.lecturer_id,
    hasResearchConsent: () => true,
    flushPendingAutosave: async () => {},
  })
  assert.deepEqual(await restoredWorkflow.approvedStudentContent(session.session_id), preview.content)
})

test('WP4 dropped rejection write retries exact candidate and rejects stale confirmation', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const preview = await workflow.previewFinalization(session.session_id)
  await assert.rejects(workflow.commitDecision(session.session_id, preview.sessionRevision + 1, preview.artifact,
    { status: 'rejected', reasons: ['OTHER'], explanation: 'Explicit explanation' }, now), /revision/)
  drop = true
  await assert.rejects(workflow.commitDecision(session.session_id, preview.sessionRevision, preview.artifact,
    { status: 'rejected', reasons: ['OTHER'], explanation: 'Explicit explanation' }, now), /not verified/)
  const candidate = structuredClone(lastWrite)
  assert.deepEqual(await workflow.retry(), candidate)
  assert.deepEqual(await workspace.readDurableSession(session.session_id), candidate)
  assert.equal(candidate.events.filter(event => event.type === 'feedback_rejected').length, 1)
})

test('WP4 applied-only approval and conflicting durable state do not grant eligibility', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const preview = await workflow.previewFinalization(session.session_id)
  const candidate = domain.commitSelectedFeedbackDecision(session, preview.artifact, { status: 'approved' }, now)
  workspace.markUnsaved(session.session_id, candidate)
  await assert.rejects(workflow.approvedStudentContent(session.session_id))
  assert.equal((await workspace.readDurableSession(session.session_id)).stage, 'feedback_review')
  await workspace.save(candidate)
  assert.deepEqual(await workflow.approvedStudentContent(session.session_id), preview.content)
})

test('WP4 exact pending terminal retry cannot overwrite a conflicting durable decision', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const preview = await workflow.previewFinalization(session.session_id)
  failure = new Error('synthetic quota')
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, preview.artifact,
    { status: 'approved' }, now), /quota/)
  const rejected = domain.commitSelectedFeedbackDecision(session, preview.artifact,
    { status: 'rejected', reasons: ['CONTENT_ERROR'] }, now)
  entries.set(`g1.1::session::${session.session_id}`, rejected)
  failure = undefined
  await assert.rejects(workflow.retry(), /Versionskonflikt|conflict|did not establish/i)
  assert.deepEqual(await workspace.readDurableSession(session.session_id), rejected)
  assert.equal(workflow.hasPendingRecovery, true)
  await assert.rejects(workflow.approvedStudentContent(session.session_id), /recovery/)
})

test('WP4 decision context, consent and generation gates block commitment', async () => {
  const session = ready()
  const { workspace, workflow, setConsent, setCurrent } = await workspaceFor(session)
  const preview = await workflow.previewFinalization(session.session_id)
  setConsent(false)
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, preview.artifact,
    { status: 'approved' }, now), /consent/i)
  setConsent(true)
  setCurrent('other-session')
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, preview.artifact,
    { status: 'approved' }, now), /context/i)
  setCurrent(session.session_id)
  const lease = workspace.beginGenerationLease()
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, preview.artifact,
    { status: 'approved' }, now), /generation/i)
  workspace.finishGenerationLease(lease)
  assert.equal((await workspace.readDurableSession(session.session_id)).stage, 'feedback_review')
})

test('WP4 context change after terminal write retains exact durable candidate for retry', async () => {
  const session = ready()
  const { workspace, workflow, setCurrent } = await workspaceFor(session)
  const preview = await workflow.previewFinalization(session.session_id)
  afterWrite = () => setCurrent('other-session')
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, preview.artifact,
    { status: 'approved' }, now), /context/i)
  const candidate = structuredClone(lastWrite)
  assert.deepEqual(await workspace.readDurableSession(session.session_id), candidate)
  assert.equal(workflow.hasPendingRecovery, true)
  const writesBeforeRetry = sessionWrites
  const commitsBeforeRetry = sessionCommits
  assert.ok(writesBeforeRetry > 0)
  assert.ok(commitsBeforeRetry > 0)
  setCurrent(session.session_id)
  assert.deepEqual(await workflow.retry(), candidate)
  assert.equal(sessionWrites, writesBeforeRetry)
  assert.equal(sessionCommits, commitsBeforeRetry)
  assert.deepEqual(await workspace.readDurableSession(session.session_id), candidate)
  assert.equal(candidate.events.filter(event => event.type === 'feedback_approved').length, 1)
  assert.deepEqual(await workflow.approvedStudentContent(session.session_id), preview.content)
})

test('WP4 failed preparation blocks preview until exact checkpoint recovery', async () => {
  const session = baseline()
  const { workspace, workflow } = await workspaceFor(session)
  const draft = domain.currentSelectedFeedbackDraft(session)
  draft.feedback.strengths[0].message = 'Pending edit'
  const edited = await workflow.updateSelectedDraft(session.session_id, session.revision, draft, now)
  failure = new Error('synthetic checkpoint failure')
  await assert.rejects(workflow.prepareFinalization(session.session_id, edited.revision, now), /checkpoint failure/)
  const candidate = structuredClone(lastWrite)
  await assert.rejects(workflow.previewFinalization(session.session_id), /recovery/)
  assert.equal((await workspace.readDurableSession(session.session_id)).feedback.review.selected_review.revisions.length, 0)
  failure = undefined
  assert.deepEqual(await workflow.retry(), candidate)
  assert.equal((await workflow.previewFinalization(session.session_id)).content.sections[0].items[0].message, 'Pending edit')
})

test('WP4-CR eligibility fails closed for absent selection, baseline, stages and independent prerequisites', () => {
  const pair = confirmPair(createConfirmedSession())
  const assigned = domain.initializeFeedbackReview(pair, now, () => 0)
  const selected = domain.selectFeedbackCandidate(domain.skipPairedFeedbackEvaluation(assigned, now), 'A', now)
  for (const source of [createConfirmedSession(), pair, assigned]) {
    assert.deepEqual(domain.selectedFeedbackFinalizationEligibility(source).common, ['modern_review_required'])
    assert.throws(() => finalization.previewSelectedStudentContent(source))
    assert.throws(() => finalization.resolveApprovedStudentContent(source))
  }
  assert.ok(domain.selectedFeedbackFinalizationEligibility(selected).common.includes('baseline_required'))
  assert.throws(() => finalization.previewSelectedStudentContent(selected))

  const complete = ready()
  for (const kind of ['assessment', 'feedback']) {
    const missing = domain.recordSelectedFeedbackOutcome(complete, kind, null, undefined, now)
    assert.ok(domain.selectedFeedbackFinalizationEligibility(missing).common.includes(`${kind}_outcome_required`))
    for (const decision of [{ status: 'approved' }, { status: 'rejected', reasons: ['CONTENT_ERROR'] }]) {
      assert.throws(() => domain.commitSelectedFeedbackDecision(missing,
        domain.latestSelectedFeedbackCheckpoint(missing).artifact, decision, now))
    }
    for (const change of [
      artifact => { artifact.condition = artifact.condition === 'G1' ? 'G1.1' : 'G1' },
      artifact => { artifact.generation_run_id = 'wrong-run' },
      artifact => { artifact.revision++ },
    ]) {
      const wrong = structuredClone(complete)
      change(wrong.feedback.review.selected_review.finalization[kind].artifact)
      assert.throws(() => domain.selectedFeedbackFinalizationEligibility(wrong))
    }
  }
  const reference = domain.latestSelectedFeedbackCheckpoint(complete).artifact
  for (const status of ['draft', 'skipped', 'submitted']) {
    let session = baseline()
    session = domain.recordSelectedFeedbackOutcome(session, 'assessment', 'agree', undefined, now)
    session = domain.recordSelectedFeedbackOutcome(session, 'feedback', 'agree', undefined, now)
    const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
    session = domain.recordEvaluation(session, {
      questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status, artifact, timestamp: now,
      ...(status === 'submitted' ? { responses: {} } : {}),
    }, now, status)
    assert.equal(domain.selectedFeedbackFinalizationEligibility(session).common.includes('final_questionnaire_required'), status === 'draft')
    if (status !== 'draft') assert.doesNotThrow(() => domain.commitSelectedFeedbackDecision(session, artifact, { status: 'approved' }, now))
  }
  assert.throws(() => domain.commitSelectedFeedbackDecision(complete, { ...reference, generation_run_id: 'wrong' },
    { status: 'approved' }, now), /checkpoint/)
})

test('WP4-CR preference and readiness do not determine the selected terminal decision', () => {
  let session = domain.initializeFeedbackReview(confirmPair(createConfirmedSession()), now, () => 0)
  session = domain.updatePairedFeedbackEvaluationDraft(session, {
    release_readiness: { A: 'ready', B: 'reject' }, preference: 'A',
  }, now)
  session = domain.resolvePairedFeedbackEvaluation(session, now)
  session = domain.selectFeedbackCandidate(session, 'B', now)
  const reference = domain.latestSelectedFeedbackCheckpoint(session).artifact
  session = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_baseline', questionnaire_version: '1.0.0',
    status: 'skipped', artifact: reference, timestamp: now,
  }, now, 'skipped')
  session = ready(session)
  for (const input of [{ status: 'approved' }, { status: 'rejected', reasons: ['CONTENT_ERROR'] }]) {
    const terminal = domain.commitSelectedFeedbackDecision(session, reference, input, now)
    assert.equal(terminal.feedback.review.selection.label, 'B')
    assert.equal(terminal.feedback.review.paired_evaluation.preference, 'A')
    assert.equal(terminal.feedback.review.paired_evaluation.release_readiness.B, 'reject')
    assert.equal(terminal.feedback.review.selected_review.decision.status, input.status)
  }
})

test('WP4-CR blank feedback, manual assessment and reason validation are independent', () => {
  for (const feedback of [{}, { strengths: [{ message: '' }, { message: '  ' }] }, {
    strengths: [{ message: 'valid' }, { message: ' ' }],
  }]) {
    let session = baseline()
    const draft = domain.currentSelectedFeedbackDraft(session)
    draft.feedback = feedback
    session = ready(domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(session, draft, now), 'finalization_prepared', now))
    const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
    assert.throws(() => domain.commitSelectedFeedbackDecision(session, ref, { status: 'approved' }, now))
    assert.equal(domain.commitSelectedFeedbackDecision(session, ref,
      { status: 'rejected', reasons: ['OTHER', 'CONTENT_ERROR'] }, now).stage, 'feedback_rejected')
  }
  const session = baseline()
  const draft = domain.currentSelectedFeedbackDraft(session)
  for (const item of draft.assessment.component_assessments) {
    item.band = 1.5
    item.justification = ''
    item.evidence_segment_ids = []
    delete item.intermediate_score_explanation
  }
  const prepared = ready(domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(session, draft, now), 'finalization_prepared', now))
  const ref = domain.latestSelectedFeedbackCheckpoint(prepared).artifact
  assert.equal(domain.commitSelectedFeedbackDecision(prepared, ref, { status: 'approved' }, now).stage, 'approved')
  for (const mutate of [
    value => { value.assessment.component_assessments.pop() },
    value => { value.assessment.component_assessments[0].band = 1.25 },
    value => { value.assessment.component_assessments[0].evidence_segment_ids = ['unknown'] },
  ]) {
    const invalid = structuredClone(draft)
    mutate(invalid)
    assert.throws(() => domain.updateSelectedFeedbackDraft(session, invalid, now))
  }
  for (const reasons of [[], ['CONTENT_ERROR', 'CONTENT_ERROR'], ['UNSUPPORTED'], ['OTHER']]) {
    assert.throws(() => domain.commitSelectedFeedbackDecision(prepared, ref, { status: 'rejected', reasons }, now))
  }
})

test('WP4-CR terminal snapshots preserve research records and reject coalesced valid candidates', () => {
  const session = ready()
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  for (const input of [{ status: 'approved' }, {
    status: 'rejected', reasons: ['OTHER', 'CONTENT_ERROR'], explanation: '  Exact explanation  ',
  }]) {
    const timestamp = '2026-12-02T10:00:00.000Z'
    const terminal = domain.commitSelectedFeedbackDecision(session, ref, input, timestamp)
    assert.equal(terminal.revision, session.revision + 1)
    assert.equal(terminal.updated_at, timestamp)
    assert.deepEqual(terminal.evaluations, session.evaluations)
    assert.deepEqual(terminal.analytics, session.analytics)
    assert.deepEqual(terminal.feedback.conditions, session.feedback.conditions)
    assert.deepEqual(terminal.feedback.review.selected_review.revisions, session.feedback.review.selected_review.revisions)
    assert.deepEqual(terminal.events.slice(0, -1), session.events)
    assert.deepEqual(terminal.feedback.review.selected_review.decision, {
      ...input, artifact: ref, timestamp,
      ...(input.status === 'approved' ? { student_content_scope: 'annotated_reflection_and_feedback' } : {}),
    })
    assert.deepEqual(terminal.events.at(-1), {
      sequence: session.events.at(-1).sequence + 1, timestamp,
      type: input.status === 'approved' ? 'feedback_approved' : 'feedback_rejected',
      details: {
        feedback_revision: ref.revision, condition: ref.condition,
        generation_run_id: ref.generation_run_id, artifact: ref,
        ...(input.status === 'rejected' ? { reason_codes: input.reasons } : {}),
      },
    })
    assert.doesNotThrow(() => domain.assertResearchSessionTransition(session, terminal))
    assert.throws(() => domain.recordSelectedFeedbackOutcome(terminal, 'assessment', 'other', 'change', now))
    assert.throws(() => domain.checkpointSelectedFeedback(terminal, 'finalization_prepared', now))
    assert.throws(() => domain.updateSelectedFeedbackDraft(terminal, domain.currentSelectedFeedbackDraft(terminal), now))
    assert.throws(() => domain.commitSelectedFeedbackDecision(terminal, ref, input, now))
  }
  const terminal = domain.commitSelectedFeedbackDecision(session, ref, { status: 'approved' }, now)
  for (const kind of ['assessment', 'feedback']) {
    const previous = domain.recordSelectedFeedbackOutcome(session, kind, null, undefined, now)
    previous.revision = session.revision
    assert.doesNotThrow(() => domain.parseResearchSession(previous))
    assert.doesNotThrow(() => domain.parseResearchSession(terminal))
    assert.throws(() => domain.assertResearchSessionTransition(previous, terminal), /eligible exact predecessor/)
  }
  let beforeFinal = baseline()
  beforeFinal = domain.recordSelectedFeedbackOutcome(beforeFinal, 'assessment', 'agree', undefined, now)
  beforeFinal = domain.recordSelectedFeedbackOutcome(beforeFinal, 'feedback', 'other', 'Explicit', now)
  const beforeRef = domain.latestSelectedFeedbackCheckpoint(beforeFinal).artifact
  beforeFinal = domain.recordEvaluation(beforeFinal, {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status: 'draft', artifact: beforeRef, timestamp: now,
  }, now, 'draft')
  const resolved = domain.recordEvaluation(beforeFinal, {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status: 'skipped', artifact: beforeRef, timestamp: now,
  }, now, 'skipped')
  const candidate = domain.commitSelectedFeedbackDecision(resolved, beforeRef, { status: 'approved' }, now)
  assert.doesNotThrow(() => domain.parseResearchSession(candidate))
  assert.throws(() => domain.assertResearchSessionTransition(beforeFinal, candidate))
})

test('WP4-CR failed terminal writes block all dependents and retry the exact stored candidate', async () => {
  for (const decision of [{ status: 'approved' }, {
    status: 'rejected', reasons: ['OTHER'], explanation: 'Exact reason',
  }]) {
    const session = ready()
    const { workspace, workflow } = await workspaceFor(session)
    const preview = await workflow.previewFinalization(session.session_id)
    failure = new Error('terminal failure')
    await assert.rejects(workflow.commitDecision(session.session_id, session.revision, preview.artifact, decision, now), /terminal failure/)
    const candidate = structuredClone(lastWrite)
    assert.deepEqual(await workspace.readDurableSession(session.session_id), session)
    assert.equal(candidate.events.length, session.events.length + 1)
    for (const action of [
      () => workflow.updateSelectedDraft(session.session_id, session.revision, domain.currentSelectedFeedbackDraft(session), now),
      () => workflow.checkpoint(session.session_id, session.revision, 'field_blur', now),
      () => workflow.commitDecision(session.session_id, session.revision, preview.artifact, { status: 'rejected', reasons: ['CONTENT_ERROR'] }, now),
    ]) await assert.rejects(action(), /retried/)
    failure = undefined
    assert.deepEqual(await workflow.retry(), candidate)
    assert.deepEqual(await workspace.readDurableSession(session.session_id), candidate)
    assert.deepEqual(candidate.feedback.review.selected_review.decision, {
      ...decision, artifact: preview.artifact, timestamp: now,
      ...(decision.status === 'approved' ? { student_content_scope: 'annotated_reflection_and_feedback' } : {}),
    })
    assert.equal(candidate.events.filter(event => ['feedback_approved', 'feedback_rejected'].includes(event.type)).length, 1)
    await workspace.releaseEditing()
    workspaces.delete(workspace)
    entries.clear()
  }
})

test('WP4-CR concurrent and duplicate terminal requests do not create multiple events', async () => {
  const session = ready()
  let unblock
  let entered
  const started = new Promise(resolve => { entered = resolve })
  const gate = new Promise(resolve => { unblock = resolve })
  const { workspace, workflow } = await workspaceFor(session, async () => { entered(); await gate })
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  const first = workflow.commitDecision(session.session_id, session.revision, ref, { status: 'approved' }, now)
  await started
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, ref, { status: 'rejected', reasons: ['CONTENT_ERROR'] }, now))
  unblock()
  const approved = await first
  assert.deepEqual(await workspace.readDurableSession(session.session_id), approved)
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, ref, { status: 'approved' }, now))
  assert.equal((await workspace.readDurableSession(session.session_id)).events.filter(event => event.type === 'feedback_approved').length, 1)
})

test('WP4-CR context or ownership loss before candidate application leaves predecessor durable', async () => {
  for (const change of ['session', 'lecturer', 'consent', 'ownership']) {
    const session = ready()
    let trigger
    const state = await workspaceFor(session, async () => { await trigger() })
    const { workspace, workflow } = state
    trigger = async () => {
      if (change === 'session') state.setCurrent('other-session')
      if (change === 'lecturer') state.setLecturer('other-lecturer')
      if (change === 'consent') state.setConsent(false)
      if (change === 'ownership') await workspace.releaseEditing()
    }
    const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
    await assert.rejects(workflow.commitDecision(session.session_id, session.revision, ref, { status: 'approved' }, now))
    assert.deepEqual(await workspace.readDurableSession(session.session_id), session)
    assert.equal(workflow.hasPendingRecovery, false)
    await workspace.releaseEditing()
    workspaces.delete(workspace)
    entries.clear()
  }
})

test('WP4-CR failed emergency restoration cannot grant eligibility until durable replacement succeeds', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  failure = new Error('terminal failure')
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, ref, { status: 'approved' }, now))
  const candidate = structuredClone(lastWrite)
  const emergency = await workspace.exportWorkspace([], true)
  assert.deepEqual(emergency.sessions.find(item => item.session_id === session.session_id), candidate)
  await assert.rejects(workflow.approvedStudentContent(session.session_id))
  failure = undefined
  await workspace.releaseEditing()
  workspaces.delete(workspace)
  entries.clear()
  const target = new G11Workspace(storage)
  workspaces.add(target)
  assert.equal(await target.acquireEditing(), true)
  await target.initialize(session.lecturer_id)
  const restoredWorkflow = createFeedbackReviewWorkflow(target, {
    currentSessionId: () => session.session_id, currentLecturerId: () => session.lecturer_id,
    hasResearchConsent: () => true, flushPendingAutosave: async () => {},
  })
  replaceFailure = new Error('atomic restore failed')
  await assert.rejects(target.restore(emergency, false), /atomic restore failed/)
  assert.equal(await target.readDurableSession(session.session_id), undefined)
  await assert.rejects(restoredWorkflow.approvedStudentContent(session.session_id))
  replaceFailure = undefined
  assert.equal(await target.restore(emergency, false), 'restored')
  assert.deepEqual(await target.readDurableSession(session.session_id), candidate)
  assert.deepEqual(await restoredWorkflow.approvedStudentContent(session.session_id), finalization.resolveApprovedStudentContent(candidate))
})

test('WP4-CR exact approved reference and durable mismatch fail closed', async () => {
  for (const label of ['A', 'B']) {
    const session = ready(baseline(label, 0))
    const preview = finalization.previewSelectedStudentContent(session)
    const approved = domain.commitSelectedFeedbackDecision(session, preview.artifact, { status: 'approved' }, now)
    assert.deepEqual(finalization.resolveApprovedStudentContent(approved), preview.content)
    const condition = session.feedback.review.selection.condition
    assert.deepEqual(preview.content.sections.map(section => ({
      category: section.category, messages: section.items.map(item => item.message),
    })), projectStudentFeedback(session.feedback.conditions[condition].original.output.feedback))
    for (const mutate of [
      artifact => { artifact.condition = artifact.condition === 'G1' ? 'G1.1' : 'G1' },
      artifact => { artifact.generation_run_id = 'wrong' },
      artifact => { artifact.revision = 1 },
    ]) {
      const invalid = structuredClone(approved)
      mutate(invalid.feedback.review.selected_review.decision.artifact)
      assert.throws(() => finalization.resolveApprovedStudentContent(invalid))
    }
    const { workspace, workflow } = await workspaceFor(approved)
    assert.deepEqual(await workflow.approvedStudentContent(session.session_id), preview.content)
    entries.set(`g1.1::session::${session.session_id}`, structuredClone(session))
    await assert.rejects(workflow.approvedStudentContent(session.session_id))
    assert.deepEqual(await workspace.readDurableSession(session.session_id), session)
    await workspace.releaseEditing()
    workspaces.delete(workspace)
    entries.clear()
  }
})

test('WP4-CR approved and rejected trajectories survive full durable export and restore', async () => {
  for (const decision of [{ status: 'approved' }, {
    status: 'rejected', reasons: ['OTHER', 'CONTENT_ERROR'], explanation: '  Exact  ',
  }]) {
    let session = baseline()
    const draft = domain.currentSelectedFeedbackDraft(session)
    draft.feedback.strengths[0].message = 'Exact revision'
    session = ready(domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(session, draft, now), 'finalization_prepared', now))
    const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
    const terminal = domain.commitSelectedFeedbackDecision(session, ref, decision, now)
    const { workspace } = await workspaceFor(terminal)
    const exported = await workspace.exportWorkspace()
    assert.deepEqual(exported.sessions.find(item => item.session_id === session.session_id), terminal)
    await workspace.releaseEditing()
    workspaces.delete(workspace)
    entries.clear()
    const restored = new G11Workspace(storage)
    workspaces.add(restored)
    assert.equal(await restored.acquireEditing(), true)
    await restored.initialize(session.lecturer_id)
    assert.equal(await restored.restore(exported, false), 'restored')
    assert.deepEqual(await restored.readDurableSession(session.session_id), terminal)
    await restored.releaseEditing()
    workspaces.delete(restored)
    entries.clear()
  }
})

test('WP4-CR newer durable terminal decision cannot be overwritten by exact pending retry', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  failure = new Error('terminal failure')
  await assert.rejects(workflow.commitDecision(session.session_id, session.revision, ref, { status: 'approved' }, now))
  const pending = structuredClone(lastWrite)
  const changed = domain.recordSelectedFeedbackOutcome(session, 'assessment', 'other', 'newer', now)
  const competitor = domain.commitSelectedFeedbackDecision(changed, ref, { status: 'rejected', reasons: ['CONTENT_ERROR'] }, now)
  assert.ok(competitor.revision > pending.revision)
  entries.set(`g1.1::session::${session.session_id}`, structuredClone(competitor))
  failure = undefined
  await assert.rejects(workflow.retry())
  assert.deepEqual(await workspace.readDurableSession(session.session_id), competitor)
  assert.equal(competitor.events.filter(event => event.type === 'feedback_rejected').length, 1)
  assert.equal(workflow.hasPendingRecovery, true)
})

test('WP4-CR revised approval resolves only latest selected content and rejects stale decision references', () => {
  let session = baseline()
  for (const message of ['Earlier revision', '  Latest ✓  ']) {
    const draft = domain.currentSelectedFeedbackDraft(session)
    draft.feedback = { strengths: [{ message, evidence_segment_ids: ['s1'] }] }
    session = domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(session, draft, now), 'finalization_prepared', now)
  }
  session = ready(session)
  const preview = finalization.previewSelectedStudentContent(session)
  assert.equal(preview.artifact.revision, 2)
  const terminal = domain.commitSelectedFeedbackDecision(session, preview.artifact, { status: 'approved' }, now)
  assert.deepEqual(finalization.resolveApprovedStudentContent(terminal).sections, [
    { category: 'strengths', items: [{ message: '  Latest ✓  ', references: ['S1'] }] },
  ])
  assert.deepEqual(finalization.resolveApprovedStudentContent(terminal), preview.content)
  const student = JSON.stringify(preview.content)
  for (const excluded of ['Earlier revision', 'evidence_segment_ids', 's1', 'assessment', 'condition', 'generation_run_id', 'provenance']) {
    assert.equal(student.includes(excluded), false)
  }
  const stale = structuredClone(terminal)
  stale.feedback.review.selected_review.decision.artifact.revision = 1
  assert.throws(() => finalization.resolveApprovedStudentContent(stale))
})

test('WP4-CR stale applied approval over conflicting durable decision remains ineligible', async () => {
  const session = ready()
  const { workspace, workflow } = await workspaceFor(session)
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  const approved = domain.commitSelectedFeedbackDecision(session, ref, { status: 'approved' }, now)
  const rejected = domain.commitSelectedFeedbackDecision(session, ref, { status: 'rejected', reasons: ['CONTENT_ERROR'] }, now)
  workspace.markUnsaved(session.session_id, approved)
  entries.set(`g1.1::session::${session.session_id}`, structuredClone(rejected))
  assert.deepEqual(await workspace.load(session.session_id), approved)
  assert.deepEqual(await workspace.readDurableSession(session.session_id), rejected)
  await assert.rejects(workflow.approvedStudentContent(session.session_id))
  assert.deepEqual(await workspace.readDurableSession(session.session_id), rejected)
})

test('WP4-CR outdated final questionnaire cannot satisfy current checkpoint', () => {
  const first = ready()
  const draft = domain.currentSelectedFeedbackDraft(first)
  draft.feedback.strengths[0].message = 'Next checkpoint'
  let next = domain.checkpointSelectedFeedback(domain.updateSelectedFeedbackDraft(first, draft, now), 'finalization_prepared', now)
  next = domain.recordSelectedFeedbackOutcome(next, 'assessment', 'agree', undefined, now)
  next = domain.recordSelectedFeedbackOutcome(next, 'feedback', 'agree', undefined, now)
  assert.deepEqual(next.evaluations, first.evaluations)
  assert.ok(domain.selectedFeedbackFinalizationEligibility(next).common.includes('final_questionnaire_required'))
  const ref = domain.latestSelectedFeedbackCheckpoint(next).artifact
  for (const input of [{ status: 'approved' }, { status: 'rejected', reasons: ['CONTENT_ERROR'] }]) {
    assert.throws(() => domain.commitSelectedFeedbackDecision(next, ref, input, now))
  }
})

test('WP4-CR historical and noncomparable sources fail closed without invented provenance', () => {
  const source = createConfirmedSession()
  const pair = createPairArtifacts(source)
  pair['G1.1'].provenance.model_name = 'different-model'
  const noncomparable = confirmPair(source, pair)
  assert.deepEqual(domain.selectedFeedbackFinalizationEligibility(noncomparable).common, ['modern_review_required'])
  assert.throws(() => finalization.resolveApprovedStudentContent(noncomparable))
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session-1.1.0.json', import.meta.url), 'utf8'))
  const migrated = domain.migrateResearchSession(historical)
  assert.equal(migrated.feedback.format, 'legacy')
  assert.deepEqual(migrated.feedback.original, historical.feedback.original)
  assert.deepEqual(migrated.evaluations, historical.evaluations)
  assert.deepEqual(migrated.events, historical.events)
  assert.throws(() => finalization.resolveApprovedStudentContent(migrated))
})

test('WP4-CR successful rejection and dropped approval require exact durable verification', async () => {
  for (const decision of [{ status: 'rejected', reasons: ['OTHER'], explanation: 'Rejected' }, { status: 'approved' }]) {
    const session = ready()
    const { workspace, workflow } = await workspaceFor(session)
    const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
    let terminal
    if (decision.status === 'approved') {
      drop = true
      await assert.rejects(workflow.commitDecision(session.session_id, session.revision, ref, decision, now), /not verified/)
      terminal = structuredClone(lastWrite)
      assert.deepEqual(await workspace.readDurableSession(session.session_id), session)
      assert.deepEqual(await workflow.retry(), terminal)
    } else {
      terminal = await workflow.commitDecision(session.session_id, session.revision, ref, decision, now)
    }
    assert.deepEqual(await workspace.readDurableSession(session.session_id), terminal)
    assert.equal(terminal.events.filter(event => ['feedback_approved', 'feedback_rejected'].includes(event.type)).length, 1)
    assert.deepEqual(terminal.feedback.review.selected_review.decision, {
      ...decision, artifact: ref, timestamp: now,
      ...(decision.status === 'approved' ? { student_content_scope: 'annotated_reflection_and_feedback' } : {}),
    })
    await workspace.releaseEditing()
    workspaces.delete(workspace)
    entries.clear()
  }
})

test('WP4-CR2 terminal entry cannot coalesce a checkpoint, outcome or questionnaire resolution', () => {
  const previous = ready()
  const draft = domain.currentSelectedFeedbackDraft(previous)
  draft.feedback.strengths[0].message = 'A different checkpoint'
  const checkpoint = domain.checkpointSelectedFeedback(
    domain.updateSelectedFeedbackDraft(previous, draft, now), 'finalization_prepared', now,
  )
  const revised = ready(checkpoint)
  const newOutcome = domain.recordSelectedFeedbackOutcome(previous, 'assessment', 'other', 'Changed outcome', now)
  for (const source of [revised, newOutcome]) {
    const ref = domain.latestSelectedFeedbackCheckpoint(source).artifact
    const forged = domain.commitSelectedFeedbackDecision(source, ref, { status: 'approved' }, now)
    forged.revision = previous.revision + 1
    assert.doesNotThrow(() => domain.parseResearchSession(forged))
    assert.throws(() => domain.assertResearchSessionTransition(previous, forged), /isolated decision/)
  }

  let draftFinal = baseline()
  draftFinal = domain.recordSelectedFeedbackOutcome(draftFinal, 'assessment', 'agree', undefined, now)
  draftFinal = domain.recordSelectedFeedbackOutcome(draftFinal, 'feedback', 'agree', undefined, now)
  const ref = domain.latestSelectedFeedbackCheckpoint(draftFinal).artifact
  const evaluation = {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status: 'draft', artifact: ref, timestamp: now,
  }
  draftFinal = domain.recordEvaluation(draftFinal, evaluation, now, 'draft')
  const resolved = domain.recordEvaluation(draftFinal, { ...evaluation, status: 'skipped' }, now, 'skipped')
  const forged = domain.commitSelectedFeedbackDecision(resolved, ref, { status: 'approved' }, now)
  forged.revision = draftFinal.revision + 1
  assert.doesNotThrow(() => domain.parseResearchSession(forged))
  assert.throws(() => domain.assertResearchSessionTransition(draftFinal, forged))
})

test('WP4-CR2 terminal entry cannot simultaneously change selection, analytics or an original', () => {
  const pair = confirmPair(createConfirmedSession())
  const assigned = domain.skipPairedFeedbackEvaluation(domain.initializeFeedbackReview(pair, now, () => 0), now)
  function selected(label) {
    let session = domain.selectFeedbackCandidate(assigned, label, now)
    const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
    session = domain.recordEvaluation(session, {
      questionnaire_id: 'feedback_baseline', questionnaire_version: '1.0.0',
      status: 'skipped', artifact, timestamp: now,
    }, now, 'skipped')
    return ready(session)
  }
  const previous = selected('A')
  const alternative = selected('B')
  const differentSelection = domain.commitSelectedFeedbackDecision(alternative,
    domain.latestSelectedFeedbackCheckpoint(alternative).artifact, { status: 'approved' }, now)
  differentSelection.revision = previous.revision + 1
  assert.doesNotThrow(() => domain.parseResearchSession(differentSelection))
  assert.throws(() => domain.assertResearchSessionTransition(previous, differentSelection), /append-only|selection|isolated/i)

  const ref = domain.latestSelectedFeedbackCheckpoint(previous).artifact
  const terminal = domain.commitSelectedFeedbackDecision(previous, ref, { status: 'approved' }, now)
  const changedAnalytics = structuredClone(terminal)
  changedAnalytics.analytics.reviewed.segments[0].scope_explanation = 'Changed confirmed analytics'
  assert.doesNotThrow(() => domain.parseResearchSession(changedAnalytics))
  assert.throws(() => domain.assertResearchSessionTransition(previous, changedAnalytics), /analytics|isolated/i)

  const changedOriginal = structuredClone(terminal)
  const unselected = ref.condition === 'G1' ? 'G1.1' : 'G1'
  changedOriginal.feedback.conditions[unselected].original.output.feedback.strengths[0].message += ' changed'
  assert.doesNotThrow(() => domain.parseResearchSession(changedOriginal))
  assert.throws(() => domain.assertResearchSessionTransition(previous, changedOriginal), /original|isolated/i)
})

test('WP4-CR2 approved and rejected sessions reject all terminal mutation paths', () => {
  const session = ready()
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  for (const input of [{ status: 'approved' }, { status: 'rejected', reasons: ['CONTENT_ERROR'] }]) {
    const terminal = domain.commitSelectedFeedbackDecision(session, ref, input, now)
    const otherLabel = terminal.feedback.review.selection.label === 'A' ? 'B' : 'A'
    const draft = domain.currentSelectedFeedbackDraft(terminal)
    draft.feedback.strengths[0].message = 'Cannot mutate terminal content'
    const evaluation = terminal.evaluations.find(item => item.questionnaire_id === 'feedback_final')
    for (const action of [
      () => domain.updateSelectedFeedbackDraft(terminal, draft, now),
      () => domain.resetSelectedFeedbackComponent(terminal, 'assessment', now),
      () => domain.resetSelectedFeedbackComponent(terminal, 'feedback', now),
      () => domain.checkpointSelectedFeedback(terminal, 'field_blur', now),
      () => domain.selectFeedbackCandidate(terminal, otherLabel, now),
      () => domain.updatePairedFeedbackEvaluationDraft(terminal, { preference: 'A' }, now),
      () => domain.recordEvaluation(terminal, evaluation, now),
      () => domain.recordSelectedFeedbackOutcome(terminal, 'assessment', 'other', 'Changed', now),
      () => domain.commitSelectedFeedbackDecision(terminal, ref, input, now),
    ]) assert.throws(action)
    const forged = structuredClone(terminal)
    forged.revision++
    forged.updated_at = '2026-12-03T10:00:00.000Z'
    assert.doesNotThrow(() => domain.parseResearchSession(forged))
    assert.throws(() => domain.assertResearchSessionTransition(terminal, forged), /read-only/)
  }
})

test('WP4-CR2 historical terminal restore preserves opaque feedback but export fails closed', async () => {
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session.json', import.meta.url), 'utf8'))
  for (const artifact of [historical.analytics.original, historical.analytics.reviewed]) {
    artifact.metadata.model_identifier = 'gemini-3.5-flash-lite'
    artifact.metadata.prompt_version = '1.0.0'
  }
  assert.equal(historical.stage, 'approved')
  const exported = {
    kind: 'prebi_workspace_export', schema_version: historical.schema_version, exported_at: now,
    lecturer_id: historical.lecturer_id, application_version: 'test', sessions: [historical],
  }
  const migrated = domain.migrateWorkspaceExport(exported).sessions[0]
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(historical.lecturer_id)
  assert.equal(await workspace.restore(exported, false), 'restored')
  assert.deepEqual(await workspace.readDurableSession(historical.session_id), migrated)
  assert.deepEqual(migrated.events, historical.events)
  assert.deepEqual(migrated.evaluations, historical.evaluations)
  assert.deepEqual(migrated.feedback, { ...historical.feedback, format: 'legacy' })
  assert.throws(() => finalization.resolveApprovedStudentContent(migrated))
  for (const emergency of [false, true]) {
    await assert.rejects(workspace.exportWorkspace([], emergency), /feedback\.original/)
    assert.deepEqual(await workspace.readDurableSession(historical.session_id), migrated)
  }
})

test('WP4-CR2 interrupted atomic restore does not grant eligibility before durable replacement', async () => {
  const session = ready()
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  const candidate = domain.commitSelectedFeedbackDecision(session, ref, { status: 'approved' }, now)
  const source = await workspaceFor(candidate)
  const exported = await source.workspace.exportWorkspace()
  await source.workspace.releaseEditing()
  workspaces.delete(source.workspace)
  entries.clear()

  let unblock
  let started
  let attempts = 0
  const entered = new Promise(resolve => { started = resolve })
  const interrupted = new Promise(resolve => { unblock = resolve })
  const targetStorage = {
    ...storage,
    async replaceSessions(prefix, replacements) {
      if (++attempts === 1) {
        const staged = structuredClone(replacements)
        assert.ok(staged.some(entry => entry.key === `g1.1::session::${session.session_id}`))
        started()
        await interrupted
        throw new Error('synthetic atomic transaction abort')
      }
      return storage.replaceSessions(prefix, replacements)
    },
  }
  const target = new G11Workspace(targetStorage)
  workspaces.add(target)
  assert.equal(await target.acquireEditing(), true)
  await target.initialize(session.lecturer_id)
  const workflow = createFeedbackReviewWorkflow(target, {
    currentSessionId: () => session.session_id, currentLecturerId: () => session.lecturer_id,
    hasResearchConsent: () => true, flushPendingAutosave: async () => {},
  })
  const restoring = target.restore(exported, false)
  await entered
  assert.equal(await target.readDurableSession(session.session_id), undefined)
  await assert.rejects(workflow.approvedStudentContent(session.session_id))
  unblock()
  await assert.rejects(restoring, /transaction abort/)
  assert.equal(await target.readDurableSession(session.session_id), undefined)
  await assert.rejects(workflow.approvedStudentContent(session.session_id))
  assert.equal(await target.restore(exported, false), 'restored')
  assert.deepEqual(await target.readDurableSession(session.session_id), candidate)
  assert.deepEqual(await workflow.approvedStudentContent(session.session_id), finalization.resolveApprovedStudentContent(candidate))
})

test('WP4-CR2 saved-state durable mismatch blocks approved disclosure', async () => {
  const session = ready()
  const ref = domain.latestSelectedFeedbackCheckpoint(session).artifact
  const approved = domain.commitSelectedFeedbackDecision(session, ref, { status: 'approved' }, now)
  const rejected = domain.commitSelectedFeedbackDecision(session, ref, { status: 'rejected', reasons: ['CONTENT_ERROR'] }, now)
  const { workspace, workflow } = await workspaceFor(approved)
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
  const key = `g1.1::session::${session.session_id}`
  afterRead = readKey => {
    if (readKey !== key) return
    afterRead = undefined
    entries.set(key, structuredClone(rejected))
  }
  await assert.rejects(workflow.approvedStudentContent(session.session_id), /overlay|predecessor/i)
  assert.equal(workspace.persistenceState(session.session_id), 'saved')
  assert.deepEqual(await workspace.readDurableSession(session.session_id), rejected)
})
