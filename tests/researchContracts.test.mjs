import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { confirmPair, createConfirmedSession, createPairArtifacts, now as pairedNow } from './feedbackTestUtils.mjs'

const require = createRequire(import.meta.url)
const domain = require(process.env.PREBI_RESEARCH_CONTRACTS_MODULE || './dist/researchContracts.js')
const feedbackContracts = require(process.env.PREBI_FEEDBACK_CONTRACTS_MODULE)
const { defaultFeedbackLetterConfiguration, parseFeedbackLetterConfiguration } = require(`${process.env.PREBI_RESEARCH_CONTRACTS_MODULE.slice(0, process.env.PREBI_RESEARCH_CONTRACTS_MODULE.lastIndexOf('/') + 1)}feedbackLetterConfiguration.js`)
const Ajv = require('ajv')
const addFormats = require('ajv-formats')

const now = '2026-11-29T14:22:00.000Z'

test('standard workspace import rejects the demo backup envelope', () => {
  assert.throws(() => domain.parseWorkspaceExport({
    kind: 'prebi_demo_backup', version: '0.1',
    warning: 'SYNTHETISCH - KEINE FORSCHUNGSDATEN', workspace: {},
  }))
})

test('WP3 schema and runtime agree on plain-text configuration boundaries and shape', () => {
  const schema = JSON.parse(readFileSync(new URL('../schemas/g1.1/workspace-export-1.5.0.schema.json', import.meta.url), 'utf8'))
  const ajv = new Ajv({ allErrors: true })
  addFormats(ajv)
  const validate = ajv.compile(schema)
  const base = {
    kind: 'prebi_workspace_export', schema_version: '1.5.0', exported_at: now,
    lecturer_id: 'L03', application_version: 'test', sessions: [],
    letter_configuration: defaultFeedbackLetterConfiguration(),
  }
  const configs = [
    [base.letter_configuration, true],
    [{ ...base.letter_configuration, title: '😀'.repeat(120), salutation: '', introduction: 'a\nb' }, true],
    [{ ...base.letter_configuration, title: '😀'.repeat(121) }, false],
    [{ ...base.letter_configuration, title: '\t \n' }, false],
    [{ ...base.letter_configuration, reflection_heading: '' }, false],
    [{ ...base.letter_configuration, section_headings: { ...base.letter_configuration.section_headings, weaknesses: ' '.repeat(2) } }, false],
    [{ ...base.letter_configuration, section_headings: { ...base.letter_configuration.section_headings, suggestions: '😀'.repeat(121) } }, false],
    [{ ...base.letter_configuration, salutation: 'a'.repeat(201) }, false],
    [{ ...base.letter_configuration, introduction: 'a'.repeat(2001) }, false],
    [{ ...base.letter_configuration, closing: 'a'.repeat(1001) }, false],
    [{ ...base.letter_configuration, signature: 'a'.repeat(501) }, false],
    [{ ...base.letter_configuration, title: 'x\u0000y' }, false],
    [{ ...base.letter_configuration, title: '<script>bad</script>' }, false],
    [{ ...base.letter_configuration, signature: null }, false],
    [{ ...base.letter_configuration, extra: 'unexpected' }, false],
    [{ ...base.letter_configuration, section_headings: { strengths: 'a', weaknesses: 'b' } }, false],
  ]
  for (const [configuration, expected] of configs) {
    assert.equal(validate({ ...base, letter_configuration: configuration }), expected, JSON.stringify(validate.errors))
    if (expected) assert.deepEqual(parseFeedbackLetterConfiguration(configuration), configuration)
    else assert.throws(() => parseFeedbackLetterConfiguration(configuration), /Briefkonfiguration/)
  }
  const missing = { ...base }
  delete missing.letter_configuration
  assert.throws(() => domain.parseWorkspaceExport(missing), /Invalid workspace export/)
  assert.throws(() => domain.migrateWorkspaceExport({ ...base, letter_configuration: null }), /Invalid workspace export/)
  const { salutation: _salutation, ...missingSalutation } = base.letter_configuration
  assert.equal(validate({ ...base, letter_configuration: missingSalutation }), false)
  assert.throws(() => parseFeedbackLetterConfiguration(missingSalutation), /Briefkonfiguration/)
})

test('WP3 migrates each historical workspace only after validating its source version', () => {
  for (const version of ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0']) {
    const historical = {
      kind: 'prebi_workspace_export', schema_version: version, exported_at: now,
      lecturer_id: 'L03', application_version: 'test', sessions: [],
    }
    const migrated = domain.migrateWorkspaceExport(historical)
    assert.equal(migrated.schema_version, '1.5.0')
    assert.deepEqual(migrated.letter_configuration, defaultFeedbackLetterConfiguration())
    assert.deepEqual(domain.migrateWorkspaceExport(migrated), migrated)
    assert.throws(() => domain.migrateWorkspaceExport({ ...historical, letter_configuration: {} }), /Invalid workspace export/)
  }
})

// ============================================================================
// Helpers
// ============================================================================

function createValidReflection(overrides = {}) {
  return {
    reflection_label: 'R001',
    prepared_text: 'Während meines Unterrichts habe ich beobachtet, dass...',
    ...overrides,
  }
}

function createValidBundle(reflections = [createValidReflection()], overrides = {}) {
  const bundleId = randomUUID()
  return {
    kind: 'prebi_reflection_bundle',
    schema_version: '1.0.0',
    bundle_id: bundleId,
    created_at: now,
    reflections: reflections.map(r => ({
      reflection_id: randomUUID(),
      ...r,
    })),
    ...overrides,
  }
}

function createValidSession(overrides = {}) {
  const bundleId = randomUUID()
  const reflectionId = randomUUID()
  const session = {
    kind: 'prebi_research_session',
    schema_version: '1.0.0',
    session_id: randomUUID(),
    lecturer_id: 'L03',
    bundle_id: bundleId,
    reflection_id: reflectionId,
    reflection_label: 'R001',
    prepared_text: 'Während meines Unterrichts...',
    revision: 0,
    created_at: now,
    updated_at: now,
    stage: 'prepared',
    analytics: null,
    feedback: null,
    evaluations: [],
    events: [],
    ...overrides,
  }
  if (session.analytics && typeof session.analytics.original === 'object') {
    const original = session.analytics.original
    if (!('state' in original)) {
      session.analytics.original = {
        document_id: session.reflection_id,
        original_text: session.prepared_text,
        document_text: session.prepared_text,
        segments: [{
          segment_id: 's1',
          text: session.prepared_text,
          char_offset_start: 0,
          char_offset_end: session.prepared_text.length,
          order: 0,
          scope: 'in_scope',
          scope_confidence: 'confirmed',
          scope_explanation: null,
          boundary_uncertainty: null,
          process_labels: [],
          edit_history: [],
        }],
        state: 'original',
        metadata: {
          schema_version: '1.0.0',
          codebook_version: '0.2.0',
          prompt_version: '1.1.0',
          model_identifier: 'test-model',
          analysis_timestamp: now,
        },
        next_segment_number: 2,
      }
    }
  }
  if (session.analytics) {
    session.analytics.source_commit ??= '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98'
  }
  return session
}

function createValidExport(sessions = [createValidSession()], overrides = {}) {
  return {
    kind: 'prebi_workspace_export',
    schema_version: '1.0.0',
    exported_at: now,
    lecturer_id: 'L03',
    application_version: '0.1.0',
    sessions,
    ...overrides,
  }
}

function appendResearchEvent(session, type, details, timestamp = pairedNow) {
  session.events.push({
    sequence: session.events.at(-1).sequence + 1,
    timestamp,
    type,
    details,
  })
}

function createModernReviewSession(condition = 'G1') {
  const session = confirmPair(createConfirmedSession())
  const displayOrder = { A: 'G1', B: 'G1.1' }
  const review = {
    protocol_id: 'm8_paired_feedback_review',
    protocol_version: '1.0.0',
    display_order: displayOrder,
    assigned_at: pairedNow,
  }
  session.feedback.review = review
  appendResearchEvent(session, 'feedback_comparison_assigned', { display_order: displayOrder })

  review.paired_evaluation = { status: 'skipped', skipped_at: pairedNow }
  appendResearchEvent(session, 'paired_feedback_evaluation_resolved', { status: 'skipped' })

  const selectedOriginal = session.feedback.conditions[condition].original
  const selectedRunId = selectedOriginal.provenance.run_id
  review.selection = {
    label: condition === 'G1' ? 'A' : 'B',
    condition,
    generation_run_id: selectedRunId,
    selected_at: pairedNow,
  }
  appendResearchEvent(session, 'feedback_condition_selected', {
    label: review.selection.label,
    condition,
    generation_run_id: selectedRunId,
  })

  const draft = feedbackContracts.projectEditableFeedbackContent(selectedOriginal)
  review.selected_review = {
    draft,
    revisions: [
      { revision: 1, timestamp: pairedNow, trigger: 'field_blur', feedback: structuredClone(draft) },
      { revision: 2, timestamp: pairedNow, trigger: 'field_blur', feedback: structuredClone(draft) },
    ],
    baseline_reference: {
      type: 'feedback',
      condition,
      generation_run_id: selectedRunId,
      revision: 0,
    },
  }
  session.evaluations.push({
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: structuredClone(review.selected_review.baseline_reference),
    timestamp: pairedNow,
  })
  appendResearchEvent(session, 'evaluation_skipped', {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    artifact: structuredClone(review.selected_review.baseline_reference),
  })
  return domain.parseResearchSession(session)
}

function createSelectedPreBaselineSession() {
  const session = createModernReviewSession()
  const selectedReview = session.feedback.review.selected_review
  delete selectedReview.baseline_reference
  selectedReview.revisions = []
  selectedReview.draft = feedbackContracts.projectEditableFeedbackContent(
    session.feedback.conditions.G1.original,
  )
  session.evaluations = session.evaluations.filter(item => item.questionnaire_id !== 'feedback_baseline')
  session.events = session.events.filter(event => event.type !== 'evaluation_skipped')
  session.events.forEach((event, index) => { event.sequence = index + 1 })
  return domain.parseResearchSession(session)
}

function selectedReference(session, revision) {
  const selection = session.feedback.review.selection
  return {
    type: 'feedback',
    condition: selection.condition,
    generation_run_id: selection.generation_run_id,
    revision,
  }
}

function createReviewAtCheckpoint(session, revision) {
  const selectedReview = session.feedback.review.selected_review
  selectedReview.revisions = selectedReview.revisions.filter(item => item.revision <= revision)
  selectedReview.draft = structuredClone(selectedReview.revisions.at(-1)?.feedback
    ?? feedbackContracts.projectEditableFeedbackContent(session.feedback.conditions.G1.original))
  return domain.parseResearchSession(session)
}

function appendSelectedCheckpoint(session, timestamp = '2026-12-01T10:00:01.000Z') {
  const next = structuredClone(session)
  const selectedReview = next.feedback.review.selected_review
  const revision = (selectedReview.revisions.at(-1)?.revision ?? 0) + 1
  const feedback = structuredClone(selectedReview.draft)
  feedback.assessment.component_assessments[0].justification = `Checkpoint ${revision}`
  selectedReview.draft = structuredClone(feedback)
  selectedReview.revisions.push({ revision, timestamp, trigger: 'field_blur', feedback })
  next.events.push({
    sequence: next.events.at(-1).sequence + 1,
    timestamp,
    type: 'feedback_revision_recorded',
    details: { feedback_revision: revision, trigger: 'field_blur' },
  })
  next.revision++
  next.updated_at = timestamp
  return domain.parseResearchSession(next)
}

function createTerminalSession(status = 'approved', { reasons = ['PEDAGOGICAL_FIT'], explanation } = {}) {
  let session = createModernReviewSession()
  const reference = selectedReference(session, 2)
  session = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: reference,
    timestamp: pairedNow,
  }, pairedNow, 'skipped')
  const selectedReview = session.feedback.review.selected_review
  if (status === 'approved') {
    selectedReview.draft.feedback = {
      strengths: [{ message: 'Synthetic approval feedback.', evidence_segment_ids: [] }],
    }
  } else {
    selectedReview.draft.feedback = { strengths: [{ message: '' }] }
  }
  selectedReview.revisions.at(-1).feedback = structuredClone(selectedReview.draft)
  selectedReview.finalization = {
    assessment: { outcome: 'agree', artifact: reference, timestamp: pairedNow },
    feedback: { outcome: 'other', artifact: reference, timestamp: pairedNow },
  }
  selectedReview.decision = status === 'approved'
    ? { status, artifact: reference, timestamp: pairedNow, student_content_scope: 'annotated_reflection_and_feedback' }
    : { status, artifact: reference, timestamp: pairedNow, reasons, ...(explanation === undefined ? {} : { explanation }) }
  session.stage = status === 'approved' ? 'approved' : 'feedback_rejected'
  session.revision++
  session.updated_at = pairedNow
  appendResearchEvent(session, status === 'approved' ? 'feedback_approved' : 'feedback_rejected', {
    feedback_revision: reference.revision,
    condition: reference.condition,
    generation_run_id: reference.generation_run_id,
    artifact: reference,
    ...(status === 'rejected' ? { reason_codes: reasons } : {}),
  })
  return domain.parseResearchSession(session)
}

