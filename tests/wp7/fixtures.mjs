import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { createArtifact, createConfirmedSession, createPairArtifacts, confirmPair, now } from '../feedbackTestUtils.mjs'

const domain = createRequire(import.meta.url)(process.env.PREBI_RESEARCH_CONTRACTS_MODULE)
const lecturerId = 'wp7-synthetic-lecturer'
const bundleId = '00000000-0000-4000-8000-000000000701'
const reflectionText = 'Im Mathematikunterricht lösten die Kinder Aufgaben in ihrem eigenen Tempo. Ich beobachtete unterschiedliche Lösungswege und möchte künftig gezielter auf die Voraussetzungen eingehen.'

function prepared(index, label, text = reflectionText) {
  const session = createConfirmedSession({
    text,
    sessionId: `00000000-0000-4000-8000-${String(701 + index).padStart(12, '0')}`,
    reflectionId: `00000000-0000-4000-8000-${String(801 + index).padStart(12, '0')}`,
    bundleId,
    lecturerId,
  })
  session.reflection_label = label
  session.bundle_position = index
  session.analytics.reviewed.segments[0].process_labels = [
    { label: 'SW', source: 'llm', confidence: 'confirmed', explanation: null },
    { label: 'UA', source: 'lecturer', confidence: 'confirmed', explanation: null },
  ]
  return session
}

function paired(session) {
  const artifacts = createPairArtifacts(session)
  for (const [condition, artifact] of Object.entries(artifacts)) {
    artifact.output.feedback = {
      strengths: [{ message: `Die Reflexion enthält einen konkreten Beleg (${condition}).`, evidence_segment_ids: ['s1'] }],
      weaknesses: [{ message: 'Die Beobachtungen könnten noch genauer belegt werden.', evidence_segment_ids: ['s1'] }],
      suggestions: [{ message: 'Vergleichen Sie beim nächsten Mal mehrere konkrete Beobachtungen.', evidence_segment_ids: ['s1'] }],
    }
    artifact.output.assessment.component_assessments = artifact.output.assessment.component_assessments.map(item => ({
      ...item,
      justification: `Die Reflexion stützt die Bewertung der Dimension ${item.dimension_id} mit einer konkreten Beobachtung.`,
      evidence_segment_ids: ['s1'],
      intermediate_score_explanation: item.band % 1
        ? 'Der untere Anker ist erfüllt; einzelne Merkmale des nächsten Ankers sind erkennbar.'
        : item.intermediate_score_explanation,
    }))
  }
  return confirmPair(session, artifacts)
}

function assign(session) {
  return domain.initializeFeedbackReview(session, now, () => 0)
}

function select(session, label = 'A') {
  let next = assign(session)
  next = domain.skipPairedFeedbackEvaluation(next, now)
  return domain.selectFeedbackCandidate(next, label, now)
}

function resolveBaseline(session) {
  const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  return domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_baseline',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact,
    timestamp: now,
  }, now, 'skipped')
}

function resolveFinalQuestionnaire(session) {
  const artifact = domain.latestSelectedFeedbackCheckpoint(session).artifact
  return domain.recordEvaluation(session, {
    questionnaire_id: 'feedback_final',
    questionnaire_version: '1.0.0',
    status: 'skipped',
    artifact,
    timestamp: now,
  }, now, 'skipped')
}

function finalize(session, status) {
  let next = resolveBaseline(session)
  next = domain.recordSelectedFeedbackOutcome(next, 'assessment', 'agree', undefined, now)
  next = domain.recordSelectedFeedbackOutcome(next, 'feedback', 'agree', undefined, now)
  next = resolveFinalQuestionnaire(next)
  const artifact = domain.latestSelectedFeedbackCheckpoint(next).artifact
  return status === 'approved'
    ? domain.commitSelectedFeedbackDecision(next, artifact, { status: 'approved' }, now)
    : domain.commitSelectedFeedbackDecision(next, artifact, {
      status: 'rejected', reasons: ['TOO_GENERAL'],
    }, now)
}

