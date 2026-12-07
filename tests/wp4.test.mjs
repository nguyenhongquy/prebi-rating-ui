import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { afterEach } from 'node:test'
import { confirmPair, createConfirmedSession, now } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const finalization = require(process.env.PREBI_FEEDBACK_FINALIZATION_MODULE)
const { G11Workspace } = require(process.env.PREBI_G11_WORKSPACE_MODULE)
const { createFeedbackReviewWorkflow } = require(process.env.PREBI_FEEDBACK_REVIEW_WORKFLOW_MODULE)

const entries = new Map()
const workspaces = new Set()
let failure
let drop = false
let held = false
let lastWrite
let afterWrite
const storage = {
  async readSession(key) { return structuredClone(entries.get(key)) },
  async writeSession(key, value) {
    if (key.startsWith('g1.1::session::')) lastWrite = structuredClone(value)
    if (failure) throw failure
    if (!drop) entries.set(key, structuredClone(value))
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

async function workspaceFor(session) {
  const workspace = new G11Workspace(storage)
  workspaces.add(workspace)
  assert.equal(await workspace.acquireEditing(), true)
  await workspace.initialize(session.lecturer_id)
  await workspace.save(session)
  let consent = true
  let current = session.session_id
  const workflow = createFeedbackReviewWorkflow(workspace, {
    currentSessionId: () => current,
    currentLecturerId: () => session.lecturer_id,
    hasResearchConsent: () => consent,
    flushPendingAutosave: async () => {},
  })
  return { workspace, workflow, setConsent(value) { consent = value }, setCurrent(value) { current = value } }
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
  assert.equal(finalization.previewSelectedStudentContent(prepared).content[0].messages[0], '  Präzise Rückmeldung  ')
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
  assert.deepEqual(finalization.resolveApprovedStudentContent(approved), [
    { category: 'strengths', messages: ['  Unicode ✓  ', '  Unicode ✓  '] },
    { category: 'suggestions', messages: ['Next step'] },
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
  setCurrent(session.session_id)
  assert.deepEqual(await workflow.retry(), candidate)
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
  assert.equal((await workflow.previewFinalization(session.session_id)).content[0].messages[0], 'Pending edit')
})