function createWorkspaceExport(sessions) {
  return {
    kind: 'prebi_workspace_export',
    schema_version: '1.4.0',
    exported_at: pairedNow,
    lecturer_id: sessions[0].lecturer_id,
    application_version: 'synthetic-test',
    sessions,
  }
}

// ============================================================================
// ReflectionBundle Tests
// ============================================================================

test('ReflectionBundle: Valid bundle with single reflection', () => {
  const bundle = createValidBundle()
  const parsed = domain.parseReflectionBundle(bundle)
  
  assert.strictEqual(parsed.kind, 'prebi_reflection_bundle')
  assert.strictEqual(parsed.schema_version, '1.0.0')
  assert.strictEqual(parsed.reflections.length, 1)
  assert.match(parsed.reflections[0].reflection_label, /^R\d{3,}$/)
})

test('ReflectionBundle: Multiple reflections with unique IDs and labels', () => {
  const reflections = [
    createValidReflection({ reflection_label: 'R001', prepared_text: 'Text 1' }),
    createValidReflection({ reflection_label: 'R002', prepared_text: 'Text 2' }),
    createValidReflection({ reflection_label: 'R003', prepared_text: 'Text 3' }),
  ]
  const bundle = createValidBundle(reflections)
  const parsed = domain.parseReflectionBundle(bundle)
  
  assert.strictEqual(parsed.reflections.length, 3)
  const ids = new Set(parsed.reflections.map(r => r.reflection_id))
  assert.strictEqual(ids.size, 3)
  const labels = new Set(parsed.reflections.map(r => r.reflection_label))
  assert.strictEqual(labels.size, 3)
})

test('ReflectionBundle: Exact Unicode and whitespace preservation', () => {
  const text = 'Text with\ttabs\nand\r\nnewlines and émojis 🎓'
  const bundle = createValidBundle([createValidReflection({ prepared_text: text })])
  const parsed = domain.parseReflectionBundle(bundle)
  
  assert.strictEqual(parsed.reflections[0].prepared_text, text)
})

test('ReflectionBundle: Reject duplicate reflection IDs', () => {
  const id = randomUUID()
  const bundle = createValidBundle([
    createValidReflection({ reflection_label: 'R001' }),
    createValidReflection({ reflection_label: 'R002' }),
  ])
  bundle.reflections[1].reflection_id = bundle.reflections[0].reflection_id
  
  assert.throws(() => domain.parseReflectionBundle(bundle), /unique/)
})

test('ReflectionBundle: Reject duplicate reflection labels', () => {
  const bundle = createValidBundle([
    createValidReflection({ reflection_label: 'R001' }),
    createValidReflection({ reflection_label: 'R001' }),
  ])
  
  assert.throws(() => domain.parseReflectionBundle(bundle), /unique/)
})

test('ReflectionBundle: Reject blank prepared text', () => {
  const bundle = createValidBundle([createValidReflection({ prepared_text: '   \n\t  ' })])
  
  assert.throws(() => domain.parseReflectionBundle(bundle), /blank/)
})

test('ReflectionBundle: Reject unsupported schema versions', () => {
  const bundle = createValidBundle()
  bundle.schema_version = '2.0.0'
  
  assert.throws(() => domain.parseReflectionBundle(bundle))
})

test('ReflectionBundle: Round-trip through JSON serialization', () => {
  const original = createValidBundle([
    createValidReflection({ reflection_label: 'R001', prepared_text: 'First' }),
    createValidReflection({ reflection_label: 'R002', prepared_text: 'Second' }),
  ])
  
  const serialized = JSON.stringify(original)
  const deserialized = JSON.parse(serialized)
  const parsed = domain.parseReflectionBundle(deserialized)
  
  assert.deepStrictEqual(parsed, original)
})

// ============================================================================
// ResearchSession Tests
// ============================================================================

test('ResearchSession: Valid empty prepared session', () => {
  const session = createValidSession()
  const parsed = domain.parseResearchSession(session)
  
  assert.strictEqual(parsed.kind, 'prebi_research_session')
  assert.strictEqual(parsed.schema_version, '1.0.0')
  assert.strictEqual(parsed.stage, 'prepared')
  assert.strictEqual(parsed.revision, 0)
})