export function buildWp7Sessions() {
  const sessions = []

  sessions.push(paired(prepared(0, 'R001', 'Ich reflektiere eine Mathematikstunde mit unterschiedlichen Lösungswegen.')))

  let r002 = assign(paired(prepared(1, 'R002')))
  r002 = domain.updatePairedFeedbackEvaluationDraft(r002, {
    release_readiness: { A: 'ready' }, comments: { A: 'Synthetic unvollständiger Entwurf.' },
  }, now)
  sessions.push(r002)

  let r003 = assign(paired(prepared(2, 'R003')))
  r003 = domain.updatePairedFeedbackEvaluationDraft(r003, {
    release_readiness: { A: 'ready', B: 'edit' }, preference: 'tie',
  }, now)
  r003 = domain.resolvePairedFeedbackEvaluation(r003, now)
  sessions.push(r003)

  sessions.push(select(paired(prepared(3, 'R004'))))

  let r005 = resolveBaseline(select(paired(prepared(4, 'R005'))))
  const draft = domain.currentSelectedFeedbackDraft(r005)
  draft.feedback.strengths[0].message = 'Noch nicht checkpointete synthetische Änderung.'
  r005 = domain.updateSelectedFeedbackDraft(r005, draft, now)
  sessions.push(r005)

  let r006 = resolveBaseline(select(paired(prepared(5, 'R006'))))
  const prior = domain.currentSelectedFeedbackDraft(r006)
  prior.feedback.strengths[0].message = 'Historischer Fragebogenstand.'
  r006 = domain.updateSelectedFeedbackDraft(r006, prior, now)
  r006 = domain.checkpointSelectedFeedback(r006, 'field_blur', now)
  r006 = resolveFinalQuestionnaire(r006)
  const revised = domain.currentSelectedFeedbackDraft(r006)
  revised.feedback.strengths[0].message = 'Neue Revision nach historischer Antwort.'
  r006 = domain.updateSelectedFeedbackDraft(r006, revised, now)
  r006 = domain.checkpointSelectedFeedback(r006, 'field_blur', now)
  sessions.push(r006)

  sessions.push(finalize(select(paired(prepared(6, 'R007'))), 'approved'))
  sessions.push(finalize(select(paired(prepared(7, 'R008'))), 'rejected'))

  const legacyApproved = structuredClone(finalize(select(paired(prepared(8, 'R009'))), 'approved'))
  delete legacyApproved.feedback.review.selected_review.decision.student_content_scope
  legacyApproved.schema_version = '1.3.0'
  sessions.push(domain.migrateResearchSession(legacyApproved))

  let r010 = prepared(9, 'R010')
  const g1 = createArtifact(r010, 'G1')
  const g1Attempt = `wp7-single-${randomUUID()}`
  r010 = domain.beginPairedFeedbackRequest(r010, 'G1', g1Attempt, now)
  r010 = domain.finishPairedFeedbackRequest(r010, 'G1', g1Attempt, 'succeeded', now, g1, undefined, g1.provenance.backend_commit)
  const g11Attempt = `wp7-incomplete-${randomUUID()}`
  r010 = domain.beginPairedFeedbackRequest(r010, 'G1.1', g11Attempt, now)
  r010 = domain.finishPairedFeedbackRequest(r010, 'G1.1', g11Attempt, 'failed', now, undefined, 'synthetic_failure', g1.provenance.backend_commit)
  sessions.push(r010)

  for (const [index, session] of sessions.entries()) {
    session.reflection_label = `R${String(index + 1).padStart(3, '0')}`
    session.bundle_position = index
    domain.parseResearchSession(session)
    if (session.feedback?.format === 'paired_document_generation') {
      for (const condition of ['G1', 'G1.1']) {
        const artifact = session.feedback.conditions[condition].original
        if (artifact) {
          if (artifact.provenance.rubric_id !== 'unterrichtsreflexion-expert'
            || artifact.provenance.rubric_version !== '1.3.0'
            || artifact.provenance.rubric_artifact_sha256
              !== 'a44919040b64274985d3a086441ac41f07e58d716175336b4825c64f5d2fbcc0') {
            throw new Error('Synthetic fixture rubric provenance differs from the accepted rubric.')
          }
        }
      }
    }
  }
  if (new Set(sessions.map(session => session.reflection_id)).size !== 10
    || sessions.some(session => session.bundle_id !== sessions[0].bundle_id
      || session.lecturer_id !== sessions[0].lecturer_id)) {
    throw new Error('Mixed workspace fixture identity constraints are invalid.')
  }
  return sessions
}

export function buildWp7WorkspaceExport() {
  return domain.parseWorkspaceExport({
    kind: 'prebi_workspace_export',
    schema_version: '1.4.0',
    exported_at: now,
    lecturer_id: lecturerId,
    application_version: '0.1.0',
    sessions: buildWp7Sessions(),
  })
}