test('ResearchSession: Session with analytics', () => {
  const session = createValidSession({
    stage: 'analytics_review',
    analytics: {
      original: { segments: [] },
      source_schema_version: '1.0.0',
      source_model_version: 'codebook-1.2.0',
    },
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.stage, 'analytics_review')
  assert.strictEqual(parsed.analytics?.original.segments.length, 1)
})

test('ResearchSession: Analytics confirmation locks feedback', () => {
  const session = createValidSession({
    stage: 'analytics_confirmed',
    analytics: {
      original: {},
      confirmed_at: now,
      locked_at: now,
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.analytics?.locked_at, now)
})

test('ResearchSession: Analytics rejection prevents feedback', () => {
  const session = createValidSession({
    stage: 'analytics_rejected',
    analytics: {
      original: {},
      rejection: {
        timestamp: now,
        explanation: 'Poor segmentation',
      },
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.analytics?.rejection?.timestamp, now)
})

test('ResearchSession: Feedback with revision history', () => {
  const session = createValidSession({
    stage: 'feedback_review',
    analytics: {
      original: {},
      confirmed_at: now,
      locked_at: now,
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
    feedback: {
      original: { text: 'Generated feedback' },
      draft: { text: 'Edited feedback' },
      revisions: [
        {
          revision: 1,
          timestamp: now,
          trigger: 'field_blur',
          feedback: { text: 'First revision' },
        },
        {
          revision: 2,
          timestamp: now,
          trigger: 'item_added',
          feedback: { text: 'Second revision' },
        },
      ],
    },
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.feedback?.revisions?.length, 2)
  assert.strictEqual(parsed.feedback?.revisions?.[0].revision, 1)
})

test('ResearchSession: Approved feedback with revision reference', () => {
  const session = createValidSession({
    stage: 'approved',
    analytics: {
      original: {},
      confirmed_at: now,
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
    feedback: {
      original: {},
      approval: {
        timestamp: now,
        feedback_revision: 2,
      },
    },
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.feedback?.approval?.feedback_revision, 2)
})

test('ResearchSession: Feedback rejection with reasons', () => {
  const session = createValidSession({
    stage: 'feedback_rejected',
    analytics: {
      original: {},
      confirmed_at: now,
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
    feedback: {
      original: {},
      rejection: {
        timestamp: now,
        reasons: ['Inhaltlich fehlerhaft', 'Zu allgemein oder wenig hilfreich'],
        feedback_revision: 0,
        explanation: 'Multiple quality issues',
      },
    },
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.feedback?.rejection?.reasons.length, 2)
})

test('ResearchSession: Evaluations with artifact references', () => {
  const session = createValidSession({
    stage: 'approved',
    analytics: {
      original: {},
      confirmed_at: now,
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
    feedback: {
      original: {},
      approval: { timestamp: now, feedback_revision: 0 },
    },
    evaluations: [
      {
        questionnaire_id: 'analytics_review',
        questionnaire_version: '1.0.0',
        status: 'submitted',
        artifact: { type: 'analytics', revision: 0 },
        timestamp: now,
        responses: {
          segmentation_quality: 4,
          classification_quality: 3,
          comment: 'Good overall',
        },
      },
      {
        questionnaire_id: 'feedback_baseline',
        questionnaire_version: '1.0.0',
        status: 'submitted',
        artifact: { type: 'feedback', revision: 0 },
        timestamp: now,
        responses: { overall_quality: 4 },
      },
      {
        questionnaire_id: 'feedback_final',
        questionnaire_version: '1.0.0',
        status: 'submitted',
        artifact: { type: 'feedback', revision: 0 },
        timestamp: now,
        responses: { overall_quality: 5, satisfaction: 5 },
      },
    ],
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.evaluations.length, 3)
})

test('ResearchSession: Semantic research events with monotonic sequences', () => {
  const session = createValidSession({
    events: [
      { sequence: 1, timestamp: now, type: 'reflection_prepared', details: { preparation_method: 'manual' } },
      { sequence: 2, timestamp: now, type: 'analytics_requested', details: { attempt_id: 'a1' } },
      { sequence: 3, timestamp: now, type: 'analytics_succeeded', details: { attempt_id: 'a1' } },
      { sequence: 4, timestamp: now, type: 'analytics_confirmed' },
      { sequence: 5, timestamp: now, type: 'feedback_requested', details: { attempt_id: 'f1', confirmed_analytics_reference: { type: 'analytics', revision: 0, state: 'confirmed', confirmed_at: now } } },
    ],
  })
  
  const parsed = domain.parseResearchSession(session)
  assert.strictEqual(parsed.events.length, 5)
  assert.strictEqual(parsed.events[0].sequence, 1)
})

test('ResearchSession: Reject duplicate event sequences', () => {
  const session = createValidSession({
    events: [
      { sequence: 1, timestamp: now, type: 'reflection_prepared' },
      { sequence: 1, timestamp: now, type: 'analytics_requested' },
    ],
  })
  
  assert.throws(() => domain.parseResearchSession(session), /sequence/)
})

test('ResearchSession: Reject non-monotonic event sequences', () => {
  const session = createValidSession({
    events: [
      { sequence: 1, timestamp: now, type: 'reflection_prepared' },
      { sequence: 3, timestamp: now, type: 'analytics_requested' },
      { sequence: 2, timestamp: now, type: 'analytics_succeeded' },
    ],
  })
  
  assert.throws(() => domain.parseResearchSession(session), /monotonically/)
})

test('ResearchSession: Reject feedback without confirmed analytics', () => {
  const session = createValidSession({
    stage: 'feedback_review',
    analytics: {
      original: {},
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
    feedback: { original: {} },
  })
  
  assert.throws(() => domain.parseResearchSession(session), /analytics/)
})

test('ResearchSession: Round-trip through JSON serialization', () => {
  const original = createValidSession({
    revision: 5,
    stage: 'approved',
    analytics: {
      original: { test: true },
      confirmed_at: now,
      source_schema_version: '1.0.0',
      source_model_version: 'v1',
    },
    feedback: {
      original: { text: 'Feedback' },
      approval: { timestamp: now, feedback_revision: 1 },
    },
  })
  
  const serialized = JSON.stringify(original)
  const deserialized = JSON.parse(serialized)
  const parsed = domain.parseResearchSession(deserialized)
  
  assert.deepStrictEqual(parsed, original)
})

// ============================================================================
// WorkspaceExport Tests
// ============================================================================

test('WorkspaceExport: Valid export with single session', () => {
  const exp = createValidExport()
  const parsed = domain.parseWorkspaceExport(exp)
  
  assert.strictEqual(parsed.kind, 'prebi_workspace_export')
  assert.strictEqual(parsed.schema_version, '1.0.0')
  assert.strictEqual(parsed.sessions.length, 1)
})

test('WorkspaceExport: Multiple sessions with unique lecturer-reflection pairs', () => {
  const bundleId = randomUUID()
  const sessions = [
    createValidSession({ lecturer_id: 'L03', bundle_id: bundleId, reflection_id: randomUUID() }),
    createValidSession({ lecturer_id: 'L03', bundle_id: bundleId, reflection_id: randomUUID() }),
    createValidSession({ lecturer_id: 'L03', bundle_id: bundleId, reflection_id: randomUUID() }),
  ]
  
  const exp = createValidExport(sessions)
  const parsed = domain.parseWorkspaceExport(exp)
  
  assert.strictEqual(parsed.sessions.length, 3)
})

test('WorkspaceExport: accepts distinct legacy reflections with the same bundle label and timestamp', () => {
  const bundleId = randomUUID()
  const sessions = [
    createValidSession({
      bundle_id: bundleId,
      reflection_id: randomUUID(),
      reflection_label: 'R001',
      created_at: now,
    }),
    createValidSession({
      bundle_id: bundleId,
      reflection_id: randomUUID(),
      reflection_label: 'R001',
      created_at: now,
    }),
  ]

  const parsed = domain.parseWorkspaceExport(createValidExport(sessions))
  assert.equal(parsed.sessions.length, 2)
  assert.deepEqual(parsed.sessions.map(session => session.reflection_label), ['R001', 'R001'])
})

test('WorkspaceExport: Reject duplicate lecturer-reflection pairs', () => {
  const bundleId = randomUUID()
  const reflectionId = randomUUID()
  const sessions = [
    createValidSession({ lecturer_id: 'L03', bundle_id: bundleId, reflection_id: reflectionId }),
    createValidSession({ lecturer_id: 'L03', bundle_id: bundleId, reflection_id: reflectionId }),
  ]
  
  const exp = createValidExport(sessions)
  
  assert.throws(() => domain.parseWorkspaceExport(exp), /Duplicate/)
})

test('WorkspaceExport: Reject sessions with different lecturer IDs', () => {
  const sessions = [
    createValidSession({ lecturer_id: 'L03' }),
    createValidSession({ lecturer_id: 'L04' }),
  ]
  
  const exp = createValidExport(sessions, { lecturer_id: 'L03' })
  
  assert.throws(() => domain.parseWorkspaceExport(exp), /lecturer_id/)
})

test('WorkspaceExport: Round-trip with complex sessions', () => {
  const bundleId = randomUUID()
  const sessions = [
    createValidSession({ lecturer_id: 'L03', bundle_id: bundleId, reflection_id: randomUUID() }),
    createValidSession({
      lecturer_id: 'L03',
      bundle_id: bundleId,
      reflection_id: randomUUID(),
      stage: 'approved',
      analytics: {
        original: {},
        confirmed_at: now,
        source_schema_version: '1.0.0',
        source_model_version: 'v1',
      },
      feedback: {
        original: {},
        approval: { timestamp: now, feedback_revision: 0 },
      },
    }),
  ]
  
  const exp = createValidExport(sessions)
  const serialized = JSON.stringify(exp)
  const deserialized = JSON.parse(serialized)
  const parsed = domain.parseWorkspaceExport(deserialized)
  
  assert.deepStrictEqual(parsed, exp)
})

// ============================================================================
// Factory Functions
// ============================================================================

test('createReflectionBundle: Creates bundle with generated IDs', () => {
  const bundle = domain.createReflectionBundle([
    { reflection_label: 'R001', prepared_text: 'Text 1' },
    { reflection_label: 'R002', prepared_text: 'Text 2' },
  ])
  
  assert.strictEqual(bundle.kind, 'prebi_reflection_bundle')
  assert.match(bundle.bundle_id, /^[0-9a-f-]{36}$/)
  assert.strictEqual(bundle.reflections.length, 2)
  assert.match(bundle.reflections[0].reflection_id, /^[0-9a-f-]{36}$/)
})

test('createResearchSession: Creates session with generated IDs', () => {
  const bundleId = randomUUID()
  const reflection = {
    reflection_id: randomUUID(),
    reflection_label: 'R001',
    prepared_text: 'Text',
  }
  
  const session = domain.createResearchSession(
    domain.brandId('L03'),
    bundleId,
    reflection
  )
  
  assert.strictEqual(session.kind, 'prebi_research_session')
  assert.match(session.session_id, /^[0-9a-f-]{36}$/)
  assert.strictEqual(session.stage, 'prepared')
  assert.strictEqual(session.revision, 0)
})

// ============================================================================
// Conflict Detection
// ============================================================================

test('detectRestoreConflict: Empty workspace allows restore', () => {
  const imported = createValidSession()
  const conflict = domain.detectRestoreConflict([], imported)
  
  assert.strictEqual(conflict, null)
})

test('detectRestoreConflict: New session pair has no conflict', () => {
  const existing = [createValidSession({ lecturer_id: 'L03', reflection_id: randomUUID() })]
  const imported = createValidSession({ lecturer_id: 'L03', reflection_id: randomUUID() })
  
  const conflict = domain.detectRestoreConflict(existing, imported)
  assert.strictEqual(conflict, null)
})

test('detectRestoreConflict: Identical session is flagged', () => {
  const session = createValidSession()
  const conflict = domain.detectRestoreConflict([session], structuredClone(session))
  
  assert.strictEqual(conflict?.type, 'identical')
})

test('detectRestoreConflict: Different content is flagged', () => {
  const session1 = createValidSession()
  const session2 = createValidSession({
    session_id: session1.session_id,
    lecturer_id: session1.lecturer_id,
    reflection_id: session1.reflection_id,
    revision: 10,
  })
  
  const conflict = domain.detectRestoreConflict([session1], session2)
  assert.strictEqual(conflict?.type, 'different')
})

test('validateImportedSession: Accepts valid sessions', () => {
  const session = createValidSession()
  const validated = domain.validateImportedSession(session)
  
  assert.strictEqual(validated.kind, 'prebi_research_session')
})

test('validateImportedSession: Rejects invalid sessions', () => {
  const invalid = { kind: 'invalid', schema_version: '1.0.0' }
  
  assert.throws(() => domain.validateImportedSession(invalid), /Invalid/)
})

// Additional issue #6 correction tests
test('Correction: createReflectionBundle generates stable sequential labels', () => {
  const bundle = domain.createReflectionBundle([
    { reflection_label: 'ignored', prepared_text: 'Text one' },
    { reflection_label: 'also-ignored', prepared_text: 'Text two' },
  ])
  assert.deepStrictEqual(bundle.reflections.map(item => item.reflection_label), ['R001', 'R002'])
})

test('Correction: analytics and feedback request transitions persist attempts and lock analytics', () => {
  let session = createValidSession()
  session = domain.beginAnalyticsRequest(session, 'analytics-1', now)
  assert.strictEqual(session.analytics_request.state, 'pending')
  session = domain.finishAnalyticsRequest(session, 'analytics-1', 'succeeded', now, {
    original: {
      document_id: session.reflection_id,
      original_text: session.prepared_text,
      document_text: session.prepared_text,
      segments: [{
        segment_id: 's1',
        text: session.prepared_text,
        char_offset_start: 0,
        char_offset_end: session.prepared_text.length,
        order: 0,
        scope: 'in_scope',
        scope_confidence: 'confirmed',
        scope_explanation: null,
        boundary_uncertainty: null,
        process_labels: [],
        edit_history: [],
      }],
      state: 'original',
      metadata: {
        schema_version: '1.0.0',
        codebook_version: '0.2.0',
        prompt_version: '1.1.0',
        model_identifier: 'test-model',
        analysis_timestamp: now,
      },
      next_segment_number: 2,
    },
    source_schema_version: '1.0.0',
    source_model_version: 'v1',
  })
  session = domain.confirmAnalytics(session, now)
  session = domain.beginFeedbackRequest(session, 'feedback-1', now)
  assert.strictEqual(session.analytics.locked_at, now)
  assert.strictEqual(session.feedback_request.attempt_id, 'feedback-1')
  assert.strictEqual(session.feedback_request.state, 'pending')
  session = domain.finishFeedbackRequest(session, 'feedback-1', 'failed', now, undefined, 'network_error')
  assert.strictEqual(session.feedback_request.state, 'failed')
  assert.strictEqual(session.analytics.locked_at, now)
})

test('Correction: failed or interrupted feedback requests keep analytics locked', () => {
  let session = createValidSession({
    stage: 'analytics_confirmed',
    analytics: { original: {}, confirmed_at: now, source_schema_version: '1.0.0', source_model_version: 'v1' },
  })
  session = domain.beginFeedbackRequest(session, 'feedback-interrupted', now)
  session = domain.finishFeedbackRequest(session, 'feedback-interrupted', 'interrupted', now)
  assert.strictEqual(session.analytics.locked_at, now)
  assert.strictEqual(session.feedback_request.state, 'interrupted')
})

test('Correction: historical feedback drafts and revisions cannot change through ordinary updates', () => {
  let session = createValidSession({
    stage: 'feedback_review',
    analytics: { original: {}, confirmed_at: now, source_schema_version: '1.0.0', source_model_version: 'v1' },
    feedback: { original: { text: 'original' }, draft: { text: 'draft' }, revisions: [] },
  })
  const draftChanged = structuredClone(session)
  draftChanged.feedback.draft.text = 'changed'
  draftChanged.revision++
  assert.throws(() => domain.assertResearchSessionTransition(session, draftChanged), /Historical feedback records are read-only/)

  const revisionAdded = structuredClone(session)
  revisionAdded.feedback.revisions.push({ revision: 1, timestamp: now, trigger: 'field_blur', feedback: { text: 'changed' } })
  revisionAdded.revision++
  assert.throws(() => domain.assertResearchSessionTransition(session, revisionAdded), /Historical feedback records are read-only/)
  assert.throws(() => domain.recordFeedbackRevision(session, { text: 'changed' }, 'field_blur', now), /read-only in WP5/)
  assert.throws(() => domain.approveFeedback(session, 1, now), /read-only in WP5/)
  assert.throws(() => domain.rejectFeedback(session, ['Inhaltlich fehlerhaft'], now), /read-only in WP5/)
})

test('Lifecycle: confirmation preserves existing reviewed analytics and edit history', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const working = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-working.json', import.meta.url), 'utf8'))
  let session = createValidSession({
    stage: 'analytics_review',
    reflection_id: original.document_id,
    prepared_text: original.original_text,
    analytics_request: { state: 'succeeded', attempt_id: 'analytics-confirm-reviewed', started_at: now, finished_at: now, safe_error_category: null },
    analytics: {
      original,
      reviewed: working,
      source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
      source_schema_version: '1.0.0',
      source_model_version: '0.2.0',
    },
  })
  session = domain.confirmAnalytics(session, now)
  assert.strictEqual(session.analytics.original.document_text, original.document_text)
  assert.strictEqual(session.analytics.reviewed.document_text, working.document_text)
  assert.strictEqual(session.analytics.reviewed.state, 'confirmed')
  assert.deepStrictEqual(session.analytics.reviewed.segments[0].edit_history, working.segments[0].edit_history)
  domain.parseResearchSession(session)
})

test('WP6 confirmation rejects invalid source artifacts before conversion and ignores replacement analytics', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const session = createValidSession({
    stage: 'analytics_review',
    reflection_id: original.document_id,
    prepared_text: original.original_text,
    analytics_request: { state: 'succeeded', attempt_id: 'wp6-confirm-validation', started_at: now, finished_at: now, safe_error_category: null },
    analytics: {
      original,
      source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
      source_schema_version: '1.0.0',
      source_model_version: '0.2.0',
    },
  })
  const replacement = { ...structuredClone(original), state: 'invalid', document_text: 'untrusted replacement' }
  const confirmed = domain.confirmAnalytics(session, now, replacement)
  assert.equal(confirmed.analytics.reviewed.state, 'confirmed')
  assert.equal(confirmed.analytics.reviewed.document_text, session.analytics.original.document_text)

  const invalidSource = structuredClone(session)
  invalidSource.analytics.original.state = 'working'
  assert.throws(() => domain.confirmAnalytics(invalidSource, now), /Original analytics must be in the original state/)
})

test('WP6 analytics evaluation cannot be changed after confirmation', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const session = createValidSession({
    stage: 'analytics_review',
    reflection_id: original.document_id,
    prepared_text: original.original_text,
    analytics_request: { state: 'succeeded', attempt_id: 'wp6-evaluation-lock', started_at: now, finished_at: now, safe_error_category: null },
    analytics: {
      original,
      source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
      source_schema_version: '1.0.0',
      source_model_version: '0.2.0',
    },
  })
  const completed = domain.confirmAnalytics(session, now)
  assert.throws(() => domain.recordEvaluation(completed, {
    questionnaire_id: 'analytics_review',
    questionnaire_version: '1.1.0',
    status: 'submitted',
    artifact: { type: 'analytics', revision: 0 },
    timestamp: now,
    responses: { segmentation_quality: 4 },
  }, now), /cannot be changed after review completion/)
})

test('Lifecycle: successful analytics and feedback requests cannot start again', () => {
  let analytics = createValidSession()
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  original.document_id = analytics.reflection_id
  original.original_text = analytics.prepared_text
  original.document_text = analytics.prepared_text
  original.segments = [{
    segment_id: 's1', text: analytics.prepared_text, char_offset_start: 0,
    char_offset_end: Array.from(analytics.prepared_text).length, order: 0,
    scope: 'in_scope', scope_confidence: 'confirmed', scope_explanation: null,
    boundary_uncertainty: null, process_labels: [], edit_history: [],
  }]
  original.next_segment_number = 2
  analytics = domain.beginAnalyticsRequest(analytics, 'analytics-success-1', now)
  analytics = domain.finishAnalyticsRequest(analytics, 'analytics-success-1', 'succeeded', now, {
    original,
    source_schema_version: '1.0.0',
    source_model_version: '0.2.0',
  })
  assert.throws(() => domain.beginAnalyticsRequest(analytics, 'analytics-success-2', now), /already succeeded/)
  let feedback = domain.confirmAnalytics(analytics, now)
  feedback = domain.beginFeedbackRequest(feedback, 'feedback-success-1', now)
  feedback = domain.finishFeedbackRequest(feedback, 'feedback-success-1', 'succeeded', now, { original: { text: 'feedback' } })
  assert.throws(() => domain.beginFeedbackRequest(feedback, 'feedback-success-2', now), /already succeeded/)
})

test('Correction: approval cannot mutate a historical feedback container', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const session = createValidSession({
    stage: 'feedback_review',
    reflection_id: original.document_id,
    prepared_text: original.original_text,
    analytics: { original, confirmed_at: now, source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98', source_schema_version: '1.0.0', source_model_version: '0.2.0' },
    feedback: { original: { text: 'original' }, draft: { text: 'changed draft' }, revisions: [] },
  })
  const approved = structuredClone(session)
  approved.stage = 'approved'
  approved.feedback.approval = { timestamp: now, feedback_revision: 0 }
  approved.revision++
  assert.throws(() => domain.assertResearchSessionTransition(session, approved), /Historical feedback records are read-only/)
  assert.throws(() => domain.approveFeedback(session, 0, now), /read-only in WP5/)
})

test('Correction: rejection cannot mutate a historical feedback container', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const session = createValidSession({
    stage: 'feedback_review',
    reflection_id: original.document_id,
    prepared_text: original.original_text,
    analytics: { original, confirmed_at: now, source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98', source_schema_version: '1.0.0', source_model_version: '0.2.0' },
    feedback: { original: { text: 'original' }, draft: { text: 'rejected draft' }, revisions: [] },
  })
  const rejected = structuredClone(session)
  rejected.stage = 'feedback_rejected'
  rejected.feedback.rejection = {
    timestamp: now,
    reasons: ['Inhaltlich fehlerhaft'],
    feedback_revision: 0,
  }
  rejected.revision++
  assert.throws(() => domain.assertResearchSessionTransition(session, rejected), /Historical feedback records are read-only/)
  assert.throws(() => domain.rejectFeedback(session, ['Inhaltlich fehlerhaft'], now), /read-only in WP5/)
})

test('Lifecycle: terminal sessions reject evaluation mutation', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const approved = createValidSession({ stage: 'approved', reflection_id: original.document_id, prepared_text: original.original_text, analytics: { original, confirmed_at: now, source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98', source_schema_version: '1.0.0', source_model_version: '0.2.0' }, feedback: { original: {}, approval: { timestamp: now, feedback_revision: 0 } } })
  assert.throws(() => domain.recordEvaluation(approved, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: { type: 'feedback', revision: 0 },
    timestamp: now,
    responses: { overall_quality: 4, satisfaction: 4 },
  }, now), /Terminal/)
})

test('Correction: WP5 does not expose a feedback rejection transition', () => {
  const session = createValidSession({
    stage: 'feedback_review',
    analytics: { original: {}, confirmed_at: now, source_schema_version: '1.0.0', source_model_version: 'v1' },
    feedback: { original: {} },
  })
  assert.throws(() => domain.rejectFeedback(session, ['Sonstiges'], now), /read-only in WP5/)
  assert.throws(() => domain.rejectFeedback(session, ['Inhaltlich fehlerhaft'], now), /read-only in WP5/)
})

test('Correction: analytics document identity and prepared text are enforced', () => {
  const analytics = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  analytics.document_id = '550e8400-e29b-41d4-a716-446655440099'
  analytics.document_text = 'different'
  const session = createValidSession({
    reflection_id: '550e8400-e29b-41d4-a716-446655440001',
    prepared_text: analytics.original_text,
    stage: 'analytics_review',
    analytics: { original: analytics, source_schema_version: '1.0.0', source_model_version: 'v1' },
  })
  assert.throws(() => domain.parseResearchSession(session), /document_id|document_text|Invalid backend|invalid/)
})

test('Correction: questionnaire definitions match versioned identifiers', () => {
  const analytics = domain.getQuestionnaireDefinition('analytics_review')
  const baseline = domain.getQuestionnaireDefinition('feedback_baseline')
  const final = domain.getQuestionnaireDefinition('feedback_final')
  assert.strictEqual(analytics.questionnaire_id, 'analytics_review')
  assert.strictEqual(baseline.questionnaire_id, 'feedback_baseline')
  assert.strictEqual(final.questionnaire_id, 'feedback_final')
})

test('Correction: workspace restore classifies identical, new and different pairs', () => {
  const a = createValidSession({ reflection_id: randomUUID() })
  const b = createValidSession({ reflection_id: randomUUID() })
  const current = createValidExport([a])
  const identical = createValidExport([structuredClone(a)])
  assert.strictEqual(domain.classifyWorkspaceRestore(current, identical).type, 'identical-workspace')
  const mixed = createValidExport([structuredClone(a), b])
  assert.strictEqual(domain.classifyWorkspaceRestore(current, mixed).replacement_confirmed, false)
  assert.strictEqual(domain.classifyWorkspaceRestore(current, mixed, true).type, 'different-workspace')
  const changed = structuredClone(a)
  changed.revision = 99
  const differs = createValidExport([changed])
  assert.strictEqual(domain.classifyWorkspaceRestore(current, differs, true).type, 'different-workspace')
})

test('Correction: committed synthetic JSON examples parse against contracts', () => {
  const bundle = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-bundle.json', import.meta.url), 'utf8'))
  const session = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session.json', import.meta.url), 'utf8'))
  const workspace = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export.json', import.meta.url), 'utf8'))
  domain.parseReflectionBundle(bundle)
  domain.parseResearchSession(session)
  domain.parseWorkspaceExport(workspace)
})

test('Third review: backend-generated original, working and confirmed fixtures validate', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const working = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-working.json', import.meta.url), 'utf8'))
  const confirmed = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-confirmed.json', import.meta.url), 'utf8'))
  const bundle = domain.createReflectionBundle([{ reflection_label: 'ignored', prepared_text: original.original_text }])
  const reflection = {
    ...bundle.reflections[0],
    reflection_id: original.document_id,
  }
  const { bundle_position: _position, ...created } = domain.createResearchSession(domain.brandId('L03'), bundle.bundle_id, reflection)
  const base = { ...created, schema_version: '1.0.0' }
  const session = domain.beginAnalyticsRequest(base, 'backend-fixture-1', now)
  const succeeded = domain.migrateResearchSession(domain.finishAnalyticsRequest(session, 'backend-fixture-1', 'succeeded', now, {
    original,
    source_schema_version: '1.0.0',
    source_model_version: '0.2.0',
  }))
  succeeded.analytics.reviewed = working
  domain.parseResearchSession(succeeded)
  assert.equal(domain.isAnalyticsReviewReadOnly(succeeded), true)
  const generated = structuredClone(succeeded)
  generated.analytics.generation_backend_commit = '1111111111111111111111111111111111111111'
  assert.throws(() => domain.parseResearchSession(generated), /preserve the prepared text/)
  const confirmedSession = domain.confirmAnalytics(succeeded, now, confirmed)
  domain.parseResearchSession(confirmedSession)
  assert.strictEqual(original.state, 'original')
  assert.strictEqual(working.state, 'working')
  assert.strictEqual(confirmed.state, 'confirmed')
})

test('Third review: invalid backend analytics and original text mismatch are rejected', () => {
  const original = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-reflection-analytics-original.json', import.meta.url), 'utf8'))
  const clone = structuredClone(original)
  clone.document_text = 'different text'
  const bundle = domain.createReflectionBundle([{ reflection_label: 'R001', prepared_text: original.original_text }])
  const session = createValidSession({
    bundle_id: bundle.bundle_id,
    reflection_id: original.document_id,
    prepared_text: original.original_text,
    stage: 'analytics_review',
    analytics: {
      original: clone,
      source_commit: '25cf9c5f3de3ef4b7d1da72fece8f93dc991ba98',
      source_schema_version: '1.0.0',
      source_model_version: '0.2.0',
    },
  })
  assert.throws(() => domain.parseResearchSession(session), /original_text|document_text|offset|invalid/)
})

test('Correction: complete prepared-to-confirmed analytics workflow round-trips', () => {
  let session = domain.createResearchSession(
    domain.brandId('L03'),
    randomUUID(),
    { reflection_id: randomUUID(), reflection_label: 'R001', prepared_text: 'Synthetic reflection text.' },
  )
  session = domain.beginAnalyticsRequest(session, 'analytics-workflow-1', now)
  const preparation = {
    document_id: session.reflection_id,
    original_text: session.prepared_text,
    document_text: session.prepared_text,
    segments: [{
      segment_id: 's1',
      text: session.prepared_text,
      char_offset_start: 0,
      char_offset_end: Array.from(session.prepared_text).length,
      order: 0,
      scope: 'in_scope',
      scope_confidence: 'confirmed',
      scope_explanation: null,
      boundary_uncertainty: null,
      process_labels: [],
      edit_history: [],
    }],
    state: 'original',
    metadata: {
      schema_version: '1.0.0',
      codebook_version: '0.2.0',
      prompt_version: '1.1.0',
      model_identifier: 'test-model',
      analysis_timestamp: now,
    },
    next_segment_number: 2,
  }
  assert.throws(() => domain.finishAnalyticsRequest(session, 'analytics-workflow-1', 'succeeded', now, {
    original: preparation, source_schema_version: '1.0.0', source_model_version: 'codebook-1.2.0',
  }), /provenance|generation_backend_commit/)
  session = domain.finishAnalyticsRequest(session, 'analytics-workflow-1', 'succeeded', now, {
    original: preparation,
    source_schema_version: '1.0.0',
    source_model_version: 'codebook-1.2.0',
    generation_backend_commit: '1111111111111111111111111111111111111111',
  })
  domain.parseResearchSession(session)
  session = domain.confirmAnalytics(session, now)
  domain.parseResearchSession(session)
  domain.parseResearchSession(JSON.parse(JSON.stringify(session)))
})

test('WP1 migrates historical examples without inventing research activity', () => {
  const historical = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export.json', import.meta.url), 'utf8'))
  const original = structuredClone(historical)
  const migrated = domain.migrateWorkspaceExport(historical)
  assert.deepEqual(historical, original)
  assert.equal(migrated.schema_version, '1.5.0')
  for (const [index, session] of migrated.sessions.entries()) {
    const previous = original.sessions[index]
    assert.deepEqual(session, {
      ...previous,
      schema_version: '1.4.0',
      bundle_position: null,
      analytics: previous.analytics ? { ...previous.analytics, generation_backend_commit: null } : null,
    })
  }
  assert.deepEqual(domain.migrateWorkspaceExport(migrated), migrated)
  assert.throws(() => domain.migrateWorkspaceExport({ ...historical, schema_version: '2.0.0' }), /Unsupported/)
  const sessionExample = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session-1.1.0.json', import.meta.url), 'utf8'))
  const workspaceExample = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export-1.1.0.json', import.meta.url), 'utf8'))
  domain.parseResearchSession(sessionExample)
  domain.parseWorkspaceExport(workspaceExample)
  const historicalFeedback = structuredClone(sessionExample)
  const historicalFeedbackOriginal = structuredClone(historicalFeedback.feedback)
  const migratedFeedback = domain.migrateResearchSession(historicalFeedback)
  assert.equal(migratedFeedback.feedback.format, 'legacy')
  assert.deepEqual(migratedFeedback.feedback.original, historicalFeedbackOriginal.original)
  assert.deepEqual(historicalFeedback.feedback, historicalFeedbackOriginal)
  const { bundle_position: _position, ...missingPosition } = sessionExample
  assert.throws(() => domain.parseResearchSession(missingPosition), /Invalid research session/)
  const missingProvenance = structuredClone(sessionExample)
  delete missingProvenance.analytics.generation_backend_commit
  assert.throws(() => domain.parseResearchSession(missingProvenance), /Invalid research session/)
})

test('WP1 validates questionnaire versions by identity and preserves historical versions', () => {
  const historical = createValidSession({ stage: 'analytics_review', analytics: { original: {}, source_schema_version: '1.0.0', source_model_version: 'test' } })
  const session = domain.migrateResearchSession(historical)
  const evaluation = {
    questionnaire_id: 'analytics_review', questionnaire_version: '1.1.0', status: 'submitted',
    artifact: { type: 'analytics', revision: 0 }, timestamp: now, responses: { segmentation_quality: 4, comment: 'Review' },
  }
  session.evaluations.push(evaluation)
  session.events.push({ sequence: 1, timestamp: now, type: 'evaluation_submitted', details: { questionnaire_id: 'analytics_review', questionnaire_version: '1.1.0' } })
  domain.parseResearchSession(session)
  assert.throws(() => domain.parseResearchSession({ ...session, evaluations: [{ ...evaluation, questionnaire_id: 'feedback_baseline' }] }), /Invalid research session|questionnaire/)
  const badEvent = structuredClone(historical)
  badEvent.events = [{ sequence: 1, timestamp: now, type: 'evaluation_submitted', details: { questionnaire_id: 'analytics_review', questionnaire_version: '1.1.0' } }]
  assert.throws(() => domain.migrateResearchSession(badEvent), /1.0.0/)
  assert.equal(domain.getQuestionnaireDefinition('analytics_review').questionnaire_version, '1.1.0')
  assert.equal(domain.getQuestionnaireDefinition('analytics_review', '1.0.0').questionnaire_version, '1.0.0')
  assert.throws(() => domain.getQuestionnaireDefinition('feedback_final', '1.1.0'), /Unsupported/)
})

test('M8 v1.3 preserves feedback-final evaluations by exact selected revision', () => {
  let session = createReviewAtCheckpoint(createModernReviewSession(), 1)
  const selection = session.feedback.review.selection
  const reference = revision => ({
    type: 'feedback',
    condition: selection.condition,
    generation_run_id: selection.generation_run_id,
    revision,
  })
  const r1 = {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: reference(1),
    timestamp: pairedNow,
    responses: { overall_quality: 4 },
  }
  const r2 = {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: reference(2),
    timestamp: pairedNow,
  }

  session = domain.recordEvaluation(session, r1, pairedNow)
  session = appendSelectedCheckpoint(session)
  session = domain.recordEvaluation(session, r2, pairedNow, 'skipped')
  assert.deepEqual(
    session.evaluations.filter(item => item.questionnaire_id === 'feedback_final').map(item => [item.artifact.revision, item.status]),
    [[1, 'submitted'], [2, 'skipped']],
  )
  assert.doesNotThrow(() => domain.parseResearchSession(session))

  assert.throws(
    () => domain.recordEvaluation(session, { ...r1, responses: { overall_quality: 5 } }, pairedNow, 'updated'),
    /current selected feedback checkpoint/,
  )
  const updatedR2 = domain.recordEvaluation(session, {
    ...r2,
    status: 'submitted',
    responses: { overall_quality: 5 },
  }, pairedNow, 'updated')
  assert.deepEqual(
    updatedR2.evaluations.filter(item => item.questionnaire_id === 'feedback_final').map(item => [item.artifact.revision, item.status, item.responses?.overall_quality]),
    [[1, 'submitted', 4], [2, 'submitted', 5]],
  )
  assert.doesNotThrow(() => domain.assertResearchSessionTransition(session, updatedR2))

  const dangling = structuredClone(session)
  dangling.evaluations.push({ ...r2, artifact: reference(3) })
  assert.throws(() => domain.parseResearchSession(dangling), /does not resolve to an existing revision/)
})

test('M8 keeps submitted ratings, preference, skip, and practical selection distinct', () => {
  const session = createModernReviewSession()
  session.feedback.review.paired_evaluation = {
    status: 'submitted',
    release_readiness: { A: 'reject', B: 'ready' },
    preference: 'B',
    comments: { general: 'Synthetic preference comment.' },
    resolved_at: pairedNow,
  }
  const resolvedEvent = session.events.find(event => event.type === 'paired_feedback_evaluation_resolved')
  resolvedEvent.details.status = 'submitted'
  assert.equal(session.feedback.review.selection.label, 'A')
  assert.equal(session.feedback.review.selection.condition, 'G1')
  assert.doesNotThrow(() => domain.parseResearchSession(session))

  session.feedback.review.paired_evaluation.release_readiness.B = undefined
  assert.throws(() => domain.parseResearchSession(session), /Invalid research session/)
})

test('M8 selected condition and mapping cannot change after assignment', () => {
  const previous = createModernReviewSession()
  const changed = structuredClone(previous)
  const review = changed.feedback.review
  review.display_order = { A: 'G1.1', B: 'G1' }
  changed.events.find(event => event.type === 'feedback_comparison_assigned').details.display_order = review.display_order
  const condition = 'G1.1'
  const original = changed.feedback.conditions[condition].original
  const runId = original.provenance.run_id
  review.selection = { label: 'A', condition, generation_run_id: runId, selected_at: pairedNow }
  changed.events.find(event => event.type === 'feedback_condition_selected').details = {
    label: 'A', condition, generation_run_id: runId,
  }
  const reference = { type: 'feedback', condition, generation_run_id: runId, revision: 0 }
  review.selected_review.draft = feedbackContracts.projectEditableFeedbackContent(original)
  review.selected_review.revisions = []
  review.selected_review.baseline_reference = reference
  changed.evaluations.find(item => item.questionnaire_id === 'feedback_baseline').artifact = reference
  changed.events.find(event => event.type === 'evaluation_skipped').details.artifact = reference
  changed.revision = previous.revision + 1
  changed.updated_at = pairedNow
  assert.doesNotThrow(() => domain.parseResearchSession(changed))
  assert.throws(() => domain.assertResearchSessionTransition(previous, changed), /append-only|assignment identity is immutable/)
})

test('M8 terminal records resolve the selected run and latest revision', () => {
  let session = createModernReviewSession()
  const selection = session.feedback.review.selection
  const latest = {
    type: 'feedback',
    condition: selection.condition,
    generation_run_id: selection.generation_run_id,
    revision: 2,
  }
  session = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact: latest,
    timestamp: pairedNow,
  }, pairedNow, 'skipped')
  const review = session.feedback.review.selected_review
  review.finalization = {
    assessment: { outcome: 'agree', artifact: latest, timestamp: pairedNow },
    feedback: { outcome: 'other', artifact: latest, timestamp: pairedNow },
  }
  review.decision = { status: 'approved', artifact: latest, timestamp: pairedNow, student_content_scope: 'annotated_reflection_and_feedback' }
  session.stage = 'approved'
  session.revision++
  session.updated_at = pairedNow
  appendResearchEvent(session, 'feedback_approved', {
    feedback_revision: latest.revision,
    condition: latest.condition,
    generation_run_id: latest.generation_run_id,
    artifact: latest,
  })
  assert.doesNotThrow(() => domain.parseResearchSession(session))

  const staleDecision = structuredClone(session)
  staleDecision.feedback.review.selected_review.decision.artifact.revision = 1
  assert.throws(() => domain.parseResearchSession(staleDecision), /latest selected feedback revision/)
})

test('CR-R01: selected original projection is valid before baseline resolution', () => {
  const session = createSelectedPreBaselineSession()
  assert.deepEqual(
    session.feedback.review.selected_review.draft,
    feedbackContracts.projectEditableFeedbackContent(session.feedback.conditions.G1.original),
  )
})

test('CR-R02: pre-baseline edits, checkpoints, finalization and final evaluations are rejected', () => {
  const alteredDraft = createSelectedPreBaselineSession()
  alteredDraft.feedback.review.selected_review.draft.feedback = { strengths: [{ message: 'Changed before baseline.' }] }
  assert.throws(() => domain.parseResearchSession(alteredDraft), /before the baseline is resolved/)

  const checkpoint = createSelectedPreBaselineSession()
  checkpoint.feedback.review.selected_review.revisions.push({
    revision: 1,
    timestamp: pairedNow,
    trigger: 'field_blur',
    feedback: structuredClone(checkpoint.feedback.review.selected_review.draft),
  })
  assert.throws(() => domain.parseResearchSession(checkpoint), /before the baseline is resolved/)

  const finalized = createSelectedPreBaselineSession()
  finalized.feedback.review.selected_review.finalization = {
    assessment: { outcome: 'agree', artifact: selectedReference(finalized, 0), timestamp: pairedNow },
  }
  assert.throws(() => domain.parseResearchSession(finalized), /before the baseline is resolved|resolved selected-original baseline/)

  const finalQuestionnaire = createSelectedPreBaselineSession()
  finalQuestionnaire.evaluations.push({
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: selectedReference(finalQuestionnaire, 0),
    timestamp: pairedNow,
  })
  assert.throws(() => domain.parseResearchSession(finalQuestionnaire), /before the baseline is resolved/)
})

test('CR-R03: selected-original baseline drafts persist and restore without resolution activity', () => {
  const session = createSelectedPreBaselineSession()
  const draft = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: selectedReference(session, 0),
    timestamp: pairedNow,
    responses: { overall_quality: 3 },
  }, pairedNow)
  assert.equal(draft.events.length, session.events.length)
  assert.equal(draft.feedback.review.selected_review.baseline_reference, undefined)
  const restored = domain.migrateWorkspaceExport(createWorkspaceExport([draft])).sessions[0]
  assert.deepEqual(restored.evaluations, draft.evaluations)
  assert.deepEqual(restored.events, draft.events)
})

test('CR-R04: a resolved baseline evaluation cannot change through transitions or update events', () => {
  const previous = createModernReviewSession()
  const changed = structuredClone(previous)
  changed.evaluations.find(item => item.questionnaire_id === 'feedback_baseline').timestamp = '2026-12-01T10:00:01.000Z'
  changed.revision++
  changed.updated_at = '2026-12-01T10:00:01.000Z'
  assert.throws(() => domain.assertResearchSessionTransition(previous, changed), /baseline evaluation is immutable/)
  assert.throws(() => domain.recordEvaluation(previous, {
    ...previous.evaluations.find(item => item.questionnaire_id === 'feedback_baseline'),
    status: 'submitted',
    responses: { overall_quality: 4 },
  }, pairedNow, 'updated'), /baseline evaluation is immutable/)
})

test('CR-R05: earlier final evaluations remain valid after later checkpoints', () => {
  const atR1 = createReviewAtCheckpoint(createModernReviewSession(), 1)
  const evaluatedAtR1 = domain.recordEvaluation(atR1, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: selectedReference(atR1, 1),
    timestamp: pairedNow,
    responses: { overall_quality: 4 },
  }, pairedNow)
  const atR2 = appendSelectedCheckpoint(evaluatedAtR1)
  assert.doesNotThrow(() => domain.assertResearchSessionTransition(evaluatedAtR1, atR2))
  assert.deepEqual(atR2.evaluations.at(-1), evaluatedAtR1.evaluations.at(-1))
  assert.doesNotThrow(() => domain.parseResearchSession(atR2))
})

test('CR-R25: an R1 final evaluation is retained unchanged when R2 is appended', () => {
  const atR1 = createReviewAtCheckpoint(createModernReviewSession(), 1)
  const evaluatedAtR1 = domain.recordEvaluation(atR1, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: selectedReference(atR1, 1),
    timestamp: pairedNow,
    responses: { overall_quality: 4 },
  }, pairedNow)
  const atR2 = appendSelectedCheckpoint(evaluatedAtR1)
  assert.equal(atR2.feedback.review.selected_review.revisions.at(-1).revision, 2)
  assert.deepEqual(atR2.evaluations.at(-1), evaluatedAtR1.evaluations.at(-1))
  assert.doesNotThrow(() => domain.assertResearchSessionTransition(evaluatedAtR1, atR2))
})

test('CR-R26: creating a retrospective R1 final evaluation after R2 is rejected', () => {
  const session = createModernReviewSession()
  assert.throws(() => domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: selectedReference(session, 1),
    timestamp: pairedNow,
    responses: { overall_quality: 4 },
  }, pairedNow), /current selected feedback checkpoint/)

  const bypass = structuredClone(session)
  bypass.evaluations.push({
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: selectedReference(session, 1),
    timestamp: '2026-12-01T10:00:02.000Z',
    responses: { overall_quality: 4 },
  })
  bypass.revision++
  bypass.updated_at = '2026-12-01T10:00:02.000Z'
  appendResearchEvent(bypass, 'evaluation_submitted', {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    artifact: selectedReference(session, 1),
  }, bypass.updated_at)
  const parsedBypass = domain.parseResearchSession(bypass)
  assert.throws(() => domain.assertResearchSessionTransition(session, parsedBypass), /current selected feedback checkpoint/)
})

test('CR-R27: an outdated R1 draft cannot be modified or resolved after R2', () => {
  const atR1 = createReviewAtCheckpoint(createModernReviewSession(), 1)
  const draftAtR1 = domain.recordEvaluation(atR1, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: selectedReference(atR1, 1),
    timestamp: pairedNow,
    responses: { overall_quality: 3 },
  }, pairedNow)
  const atR2 = appendSelectedCheckpoint(draftAtR1)
  assert.throws(() => domain.recordEvaluation(atR2, {
    ...atR2.evaluations.at(-1),
    timestamp: '2026-12-01T10:00:02.000Z',
    responses: { overall_quality: 4 },
  }, '2026-12-01T10:00:02.000Z'), /current selected feedback checkpoint/)
  assert.throws(() => domain.recordEvaluation(atR2, {
    ...atR2.evaluations.at(-1),
    status: 'submitted',
    timestamp: '2026-12-01T10:00:02.000Z',
  }, '2026-12-01T10:00:02.000Z', 'submitted'), /current selected feedback checkpoint/)

  const bypass = structuredClone(atR2)
  bypass.evaluations.at(-1).status = 'submitted'
  bypass.evaluations.at(-1).responses = { overall_quality: 4 }
  bypass.evaluations.at(-1).timestamp = '2026-12-01T10:00:02.000Z'
  bypass.revision++
  bypass.updated_at = '2026-12-01T10:00:02.000Z'
  appendResearchEvent(bypass, 'evaluation_submitted', {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    artifact: selectedReference(bypass, 1),
  }, bypass.updated_at)
  const parsedBypass = domain.parseResearchSession(bypass)
  assert.throws(() => domain.assertResearchSessionTransition(atR2, parsedBypass), /current selected feedback checkpoint/)
})

test('CR-R28: repeated baseline draft changes persist without resolution events', () => {
  const session = createSelectedPreBaselineSession()
  const artifact = selectedReference(session, 0)
  const first = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact,
    timestamp: pairedNow,
    responses: { overall_quality: 2 },
  }, pairedNow)
  const second = domain.recordEvaluation(first, {
    ...first.evaluations.at(-1),
    timestamp: '2026-12-01T10:00:01.000Z',
    responses: { overall_quality: 3, comment: 'Updated draft.' },
  }, '2026-12-01T10:00:01.000Z')
  assert.equal(second.evaluations.at(-1).responses.overall_quality, 3)
  assert.deepEqual(second.events, session.events)
})

test('CR-R29: repeated current final questionnaire drafts persist without resolution events', () => {
  const session = createModernReviewSession()
  const draft = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: selectedReference(session, 2),
    timestamp: pairedNow,
    responses: { overall_quality: 2 },
  }, pairedNow)
  const updatedDraft = domain.recordEvaluation(draft, {
    ...draft.evaluations.at(-1),
    timestamp: '2026-12-01T10:00:01.000Z',
    responses: { overall_quality: 3, comment: 'Updated draft.' },
  }, '2026-12-01T10:00:01.000Z')
  assert.equal(updatedDraft.evaluations.at(-1).responses.overall_quality, 3)
  assert.deepEqual(updatedDraft.events, session.events)
})

function wp2Session() {
  return createReviewAtCheckpoint(createModernReviewSession(), 0)
}

function wp2Edit(session, text, timestamp = pairedNow) {
  const draft = domain.currentSelectedFeedbackDraft(session)
  draft.assessment.component_assessments[0].justification = text
  return domain.updateSelectedFeedbackDraft(session, draft, timestamp)
}

test('WP2-T01–T02: resolve both originals and initialize independent exact R0 projections', () => {
  for (const condition of ['G1', 'G1.1']) {
    const session = createModernReviewSession(condition)
    const before = structuredClone(session.feedback.conditions)
    const original = domain.resolveSelectedFeedbackOriginal(session)
    assert.equal(original.provenance.condition, condition)
    assert.equal(original.provenance.run_id, session.feedback.review.selection.generation_run_id)
    const trajectory = domain.initializeSelectedFeedbackReview(session, condition, original.provenance.run_id)
    assert.deepEqual(trajectory.draft, feedbackContracts.projectEditableFeedbackContent(original))
    trajectory.draft.assessment.component_assessments[0].justification = 'Independent'
    original.output.assessment.component_assessments[0].justification = 'Independent original copy'
    assert.deepEqual(session.feedback.conditions, before)
    assert.throws(() => domain.initializeSelectedFeedbackReview(session, condition, 'wrong-run'), /exact original/)
  }
})

test('WP2-T03: editing rejects pre-baseline, absent selection, historical and terminal sessions', () => {
  const preBaseline = createSelectedPreBaselineSession()
  assert.throws(() => domain.updateSelectedFeedbackDraft(preBaseline, preBaseline.feedback.review.selected_review.draft), /resolved baseline/)
  const unselected = confirmPair(createConfirmedSession())
  assert.throws(() => domain.currentSelectedFeedbackDraft(unselected), /initialized modern selected/)
  assert.throws(() => domain.updateSelectedFeedbackDraft(createValidSession(), {}), /initialized modern selected/)
  const terminal = createTerminalSession()
  assert.throws(() => domain.updateSelectedFeedbackDraft(terminal, terminal.feedback.review.selected_review.draft), /resolved baseline/)
  const incomplete = createConfirmedSession()
  assert.throws(() => domain.initializeSelectedFeedbackReview(incomplete, 'G1', 'wrong'), /modern paired|complete comparable/)
  const confirmed = createConfirmedSession()
  const pair = createPairArtifacts(confirmed)
  pair['G1.1'].provenance.model_name = 'different-model'
  const noncomparable = confirmPair(confirmed, pair)
  assert.throws(() => domain.initializeSelectedFeedbackReview(noncomparable, 'G1', pair.G1.provenance.run_id), /complete comparable/)
})

test('WP2-T04–T06: valid incomplete drafts persist without checkpoints or events; identical updates are no-ops', () => {
  const session = wp2Session()
  const draft = domain.currentSelectedFeedbackDraft(session)
  draft.feedback = { strengths: [{ message: '', evidence_segment_ids: [] }], suggestions: [] }
  draft.assessment.component_assessments[0].band = 1.5
  draft.assessment.component_assessments[0].justification = ''
  const first = domain.updateSelectedFeedbackDraft(session, draft, pairedNow)
  assert.equal(first.revision, session.revision + 1)
  assert.deepEqual(first.events, session.events)
  assert.deepEqual(first.feedback.review.selected_review.revisions, [])
  assert.deepEqual(domain.updateSelectedFeedbackDraft(first, structuredClone(draft), pairedNow), first)
  const second = wp2Edit(first, 'next')
  assert.equal(second.revision, first.revision + 1)
  for (const mutation of [
    content => { content.assessment.component_assessments[0].band = 1.25 },
    content => { content.assessment.component_assessments[0].dimension_id = 'UA' },
    content => { content.assessment.component_assessments[0].evidence_segment_ids = ['unknown'] },
    content => { content.assessment.component_assessments[0].evidence_segment_ids = ['s1', 's1'] },
  ]) {
    const invalid = structuredClone(draft)
    mutation(invalid)
    assert.throws(() => domain.updateSelectedFeedbackDraft(first, invalid, pairedNow))
  }
})

test('WP2-T07–T09: meaningful checkpoints, no-ops and return to R0', () => {
  const initial = wp2Session()
  const modified = wp2Edit(initial, 'changed')
  const checkpoint = domain.checkpointSelectedFeedback(modified, 'field_blur', pairedNow)
  assert.equal(checkpoint.revision, modified.revision + 1)
  assert.deepEqual(checkpoint.feedback.review.selected_review.revisions[0].feedback, modified.feedback.review.selected_review.draft)
  assert.deepEqual(checkpoint.events.at(-1).details, { feedback_revision: 1, trigger: 'field_blur' })
  assert.deepEqual(domain.checkpointSelectedFeedback(domain.parseResearchSession(checkpoint), 'field_blur', pairedNow), checkpoint)
  const reverted = domain.updateSelectedFeedbackDraft(checkpoint, domain.selectedFeedbackOriginalProjection(checkpoint), pairedNow)
  const r2 = domain.checkpointSelectedFeedback(reverted, 'field_blur', pairedNow)
  assert.equal(r2.feedback.review.selected_review.revisions.length, 2)
  assert.deepEqual(r2.feedback.review.selected_review.revisions[1].feedback, domain.selectedFeedbackOriginalProjection(initial))
})

test('WP2-T26–T27: finalization-prepared checkpoint captures changes and suppresses repeated no-ops', () => {
  const initial = wp2Session()
  const reference = selectedReference(initial, 0)
  initial.feedback.review.selected_review.finalization = {
    assessment: { outcome: 'agree', artifact: reference, timestamp: pairedNow },
    feedback: { outcome: 'agree', artifact: reference, timestamp: pairedNow },
  }
  const edited = wp2Edit(initial, 'Finalization checkpoint')
  const checkpoint = domain.checkpointSelectedFeedback(edited, 'finalization_prepared', pairedNow)
  assert.equal(checkpoint.revision, edited.revision + 1)
  assert.equal(checkpoint.feedback.review.selected_review.revisions.length, 1)
  assert.deepEqual(checkpoint.feedback.review.selected_review.revisions[0], {
    revision: 1,
    timestamp: pairedNow,
    trigger: 'finalization_prepared',
    feedback: edited.feedback.review.selected_review.draft,
  })
  assert.equal(checkpoint.events.length, edited.events.length + 1)
  assert.deepEqual(checkpoint.events.at(-1), {
    sequence: edited.events.at(-1).sequence + 1,
    timestamp: pairedNow,
    type: 'feedback_revision_recorded',
    details: { feedback_revision: 1, trigger: 'finalization_prepared' },
  })
  assert.equal(checkpoint.feedback.review.selected_review.finalization, undefined)
  assert.deepEqual(domain.checkpointSelectedFeedback(checkpoint, 'finalization_prepared', pairedNow), checkpoint)
})

test('WP2-T10–T13: component resets preserve pending edits and suppress redundant checkpoints', () => {
  const initial = wp2Session()
  const draft = domain.currentSelectedFeedbackDraft(initial)
  draft.assessment.component_assessments[0].justification = 'modified assessment'
  draft.feedback = { strengths: [{ message: 'pending feedback' }] }
  const changed = domain.updateSelectedFeedbackDraft(initial, draft, pairedNow)
  const resetAssessment = domain.resetSelectedFeedbackComponent(changed, 'assessment', pairedNow)
  assert.deepEqual(resetAssessment.feedback.review.selected_review.draft.assessment, domain.selectedFeedbackOriginalProjection(initial).assessment)
  assert.deepEqual(resetAssessment.feedback.review.selected_review.draft.feedback, draft.feedback)
  assert.equal(resetAssessment.events.at(-1).details.trigger, 'component_reset')
  const resetFeedback = domain.resetSelectedFeedbackComponent(changed, 'feedback', pairedNow)
  assert.deepEqual(resetFeedback.feedback.review.selected_review.draft.assessment, draft.assessment)
  assert.deepEqual(resetFeedback.feedback.review.selected_review.draft.feedback, domain.selectedFeedbackOriginalProjection(initial).feedback)
  const onlyFeedback = domain.currentSelectedFeedbackDraft(initial)
  onlyFeedback.feedback = { strengths: [{ message: 'pending only' }] }
  const pending = domain.updateSelectedFeedbackDraft(initial, onlyFeedback, pairedNow)
  assert.deepEqual(domain.resetSelectedFeedbackComponent(pending, 'assessment', pairedNow), pending)
  const backToCheckpoint = domain.resetSelectedFeedbackComponent(pending, 'feedback', pairedNow)
  assert.equal(backToCheckpoint.feedback.review.selected_review.revisions.length, 0)
  assert.deepEqual(backToCheckpoint.events, pending.events)
  assert.equal(backToCheckpoint.revision, pending.revision + 1)
})

test('WP2-T14–T18: comparison, immutability, evaluations, outcome invalidation and pending status', () => {
  const initial = wp2Session()
  const before = structuredClone(initial)
  const changed = wp2Edit(initial, '  exact text \n')
  const comparison = domain.compareSelectedFeedbackComponents(changed)
  assert.equal(comparison.assessmentChanged, true)
  assert.equal(comparison.current.assessment.component_assessments[0].justification, '  exact text \n')
  comparison.current.assessment.component_assessments.reverse()
  assert.deepEqual(initial, before)
  assert.equal(domain.hasUncheckpointedSelectedFeedback(changed), true)
  let r1 = domain.checkpointSelectedFeedback(changed, 'field_blur', pairedNow)
  const reference = domain.latestSelectedFeedbackCheckpoint(r1).artifact
  r1 = domain.recordEvaluation(r1, {
    questionnaire_id: 'feedback_final', questionnaire_version: '1.0.0', status: 'skipped',
    artifact: reference, timestamp: pairedNow,
  }, pairedNow)
  r1.feedback.review.selected_review.finalization = {
    assessment: { outcome: 'agree', artifact: reference, timestamp: pairedNow },
    feedback: { outcome: 'agree', artifact: reference, timestamp: pairedNow },
  }
  assert.equal(domain.hasUncheckpointedSelectedFeedback(r1), false)
  assert.deepEqual(domain.checkpointSelectedFeedback(r1, 'field_blur', pairedNow), r1)
  const edited = wp2Edit(r1, 'R2')
  assert.equal(domain.hasUncheckpointedSelectedFeedback(edited), true)
  const r2 = domain.checkpointSelectedFeedback(edited, 'field_blur', pairedNow)
  assert.equal(r2.feedback.review.selected_review.finalization, undefined)
  assert.deepEqual(r2.evaluations, r1.evaluations)
  assert.deepEqual(r2.feedback.conditions, before.feedback.conditions)
  assert.deepEqual(r2.analytics, before.analytics)
  assert.deepEqual(r2.feedback.review.selection, before.feedback.review.selection)
  assert.deepEqual(r2.evaluations.find(item => item.questionnaire_id === 'feedback_baseline'), before.evaluations[0])
  assert.deepEqual(r2.feedback.review.selected_review.revisions[0], r1.feedback.review.selected_review.revisions[0])
  assert.throws(() => domain.recordEvaluation(r2, { ...r1.evaluations.at(-1), status: 'submitted', responses: {} }, pairedNow, 'updated'), /current selected feedback checkpoint/)
})

test('WP2-T19–T20: transition validation rejects invalid appended checkpoints and accepts coalesced history', () => {
  const initial = wp2Session()
  const r1 = domain.checkpointSelectedFeedback(wp2Edit(initial, 'one'), 'field_blur', pairedNow)
  const r2 = domain.checkpointSelectedFeedback(wp2Edit(r1, 'two'), 'item_added', pairedNow)
  assert.doesNotThrow(() => domain.assertResearchSessionTransition(initial, r2))
  const noOp = structuredClone(r1)
  noOp.feedback.review.selected_review.revisions[0].feedback = domain.selectedFeedbackOriginalProjection(initial)
  assert.throws(() => domain.assertResearchSessionTransition(initial, noOp), /must differ/)
  const noEvent = structuredClone(r1)
  noEvent.events.pop()
  assert.throws(() => domain.assertResearchSessionTransition(initial, noEvent), /exactly one revision event/)
  const wrongEvent = structuredClone(r1)
  wrongEvent.events.at(-1).details.trigger = 'item_added'
  assert.throws(() => domain.assertResearchSessionTransition(initial, wrongEvent), /ordered revision event/)
  const duplicate = structuredClone(r1)
  appendResearchEvent(duplicate, 'feedback_revision_recorded', structuredClone(duplicate.events.at(-1).details))
  assert.throws(() => domain.assertResearchSessionTransition(initial, duplicate), /exactly one revision event/)
  const staleOutcome = structuredClone(r2)
  staleOutcome.feedback.review.selected_review.finalization = {
    assessment: { outcome: 'agree', artifact: selectedReference(staleOutcome, 1), timestamp: pairedNow },
  }
  assert.throws(() => domain.assertResearchSessionTransition(r1, staleOutcome), /invalidate outdated/)
})

test('WP2-T21: event and checkpoint capacity failures do not mutate inputs', () => {
  const revisionFull = wp2Session()
  const review = revisionFull.feedback.review.selected_review
  const draft = structuredClone(review.draft)
  review.revisions = Array.from({ length: 499 }, (_, index) => ({
    revision: index + 1, timestamp: pairedNow, trigger: 'field_blur', feedback: structuredClone(draft),
  }))
  review.draft.assessment.component_assessments[0].justification = 'different'
  const full = domain.checkpointSelectedFeedback(revisionFull, 'field_blur', pairedNow)
  assert.equal(full.feedback.review.selected_review.revisions.length, 500)
  const atCapacity = wp2Edit(full, 'over capacity')
  const revisionBefore = structuredClone(atCapacity)
  assert.throws(() => domain.checkpointSelectedFeedback(atCapacity, 'field_blur', pairedNow), /500/)
  assert.deepEqual(atCapacity, revisionBefore)
  const eventFull = wp2Edit(wp2Session(), 'changed')
  while (eventFull.events.length < 9999) {
    eventFull.events.push({ sequence: eventFull.events.length + 1, timestamp: pairedNow, type: 'reflection_prepared', details: null })
  }
  const lastEvent = domain.checkpointSelectedFeedback(eventFull, 'field_blur', pairedNow)
  assert.equal(lastEvent.events.length, 10000)
  const overEventCapacity = wp2Edit(lastEvent, 'over event capacity')
  const eventsBefore = structuredClone(overEventCapacity)
  assert.throws(() => domain.checkpointSelectedFeedback(overEventCapacity, 'field_blur', pairedNow), /10000/)
  assert.deepEqual(overEventCapacity, eventsBefore)
})

test('CR-R06: same-reference updates are allowed for the current selected revision', () => {
  const session = createModernReviewSession()
  const current = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: selectedReference(session, 2),
    timestamp: pairedNow,
    responses: { overall_quality: 4 },
  }, pairedNow)
  const updated = domain.recordEvaluation(current, {
    ...current.evaluations.at(-1),
    timestamp: '2026-12-01T10:00:01.000Z',
    responses: { overall_quality: 5 },
  }, '2026-12-01T10:00:01.000Z', 'updated')
  assert.equal(updated.evaluations.at(-1).responses.overall_quality, 5)
  assert.equal(updated.events.at(-1).type, 'evaluation_updated')
  assert.doesNotThrow(() => domain.assertResearchSessionTransition(current, updated))
})

test('CR-R07: historical final evaluation updates and removals are rejected', () => {
  let previous = createReviewAtCheckpoint(createModernReviewSession(), 1)
  previous = domain.recordEvaluation(previous, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: selectedReference(previous, 1),
    timestamp: pairedNow,
    responses: { overall_quality: 4 },
  }, pairedNow)
  previous = appendSelectedCheckpoint(previous)
  const changed = structuredClone(previous)
  changed.evaluations[1].responses.overall_quality = 5
  changed.revision++
  changed.updated_at = '2026-12-01T10:00:01.000Z'
  appendResearchEvent(changed, 'evaluation_updated', {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    artifact: selectedReference(changed, 1),
  }, changed.updated_at)
  assert.throws(() => domain.assertResearchSessionTransition(previous, changed), /current selected feedback checkpoint/)

  const removed = structuredClone(previous)
  removed.evaluations = removed.evaluations.filter(item => item.questionnaire_id !== 'feedback_final')
  removed.revision++
  removed.updated_at = '2026-12-01T10:00:02.000Z'
  assert.throws(() => domain.assertResearchSessionTransition(previous, removed), /orphaned|cannot be removed or reassigned/)
})

test('CR-R08: approval rejects empty or blank qualitative feedback', () => {
  const session = createTerminalSession('approved')
  session.feedback.review.selected_review.draft.feedback = { strengths: [{ message: '  ' }] }
  session.feedback.review.selected_review.revisions.at(-1).feedback = structuredClone(
    session.feedback.review.selected_review.draft,
  )
  assert.throws(() => domain.parseResearchSession(session), /at least one nonblank feedback message/)
})

test('CR-R09: rejection permits structurally valid incomplete feedback with supported reasons', () => {
  const session = createTerminalSession('rejected', { reasons: ['PEDAGOGICAL_FIT'] })
  assert.deepEqual(session.feedback.review.selected_review.draft.feedback.strengths[0].message, '')
  assert.doesNotThrow(() => domain.parseResearchSession(session))
})

test('CR-R10: terminal decisions without a resolved baseline are rejected', () => {
  const session = createTerminalSession()
  const selectedReview = session.feedback.review.selected_review
  delete selectedReview.baseline_reference
  session.evaluations = session.evaluations.filter(item => item.questionnaire_id !== 'feedback_baseline')
  session.events = session.events.filter(event => !(event.type === 'evaluation_skipped'
    && event.details?.questionnaire_id === 'feedback_baseline'))
  session.events.forEach((event, index) => { event.sequence = index + 1 })
  assert.throws(() => domain.parseResearchSession(session), /before the baseline is resolved|requires a resolved selected-original baseline/)
})

test('CR-R11: independent finalization outcomes survive export and restore', () => {
  for (const outcome of ['assessment', 'feedback']) {
    const session = createModernReviewSession()
    const reference = selectedReference(session, 2)
    session.feedback.review.selected_review.finalization = {
      [outcome]: { outcome: 'agree', artifact: reference, timestamp: pairedNow },
    }
    const parsed = domain.parseResearchSession(session)
    const restored = domain.migrateWorkspaceExport(createWorkspaceExport([parsed])).sessions[0]
    assert.deepEqual(restored.feedback.review.selected_review.finalization, parsed.feedback.review.selected_review.finalization)
  }
})

test('CR-R12: terminal decisions reject missing or outdated finalization outcomes', () => {
  const missing = createTerminalSession()
  delete missing.feedback.review.selected_review.finalization.assessment
  assert.throws(() => domain.parseResearchSession(missing), /both review outcomes/)

  const outdated = createTerminalSession()
  outdated.feedback.review.selected_review.finalization.assessment.artifact.revision = 1
  assert.throws(() => domain.parseResearchSession(outdated), /does not resolve|latest selected feedback revision|both review outcomes/)
})

test('CR-R13: a sole OTHER rejection reason requires a nonblank explanation', () => {
  assert.throws(() => createTerminalSession('rejected', { reasons: ['OTHER'] }), /sole OTHER rejection reason/)
})

test('CR-R14: OTHER with another supported reason does not require an explanation', () => {
  const session = createTerminalSession('rejected', { reasons: ['OTHER', 'PEDAGOGICAL_FIT'] })
  assert.equal(session.feedback.review.selected_review.decision.explanation, undefined)
})

test('CR-R15: paired questionnaires cannot be recorded before explicit selection', () => {
  for (const questionnaire_id of ['feedback_baseline', 'feedback_final']) {
    const session = confirmPair(createConfirmedSession())
    session.evaluations.push({
      questionnaire_id,
      questionnaire_version: '1.0.0',
      status: 'skipped',
      artifact: { type: 'feedback', revision: questionnaire_id === 'feedback_baseline' ? 0 : 1 },
      timestamp: pairedNow,
    })
    appendResearchEvent(session, 'evaluation_skipped', {
      questionnaire_id,
      questionnaire_version: '1.0.0',
      artifact: structuredClone(session.evaluations.at(-1).artifact),
    })
    assert.throws(() => domain.parseResearchSession(session), /explicit candidate selection/)
  }
})

test('CR-R16: historical artifact-shaped references cannot replace modern selected references', () => {
  const session = createModernReviewSession()
  session.evaluations[0].artifact = { type: 'feedback', revision: 0 }
  assert.throws(() => domain.parseResearchSession(session), /Selected feedback reference is invalid|Resolved baseline must match/)
})

test('CR-R17: draft questionnaires transition to submitted or skipped with matching events', () => {
  for (const status of ['submitted', 'skipped']) {
    let session = createSelectedPreBaselineSession()
    const draft = {
      questionnaire_id: 'feedback_baseline',
      questionnaire_version: '1.0.0',
      status: 'draft',
      artifact: selectedReference(session, 0),
      timestamp: pairedNow,
      ...(status === 'submitted' ? { responses: { overall_quality: 4 } } : {}),
    }
    session = domain.recordEvaluation(session, draft, pairedNow)
    const resolved = domain.recordEvaluation(session, {
      ...draft,
      status,
      timestamp: '2026-12-01T10:00:01.000Z',
    }, '2026-12-01T10:00:01.000Z', status)
    assert.equal(resolved.feedback.review.selected_review.baseline_reference.revision, 0)
    assert.equal(resolved.events.at(-1).type, status === 'submitted' ? 'evaluation_submitted' : 'evaluation_skipped')
    assert.doesNotThrow(() => domain.assertResearchSessionTransition(session, resolved))
  }
  for (const status of ['submitted', 'skipped']) {
    let session = createModernReviewSession()
    const draft = {
      questionnaire_id: 'feedback_final',
      questionnaire_version: '1.0.0',
      status: 'draft',
      artifact: selectedReference(session, 2),
      timestamp: pairedNow,
      ...(status === 'submitted' ? { responses: { overall_quality: 4 } } : {}),
    }
    session = domain.recordEvaluation(session, draft, pairedNow)
    const resolved = domain.recordEvaluation(session, {
      ...draft,
      status,
      timestamp: '2026-12-01T10:00:01.000Z',
    }, '2026-12-01T10:00:01.000Z', status)
    assert.equal(resolved.evaluations.at(-1).status, status)
    assert.equal(resolved.events.at(-1).type, status === 'submitted' ? 'evaluation_submitted' : 'evaluation_skipped')
    assert.doesNotThrow(() => domain.assertResearchSessionTransition(session, resolved))
  }
})

test('CR-R18: draft evaluation persistence emits no false resolution event', () => {
  const session = createModernReviewSession()
  const draft = domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'draft',
    artifact: selectedReference(session, 2),
    timestamp: pairedNow,
  }, pairedNow)
  assert.equal(draft.events.length, session.events.length)
  assert.equal(draft.events.some(event => ['evaluation_submitted', 'evaluation_updated', 'evaluation_skipped'].includes(event.type)
    && event.details?.questionnaire_id === 'feedback_final'), false)
  assert.deepEqual(domain.migrateWorkspaceExport(createWorkspaceExport([draft])).sessions[0].evaluations, draft.evaluations)
})

test('CR-R19: terminal sessions reject higher-revision direct mutations', () => {
  const previous = createTerminalSession()
  const changed = structuredClone(previous)
  changed.feedback.review.selected_review.finalization.assessment.outcome = 'other'
  changed.revision++
  changed.updated_at = '2026-12-01T10:00:01.000Z'
  assert.throws(() => domain.assertResearchSessionTransition(previous, changed), /Terminal sessions are read-only/)
})

test('CR-R20: terminal events must be present, exact, and unique', () => {
  const missing = createTerminalSession()
  missing.events = missing.events.filter(event => event.type !== 'feedback_approved')
  assert.throws(() => domain.parseResearchSession(missing), /exactly one matching decision event/)

  const contradictory = createTerminalSession()
  const decisionEvent = contradictory.events.find(event => event.type === 'feedback_approved')
  decisionEvent.type = 'feedback_rejected'
  assert.throws(() => domain.parseResearchSession(contradictory), /exactly one matching decision event/)

  const mismatchedReference = createTerminalSession()
  mismatchedReference.events.at(-1).details.generation_run_id = 'different-run'
  assert.throws(() => domain.parseResearchSession(mismatchedReference), /exact selected feedback reference/)

  const duplicate = createTerminalSession()
  appendResearchEvent(duplicate, 'feedback_approved', structuredClone(
    duplicate.events.find(event => event.type === 'feedback_approved').details,
  ))
  assert.throws(() => domain.parseResearchSession(duplicate), /exactly one matching decision event/)

  const orphaned = createModernReviewSession()
  appendResearchEvent(orphaned, 'feedback_approved', {
    feedback_revision: 2,
    condition: 'G1',
    generation_run_id: orphaned.feedback.review.selection.generation_run_id,
    artifact: selectedReference(orphaned, 2),
  })
  assert.throws(() => domain.parseResearchSession(orphaned), /decision events require their exact selected feedback decision/)
})

test('CR-R21: exact terminal decision events parse and round-trip', () => {
  const session = createTerminalSession()
  const restored = domain.parseWorkspaceExport(createWorkspaceExport([session])).sessions[0]
  assert.deepEqual(restored.feedback.review.selected_review.decision, session.feedback.review.selected_review.decision)
  assert.deepEqual(restored.events.at(-1), session.events.at(-1))
})

test('CR-R22: historical migration is lossless, idempotent and adds no M8 activity', () => {
  const historical = createValidSession()
  historical.events.push({ sequence: 2, timestamp: now, type: 'analytics_rejected', details: null })
  const migrated = domain.migrateResearchSession(historical)
  assert.deepEqual(migrated.events, historical.events)
  assert.deepEqual(migrated.evaluations, historical.evaluations)
  assert.deepEqual(domain.migrateResearchSession(migrated), migrated)
  assert.equal(migrated.events.some(event => [
    'feedback_comparison_assigned',
    'paired_feedback_evaluation_resolved',
    'feedback_condition_selected',
    'feedback_approved',
    'feedback_rejected',
  ].includes(event.type)), false)
})

test('CR-R23: M7 originals, comparability, attempt histories and manual validation remain intact', () => {
  const session = createModernReviewSession()
  const pair = session.feedback.conditions
  assert.equal(feedbackContracts.compareFeedbackPair(pair.G1.original, pair['G1.1'].original).comparable, true)
  const changedOriginal = structuredClone(session)
  changedOriginal.feedback.conditions.G1.original.provenance.run_id = 'changed-run'
  changedOriginal.revision++
  changedOriginal.updated_at = '2026-12-01T10:00:01.000Z'
  assert.throws(() => domain.assertResearchSessionTransition(session, changedOriginal))

  const changedHistory = structuredClone(session)
  changedHistory.feedback.conditions.G1.attempt_ids[0] = 'rewritten-attempt'
  changedHistory.revision++
  changedHistory.updated_at = '2026-12-01T10:00:01.000Z'
  assert.throws(() => domain.assertResearchSessionTransition(session, changedHistory))

  const permissiveManual = structuredClone(session)
  permissiveManual.feedback.review.selected_review.draft.assessment.component_assessments[0].band = 1.5
  permissiveManual.feedback.review.selected_review.draft.assessment.component_assessments[0].justification = ''
  permissiveManual.feedback.review.selected_review.draft.feedback.strengths[0].message = ''
  assert.doesNotThrow(() => domain.parseResearchSession(permissiveManual))
})

test('M8 preserves permissive manual assessment and incomplete feedback in v1.3', () => {
  const session = createModernReviewSession()
  const content = session.feedback.review.selected_review.draft
  content.assessment.component_assessments[0].band = 1.5
  content.assessment.component_assessments[0].justification = ''
  content.assessment.component_assessments[0].evidence_segment_ids = []
  content.assessment.component_assessments[0].intermediate_score_explanation = 'Synthetic explanation.'
  content.assessment.component_assessments[1].intermediate_score_explanation = 'Retained on integer score.'
  content.feedback.strengths[0].message = ''
  assert.doesNotThrow(() => domain.parseResearchSession(session))

  content.assessment.component_assessments[0].band = 1.25
  assert.throws(() => domain.parseResearchSession(session), /half-step|score|band/i)
})

test('M8 migration advances 1.0, 1.1, and 1.2 contracts without rewriting legacy evaluations', () => {
  const session10 = createValidSession()
  const session11 = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-research-session-1.1.0.json', import.meta.url), 'utf8'))
  const session12 = {
    ...domain.migrateResearchSession(session11),
    schema_version: '1.2.0',
  }
  assert.equal(domain.migrateResearchSession(session10).schema_version, '1.4.0')
  assert.equal(domain.migrateResearchSession(session11).schema_version, '1.4.0')
  assert.equal(domain.parseResearchSession(session12).schema_version, '1.2.0')
  assert.equal(domain.migrateResearchSession(session12).schema_version, '1.4.0')
  const paired12 = { ...confirmPair(createConfirmedSession()), schema_version: '1.2.0' }
  assert.doesNotThrow(() => domain.parseResearchSession(paired12))
  assert.throws(() => domain.parseResearchSession({
    ...paired12,
    feedback: { ...paired12.feedback, review: {} },
  }), /Invalid research session/)

  const workspace11 = JSON.parse(readFileSync(new URL('../schemas/g1.1/example-workspace-export-1.1.0.json', import.meta.url), 'utf8'))
  assert.equal(domain.migrateWorkspaceExport(workspace11).schema_version, '1.5.0')
  const { letter_configuration: _configuration, ...currentWorkspace } = domain.migrateWorkspaceExport(workspace11)
  const workspace12 = {
    ...currentWorkspace,
    schema_version: '1.2.0',
    sessions: domain.migrateWorkspaceExport(workspace11).sessions.map(session => ({
      ...session,
      schema_version: '1.2.0',
    })),
  }
  assert.equal(domain.migrateWorkspaceExport(workspace12).schema_version, '1.5.0')

  const historical = structuredClone(session12)
  historical.feedback.revisions = [
    { revision: 1, timestamp: '2026-11-29T14:00:00.000Z', trigger: 'field_blur', feedback: {} },
    { revision: 2, timestamp: '2026-11-29T15:00:00.000Z', trigger: 'field_blur', feedback: {} },
  ]
  historical.evaluations = [{
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'submitted',
    artifact: { type: 'feedback', revision: 1 },
    timestamp: '2026-11-29T14:30:00.000Z',
    responses: {},
  }]
  assert.throws(() => domain.parseResearchSession(historical), /actual final feedback revision/)
  const migratedHistorical = domain.migrateResearchSession(historical)
  assert.deepEqual(migratedHistorical.evaluations, historical.evaluations)
  assert.deepEqual(migratedHistorical.feedback.revisions, historical.feedback.revisions)
  assert.equal(migratedHistorical.schema_version, '1.4.0')

  const modern = createModernReviewSession()
  const mixedExport = {
    kind: 'prebi_workspace_export',
    schema_version: '1.4.0',
    exported_at: pairedNow,
    lecturer_id: modern.lecturer_id,
    application_version: 'test',
    sessions: [
      modern,
      { ...domain.migrateResearchSession(session10), lecturer_id: modern.lecturer_id },
    ],
  }
  const restored = domain.migrateWorkspaceExport(mixedExport)
  assert.equal(restored.schema_version, '1.5.0')
  assert.equal(restored.sessions.length, 2)
  assert.deepEqual(domain.parseWorkspaceExport(restored), restored)
  assert.deepEqual(domain.migrateWorkspaceExport(restored), restored)
})

test('WP1 orders bundles and positions without inferring historical positions', () => {
  const bundleA = '00000000-0000-4000-8000-000000000001'
  const bundleB = '00000000-0000-4000-8000-000000000002'
  const make = (bundle, label, position, created) => ({
    ...domain.migrateResearchSession(createValidSession({ bundle_id: bundle, reflection_label: label, created_at: created })),
    bundle_position: position,
  })
  const sessions = [
    make(bundleB, 'R001', 0, '2026-01-02T00:00:00Z'),
    make(bundleA, 'R010', null, '2026-01-01T00:00:00Z'),
    make(bundleA, 'R002', null, '2026-01-02T00:00:00Z'),
    make(bundleA, 'R099', 2, '2026-01-02T00:00:00Z'),
    make(bundleA, 'R100', 0, '2026-01-02T00:00:00Z'),
  ]
  assert.deepEqual(domain.orderResearchSessions(sessions).map(item => item.reflection_label), ['R100', 'R099', 'R002', 'R010', 'R001'])
  const tieA = make(bundleA, 'R002', null, '2026-01-01T00:00:00Z')
  const tieB = make(bundleB, 'R002', null, '2026-01-01T00:00:00Z')
  const tieA2 = { ...tieA, session_id: randomUUID(), reflection_id: '00000000-0000-4000-8000-000000000001', reflection_label: 'R0002' }
  tieA.reflection_id = '00000000-0000-4000-8000-000000000002'
  assert.deepEqual(domain.orderResearchSessions([tieB, tieA, tieA2]).map(item => item.reflection_id), [tieA2.reflection_id, tieA.reflection_id, tieB.reflection_id])
  const duplicate = { ...sessions[4], session_id: randomUUID(), reflection_id: randomUUID() }
  assert.throws(() => domain.parseWorkspaceExport({ ...createValidExport([]), schema_version: '1.4.0', sessions: [...sessions, duplicate] }), /positions/)
})

test('Correction: concurrent and reused analytics attempts are rejected', () => {
  let session = domain.createResearchSession(
    domain.brandId('L03'),
    randomUUID(),
    { reflection_id: randomUUID(), reflection_label: 'R001', prepared_text: 'Synthetic reflection text.' },
  )
  session = domain.beginAnalyticsRequest(session, 'analytics-repeat', now)
  assert.throws(() => domain.beginAnalyticsRequest(session, 'analytics-concurrent', now), /pending/)
  const interrupted = domain.recoverInterruptedRequests(session, now)
  assert.throws(() => domain.beginAnalyticsRequest(interrupted, 'analytics-repeat', now), /already used/)
})

test('Correction: recovery restores pending state without external request', () => {
  let session = domain.createResearchSession(
    domain.brandId('L03'),
    randomUUID(),
    { reflection_id: randomUUID(), reflection_label: 'R001', prepared_text: 'Synthetic reflection text.' },
  )
  session = domain.beginAnalyticsRequest(session, 'analytics-recovery', now)
  session = domain.recoverInterruptedRequests(session, now)
  assert.strictEqual(session.analytics_request.state, 'interrupted')
  assert.strictEqual(session.events.at(-1).type, 'analytics_interrupted')
  domain.parseResearchSession(session)
})
