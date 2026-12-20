import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import test from 'node:test'

if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })

const require = createRequire(import.meta.url)
const persistenceModulePath = process.env.PREBI_ADJUDICATION_PERSISTENCE_MODULE
const localModulePath = join(dirname(persistenceModulePath), 'localSessions.js')
const localEntries = new Map()
const localStorageHarness = { readError: null, readHook: null, writeCount: 0, primaryWrites: 0, pairWriteError: null }
require.cache[localModulePath] = {
  id: localModulePath,
  filename: localModulePath,
  loaded: true,
  exports: {
    async readSession(key) {
      const hookError = localStorageHarness.readHook?.(key)
      if (hookError) throw hookError
      if (localStorageHarness.readError) throw localStorageHarness.readError
      return structuredClone(localEntries.get(key))
    },
    async writeSession(key, value) {
      localStorageHarness.writeCount += 1
      localEntries.set(key, structuredClone(value))
    },
    async writeSessionPair(key, value, companionKey, companion, writePrimary = true) {
      if (localStorageHarness.pairWriteError) throw localStorageHarness.pairWriteError
      localStorageHarness.writeCount += 1
      if (writePrimary) {
        localStorageHarness.primaryWrites += 1
        localEntries.set(key, structuredClone(value))
      }
      if (companion === undefined) localEntries.delete(companionKey)
      else localEntries.set(companionKey, structuredClone(companion))
    },
    async listSessions(prefix) {
      return [...localEntries.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, value: structuredClone(value) }))
    },
  },
}
const {
  ADJUDICATION_BASELINE_ID,
  ADJUDICATION_SCHEMA_VERSION,
  FROZEN_REFERENCE_SHA256,
  REFERENCE_RATIONALE_STARTER,
  readinessReasons,
  pairwiseReasons,
  adjudicationComplete,
  blindedFeedbackForStage,
  originalReadinessComments,
  originalReferenceComments,
  confirmFinalStage,
  confirmReferenceStage,
  createAdjudicationExport,
  createAdjudicationSession,
  createCorrectionRevision,
  pairwiseStageComplete,
  readinessStageComplete,
  referenceStageComplete,
  referenceStageConfirmed,
  setAdjudicationOutcome,
  setRubricAmbiguity,
  sha256Text,
  stageProgress,
  validateAdjudicationExport,
  validateAdjudicationInputs,
  validateAdjudicationSession,
} = require(process.env.PREBI_ADJUDICATION_MODULE)
const { adjudicationEditorId, nextUnfinishedReflection, pendingReadinessLabels, reflectionProgress, stageForSelectedReflection, unsavedDraftItems } = require(join(dirname(process.env.PREBI_ADJUDICATION_MODULE), 'adjudicationNavigation.js'))
const { AdjudicationPersistence } = require(persistenceModulePath)
const { frozenRubricContext } = require(join(dirname(persistenceModulePath), 'frozenRubricContext.js'))
const { AdjudicationSummary, AdjudicationFooter, AdjudicationTaskProgress, PairwiseContinuation, ReadinessGate, ReferenceContinuation, StageBlockers, UnsavedDraftNotice } = require(join(dirname(persistenceModulePath), 'AdjudicationProgress.js'))
const { adjudicationAnnotationLevel, decisionDisplayState, decisionSaveStatus, rubricMarkControls, rubricMarkIsDirty } = require(join(dirname(persistenceModulePath), 'adjudicationAnnotation.js'))
const { validateAdjudicationDrafts, outcomeBaseline, ambiguityBaseline } = require(join(dirname(persistenceModulePath), 'adjudicationDrafts.js'))
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { canonicalEvaluationJson, pairCandidates, validateEvaluationBundle } = require(process.env.PREBI_PAIRWISE_VALIDATION_MODULE)
const example = JSON.parse(readFileSync(new URL('../public/pairwise-evaluation-example.json', import.meta.url), 'utf8'))
const now = '2026-12-17T02:00:00.000Z'
let lockQueue = Promise.resolve()
const webLocks = { request(_name, action) {
  const pending = lockQueue.then(action)
  lockQueue = pending.catch(() => {})
  return pending
} }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: webLocks } })

function makeBundle() {
  const base = validateEvaluationBundle(example)
  const cases = Array.from({ length: 18 }, (_, index) => {
    const sourceCase = structuredClone(base.cases[index % base.cases.length])
    return {
      ...sourceCase,
      case_id: `synthetic-case-${String(index + 1).padStart(2, '0')}`,
      reflection_id: `synthetic-reflection-${String(index + 1).padStart(2, '0')}`,
    }
  })
  return validateEvaluationBundle({ ...base, cases })
}

function preferencesFor(evaluationCase, expert, index) {
  return ['A-B', 'A-C', 'B-C'].map((key, pairIndex) => {
    const [candidate1, candidate2] = pairCandidates(evaluationCase.display_order, key)
    const preference = expert === 'E01' || (index + pairIndex) % 3 === 0 ? 'first' : 'tie'
    return {
      candidate_1: candidate1,
      candidate_2: candidate2,
      preference,
      preferred_candidate_id: preference === 'tie' ? null : candidate1,
    }
  })
}

function makeExport(bundle, bundleHash, evaluatorId, expert, bCTieCaseIndexes = [], readinessMismatchCaseIndexes = []) {
  return {
    schema_version: '1.2.0',
    protocol_id: bundle.protocol_id,
    protocol_version: bundle.protocol_version,
    reference_score_protocol: {
      protocol_id: bundle.reference_scoring.protocol_id,
      protocol_version: bundle.reference_scoring.protocol_version,
      rubric_version: bundle.reference_scoring.rubric_version,
    },
    evaluator_id: evaluatorId,
    input_bundle_sha256: bundleHash,
    completion_status: 'complete',
    started_at: now,
    updated_at: now,
    completed_at: now,
    completed_case_count: 18,
    total_case_count: 18,
    cases: bundle.cases.map((evaluationCase, index) => {
      const scoreE01 = { SW: 2, UA: 1.5, HA: 1 }
      const scoreE02 = { SW: index % 2 ? 2 : 1.5, UA: 1.5, HA: 0.5 }
      const releaseE01 = Object.fromEntries(evaluationCase.candidates.map((candidate, candidateIndex) => [candidate.candidate_id, ['ready', 'edit', 'reject'][candidateIndex]]))
      const releaseE02 = Object.fromEntries(evaluationCase.candidates.map((candidate, candidateIndex) => [
        candidate.candidate_id,
        (index === 0 || index === 3 || readinessMismatchCaseIndexes.includes(index)) && candidateIndex === 0 ? 'edit' : index === 0 && candidateIndex === 1 ? 'reject' : ['ready', 'edit', 'reject'][candidateIndex],
      ]))
      const scores = expert === 'E01' ? scoreE01 : scoreE02
      return {
        case_id: evaluationCase.case_id,
        reflection_id: evaluationCase.reflection_id,
        display_order: { ...evaluationCase.display_order },
        reference_scores: Object.fromEntries(Object.entries(scores).map(([dimensionId, score]) => [dimensionId, {
          score,
          ...(index === 0 && dimensionId === 'SW' ? { comment: `Synthetic ${expert} comment.` } : {}),
        }])),
        reference_confirmed_at: now,
        release_readiness: expert === 'E01' ? releaseE01 : releaseE02,
        pairwise_preferences: preferencesFor(evaluationCase, expert, index).map((preference, pairIndex) =>
          bCTieCaseIndexes.includes(index) && pairIndex === 2
            ? { ...preference, preference: 'tie', preferred_candidate_id: null }
            : preference),
        completed_at: now,
      }
    }),
  }
}

async function fixture(evaluatorIds = ['expert-alpha', 'expert-beta'], { bCTieCaseIndexes = [], readinessMismatchCaseIndexes = [] } = {}) {
  const bundle = makeBundle()
  const sourceBundleHash = await sha256Text(canonicalEvaluationJson(bundle))
  const export1 = makeExport(bundle, sourceBundleHash, evaluatorIds[0], 'E01', bCTieCaseIndexes, readinessMismatchCaseIndexes)
  const export2 = makeExport(bundle, sourceBundleHash, evaluatorIds[1], 'E02', bCTieCaseIndexes, readinessMismatchCaseIndexes)
  const sources = {
    E01: { evaluator_id: export1.evaluator_id, sha256: await sha256Text(JSON.stringify(export1)), raw_json: JSON.stringify(export1) },
    E02: { evaluator_id: export2.evaluator_id, sha256: await sha256Text(JSON.stringify(export2)), raw_json: JSON.stringify(export2) },
  }
  const attestation = {
    baseline_id: ADJUDICATION_BASELINE_ID,
    researcher_id: 'researcher-01',
    source_export_sha256: { E01: sources.E01.sha256, E02: sources.E02.sha256 },
    evaluator_mapping: { E01: sources.E01.evaluator_id, E02: sources.E02.evaluator_id },
    attests_completed_frozen_evidence: true,
    attested_at: now,
  }
  const session = await createAdjudicationSession(bundle, sourceBundleHash, sources, attestation, now)
  return { bundle, sourceBundleHash, sources, attestation, session }
}

function disagreements(session, kind) {
  return session.records.filter(record => record.judgment_type === kind && record.status === 'pending')
}

function resolveKind(session, kind, unresolvedUnitId) {
  for (const record of disagreements(session, kind)) {
    const unresolved = record.unit_id === unresolvedUnitId
    session = setAdjudicationOutcome(
      session,
      record.unit_id,
      unresolved ? 'unresolved' : 'consensus',
      unresolved ? undefined : record.original_e01,
      `${record.judgment_type} criterion considered.`,
      now,
      unresolved || kind === 'reference_score' ? undefined : kind === 'release_readiness' ? 'assessment_accuracy' : 'reflection_fit',
    )
  }
  return session
}

function confirmReference(session) {
  for (const evaluationCase of session.input_bundle.cases) {
    session = confirmReferenceStage(session, evaluationCase.case_id, 'E01', now)
    session = confirmReferenceStage(session, evaluationCase.case_id, 'E02', now)
  }
  return session
}

function finishAll(session, unresolvedUnitId) {
  session = resolveKind(session, 'reference_score', unresolvedUnitId)
  session = confirmReference(session)
  session = resolveKind(session, 'release_readiness', unresolvedUnitId)
  session = resolveKind(session, 'pairwise_preference', unresolvedUnitId)
  return session
}

function resolveCaseKind(session, kind, caseId) {
  for (const record of session.records.filter(item => item.case_id === caseId && item.judgment_type === kind && item.status === 'pending')) {
    session = setAdjudicationOutcome(
      session,
      record.unit_id,
      'consensus',
      record.original_e01,
      `Synthetic ${kind} decision.`,
      now,
      kind === 'reference_score' ? undefined : kind === 'release_readiness' ? 'assessment_accuracy' : 'reflection_fit',
    )
  }
  return session
}

function completeCase(session, caseId) {
  session = resolveCaseKind(session, 'reference_score', caseId)
  session = confirmReferenceStage(confirmReferenceStage(session, caseId, 'E01', now), caseId, 'E02', now)
  session = resolveCaseKind(session, 'release_readiness', caseId)
  return resolveCaseKind(session, 'pairwise_preference', caseId)
}

async function assertRestoreRejectedWithoutWrite(existing, backup) {
  localEntries.clear()
  const key = `adjudication::${existing.source_bundle_sha256}::${existing.source_exports.E01.sha256}::${existing.source_exports.E02.sha256}`
  const original = structuredClone(existing)
  localEntries.set(key, original)
  localStorageHarness.writeCount = 0

  await assert.rejects(
    () => new AdjudicationPersistence(key).restoreBackup(backup, validateAdjudicationSession),
  )
  assert.deepEqual(localEntries.get(key), original)
  assert.equal(localStorageHarness.writeCount, 0)
}

test('synthetic E01/E02 imports verify mapping, exact hashes, complete matching and attestation', async () => {
  const { bundle, sourceBundleHash, sources, attestation, session } = await fixture()
  const summary = await validateAdjudicationInputs(bundle, sourceBundleHash, sources)
  assert.equal(summary.case_count, 18)
  assert.equal(summary.judgment_count, 162)
  assert.deepEqual(summary.evaluator_mapping, { E01: 'expert-alpha', E02: 'expert-beta' })
  assert.deepEqual(session.attestation.source_export_sha256, { E01: sources.E01.sha256, E02: sources.E02.sha256 })
  assert.equal(session.records.length, 162)
  assert.ok(session.records.some(record => record.status === 'agreed_without_adjudication'))
  assert.ok(session.records.some(record => record.status === 'pending'))

  await assert.rejects(() => createAdjudicationSession(bundle, sourceBundleHash, sources, {
    ...attestation,
    source_export_sha256: { ...attestation.source_export_sha256, E02: '0'.repeat(64) },
  }, now), /attestierten Prüfsummen/)
  await assert.rejects(() => createAdjudicationSession(bundle, sourceBundleHash, sources, {
    ...attestation,
    attests_completed_frozen_evidence: false,
  }, now), /Forscherattestierung/)

  const changedHash = { ...sources, E02: { ...sources.E02, sha256: 'a'.repeat(64) } }
  await assert.rejects(() => validateAdjudicationInputs(bundle, sourceBundleHash, changedHash), /SHA-256-Prüfsumme/)

  const sameIdentityExport = makeExport(bundle, sourceBundleHash, 'expert-alpha', 'E02')
  const sameIdentitySources = {
    ...sources,
    E02: { evaluator_id: sameIdentityExport.evaluator_id, raw_json: JSON.stringify(sameIdentityExport), sha256: await sha256Text(JSON.stringify(sameIdentityExport)) },
  }
  await assert.rejects(() => validateAdjudicationInputs(bundle, sourceBundleHash, sameIdentitySources), /unterschiedliche Bewertungs-IDs/)
})

test('matching rejects duplicate cases, bundle mismatch, and candidate-map/orientation changes', async () => {
  const { bundle, sourceBundleHash, sources } = await fixture()
  const brokenMapping = JSON.parse(sources.E02.raw_json)
  ;[brokenMapping.cases[0].display_order.A, brokenMapping.cases[0].display_order.B] = [brokenMapping.cases[0].display_order.B, brokenMapping.cases[0].display_order.A]
  const brokenRaw = JSON.stringify(brokenMapping)
  const brokenSources = {
    ...sources,
    E02: { evaluator_id: sources.E02.evaluator_id, raw_json: brokenRaw, sha256: await sha256Text(brokenRaw) },
  }
  await assert.rejects(() => validateAdjudicationInputs(bundle, sourceBundleHash, brokenSources), /abweichende Kandidatenzuordnung/)

  const duplicate = JSON.parse(sources.E01.raw_json)
  duplicate.cases[1].case_id = duplicate.cases[0].case_id
  const duplicateRaw = JSON.stringify(duplicate)
  const duplicateSources = {
    ...sources,
    E01: { evaluator_id: sources.E01.evaluator_id, raw_json: duplicateRaw, sha256: await sha256Text(duplicateRaw) },
  }
  await assert.rejects(() => validateAdjudicationInputs(bundle, sourceBundleHash, duplicateSources), /doppelte oder ungültige Fall-IDs/)

  await assert.rejects(() => validateAdjudicationInputs(bundle, 'f'.repeat(64), sources), /Prüfsumme des eingefrorenen Evaluationspakets/)
})

test('matching rejects duplicate reflection identities even when both hashed exports match the bundle', async () => {
  const bundle = makeBundle()
  bundle.cases[1].reflection_id = bundle.cases[0].reflection_id
  const bundleHash = await sha256Text(canonicalEvaluationJson(bundle))
  const makeSource = async (id, role) => {
    const raw = JSON.stringify(makeExport(bundle, bundleHash, id, role))
    return { evaluator_id: id, raw_json: raw, sha256: await sha256Text(raw) }
  }
  const sources = {
    E01: await makeSource('expert-alpha', 'E01'),
    E02: await makeSource('expert-beta', 'E02'),
  }
  await assert.rejects(() => validateAdjudicationInputs(bundle, bundleHash, sources), /unterschiedliche Reflexions-IDs/)
})

test('progress visibility follows stage gates and preserves global completion', async () => {
  const { session } = await fixture()
  const caseId = session.input_bundle.cases[0].case_id
  const initialReference = stageProgress(session, 'reference', caseId)
  const renderProgress = (currentSession, stage, progress) => {
    const globalComplete = currentSession.records.filter(record => record.status !== 'pending').length
    const props = {
      stage,
      progress,
      records: currentSession.records,
      reflectionProgress: reflectionProgress(currentSession, caseId),
      globalProgress: {
        complete: globalComplete,
        total: 162,
        pending: currentSession.records.filter(record => record.status === 'pending').length,
        confirmedReflections: currentSession.input_bundle.cases.filter(item => referenceStageConfirmed(currentSession, item.case_id)).length,
        reflectionTotal: currentSession.input_bundle.cases.length,
      },
      finalizationReady: adjudicationComplete(currentSession),
      finalized: false,
    }
    return renderToStaticMarkup(createElement(AdjudicationSummary, props)) + renderToStaticMarkup(createElement(AdjudicationFooter, props))
  }
  const changedFeedback = structuredClone(session)
  for (const record of changedFeedback.records) {
    if (record.judgment_type !== 'reference_score') record.status = 'unresolved'
  }
  assert.deepEqual(stageProgress(changedFeedback, 'reference', caseId), initialReference)
  const referenceMarkup = renderProgress(session, 'reference', initialReference)
  const changedFeedbackMarkup = renderProgress(changedFeedback, 'reference', stageProgress(changedFeedback, 'reference', caseId))
  assert.notEqual(changedFeedbackMarkup, referenceMarkup)
  assert.match(referenceMarkup, /Referenz.*54/)
  assert.match(referenceMarkup, /Referenz 1\/3/)
  assert.match(referenceMarkup, /E01 Referenzbestätigung: fehlt/)
  assert.match(referenceMarkup, /E02 Referenzbestätigung: fehlt/)
  assert.match(referenceMarkup, /Freigabe/)
  assert.match(referenceMarkup, /Paarpräferenz/)
  for (const [kind, name] of [['reference_score', 'Referenz'], ['release_readiness', 'Freigabe'], ['pairwise_preference', 'Paarpräferenz']]) {
    const records = session.records.filter(record => record.judgment_type === kind)
    const completed = records.filter(record => record.status !== 'pending').length
    assert.match(referenceMarkup, new RegExp(`${name}: ${completed}/${records.length} abgeschlossen`))
  }
  assert.match(referenceMarkup, /Referenzbestätigungen \d+\/18 Reflexionen/)
  assert.match(referenceMarkup, /Endbestätigung ist erst verfügbar/)
  assert.equal(initialReference.total, 54)
  assert.throws(() => stageProgress(session, 'readiness', caseId), /Referenzbestätigung/)
  assert.throws(() => stageProgress(session, 'pairwise', caseId), /Referenzbestätigung/)
  assert.throws(() => stageProgress(session, 'confirmation', caseId), /Gesamtübersicht/)

  let next = session
  for (const record of disagreements(next, 'reference_score').filter(record => record.case_id === caseId)) {
    next = setAdjudicationOutcome(next, record.unit_id, 'consensus', record.original_e01, 'Rubrikanker geprüft.', now)
  }
  next = confirmReferenceStage(confirmReferenceStage(next, caseId, 'E01', now), caseId, 'E02', now)
  const readiness = stageProgress(next, 'readiness', caseId)
  const readinessMarkup = renderProgress(next, 'readiness', readiness)
  assert.match(readinessMarkup, /Freigabe dieses Falls.*1\/3/)
  assert.match(readinessMarkup, /Freigabe 1\/3/)
  assert.match(readinessMarkup, /Paarpräferenz/)
  assert.match(readinessMarkup, /Endbestätigung ist erst verfügbar/)
  assert.equal(readiness.total, 3)
  assert.equal(readiness.pending, 2)
  assert.throws(() => stageProgress(next, 'pairwise', caseId), /Freigabeurteile/)
  for (const record of disagreements(next, 'release_readiness').filter(record => record.case_id === caseId)) {
    next = setAdjudicationOutcome(next, record.unit_id, 'consensus', record.original_e01, 'Freigabekriterium geprüft.', now, 'assessment_accuracy')
  }
  assert.equal(stageProgress(next, 'readiness', caseId).complete, 3)
  const pairwise = stageProgress(next, 'pairwise', caseId)
  const pairwiseMarkup = renderProgress(next, 'pairwise', pairwise)
  assert.match(pairwiseMarkup, /Paarpräferenz dieses Falls.*\d\/3/)
  assert.match(pairwiseMarkup, /Paarpräferenz \d\/3/)
  assert.match(pairwiseMarkup, /Freigabe/)
  assert.match(pairwiseMarkup, /Endbestätigung ist erst verfügbar/)
  assert.doesNotMatch(pairwiseMarkup, /Alle 9 Urteile für diese Reflexion sind abgeschlossen/)
  assert.equal(pairwise.total, 3)
  assert.notDeepEqual(pairwise, stageProgress(next, 'readiness', caseId))
  const completedPairwise = completeCase(next, caseId)
  const completedPairwiseMarkup = renderProgress(
    completedPairwise,
    'pairwise',
    stageProgress(completedPairwise, 'pairwise', caseId),
  )
  assert.match(completedPairwiseMarkup, /Alle 9 Urteile für diese Reflexion sind abgeschlossen/)
  for (const stage of ['reference', 'readiness']) {
    assert.match(renderProgress(completedPairwise, stage, stageProgress(completedPairwise, stage, caseId)), /Alle 9 Urteile für diese Reflexion sind abgeschlossen/)
  }
  assert.match(completedPairwiseMarkup, /Endbestätigung ist erst verfügbar/)
  assert.doesNotMatch(completedPairwiseMarkup, /Urteile abgeschlossen \d+\/162/)
  const otherCaseId = next.input_bundle.cases[1].case_id
  assert.throws(() => stageProgress(next, 'readiness', otherCaseId), /Referenzbestätigung/)

  const finished = finishAll(next)
  assert.equal(stageProgress(finished, 'confirmation', caseId).total, 162)
  const finishedMarkup = renderProgress(finished, 'confirmation', stageProgress(finished, 'confirmation', caseId))
  assert.match(finishedMarkup, /Gesamt.*162/)
  assert.match(finishedMarkup, /Referenz 3\/3/)
  assert.match(finishedMarkup, /Freigabe 3\/3/)
  assert.match(finishedMarkup, /Paarpräferenz 3\/3/)
  assert.match(finishedMarkup, /E01 Referenzbestätigung: aktuell/)
  assert.match(finishedMarkup, /E02 Referenzbestätigung: aktuell/)
  assert.match(finishedMarkup, /Urteile abgeschlossen 162\/162/)
  assert.match(finishedMarkup, /Referenzbestätigungen 18\/18 Reflexionen/)
  const referenceRecord = finished.records.find(record => record.case_id === caseId && record.judgment_type === 'reference_score' && record.status === 'consensus')
  const revised = setAdjudicationOutcome(finished, referenceRecord.unit_id, 'consensus', referenceRecord.consensus_value, 'Rubrik erneut geprüft.', now)
  assert.throws(() => stageProgress(revised, 'readiness', caseId), /Referenzbestätigung/)
  assert.throws(() => stageProgress(revised, 'confirmation', caseId), /Gesamtübersicht/)
})

test('progress bars distinguish agreements, consensus, unresolved and pending for each judgment type', async () => {
  const { session } = await fixture()
  const caseId = session.input_bundle.cases[0].case_id
  const counts = [
    ['reference_score', 'Referenz', 1, 2, 3],
    ['release_readiness', 'Freigabe', 4, 5, 6],
    ['pairwise_preference', 'Paarpräferenz', 7, 8, 9],
  ]
  const records = counts.flatMap(([kind, , agreed, consensus, unresolved]) =>
    session.records.filter(record => record.judgment_type === kind).map((record, index) => ({
      ...record,
      status: index < agreed ? 'agreed_without_adjudication'
        : index < agreed + consensus ? 'consensus'
          : index < agreed + consensus + unresolved ? 'unresolved' : 'pending',
    })),
  )
  const markup = renderToStaticMarkup(createElement(AdjudicationSummary, {
    stage: 'reference',
    progress: stageProgress(session, 'reference', caseId),
    records,
    reflectionProgress: reflectionProgress(session, caseId),
    globalProgress: { complete: 0, total: 162, pending: 162, confirmedReflections: 0, reflectionTotal: 18 },
    finalizationReady: false,
    finalized: false,
  }))

  for (const [, name, agreed, consensus, unresolved] of counts) {
    const complete = agreed + consensus + unresolved
    const pending = 54 - complete
    assert.match(markup, new RegExp(`<strong>${name}: ${complete}/54 abgeschlossen</strong><progress value="${complete}" max="54" aria-label="${name}: ${complete} von 54 abgeschlossen"></progress><span>${agreed} übernommen · ${consensus} Konsens · ${unresolved} ungelöst · ${pending} offen</span>`))
  }
})

test('task trackers show local and overall open decisions before and after each task', async () => {
  const { session } = await fixture()
  const caseId = session.input_bundle.cases[0].case_id
  const markup = (current, stage, position) => renderToStaticMarkup(createElement(AdjudicationTaskProgress, {
    stage, records: current.records, caseId, position,
  }))
  for (const [stage, label, overall] of [
    ['reference', 'Reflexionsbewertung', '27 von 54 bearbeitet · 27 offen'],
    ['readiness', 'Freigabebereitschaft', '51 von 54 bearbeitet · 3 offen'],
    ['pairwise', 'Paarpräferenz', '18 von 54 bearbeitet · 36 offen'],
  ]) {
    for (const position of ['start', 'end']) {
      const output = markup(session, stage, position)
      assert.match(output, new RegExp(`${label}: Fortschritt ${position === 'start' ? 'vor' : 'nach'} den Entscheidungen`))
      assert.match(output, /Diese Reflexion: 1 von 3 bearbeitet · 2 offen/)
      assert.ok(output.includes(`Alle Reflexionen: ${overall}`))
    }
  }
  let next = resolveCaseKind(session, 'reference_score', caseId)
  next = confirmReferenceStage(confirmReferenceStage(next, caseId, 'E01', now), caseId, 'E02', now)
  const pending = next.records.find(record => record.case_id === caseId && record.judgment_type === 'release_readiness' && record.status === 'pending')
  next = setAdjudicationOutcome(next, pending.unit_id, 'unresolved', undefined, 'Keine Einigung.', now)
  for (const position of ['start', 'end']) {
    const output = markup(next, 'readiness', position)
    assert.match(output, /Diese Reflexion: 2 von 3 bearbeitet · 1 offen/)
    assert.match(output, /Alle Reflexionen: 52 von 54 bearbeitet · 2 offen/)
    assert.match(output, /1 ungelöst dokumentiert/)
  }
  next = resolveCaseKind(next, 'release_readiness', caseId)
  const completed = markup(next, 'readiness', 'end')
  assert.match(completed, /class="is-complete"><strong>Diese Reflexion: 3 von 3 bearbeitet · 0 offen<\/strong><span class="adjudication-progress-status">Abgeschlossen/)
  assert.match(completed, /class="is-open"><strong>Alle Reflexionen: 53 von 54 bearbeitet · 1 offen<\/strong><span class="adjudication-progress-status">Offen/)
  const edited = renderToStaticMarkup(createElement(AdjudicationTaskProgress, { stage: 'readiness', records: next.records, caseId, position: 'end', dirty: true }))
  assert.match(edited, /class="is-open"><strong>Diese Reflexion: 3 von 3 bearbeitet · 0 offen<\/strong><span class="adjudication-progress-status">Änderungen offen/)
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  for (const stage of ['reference', 'readiness', 'pairwise']) {
    assert.match(workbench, new RegExp(`<AdjudicationTaskProgress stage="${stage}"[^>]*position="start"`))
    assert.match(workbench, new RegExp(`<AdjudicationTaskProgress stage="${stage}"[^>]*position="end"`))
  }
})

test('reflection progress and next-open navigation preserve B-C tie agreement and stage gating', async () => {
  const { session } = await fixture(undefined, { bCTieCaseIndexes: [0], readinessMismatchCaseIndexes: [1] })
  const [firstCase, secondCase] = session.input_bundle.cases
  const bCAgreement = session.records.find(record =>
    record.case_id === firstCase.case_id && record.judgment_type === 'pairwise_preference' && record.pair_key === 'B-C')
  assert.ok(bCAgreement)
  assert.equal(bCAgreement.original_e01, 'tie')
  assert.equal(bCAgreement.original_e02, 'tie')
  assert.equal(bCAgreement.status, 'agreed_without_adjudication')
  assert.equal(reflectionProgress(session, firstCase.case_id).pairwise.complete, 2)

  const completedFirst = completeCase(session, firstCase.case_id)
  const completedFirstProgress = reflectionProgress(completedFirst, firstCase.case_id)
  assert.deepEqual(completedFirstProgress.reference, { complete: 3, total: 3 })
  assert.deepEqual(completedFirstProgress.readiness, { complete: 3, total: 3 })
  assert.deepEqual(completedFirstProgress.pairwise, { complete: 3, total: 3 })
  assert.deepEqual(completedFirstProgress.confirmations, { E01: 'current', E02: 'current' })
  assert.equal(completedFirstProgress.complete, true)
  assert.deepEqual(nextUnfinishedReflection(completedFirst, 0), {
    caseIndex: 1,
    caseId: secondCase.case_id,
    stage: 'reference',
  })

  let secondReferenceReady = resolveCaseKind(completedFirst, 'reference_score', secondCase.case_id)
  secondReferenceReady = confirmReferenceStage(
    confirmReferenceStage(secondReferenceReady, secondCase.case_id, 'E01', now),
    secondCase.case_id,
    'E02',
    now,
  )
  assert.deepEqual(nextUnfinishedReflection(secondReferenceReady, 0), {
    caseIndex: 1,
    caseId: secondCase.case_id,
    stage: 'readiness',
  })

  const secondReadinessComplete = resolveCaseKind(secondReferenceReady, 'release_readiness', secondCase.case_id)
  assert.deepEqual(nextUnfinishedReflection(secondReadinessComplete, 0), {
    caseIndex: 1,
    caseId: secondCase.case_id,
    stage: 'pairwise',
  })

  const confirmedReference = secondReadinessComplete.records.find(record =>
    record.case_id === secondCase.case_id && record.judgment_type === 'reference_score' && record.status === 'consensus')
  const staleReference = setAdjudicationOutcome(
    secondReadinessComplete,
    confirmedReference.unit_id,
    'consensus',
    confirmedReference.consensus_value,
    'Synthetic reference revision invalidates confirmation.',
    now,
  )
  assert.deepEqual(reflectionProgress(staleReference, secondCase.case_id).confirmations, { E01: 'missing', E02: 'missing' })
  assert.equal(nextUnfinishedReflection(staleReference, 0).stage, 'reference')

  const skipCompleted = completeCase(session, secondCase.case_id)
  assert.equal(nextUnfinishedReflection(skipCompleted, 0).caseIndex, 2)

  let wraparound = session
  for (const evaluationCase of session.input_bundle.cases.slice(1)) {
    wraparound = completeCase(wraparound, evaluationCase.case_id)
  }
  assert.deepEqual(nextUnfinishedReflection(wraparound, 17), {
    caseIndex: 0,
    caseId: firstCase.case_id,
    stage: 'reference',
  })
  assert.equal(nextUnfinishedReflection(finishAll(session), 0), null)
  assert.throws(() => nextUnfinishedReflection(session, 18), /ausgewählte Reflexion ist ungültig/)
})

test('selecting an unconfirmed reflection keeps reference continuation visible after confirmation', async () => {
  const { session } = await fixture()
  const caseId = session.input_bundle.cases[1].case_id
  const next = resolveCaseKind(session, 'reference_score', caseId)

  for (const previousStage of ['readiness', 'pairwise']) {
    const selectedStage = stageForSelectedReflection(next, caseId, previousStage)
    assert.equal(selectedStage, 'reference')
    const oneConfirmed = confirmReferenceStage(next, caseId, 'E01', now)
    assert.equal(stageForSelectedReflection(oneConfirmed, caseId, previousStage), 'reference')
    const bothConfirmed = confirmReferenceStage(oneConfirmed, caseId, 'E02', now)
    assert.equal(stageForSelectedReflection(bothConfirmed, caseId, selectedStage), 'reference')
    assert.equal(stageForSelectedReflection(bothConfirmed, caseId, previousStage), previousStage)
  }
})

test('agreements carry forward unchanged; disagreement rationale and original values are immutable', async () => {
  const { session } = await fixture()
  const agreement = session.records.find(record => record.status === 'agreed_without_adjudication')
  assert.ok(agreement)
  assert.equal(agreement.consensus_value, agreement.original_e01)
  assert.throws(() => setAdjudicationOutcome(session, agreement.unit_id, 'consensus', agreement.original_e01, 'Attempt edit', now), /unverändert übernommen/)

  const mismatch = session.records.find(record => record.status === 'pending')
  assert.ok(mismatch)
  assert.throws(() => setAdjudicationOutcome(session, mismatch.unit_id, 'consensus', mismatch.original_e01, '  ', now), /kriteriumsbezogene Begründung/)
  const resolved = setAdjudicationOutcome(session, mismatch.unit_id, 'consensus', mismatch.original_e01, 'Rubrikanker 2 passt besser.', now)
  const updated = resolved.records.find(record => record.unit_id === mismatch.unit_id)
  assert.equal(updated.original_e01, mismatch.original_e01)
  assert.equal(updated.original_e02, mismatch.original_e02)
  assert.equal(updated.status, 'consensus')
  assert.equal(updated.rationale, 'Rubrikanker 2 passt besser.')
})

test('reference-first gating, blinded display data and pairwise orientation are enforced', async () => {
  const { bundle, session } = await fixture()
  const evaluationCase = bundle.cases[0]
  assert.equal(blindedFeedbackForStage(bundle, evaluationCase.case_id, 'reference'), null)
  assert.equal(blindedFeedbackForStage(bundle, evaluationCase.case_id, 'confirmation'), null)
  const readinessView = blindedFeedbackForStage(bundle, evaluationCase.case_id, 'readiness')
  assert.deepEqual(readinessView.map(item => item.label), ['A', 'B', 'C'])
  assert.ok(readinessView.every(item => !Object.hasOwn(item, 'candidate_id')))
  assert.ok(readinessView.some(item => item.feedback.strengths?.[0].text))
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  const referenceStep = workbench.match(/\{displayStage === 'reference' &&([\s\S]*?)\n    \{displayStage === 'readiness'/)?.[1]
  assert.ok(referenceStep)
  assert.doesNotMatch(referenceStep, /FeedbackCard|candidateFor|visibleFeedback/)
  assert.match(workbench, /blindedFeedbackForStage\(session\.input_bundle, activeCase\.case_id, displayStage\)/)

  const readinessMismatch = disagreements(session, 'release_readiness')[0]
  assert.throws(() => setAdjudicationOutcome(session, readinessMismatch.unit_id, 'consensus', readinessMismatch.original_e01, 'category reason', now, 'assessment_accuracy'), /Referenzbewertung/)
  let next = resolveKind(session, 'reference_score')
  assert.equal(referenceStageComplete(next), true)
  assert.equal(referenceStageConfirmed(next), false)
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E01', now)
  assert.throws(() => setAdjudicationOutcome(next, readinessMismatch.unit_id, 'consensus', readinessMismatch.original_e01, 'category reason', now, 'assessment_accuracy'), /Referenzbewertung/)
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E02', now)
  assert.equal(referenceStageConfirmed(next, evaluationCase.case_id), true)
  const referenceConsensus = next.records.find(record => record.case_id === evaluationCase.case_id && record.judgment_type === 'reference_score' && record.status === 'consensus')
  next = setAdjudicationOutcome(next, referenceConsensus.unit_id, 'consensus', referenceConsensus.consensus_value, 'Rechecked using the rubric anchor.', now)
  assert.equal(referenceStageConfirmed(next, evaluationCase.case_id), false)
  assert.deepEqual(next.reference_confirmations[evaluationCase.case_id], {})
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E01', now)
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E02', now)
  next = setAdjudicationOutcome(next, readinessMismatch.unit_id, 'consensus', readinessMismatch.original_e01, 'category reason', now, 'assessment_accuracy')
  const pairMismatch = disagreements(next, 'pairwise_preference')[0]
  assert.throws(() => setAdjudicationOutcome(next, pairMismatch.unit_id, 'consensus', 'first', 'pair reason', now, 'reflection_fit'), /Freigabeurteile/)
  next = confirmReference(next)
  next = resolveKind(next, 'release_readiness')
  assert.equal(readinessStageComplete(next), true)
  next = setAdjudicationOutcome(next, pairMismatch.unit_id, 'consensus', 'first', 'pair reason', now, 'reflection_fit')
  assert.equal(pairwiseStageComplete(next), false)

  const pairRecord = next.records.find(record => record.judgment_type === 'pairwise_preference')
  const [expectedFirst, expectedSecond] = pairCandidates(evaluationCase.display_order, pairRecord.pair_key)
  assert.equal(pairRecord.candidate_1, expectedFirst)
  assert.equal(pairRecord.candidate_2, expectedSecond)
})

test('reflection summary clearly indicates its collapse action', () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../src/AdjudicationWorkbench.css', import.meta.url), 'utf8')
  assert.match(workbench, /adjudication-reflection-action"\>\{expanded \? 'Einklappen' : 'Ausklappen'\}/)
  assert.match(workbench, /setExpanded\(false\); summaryRef\.current\?\.focus\(\).*Reflexion einklappen/)
  assert.match(styles, /\.adjudication-reflection > summary \{[^}]*cursor: pointer !important/)
  assert.match(styles, /\.adjudication-reflection-collapse \{[^}]*margin-left: auto; display: flex;/)
})

test('readiness gate identifies the remaining feedback and explains how to unlock pairwise comparison', async () => {
  const { session } = await fixture()
  const evaluationCase = session.input_bundle.cases[0]
  const caseId = evaluationCase.case_id
  const labelFor = candidateId => Object.entries(evaluationCase.display_order).find(([, id]) => id === candidateId)[0]
  const firstLabel = labelFor(evaluationCase.candidates[0].candidate_id)
  const secondLabel = labelFor(evaluationCase.candidates[1].candidate_id)
  assert.deepEqual(new Set(pendingReadinessLabels(session, caseId)), new Set([firstLabel, secondLabel]))
  const blocked = renderToStaticMarkup(createElement(ReadinessGate, { pendingLabels: pendingReadinessLabels(session, caseId) }))
  assert.match(blocked, /Paarpräferenz ist noch gesperrt/)
  assert.ok(blocked.includes(`Feedback ${firstLabel}`) && blocked.includes(`Feedback ${secondLabel}`))
  assert.match(blocked, /als ungelöst/)

  let next = resolveCaseKind(session, 'reference_score', caseId)
  next = confirmReferenceStage(confirmReferenceStage(next, caseId, 'E01', now), caseId, 'E02', now)
  const first = next.records.find(record => record.case_id === caseId && record.judgment_type === 'release_readiness' && record.candidate_id === evaluationCase.candidates[0].candidate_id)
  next = setAdjudicationOutcome(next, first.unit_id, 'unresolved', undefined, 'Keine Einigung.', now)
  assert.deepEqual(pendingReadinessLabels(next, caseId), [secondLabel])
  assert.equal(readinessStageComplete(next, caseId), false)
  next = resolveCaseKind(next, 'release_readiness', caseId)
  assert.deepEqual(pendingReadinessLabels(next, caseId), [])
  assert.equal(readinessStageComplete(next, caseId), true)
  assert.match(renderToStaticMarkup(createElement(ReadinessGate, { pendingLabels: [] })), /Paarvergleiche sind freigegeben/)
  const dirty = renderToStaticMarkup(createElement(ReadinessGate, { pendingLabels: [], dirty: true }))
  assert.match(dirty, /ungespeicherten Eingaben/)
  assert.doesNotMatch(dirty, /Paarvergleiche sind freigegeben/)
})

test('stage blockers appear consistently at the top and end as gates change', () => {
  const props = { stage: 'reference', dirty: false, referenceConfirmed: false, readinessComplete: false, pairwiseComplete: false }
  const render = (values, position) => renderToStaticMarkup(createElement(StageBlockers, { ...values, position }))
  for (const position of ['header', 'end']) {
    const reference = render(props, position)
    assert.match(reference, /beide Referenzbestätigungen/)
    assert.equal(render({ ...props, referenceConfirmed: true }, position), '')
    const readiness = render({ ...props, stage: 'readiness', referenceConfirmed: true }, position)
    assert.match(readiness, /alle drei Freigabeurteile/)
    assert.equal(render({ ...props, stage: 'readiness', referenceConfirmed: true, readinessComplete: true }, position), '')
    assert.match(render({ ...props, stage: 'pairwise', referenceConfirmed: true, readinessComplete: true }, position), /Paarpräferenzen offen/)
    assert.equal(render({ ...props, stage: 'pairwise', referenceConfirmed: true, readinessComplete: true, pairwiseComplete: true }, position), '')
    const dirty = render({ ...props, dirty: true }, position)
    assert.match(dirty, /Ungespeicherte Eingaben/)
    assert.doesNotMatch(dirty, /Referenzbestätigungen/)
    assert.equal(render({ ...props, stage: 'confirmation' }, position), '')
  }
  assert.match(render(props, 'end'), /Hinweise zu weiteren Schritten/)
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.equal((workbench.match(/<StageBlockers \{\.\.\.blockerProps\} position="end" \/>/g) ?? []).length, 3)
  assert.match(workbench, /<StageBlockers \{\.\.\.blockerProps\} position="header" \/>/)
})

test('decision display distinguishes pending, completed, unresolved and unsaved edits', () => {
  assert.equal(decisionDisplayState('pending', false), 'open')
  assert.equal(decisionDisplayState('agreed_without_adjudication', false), 'complete')
  assert.equal(decisionDisplayState('consensus', false), 'complete')
  assert.equal(decisionDisplayState('unresolved', false), 'unresolved')
  assert.equal(decisionDisplayState('consensus', true), 'open')
  assert.equal(decisionDisplayState('unresolved', true), 'open')
})

test('unsaved draft warning identifies affected editors and clears only after every part is resolved', async () => {
  const { session } = await fixture()
  const evaluationCase = session.input_bundle.cases[0]
  const records = session.records.filter(record => record.case_id === evaluationCase.case_id)
  const reference = records.find(record => record.judgment_type === 'reference_score')
  const readiness = records.find(record => record.judgment_type === 'release_readiness')
  const pair = records.find(record => record.judgment_type === 'pairwise_preference')
  const otherCase = session.records.find(record => record.case_id !== evaluationCase.case_id)
  const dirty = new Set([
    `${reference.unit_id}:outcome`, `${reference.unit_id}:ambiguity`,
    `${readiness.unit_id}:outcome`, `${pair.unit_id}:outcome`, `${otherCase.unit_id}:outcome`,
  ])
  const items = unsavedDraftItems(session, evaluationCase.case_id, dirty)
  assert.equal(items.length, 3)
  const ref = items.find(item => item.id === adjudicationEditorId(reference.unit_id))
  assert.equal(ref.outcome, true)
  assert.equal(ref.ambiguity, true)
  assert.match(ref.label, new RegExp(reference.dimension_id))
  const label = Object.entries(evaluationCase.display_order).find(([, candidate]) => candidate === readiness.candidate_id)[0]
  assert.ok(items.some(item => item.label === `Feedback ${label}`))
  assert.ok(items.some(item => item.label === `Paar ${pair.pair_key.replace('-', '–')}`))
  const markup = renderToStaticMarkup(createElement(UnsavedDraftNotice, { items }))
  assert.match(markup, /Ein Entwurf ist auch bei lokaler Zwischenspeicherung noch keine übernommene Entscheidung/)
  assert.ok(markup.includes(`href="#${encodeURIComponent(ref.id)}"`))
  assert.match(markup, /Rubrikmarkierung speichern/)
  dirty.delete(`${reference.unit_id}:outcome`)
  assert.equal(unsavedDraftItems(session, evaluationCase.case_id, dirty).find(item => item.id === ref.id).outcome, false)
  assert.equal(unsavedDraftItems(session, evaluationCase.case_id, dirty).find(item => item.id === ref.id).ambiguity, true)
  dirty.clear()
  assert.equal(UnsavedDraftNotice({ items: unsavedDraftItems(session, evaluationCase.case_id, dirty) }), null)

  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.equal((workbench.match(/<UnsavedDraftNotice items=\{draftItems\}/g) ?? []).length, 3)
  assert.match(workbench, /Bestätigung noch nicht möglich:.*offene Referenzurteile/)
})

test('readiness consensus uses radios and changing the outcome clears the previous reason', () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.match(workbench, /reference \|\| record\.judgment_type === 'release_readiness'[\s\S]*?type="radio"/)
  assert.match(workbench, /const nextReason = reference \|\| value === selected \? primaryReason : ''/)
  assert.match(workbench, /updateOutcomeDraft\(value, rationale, nextReason\)/)
  assert.match(workbench, /<ReadinessGate pendingLabels=\{pendingReadinessLabels\(session, activeCase\.case_id\)\}/)
})

test('confirmed reference offers guarded continuation to the next reflection or readiness', () => {
  const actions = []
  const props = {
    confirmed: true, disabled: false, hasNextReflection: true,
    onNextReflection: () => actions.push('next'),
    onReadiness: () => actions.push('readiness'),
  }
  assert.equal(ReferenceContinuation({ ...props, confirmed: false }), null)
  const panel = ReferenceContinuation(props)
  const [, next, readiness] = panel.props.children
  assert.equal(next.props.disabled, false)
  assert.equal(readiness.props.disabled, false)
  next.props.onClick()
  readiness.props.onClick()
  assert.deepEqual(actions, ['next', 'readiness'])

  const [, disabledNext, disabledReadiness] = ReferenceContinuation({ ...props, disabled: true }).props.children
  assert.equal(disabledNext.props.disabled, true)
  assert.equal(disabledReadiness.props.disabled, true)
  const last = ReferenceContinuation({ ...props, hasNextReflection: false })
  assert.equal(last.props.children[1].props.disabled, true)
  assert.match(renderToStaticMarkup(last), /Dies ist die letzte Reflexion/)

  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.match(workbench, /confirmed=\{refConfirmed\}[\s\S]*?disabled=\{hasDirtyEditors \|\| Boolean\(session\.finalized_at\)\}/)
  assert.match(workbench, /hasNextReflection=\{activeCaseIndex \+ 1 < cases\.length\}/)
  assert.match(workbench, /onNextReflection=\{\(\) => \{ setActiveCaseIndex\(activeCaseIndex \+ 1\); setActiveStage\('reference'\)/)
  assert.match(workbench, /onReadiness=\{\(\) => \{ setActiveStage\('readiness'\)/)
})

test('completed pairwise agreements explain global confirmation blockers and offer the appropriate next step', async () => {
  const { bundle, sourceBundleHash, sources, attestation } = await fixture()
  const first = bundle.cases[0]
  const e01 = JSON.parse(sources.E01.raw_json)
  const e02 = JSON.parse(sources.E02.raw_json)
  e02.cases[0].pairwise_preferences = structuredClone(e01.cases[0].pairwise_preferences)
  const raw_json = JSON.stringify(e02)
  const updatedSources = { ...sources, E02: { ...sources.E02, raw_json, sha256: await sha256Text(raw_json) } }
  let session = await createAdjudicationSession(bundle, sourceBundleHash, updatedSources, {
    ...attestation, source_export_sha256: { E01: sources.E01.sha256, E02: updatedSources.E02.sha256 },
  }, now)
  session = resolveCaseKind(session, 'reference_score', first.case_id)
  session = confirmReferenceStage(confirmReferenceStage(session, first.case_id, 'E01', now), first.case_id, 'E02', now)
  session = resolveCaseKind(session, 'release_readiness', first.case_id)
  const pairs = session.records.filter(record => record.case_id === first.case_id && record.judgment_type === 'pairwise_preference')
  assert.equal(pairs.length, 3)
  assert.ok(pairs.every(record => record.status === 'agreed_without_adjudication'))
  assert.equal(reflectionProgress(session, first.case_id).complete, true)
  assert.equal(adjudicationComplete(session), false)
  const next = nextUnfinishedReflection(session, 0)
  assert.equal(next.caseIndex, 1)
  assert.equal(next.stage, 'reference')
  const actions = []
  const props = {
    reflectionComplete: true, dirty: false, finalizationReady: false,
    pendingJudgments: session.records.filter(record => record.status === 'pending').length,
    unconfirmedReflections: bundle.cases.filter(item => !referenceStageConfirmed(session, item.case_id)).length,
    nextReflectionNumber: next.caseIndex + 1,
    onNextReflection: () => actions.push('next'),
  }
  const output = renderToStaticMarkup(createElement(PairwiseContinuation, props))
  assert.match(output, /Diese Reflexion ist abgeschlossen/)
  assert.match(output, new RegExp(`${props.pendingJudgments} Urteile über alle Reflexionen hinweg`))
  assert.match(output, /In 17 Reflexionen sind die Referenzbewertungen noch nicht von beiden bestätigt/)
  assert.match(output, /Nächste offene Reflexion · 2/)
  PairwiseContinuation(props).props.children[3].props.onClick()
  assert.deepEqual(actions, ['next'])
  const referenceOnly = renderToStaticMarkup(createElement(PairwiseContinuation, { ...props, pendingJudgments: 0, unconfirmedReflections: 1 }))
  assert.doesNotMatch(referenceOnly, /Urteile über alle Reflexionen hinweg/)
  assert.match(referenceOnly, /In 1 Reflexion sind/)
  const ready = { ...props, finalizationReady: true, pendingJudgments: 0, unconfirmedReflections: 0, nextReflectionNumber: null }
  assert.equal(PairwiseContinuation(ready), null)
  assert.equal(PairwiseContinuation({ ...props, dirty: true }), null)
  assert.equal(PairwiseContinuation({ ...props, reflectionComplete: false }), null)
  assert.match(renderToStaticMarkup(createElement(PairwiseContinuation, { ...props, nextReflectionNumber: null })), /role="alert"/)
})

test('final review stays in pairwise and is unavailable for incomplete or dirty work', async () => {
  const { session } = await fixture()
  let ready = finishAll(session)
  assert.equal(adjudicationComplete(session), false)
  assert.equal(adjudicationComplete(ready), true)
  ready = confirmFinalStage(ready, 'E01', now)
  assert.equal(ready.finalized_at, null)
  const finalized = confirmFinalStage(ready, 'E02', now)
  assert.ok(finalized.finalized_at)
  assert.ok(createAdjudicationExport(finalized))

  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(workbench, /4 · Gemeinsame Bestätigung/)
  assert.match(workbench, /displayStage === 'pairwise' && <main[\s\S]*?allDone && !hasDirtyEditors && <section id="adjudication-final-review"/)
  assert.match(workbench, /next\.finalized_at \? 'pairwise' : 'reference'/)
  assert.match(workbench, /session\.finalized_at && <section className="adjudication-correction"/)
  assert.match(workbench, /if \(!session \|\| dirtyEditors\.size > 0\) return/)
})

test('original reference comments stay attached to their expert and dimension', async () => {
  const { bundle, session } = await fixture()
  const firstCase = bundle.cases[0]
  const comments = originalReferenceComments(session)
  assert.deepEqual(comments.get(firstCase.case_id)?.get('SW'), {
    E01: 'Synthetic E01 comment.',
    E02: 'Synthetic E02 comment.',
  })
  assert.equal(comments.get(firstCase.case_id)?.get('UA'), undefined)
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.match(workbench, /className="adjudication-original-comment"/)
  assert.match(workbench, /originalComments=\{originalCommentsBySource\.get\(record\.case_id\)/)
})

test('original readiness explanations stay attached to their case, candidate and expert', async () => {
  const { bundle, sourceBundleHash, sources, attestation } = await fixture()
  const first = bundle.cases[0]
  const second = bundle.cases[1]
  const [candidateA, candidateB, candidateC] = first.candidates.map(candidate => candidate.candidate_id)
  const exports = Object.fromEntries(['E01', 'E02'].map(role => [role, JSON.parse(sources[role].raw_json)]))
  exports.E01.cases[0].explanations = { [candidateA]: ' First expert.\nSecond line. ', [candidateB]: '  ' }
  exports.E02.cases[0].explanations = { [candidateA]: 'Second expert.', [candidateC]: 'Other feedback.' }
  exports.E01.cases[1].explanations = { [second.candidates[0].candidate_id]: 'Other reflection.' }
  const updatedSources = {}
  for (const role of ['E01', 'E02']) {
    const raw_json = JSON.stringify(exports[role])
    updatedSources[role] = { ...sources[role], raw_json, sha256: await sha256Text(raw_json) }
  }
  await validateAdjudicationInputs(bundle, sourceBundleHash, updatedSources)
  const session = await createAdjudicationSession(bundle, sourceBundleHash, updatedSources, {
    ...attestation, source_export_sha256: { E01: updatedSources.E01.sha256, E02: updatedSources.E02.sha256 },
  }, now)
  const comments = originalReadinessComments(session)
  assert.deepEqual(comments.get(first.case_id).get(candidateA), { E01: 'First expert.\nSecond line.', E02: 'Second expert.' })
  assert.equal(comments.get(first.case_id).get(candidateB), undefined)
  assert.deepEqual(comments.get(first.case_id).get(candidateC), { E02: 'Other feedback.' })
  assert.deepEqual(comments.get(second.case_id).get(second.candidates[0].candidate_id), { E01: 'Other reflection.' })
  assert.equal(comments.get(bundle.cases[2].case_id), undefined)
  assert.equal(originalReadinessComments((await fixture()).session).size, 0)
  assert.deepEqual(session.source_exports, updatedSources)

  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.match(workbench, /originalComments=\{readinessCommentsBySource\.get\(record\.case_id\)\?\.get\(candidateId\)\}/)
  assert.match(workbench, /const comment = originalComments\?\.\[role\]/)
  assert.match(workbench, /Ursprüngliche Begründung/)
  assert.match(workbench, /value === 'ready'[\s\S]*?früheren Freigabeentscheidung/)
})

test('rubric marking controls expose clear action and accurate persistence status', async () => {
  const controls = (hasSavedMark, hasDraft, dirty, persistence) =>
    rubricMarkControls({ hasSavedMark, hasDraft, dirty, persistence })
  assert.deepEqual(controls(false, false, false, 'saved'), { canClear: false, removeSaved: false, status: '' })
  assert.deepEqual(controls(false, true, true, 'saved'), { canClear: true, removeSaved: false, status: 'Änderungen noch nicht übernommen.' })
  assert.match(controls(true, true, false, 'saving').status, /lokale Speicherung läuft/)
  assert.match(controls(true, true, false, 'error').status, /nicht lokal gespeichert/)
  assert.equal(controls(true, true, false, 'saved').status, 'Markierung lokal gespeichert.')
  assert.equal(controls(true, true, false, 'saved').removeSaved, true)
  assert.equal(controls(true, true, true, 'saved').status, 'Änderungen noch nicht übernommen.')
})

test('optional rubric marks are clean when omitted or restored to the saved state', () => {
  assert.equal(rubricMarkIsDirty(undefined, new Set(), ''), false)
  assert.equal(rubricMarkIsDirty(undefined, new Set(['unclear']), ''), true)
  assert.equal(rubricMarkIsDirty(undefined, new Set(), ''), false)
  assert.equal(rubricMarkIsDirty(undefined, new Set(), 'Comment'), true)
  assert.equal(rubricMarkIsDirty(undefined, new Set(), ''), false)
  const saved = { dimension_id: 'SW', categories: ['unclear', 'illogical'], explanation: 'Example' }
  assert.equal(rubricMarkIsDirty(saved, new Set(['illogical', 'unclear']), 'Example'), false)
  assert.equal(rubricMarkIsDirty(saved, new Set(['unclear']), 'Example'), true)
  assert.equal(rubricMarkIsDirty(saved, new Set(['unclear', 'illogical']), ''), true)
  assert.equal(rubricMarkIsDirty(saved, new Set(['unclear', 'illogical']), 'Example'), false)
  assert.equal(rubricMarkIsDirty({ dimension_id: 'SW' }, new Set(), ''), false)
  assert.equal(rubricMarkIsDirty({ dimension_id: 'SW', explanation: 'Old' }, new Set(), 'Updated'), true)
  assert.equal(rubricMarkIsDirty({ dimension_id: 'SW', explanation: 'Old' }, new Set(), 'Old'), false)
})

test('adjudication displays only recognized nonzero annotation bands', () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.deepEqual(['Band 0', 'Band 0 (prüfbedürftig)', 'Band 1', 'Band 2 (prüfbedürftig)', 'Band 3', 'Band A', 'Band C (prüfbedürftig)', 'ausgeprägt']
    .map(adjudicationAnnotationLevel).filter(band => band !== null), ['Band A', 'Band B (prüfbedürftig)', 'Band C', 'Band A', 'Band C (prüfbedürftig)'])
  assert.match(workbench, /band: adjudicationAnnotationLevel\(annotation\.level\)[\s\S]*?\.filter\(annotation => annotation\.band !== null\)/)
})

test('decision acknowledgement reflects persistence and never claims a failed save succeeded', () => {
  assert.equal(decisionSaveStatus(false, 'saved'), '')
  assert.match(decisionSaveStatus(true, 'saving'), /Speicherung läuft/)
  assert.match(decisionSaveStatus(true, 'error'), /nicht lokal gespeichert/)
  assert.equal(decisionSaveStatus(true, 'saved'), 'Entscheidung lokal gespeichert.')
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.match(workbench, /className="adjudication-decision-status" role="status"/)
  assert.match(workbench, /setOutcomeAcknowledged\(false\)[\s\S]*?onDraft\(record\.unit_id, 'outcome'/)
})

test('marking actions share a row and researcher ID fields are stacked', () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../src/AdjudicationWorkbench.css', import.meta.url), 'utf8')
  assert.match(workbench, /className="adjudication-ambiguity-actions"[\s\S]*?Auswahl speichern<\/button>[\s\S]*?Markierung entfernen<\/button>\s*<\/div>/)
  assert.match(styles, /\.adjudication-ambiguity-actions \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/)
  assert.doesNotMatch(styles, /\.adjudication-ambiguity-actions\s*\{[^}]*grid-template-columns: 1fr/)
  assert.match(styles, /\.adjudication-attestation \.annotator-field \{[^}]*display: grid/)
})

test('rubric categories validate, export, and preserve older unclassified flags', async () => {
  const { session } = await fixture()
  const reference = disagreements(session, 'reference_score')[0]
  let marked = setRubricAmbiguity(session, reference.unit_id, {
    dimension_id: reference.dimension_id,
    categories: ['unclear', 'illogical'],
    explanation: 'Synthetic optional comment.',
  }, now)
  const validated = await validateAdjudicationSession(JSON.parse(JSON.stringify(marked)))
  assert.deepEqual(validated.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity.categories, ['unclear', 'illogical'])

  for (const categories of [['unknown'], ['unclear', 'unclear'], []]) {
    const invalid = structuredClone(marked)
    invalid.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity.categories = categories
    await assert.rejects(() => validateAdjudicationSession(invalid), /Rubrik-Unklarheit/)
  }
  assert.throws(() => setRubricAmbiguity(marked, reference.unit_id, {
    dimension_id: reference.dimension_id,
    categories: ['unknown'],
  }, now), /gültige, nicht doppelte/)
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.match(workbench, /Rubrikproblematik melden \(optional\)/)
  assert.match(workbench, /Falls keine Problematik vorliegt, ist keine Auswahl erforderlich/)
  assert.match(workbench, /Mehrfachauswahl möglich/)
  assert.match(workbench, /Kommentar \(optional\)/)
  assert.match(workbench, /ohne erfasste Kategorie/)

  marked = finishAll(marked)
  marked = confirmFinalStage(confirmFinalStage(marked, 'E01', now), 'E02', now)
  const output = createAdjudicationExport(marked)
  assert.equal(output.schema_version, ADJUDICATION_SCHEMA_VERSION)
  const restored = await validateAdjudicationExport(JSON.parse(JSON.stringify(output)))
  assert.deepEqual(restored.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity.categories, ['unclear', 'illogical'])

  const oldExport = structuredClone(output)
  oldExport.schema_version = '1.2.0'
  delete oldExport.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity.categories
  const migratedExport = await validateAdjudicationExport(oldExport)
  const oldAmbiguity = migratedExport.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity
  assert.equal(migratedExport.schema_version, '1.2.0')
  assert.equal(oldAmbiguity.explanation, 'Synthetic optional comment.')
  assert.equal(oldAmbiguity.categories, undefined)
})

test('consensus radios highlight selected rubric anchors and actions share an icon row', () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  const styles = readFileSync(new URL('../src/AdjudicationWorkbench.css', import.meta.url), 'utf8')
  assert.match(workbench, /type="radio"\s+name=\{`consensus-\$\{record\.unit_id\}`\}/)
  assert.match(workbench, /className=\{rowClass \|\| undefined\}/)
  assert.match(workbench, /consensus-highlighted/)
  assert.match(workbench, /scoreAnchorKeys\(Number\(consensusSelection\)\)/)
  assert.match(workbench, /<Save size=\{16\} aria-hidden="true" \/>Konsens speichern/)
  assert.match(workbench, /<CircleHelp size=\{16\} aria-hidden="true" \/>Abweichung ungelöst dokumentieren/)
  assert.match(workbench, /title="Setzt alle Eingabefelder auf den zuletzt gespeicherten Stand zurück\."/)
  assert.match(workbench, /<RotateCcw size=\{16\} aria-hidden="true" \/>Eingaben zurücksetzen/)
  assert.match(workbench, /<div className="adjudication-editor-actions">[\s\S]*?<button className="icon-button adjudication-reset-button"[\s\S]*?<\/button>\s*<\/div>/)
  assert.match(styles, /\.adjudication-editor-actions \{ margin-top: 10px; display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
  assert.match(styles, /\.adjudication-rubric > div\.consensus-highlighted/)
})

test('unresolved outcomes remain explicit and final export needs same-version dual confirmation', async () => {
  const { session } = await fixture()
  const unresolvedRecord = disagreements(session, 'pairwise_preference')[0]
  let next = finishAll(session, unresolvedRecord.unit_id)
  assert.equal(next.records.find(record => record.unit_id === unresolvedRecord.unit_id).status, 'unresolved')
  assert.equal(next.records.find(record => record.unit_id === unresolvedRecord.unit_id).consensus_value, undefined)
  assert.equal(next.records.find(record => record.unit_id === unresolvedRecord.unit_id).rationale, 'pairwise_preference criterion considered.')
  assert.equal(adjudicationComplete(next), true)

  next = confirmFinalStage(next, 'E01', now)
  assert.equal(next.finalized_at, null)
  assert.throws(() => createAdjudicationExport(next), /E01 und E02/)
  const editableRecord = next.records.find(record => record.judgment_type === 'pairwise_preference' && record.status === 'consensus')
  next = setAdjudicationOutcome(next, editableRecord.unit_id, 'consensus', editableRecord.consensus_value, 'Reconsidered against the pairwise criteria.', now, 'reflection_fit')
  assert.deepEqual(next.final_confirmations, {})
  assert.equal(next.finalized_at, null)

  next = confirmFinalStage(next, 'E01', now)
  next = confirmFinalStage(next, 'E02', now)
  assert.equal(next.finalized_at, now)
  assert.equal(next.final_confirmations.E01.decision_version, next.final_confirmations.E02.decision_version)
  const output = createAdjudicationExport(next)
  const restored = await validateAdjudicationExport(JSON.parse(JSON.stringify(output)))
  assert.equal(restored.records.length, 162)
  assert.equal(restored.baseline_id, ADJUDICATION_BASELINE_ID)
  assert.deepEqual(restored.source_exports, next.source_exports)
  assert.equal(restored.records.find(record => record.unit_id === unresolvedRecord.unit_id).status, 'unresolved')

  const alteredSource = structuredClone(output)
  alteredSource.source_exports.E01.raw_json += ' '
  await assert.rejects(() => validateAdjudicationExport(alteredSource), /SHA-256/)
  const alteredOriginal = structuredClone(output)
  alteredOriginal.records[0].original_e01 = 3
  await assert.rejects(() => validateAdjudicationExport(alteredOriginal), /Originalurteil/)
})

test('corrections create a linked revision and preserve source attestations', async () => {
  const { session, sources } = await fixture()
  let final = finishAll(session)
  final = confirmFinalStage(confirmFinalStage(final, 'E01', now), 'E02', now)
  const corrected = await createCorrectionRevision(final, 'Correct a transcription in one consensus rationale.', now)
  assert.equal(corrected.revision.number, 2)
  assert.match(corrected.revision.supersedes_export_sha256, /^[a-f0-9]{64}$/)
  assert.equal(corrected.revision.reason, 'Correct a transcription in one consensus rationale.')
  assert.equal(corrected.finalized_at, null)
  assert.deepEqual(corrected.final_confirmations, {})
  assert.deepEqual(corrected.source_exports, sources)
  assert.throws(() => createAdjudicationExport(corrected), /Bestätigungen/)
  assert.equal((await validateAdjudicationExport(createAdjudicationExport(final))).revision.number, 1)
})

test('legacy corrections require and link the exact matching original export', async () => {
  const { session } = await fixture()
  let final = finishAll(session)
  final = confirmFinalStage(confirmFinalStage(final, 'E01', now), 'E02', now)
  const original = { ...createAdjudicationExport(final), schema_version: '1.2.0' }
  const originalJson = `${JSON.stringify(original, null, 2)}\n`
  const legacySession = await validateAdjudicationSession({ ...final, schema_version: '1.2.0' })
  assert.equal(legacySession.schema_version, '1.2.0')
  assert.equal(createAdjudicationExport(legacySession).schema_version, '1.2.0')
  await assert.rejects(() => createCorrectionRevision(legacySession, 'Correction', now), /ursprünglich exportierte/)
  await assert.rejects(() => createCorrectionRevision(legacySession, 'Correction', now, '{'), /gültiges JSON/)
  const different = { ...original, updated_at: '2026-12-18T02:00:00.000Z' }
  await assert.rejects(() => createCorrectionRevision(legacySession, 'Correction', now, JSON.stringify(different)), /passt nicht/)
  const corrected = await createCorrectionRevision(legacySession, 'Correction', now, originalJson)
  assert.equal(corrected.schema_version, ADJUDICATION_SCHEMA_VERSION)
  assert.equal(corrected.revision.supersedes_export_sha256, await sha256Text(originalJson))
})

test('frozen reference and legacy schema fail closed without inferring reason codes', async () => {
  const { bundle, session } = await fixture()
  assert.equal(await sha256Text(canonicalEvaluationJson(bundle.reference_scoring)), FROZEN_REFERENCE_SHA256)
  assert.equal(await sha256Text(canonicalEvaluationJson(frozenRubricContext)), '1f91c9a46b695cbc11e238e5147529486257d64babcbc69d5531de926ac4e475')
  const altered = structuredClone(session)
  altered.input_bundle.reference_scoring.dimensions[0].bands['0'] += ' changed'
  await assert.rejects(() => validateAdjudicationSession(altered), /eingefrorenen WP01-Vertrag/)
  await assert.rejects(() => validateAdjudicationSession({ ...session, schema_version: '1.0.0' }), /Legacy-Adjudikation 1.0.0/)
  await assert.rejects(() => validateAdjudicationSession({ ...session, schema_version: '1.1.0' }), /Legacy-Adjudikation 1.1.0/)
  await assert.rejects(() => validateAdjudicationSession({ ...session, schema_version: '2.0.0' }), /nicht unterstützte Version/)

  const legacy = structuredClone(session)
  const legacyReference = disagreements(legacy, 'reference_score')[0]
  legacy.schema_version = '1.2.0'
  legacyReference.rubric_ambiguity = { dimension_id: legacyReference.dimension_id, explanation: 'Historischer Hinweis ohne Kategorie.' }
  const migrated = await validateAdjudicationSession(legacy)
  const migratedAmbiguity = migrated.records.find(item => item.unit_id === legacyReference.unit_id).rubric_ambiguity
  assert.equal(migrated.schema_version, ADJUDICATION_SCHEMA_VERSION)
  assert.equal(migratedAmbiguity.explanation, 'Historischer Hinweis ohne Kategorie.')
  assert.equal(migratedAmbiguity.categories, undefined)
  const updatedLegacy = setRubricAmbiguity(migrated, legacyReference.unit_id, {
    dimension_id: legacyReference.dimension_id,
    explanation: 'Updated legacy comment.',
  }, now)
  const updatedLegacyAmbiguity = updatedLegacy.records.find(item => item.unit_id === legacyReference.unit_id).rubric_ambiguity
  assert.equal(updatedLegacyAmbiguity.explanation, 'Updated legacy comment.')
  assert.equal(updatedLegacyAmbiguity.categories, undefined)
})

test('standard feedback reasons allow optional text, while other and unresolved require it', async () => {
  const { session } = await fixture()
  let next = confirmReference(resolveKind(session, 'reference_score'))
  const readiness = disagreements(next, 'release_readiness')[0]
  for (const outcome of ['ready', 'edit', 'reject']) {
    next = setAdjudicationOutcome(next, readiness.unit_id, 'consensus', outcome, '', now, 'assessment_accuracy')
    assert.equal(next.records.find(item => item.unit_id === readiness.unit_id).rationale, undefined)
  }
  assert.throws(() => setAdjudicationOutcome(next, readiness.unit_id, 'consensus', 'ready', ' ', now, 'other'), /Begründung/)
  assert.throws(() => setAdjudicationOutcome(next, readiness.unit_id, 'unresolved', undefined, ' ', now), /Begründung/)
  next = setAdjudicationOutcome(next, readiness.unit_id, 'consensus', 'ready', 'Zusätzliche Erläuterung.', now, 'assessment_accuracy')
  assert.equal(next.records.find(item => item.unit_id === readiness.unit_id).rationale, 'Zusätzliche Erläuterung.')
  next = setAdjudicationOutcome(next, readiness.unit_id, 'consensus', 'ready', '  ', now, 'assessment_accuracy')
  assert.equal(next.records.find(item => item.unit_id === readiness.unit_id).rationale, undefined)
  next = resolveKind(next, 'release_readiness')
  const pair = disagreements(next, 'pairwise_preference')[0]
  next = setAdjudicationOutcome(next, pair.unit_id, 'consensus', 'tie', '', now, 'reflection_fit')
  assert.throws(() => setAdjudicationOutcome(next, pair.unit_id, 'consensus', 'tie', '', now, 'other'), /Begründung/)
  assert.throws(() => setRubricAmbiguity(next, readiness.unit_id, { dimension_id: 'SW' }, now), /nur für Referenzurteile/)
  assert.throws(() => setRubricAmbiguity(next, pair.unit_id, { dimension_id: 'SW' }, now), /nur für Referenzurteile/)
  next = resolveKind(next, 'pairwise_preference')
  next = confirmFinalStage(confirmFinalStage(next, 'E01', now), 'E02', now)
  const output = createAdjudicationExport(next)
  assert.equal(output.schema_version, ADJUDICATION_SCHEMA_VERSION)
  const restored = await validateAdjudicationExport(JSON.parse(JSON.stringify(output)))
  assert.equal(restored.records.find(item => item.unit_id === readiness.unit_id).rationale, undefined)
  assert.equal(restored.records.find(item => item.unit_id === pair.unit_id).rationale, undefined)
  const forged = structuredClone(restored)
  forged.records.find(item => item.unit_id === pair.unit_id).rubric_ambiguity = { dimension_id: 'SW' }
  await assert.rejects(() => validateAdjudicationExport(forged), /Rubrik-Unklarheit/)
  const missingOtherExplanation = structuredClone(restored)
  missingOtherExplanation.records.find(item => item.unit_id === readiness.unit_id).primary_reason = 'other'
  await assert.rejects(() => validateAdjudicationExport(missingOtherExplanation), /Begründung/)
  await assert.rejects(() => validateAdjudicationExport({ ...restored, schema_version: '1.1.0' }), /Legacy-Adjudikation 1.1.0/)
})

test('starter, outcome-specific reasons, unresolved decisions and ambiguity validate independently', async () => {
  const { session } = await fixture()
  const ref = disagreements(session, 'reference_score')[0]
  assert.throws(() => setAdjudicationOutcome(session, ref.unit_id, 'consensus', 1, `${REFERENCE_RATIONALE_STARTER}   `, now), /ergänzt oder ersetzt/)
  let next = setAdjudicationOutcome(session, ref.unit_id, 'consensus', 1, `${REFERENCE_RATIONALE_STARTER} ein konkreter Bezug vorliegt.`, now)
  next = setRubricAmbiguity(next, ref.unit_id, { dimension_id: ref.dimension_id, categories: ['unclear'], explanation: 'Grenze unklar' }, now)
  assert.equal(next.records.find(item => item.unit_id === ref.unit_id).status, 'consensus')
  assert.equal(next.records.find(item => item.unit_id === ref.unit_id).rubric_ambiguity.dimension_id, ref.dimension_id)
  assert.deepEqual(next.records.find(item => item.unit_id === ref.unit_id).rubric_ambiguity.categories, ['unclear'])
  assert.throws(() => setRubricAmbiguity(next, ref.unit_id, { dimension_id: 'INVALID' }, now), /Dimension/)
  assert.throws(() => setRubricAmbiguity(next, ref.unit_id, { dimension_id: ref.dimension_id }, now), /mindestens eine/)
  next = resolveKind(next, 'reference_score')
  next = confirmReference(next)
  const referenceRevision = next.reference_revisions[ref.case_id]
  next = setRubricAmbiguity(next, ref.unit_id, undefined, now)
  assert.equal(next.reference_revisions[ref.case_id], referenceRevision + 1)
  assert.equal(referenceStageConfirmed(next, ref.case_id), false)
  next = confirmReference(next)
  const readiness = disagreements(next, 'release_readiness')[0]
  for (const outcome of ['ready', 'edit', 'reject']) {
    assert.deepEqual(Object.keys(readinessReasons[outcome]), ['assessment_accuracy', 'improvement_guidance', 'clarity_completeness', 'other'])
    assert.throws(() => setAdjudicationOutcome(next, readiness.unit_id, 'consensus', outcome, 'Gründe geprüft', now), /Hauptgrund/)
    assert.throws(() => setAdjudicationOutcome(next, readiness.unit_id, 'consensus', outcome, '  ', now, 'other'), /Begründung/)
    next = setAdjudicationOutcome(next, readiness.unit_id, 'consensus', outcome, 'Anderer Grund erläutert.', now, 'other')
    const saved = next.records.find(item => item.unit_id === readiness.unit_id)
    assert.equal(saved.primary_reason, 'other')
    assert.equal(saved.reason_vocabulary_version, '1.0.0')
    assert.equal(saved.consensus_value, outcome)
  }
  assert.deepEqual(readinessReasons, {
    ready: {
      assessment_accuracy: 'Die fachliche Angemessenheit spricht für eine Freigabe ohne Änderungen.',
      improvement_guidance: 'Die Verbesserungshinweise sprechen für eine Freigabe ohne Änderungen.',
      clarity_completeness: 'Verständlichkeit und Vollständigkeit sprechen für eine Freigabe ohne Änderungen.',
      other: 'Sonstiger Grund',
    },
    edit: {
      assessment_accuracy: 'Die fachliche Angemessenheit erfordert eine Bearbeitung vor der Freigabe.',
      improvement_guidance: 'Die Verbesserungshinweise erfordern eine Bearbeitung vor der Freigabe.',
      clarity_completeness: 'Verständlichkeit oder Vollständigkeit erfordern eine Bearbeitung vor der Freigabe.',
      other: 'Sonstiger Grund',
    },
    reject: {
      assessment_accuracy: 'Die fachliche Angemessenheit spricht gegen eine Freigabe.',
      improvement_guidance: 'Die Verbesserungshinweise sprechen gegen eine Freigabe.',
      clarity_completeness: 'Verständlichkeit oder Vollständigkeit sprechen gegen eine Freigabe.',
      other: 'Sonstiger Grund',
    },
  })
  next = setAdjudicationOutcome(next, readiness.unit_id, 'unresolved', undefined, 'Keine Einigung.', now)
  assert.equal(next.records.find(item => item.unit_id === readiness.unit_id).primary_reason, undefined)
  assert.equal(next.records.find(item => item.unit_id === readiness.unit_id).consensus_value, undefined)
  next = resolveKind(next, 'release_readiness')
  const pair = disagreements(next, 'pairwise_preference')[0]
  assert.match(pairwiseReasons('tie').reflection_fit, /^Beide/)
  assert.doesNotMatch(pairwiseReasons('tie').reflection_fit, /besser/)
  next = setAdjudicationOutcome(next, pair.unit_id, 'consensus', 'tie', 'Beide passen vergleichbar.', now, 'reflection_fit')
  const parsed = await validateAdjudicationSession(JSON.parse(JSON.stringify(next)))
  assert.equal(parsed.records.find(item => item.unit_id === pair.unit_id).primary_reason, 'reflection_fit')
  assert.equal(parsed.records.find(item => item.unit_id === pair.unit_id).consensus_value, 'tie')
  const invalid = structuredClone(parsed)
  invalid.records.find(item => item.unit_id === pair.unit_id).primary_reason = 'assessment_accuracy'
  await assert.rejects(() => validateAdjudicationSession(invalid), /Hauptgrund/)
})

test('overlapping candidate labels retain distinct stable decisions and invalidate confirmations on edits', async () => {
  const { session } = await fixture()
  let next = confirmReference(resolveKind(session, 'reference_score'))
  const firstCase = next.input_bundle.cases[0]
  const secondCase = next.input_bundle.cases[3]
  const first = next.records.find(item => item.case_id === firstCase.case_id && item.judgment_type === 'release_readiness' && item.status === 'pending')
  assert.ok(first)
  next = setAdjudicationOutcome(next, first.unit_id, 'consensus', 'ready', 'Erster Fall.', now, 'assessment_accuracy')
  const second = next.records.find(item => item.case_id === secondCase.case_id && item.judgment_type === 'release_readiness' && item.candidate_id === first.candidate_id)
  assert.ok(second)
  assert.notEqual(first.unit_id, second.unit_id)
  next = setAdjudicationOutcome(next, second.unit_id, 'consensus', 'reject', 'Zweiter Fall.', now, 'clarity_completeness')
  assert.equal(next.records.find(item => item.unit_id === second.unit_id).consensus_value, 'reject')
  const secondRef = next.records.find(item => item.case_id === secondCase.case_id && item.judgment_type === 'reference_score' && item.status === 'consensus')
  next = setAdjudicationOutcome(next, secondRef.unit_id, 'consensus', 2, 'Zweiter Fall.', now)
  assert.equal(referenceStageConfirmed(next, secondCase.case_id), false)
  assert.equal(referenceStageConfirmed(next, firstCase.case_id), true)
  assert.equal(next.records.find(item => item.unit_id === first.unit_id).rationale, 'Erster Fall.')
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  assert.equal((workbench.match(/<DecisionEditor\b/g) ?? []).length, 3)
})

test('outcome, primary reason and justification edits invalidate final confirmation', async () => {
  const { session } = await fixture()
  const confirmed = confirmFinalStage(finishAll(session), 'E01', now)
  const pair = confirmed.records.find(item => item.judgment_type === 'pairwise_preference' && item.status === 'consensus')
  assert.ok(pair)
  for (const [value, reason, rationale] of [
    ['tie', 'reflection_fit', pair.rationale],
    [pair.consensus_value, 'clarity_structure', pair.rationale],
    [pair.consensus_value, 'reflection_fit', 'Neue Begründung.'],
  ]) {
    const changed = setAdjudicationOutcome(confirmed, pair.unit_id, 'consensus', value, rationale, now, reason)
    assert.deepEqual(changed.final_confirmations, {})
    assert.equal(changed.decision_revision, confirmed.decision_revision + 1)
  }
})

test('adjudication persistence has an isolated namespace, queued snapshots and cross-tab conflict protection', async () => {
  localEntries.clear()
  localEntries.set('pairwise::untouched', { preserve: true })
  const key = 'adjudication::bundle-hash::e01-hash::e02-hash'
  const first = new AdjudicationPersistence(key)
  assert.equal(await first.load(), undefined)
  const one = first.save({ version: 1 })
  const secondValue = { version: 2 }
  const two = first.save(secondValue)
  secondValue.version = 3
  await Promise.all([one, two])
  assert.deepEqual(localEntries.get(key), { version: 2 })
  assert.deepEqual(localEntries.get('pairwise::untouched'), { preserve: true })

  const otherTab = new AdjudicationPersistence(key)
  await otherTab.load()
  await first.save({ version: 4 })
  await assert.rejects(() => otherTab.save({ version: 5 }), /anderes Fenster/)
  assert.deepEqual(localEntries.get(key), { version: 4 })

  navigator.locks = undefined
  const unsupported = new AdjudicationPersistence('adjudication::other')
  await unsupported.load()
  await assert.rejects(() => unsupported.save({ version: 1 }), /tabübergreifende Speicherung/)
  navigator.locks = webLocks
})

test('editor drafts round-trip separately from decisions and reject stale or inaccessible records', async () => {
  const { session } = await fixture()
  const record = disagreements(session, 'reference_score')[0]
  const draft = {
    version: 1,
    caseId: record.case_id,
    stage: 'reference',
    entries: {
      [record.unit_id]: {
        outcome: { baseline: outcomeBaseline(record), selected: '1.5', rationale: 'Synthetic draft', primaryReason: '' },
        ambiguity: { baseline: ambiguityBaseline(record), categories: ['unclear'], explanation: 'Synthetic note' },
      },
    },
  }
  assert.deepEqual(validateAdjudicationDrafts(draft, session), draft)
  assert.equal(session.records.find(item => item.unit_id === record.unit_id).status, 'pending')
  const edited = setAdjudicationOutcome(session, record.unit_id, 'consensus', 1.5, 'Synthetic final decision', now)
  assert.throws(() => validateAdjudicationDrafts(draft, edited), /passt nicht mehr/)
  assert.throws(() => validateAdjudicationDrafts({ ...draft, stage: 'readiness' }, session), /passt nicht mehr/)
  const forged = structuredClone(draft)
  forged.entries[record.unit_id].ambiguity.categories = ['unknown']
  assert.throws(() => validateAdjudicationDrafts(forged, session), /ungültig/)
})

test('readiness and pairwise drafts recover only for the unlocked case and stage', async () => {
  const { session } = await fixture()
  const caseId = session.input_bundle.cases[0].case_id
  let current = resolveCaseKind(session, 'reference_score', caseId)
  current = confirmReferenceStage(confirmReferenceStage(current, caseId, 'E01', now), caseId, 'E02', now)
  const readiness = current.records.find(record => record.case_id === caseId && record.judgment_type === 'release_readiness' && record.status === 'pending')
  const draftFor = (record, stage, selected, primaryReason) => ({
    version: 1,
    caseId,
    stage,
    entries: { [record.unit_id]: { outcome: { baseline: outcomeBaseline(record), selected, rationale: 'Synthetic unsaved text', primaryReason } } },
  })
  const readinessDraft = draftFor(readiness, 'readiness', 'edit', 'assessment_accuracy')
  assert.deepEqual(validateAdjudicationDrafts(readinessDraft, current), readinessDraft)
  assert.throws(() => validateAdjudicationDrafts({ ...readinessDraft, caseId: session.input_bundle.cases[1].case_id }, current), /ungültig/)

  const pairwise = current.records.find(record => record.case_id === caseId && record.judgment_type === 'pairwise_preference' && record.status === 'pending')
  const pairwiseDraft = draftFor(pairwise, 'pairwise', 'tie', 'reflection_fit')
  assert.throws(() => validateAdjudicationDrafts(pairwiseDraft, current), /ungültig/)
  current = resolveCaseKind(current, 'release_readiness', caseId)
  assert.deepEqual(validateAdjudicationDrafts(pairwiseDraft, current), pairwiseDraft)

  const staleReference = setAdjudicationOutcome(current, current.records.find(record => record.case_id === caseId && record.judgment_type === 'reference_score' && record.status === 'consensus').unit_id, 'consensus', 1, 'Revised reference.', now)
  assert.throws(() => validateAdjudicationDrafts(pairwiseDraft, staleReference), /ungültig/)
})

test('saving either editor part preserves the other unsaved part across recovery', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const record = disagreements(session, 'reference_score')[0]
  const key = 'adjudication::synthetic-partial-save'
  const persistence = new AdjudicationPersistence(key)
  await persistence.load()
  const outcome = { baseline: outcomeBaseline(record), selected: '1.5', rationale: 'Decision rationale', primaryReason: '' }
  const ambiguity = { baseline: ambiguityBaseline(record), categories: ['unclear'], explanation: 'Draft rubric note' }
  const draft = { version: 1, caseId: record.case_id, stage: 'reference', entries: { [record.unit_id]: { outcome, ambiguity } } }
  await persistence.saveWithDraft(session, draft)

  const decided = setAdjudicationOutcome(session, record.unit_id, 'consensus', 1.5, outcome.rationale, now)
  const remaining = { ...draft, entries: { [record.unit_id]: { ambiguity } } }
  await persistence.saveWithDraft(decided, remaining)
  const restored = await new AdjudicationPersistence(key).restoreBackup(decided, validateAdjudicationSession)
  assert.deepEqual(validateAdjudicationDrafts(restored.draft, restored.session), remaining)
  assert.equal(restored.session.records.find(item => item.unit_id === record.unit_id).consensus_value, 1.5)
  assert.equal(restored.session.records.find(item => item.unit_id === record.unit_id).rubric_ambiguity, undefined)

  const otherKey = 'adjudication::synthetic-partial-mark'
  const otherPersistence = new AdjudicationPersistence(otherKey)
  await otherPersistence.load()
  await otherPersistence.saveWithDraft(session, draft)
  const marked = setRubricAmbiguity(session, record.unit_id, {
    dimension_id: record.dimension_id,
    categories: ambiguity.categories,
    explanation: ambiguity.explanation,
  }, now)
  const remainingOutcome = { ...draft, entries: { [record.unit_id]: { outcome } } }
  await otherPersistence.saveWithDraft(marked, remainingOutcome)
  const restoredMark = await new AdjudicationPersistence(otherKey).restoreBackup(marked, validateAdjudicationSession)
  assert.deepEqual(validateAdjudicationDrafts(restoredMark.draft, restoredMark.session), remainingOutcome)
  assert.equal(restoredMark.session.records.find(item => item.unit_id === record.unit_id).status, 'pending')
  assert.deepEqual(restoredMark.session.records.find(item => item.unit_id === record.unit_id).rubric_ambiguity.categories, ['unclear'])
})

test('draft and decision snapshots commit atomically and protect against cross-tab conflicts', async () => {
  localEntries.clear()
  const key = 'adjudication::synthetic-drafts'
  const draftKey = `adjudication-draft::${key}`
  const first = new AdjudicationPersistence(key)
  await first.load()
  const draft = { version: 1, text: 'Synthetic pending input' }
  await first.saveWithDraft({ revision: 1 }, draft)
  const primaryWrites = localStorageHarness.primaryWrites
  await first.saveWithDraft({ revision: 1 }, { ...draft, text: 'Updated draft' })
  assert.equal(localStorageHarness.primaryWrites, primaryWrites)
  await first.saveWithDraft({ revision: 1 }, draft)
  const second = new AdjudicationPersistence(key)
  await second.load()
  const restored = await second.restoreBackup({ revision: 1 }, async value => value)
  assert.deepEqual(restored.draft, draft)

  localStorageHarness.pairWriteError = new Error('Synthetic storage failure')
  try {
    await assert.rejects(() => first.saveWithDraft({ revision: 2 }, undefined), /Synthetic storage failure/)
    assert.deepEqual(localEntries.get(key), { revision: 1 })
    assert.deepEqual(localEntries.get(draftKey), draft)
  } finally {
    localStorageHarness.pairWriteError = null
  }
  await first.saveWithDraft({ revision: 2 }, undefined)
  assert.deepEqual(localEntries.get(key), { revision: 2 })
  assert.equal(localEntries.has(draftKey), false)
  await assert.rejects(() => second.saveWithDraft({ revision: 3 }, draft), /anderes Fenster/)
  assert.deepEqual(localEntries.get(key), { revision: 2 })
})

test('a draft-only change in another tab cannot be overwritten by a stale tab', async () => {
  localEntries.clear()
  const key = 'adjudication::synthetic-draft-conflict'
  const draftKey = `adjudication-draft::${key}`
  const first = new AdjudicationPersistence(key)
  await first.load()
  const session = { revision: 1 }
  await first.saveWithDraft(session, undefined)
  const second = new AdjudicationPersistence(key)
  await second.load()

  const draft = { text: 'Unsaved text from the first tab' }
  await first.saveWithDraft(session, draft)
  await assert.rejects(() => second.saveWithDraft(session, { text: 'Stale second tab' }), /anderes Fenster/)
  assert.deepEqual(localEntries.get(key), session)
  assert.deepEqual(localEntries.get(draftKey), draft)
})

test('an orphaned draft blocks loading, new-session writes, and backup restoration', async () => {
  localEntries.clear()
  const key = 'adjudication::synthetic-orphan'
  const draftKey = `adjudication-draft::${key}`
  const draft = { text: 'Unsaved research input' }
  localEntries.set(draftKey, draft)
  const persistence = new AdjudicationPersistence(key)
  localStorageHarness.writeCount = 0

  await assert.rejects(() => persistence.load(), /Entwurf ohne zugehörigen Sitzungsstand/)
  await assert.rejects(() => persistence.saveWithDraft({ revision: 1 }, undefined), /Entwurf ohne zugehörigen Sitzungsstand/)
  await assert.rejects(() => persistence.saveWithDraft({ revision: 1 }, { text: 'Replacement' }), /Entwurf ohne zugehörigen Sitzungsstand/)
  await assert.rejects(() => persistence.save({ revision: 1 }), /Entwurf ohne zugehörigen Sitzungsstand/)
  await assert.rejects(() => persistence.restoreBackup({ revision: 1 }, async value => value), /Entwurf ohne zugehörigen Sitzungsstand/)
  assert.deepEqual(localEntries.get(draftKey), draft)
  assert.equal(localEntries.has(key), false)
  assert.equal(localStorageHarness.writeCount, 0)
})

test('a draft appearing after an empty load cannot be replaced by a new session', async () => {
  localEntries.clear()
  const key = 'adjudication::synthetic-orphan-race'
  const draftKey = `adjudication-draft::${key}`
  const persistence = new AdjudicationPersistence(key)
  assert.equal(await persistence.load(), undefined)
  const draft = { text: 'Concurrent orphaned draft' }
  localEntries.set(draftKey, draft)

  await assert.rejects(() => persistence.saveWithDraft({ revision: 1 }, undefined), /Entwurf/)
  assert.deepEqual(localEntries.get(draftKey), draft)
  assert.equal(localEntries.has(key), false)
})

test('loading waits for a concurrent session and draft write to finish', async () => {
  localEntries.clear()
  const key = 'adjudication::synthetic-load-race'
  const draftKey = `adjudication-draft::${key}`
  const session = { revision: 1 }
  const draft = { text: 'Concurrent valid draft' }
  let releaseLock
  let enterLock
  const lockEntered = new Promise(resolve => { enterLock = resolve })
  const lockReleased = new Promise(resolve => { releaseLock = resolve })
  const heldLock = navigator.locks.request(`prebi:${key}`, async () => {
    enterLock()
    await lockReleased
    localEntries.set(key, session)
    localEntries.set(draftKey, draft)
  })
  await lockEntered
  const persistence = new AdjudicationPersistence(key)
  const loading = persistence.load()
  await Promise.resolve()
  releaseLock()
  await heldLock
  assert.deepEqual(await loading, session)
  const restored = await persistence.restoreBackup(session, async value => value)
  assert.deepEqual(restored.draft, draft)
})

test('backup restoration permits a new local session and skips writes for identical content', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localStorageHarness.writeCount = 0

  const persistence = new AdjudicationPersistence(key)
  const first = await persistence.restoreBackup(session, validateAdjudicationSession)
  assert.equal(first.shouldPersist, true)
  await persistence.save(first.session)
  assert.deepEqual(localEntries.get(key), session)
  assert.equal(localStorageHarness.writeCount, 1)

  const identical = await new AdjudicationPersistence(key).restoreBackup(
    JSON.parse(JSON.stringify(session)),
    validateAdjudicationSession,
  )
  assert.equal(identical.shouldPersist, false)
  assert.deepEqual(identical.session, session)
  assert.equal(localStorageHarness.writeCount, 1)
  assert.deepEqual(localEntries.get(key), session)
})

test('legacy 1.2 backup restore preserves unclassified flags and only persists the 1.3 upgrade after an edit', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const reference = disagreements(session, 'reference_score')[0]
  const legacy = structuredClone(session)
  legacy.schema_version = '1.2.0'
  legacy.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity = {
    dimension_id: reference.dimension_id,
    explanation: 'Historical note.',
  }
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, legacy)
  localStorageHarness.writeCount = 0

  const persistence = new AdjudicationPersistence(key)
  const backup = await validateAdjudicationSession(legacy)
  const restored = await persistence.restoreBackup(backup, validateAdjudicationSession)
  assert.equal(restored.shouldPersist, false)
  assert.equal(restored.session.schema_version, ADJUDICATION_SCHEMA_VERSION)
  assert.equal(restored.session.records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity.categories, undefined)
  assert.equal(localEntries.get(key).schema_version, '1.2.0')
  assert.equal(localStorageHarness.writeCount, 0)

  const edited = setRubricAmbiguity(restored.session, reference.unit_id, {
    dimension_id: reference.dimension_id,
    categories: ['unclear'],
    explanation: 'Explicitly selected after migration.',
  }, now)
  await persistence.save(edited)
  assert.equal(localEntries.get(key).schema_version, ADJUDICATION_SCHEMA_VERSION)
  assert.deepEqual(localEntries.get(key).records.find(item => item.unit_id === reference.unit_id).rubric_ambiguity.categories, ['unclear'])
  assert.equal(localStorageHarness.writeCount, 1)
})

test('React backup import rejects before activation, skips identical autosave, then saves edits', async () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  const effectStart = workbench.indexOf('useEffect(() => {\n    if (!session) return')
  const effectEnd = workbench.indexOf('}, [session, drafts])', effectStart)
  const restoreStart = workbench.indexOf('const restoreBackup = async')
  const restoreEnd = workbench.indexOf('\n  const begin =', restoreStart)
  const saveEffect = workbench.slice(effectStart, effectEnd)
  const restoreHandler = workbench.slice(restoreStart, restoreEnd)
  assert.ok(effectStart >= 0 && effectEnd > effectStart)
  assert.ok(restoreHandler.indexOf('await validateAdjudicationSession') < restoreHandler.indexOf('.restoreBackup(backup'))
  assert.ok(restoreHandler.indexOf('.restoreBackup(backup') < restoreHandler.indexOf('begin(restored, restoredDrafts)'))
  assert.ok(saveEffect.indexOf('skipSaveFingerprintRef.current === fingerprint') < saveEffect.indexOf('.saveWithDraft(session, drafts)'))

  localEntries.clear()
  const { session } = await fixture()
  const reference = session.records.find(item => item.judgment_type === 'reference_score' && item.original_e01 !== item.original_e02)
  assert.ok(reference)
  const storedSession = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic stored decision.', now)
  const conflictingBackup = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e02, 'Synthetic conflicting backup.', now)
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(storedSession))
  localStorageHarness.writeCount = 0

  const persistence = new AdjudicationPersistence(key)
  await persistence.load()
  let activeSession = null
  await assert.rejects(async () => {
    const backup = await validateAdjudicationSession(conflictingBackup)
    const result = await persistence.restoreBackup(backup, validateAdjudicationSession)
    activeSession = result.session
  })
  assert.equal(activeSession, null)
  assert.deepEqual(localEntries.get(key), storedSession)
  assert.equal(localStorageHarness.writeCount, 0)

  const backup = await validateAdjudicationSession(JSON.parse(JSON.stringify(storedSession)))
  const result = await persistence.restoreBackup(backup, validateAdjudicationSession)
  activeSession = result.session
  let skippedFingerprint = canonicalEvaluationJson(activeSession)
  const runAutosaveEffect = async value => {
    const fingerprint = canonicalEvaluationJson(value)
    if (skippedFingerprint === fingerprint) return
    skippedFingerprint = null
    await persistence.save(value)
  }
  await runAutosaveEffect(activeSession)
  assert.deepEqual(localEntries.get(key), storedSession)
  assert.equal(localStorageHarness.writeCount, 0)

  const nextRecord = activeSession.records.find(item => item.judgment_type === 'reference_score'
    && item.unit_id !== reference.unit_id && item.original_e01 !== item.original_e02)
  const editedSession = setAdjudicationOutcome(activeSession, nextRecord.unit_id, 'consensus', nextRecord.original_e01, 'Synthetic subsequent edit.', now)
  await runAutosaveEffect(editedSession)
  assert.deepEqual(localEntries.get(key), editedSession)
  assert.equal(localStorageHarness.writeCount, 1)
})

test('an identical restore follows queued saves and preserves cross-tab conflict protection', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const reference = session.records.find(item => item.judgment_type === 'reference_score' && item.original_e01 !== item.original_e02)
  assert.ok(reference)
  const current = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic current decision.', now)
  const staleSave = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e02, 'Synthetic stale decision.', now)
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(session))
  const persistence = new AdjudicationPersistence(key)
  await persistence.load()
  const otherTab = new AdjudicationPersistence(key)
  await otherTab.load()
  await otherTab.save(current)
  const writesBeforeRestore = localStorageHarness.writeCount

  let releaseLock
  let enterLock
  const lockEntered = new Promise(resolve => { enterLock = resolve })
  const lockGate = new Promise(resolve => { releaseLock = resolve })
  const heldLock = navigator.locks.request(`prebi:${key}`, async () => {
    enterLock()
    await lockGate
  })
  await lockEntered

  const pendingSave = persistence.save(staleSave)
  let restorationPromise
  try {
    restorationPromise = new AdjudicationPersistence(key).restoreBackup(current, validateAdjudicationSession)
  } finally {
    releaseLock()
  }
  const [restored] = await Promise.all([restorationPromise, heldLock])
  await assert.rejects(pendingSave, /anderes Fenster/)
  assert.equal(restored.shouldPersist, false)
  assert.deepEqual(localEntries.get(key), current)
  assert.equal(localStorageHarness.writeCount, writesBeforeRestore)
})

test('R1: a conflicting backup must not cancel a legitimate queued save', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const reference = session.records.find(item => item.judgment_type === 'reference_score' && item.original_e01 !== item.original_e02)
  assert.ok(reference)
  const saveB = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic queued decision B.', now)
  const backupC = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e02, 'Synthetic conflicting backup C.', now)
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(session))
  const persistence = new AdjudicationPersistence(key)
  await persistence.load()

  let releaseLock
  let enterLock
  const lockEntered = new Promise(resolve => { enterLock = resolve })
  const lockGate = new Promise(resolve => { releaseLock = resolve })
  const heldLock = navigator.locks.request(`prebi:${key}`, async () => {
    enterLock()
    await lockGate
  })
  await lockEntered

  const pendingSave = persistence.save(saveB)
  const restoration = persistence.restoreBackup(backupC, validateAdjudicationSession)
  releaseLock()
  await heldLock
  await pendingSave
  await assert.rejects(restoration, /unterscheidet sich/)
  assert.deepEqual(localEntries.get(key), saveB)
})

test('R2: restoration read or validation failure does not cancel a legitimate queued save', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const reference = session.records.find(item => item.judgment_type === 'reference_score' && item.original_e01 !== item.original_e02)
  assert.ok(reference)
  const saveB = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic queued decision B.', now)
  const backupC = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e02, 'Synthetic backup C.', now)
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(session))
  const persistence = new AdjudicationPersistence(key)
  await persistence.load()

  let releaseLock
  let enterLock
  const lockEntered = new Promise(resolve => { enterLock = resolve })
  const lockGate = new Promise(resolve => { releaseLock = resolve })
  const heldLock = navigator.locks.request(`prebi:${key}`, async () => {
    enterLock()
    await lockGate
  })
  await lockEntered

  let readCount = 0
  const storageReadFailure = new Error('Synthetic restoration-only read failure.')
  localStorageHarness.readHook = readKey => {
    if (readKey !== key) return null
    readCount += 1
    return readCount === 2 ? storageReadFailure : null
  }
  const pendingSave = persistence.save(saveB)
  let restoration
  try {
    restoration = persistence.restoreBackup(backupC, validateAdjudicationSession)
  } finally {
    releaseLock()
  }

  try {
    await heldLock
    await pendingSave
    await assert.rejects(restoration, /Synthetic restoration-only read failure/)
    assert.equal(readCount, 2)
    assert.deepEqual(localEntries.get(key), saveB)
  } finally {
    localStorageHarness.readHook = null
  }

  const validationPersistence = new AdjudicationPersistence(key)
  await validationPersistence.load()
  const nextReference = saveB.records.find(item => item.judgment_type === 'reference_score'
    && item.unit_id !== reference.unit_id && item.original_e01 !== item.original_e02)
  const saveD = setAdjudicationOutcome(saveB, nextReference.unit_id, 'consensus', nextReference.original_e01, 'Synthetic queued decision D.', now)
  let releaseValidationLock
  let enterValidationLock
  const validationLockEntered = new Promise(resolve => { enterValidationLock = resolve })
  const validationLockGate = new Promise(resolve => { releaseValidationLock = resolve })
  const heldValidationLock = navigator.locks.request(`prebi:${key}`, async () => {
    enterValidationLock()
    await validationLockGate
  })
  await validationLockEntered

  const pendingValidationSave = validationPersistence.save(saveD)
  const validationFailure = validationPersistence.restoreBackup(backupC, async () => {
    throw new Error('Synthetic existing-session validation failure.')
  })
  releaseValidationLock()
  await heldValidationLock
  await pendingValidationSave
  await assert.rejects(validationFailure, /Synthetic existing-session validation failure/)
  assert.deepEqual(localEntries.get(key), saveD)
})

test('backup restoration rejects older, same-revision divergent, finalized, and invalid local sessions without writes', async () => {
  const { session } = await fixture()
  const reference = session.records.find(item => item.judgment_type === 'reference_score' && item.original_e01 !== item.original_e02)
  assert.ok(reference)
  const olderBackup = session
  const newerLocal = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic local decision.', now)
  await assertRestoreRejectedWithoutWrite(newerLocal, olderBackup)

  const localDecision = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic local decision.', now)
  const sameRevisionBackup = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e02, 'Synthetic backup decision.', now)
  assert.equal(localDecision.decision_revision, sameRevisionBackup.decision_revision)
  await assertRestoreRejectedWithoutWrite(localDecision, sameRevisionBackup)

  let finalized = finishAll(session)
  finalized = confirmFinalStage(confirmFinalStage(finalized, 'E01', now), 'E02', now)
  const correctedBackup = await createCorrectionRevision(finalized, 'Synthetic correction.', now)
  assert.ok(finalized.finalized_at)
  assert.equal(correctedBackup.revision.number, finalized.revision.number + 1)
  await assertRestoreRejectedWithoutWrite(finalized, correctedBackup)

  const invalidExisting = { ...session, schema_version: '9.9.9' }
  await assertRestoreRejectedWithoutWrite(invalidExisting, session)
})

test('backup restoration rejects unreadable storage without writing', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(session))
  localStorageHarness.writeCount = 0
  localStorageHarness.readError = new Error('Synthetic storage read failure.')

  try {
    await assert.rejects(
      () => new AdjudicationPersistence(key).restoreBackup(session, validateAdjudicationSession),
      /Synthetic storage read failure/,
    )
    assert.deepEqual(localEntries.get(key), session)
    assert.equal(localStorageHarness.writeCount, 0)
  } finally {
    localStorageHarness.readError = null
  }
})

test('backup recovery preserves Web Lock optimistic conflicts and isolates source storage keys', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const reference = session.records.find(item => item.judgment_type === 'reference_score' && item.original_e01 !== item.original_e02)
  assert.ok(reference)
  const changed = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Synthetic saved decision.', now)
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(session))
  localStorageHarness.writeCount = 0

  const firstTab = new AdjudicationPersistence(key)
  const secondTab = new AdjudicationPersistence(key)
  await firstTab.load()
  await secondTab.load()
  await firstTab.save(changed)
  await assert.rejects(() => secondTab.save(session), /anderes Fenster/)
  assert.deepEqual(localEntries.get(key), changed)

  const secondSourceSession = (await fixture(['expert-gamma', 'expert-delta'])).session
  const otherSourceKey = `adjudication::${secondSourceSession.source_bundle_sha256}::${secondSourceSession.source_exports.E01.sha256}::${secondSourceSession.source_exports.E02.sha256}`
  assert.notEqual(otherSourceKey, key)
  const otherSource = new AdjudicationPersistence(otherSourceKey)
  assert.equal(await otherSource.load(), undefined)
  await otherSource.save(secondSourceSession)
  assert.deepEqual(localEntries.get(key), changed)
  assert.deepEqual(localEntries.get(otherSourceKey), secondSourceSession)

  const raceKey = `${key}::synthetic-race`
  const importingTab = new AdjudicationPersistence(raceKey)
  const competingTab = new AdjudicationPersistence(raceKey)
  const importResult = await importingTab.restoreBackup(session, validateAdjudicationSession)
  assert.equal(importResult.shouldPersist, true)
  await competingTab.load()
  await competingTab.save(changed)
  await assert.rejects(() => importingTab.save(importResult.session), /anderes Fenster/)
  assert.deepEqual(localEntries.get(raceKey), changed)
})

test('normal local-session recovery validates and preserves the stored session', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  localEntries.set(key, structuredClone(session))
  localStorageHarness.writeCount = 0

  const stored = await new AdjudicationPersistence(key).load()
  const recovered = await validateAdjudicationSession(stored)
  assert.deepEqual(recovered, session)
  assert.deepEqual(localEntries.get(key), session)
  assert.equal(localStorageHarness.writeCount, 0)
})

test('resuming a saved session reads the latest persisted session and draft', async () => {
  localEntries.clear()
  const { session } = await fixture()
  const reference = disagreements(session, 'reference_score')[0]
  const key = `adjudication::${session.source_bundle_sha256}::${session.source_exports.E01.sha256}::${session.source_exports.E02.sha256}`
  const writer = new AdjudicationPersistence(key)
  await writer.load()
  await writer.saveWithDraft(session, undefined)
  const edited = setAdjudicationOutcome(session, reference.unit_id, 'consensus', reference.original_e01, 'Saved decision.', now)
  const draft = { version: 1, caseId: reference.case_id, stage: 'reference', entries: {
    [reference.unit_id]: { ambiguity: { baseline: ambiguityBaseline(edited.records.find(item => item.unit_id === reference.unit_id)), categories: ['unclear'], explanation: 'Pending note' } },
  } }
  await writer.saveWithDraft(edited, draft)

  const resumed = await writer.resume(validateAdjudicationSession)
  assert.deepEqual(resumed.session, edited)
  assert.deepEqual(validateAdjudicationDrafts(resumed.draft, resumed.session), draft)
  await writer.saveWithDraft(edited, draft)
  const missing = new AdjudicationPersistence('adjudication::missing')
  await assert.rejects(() => missing.resume(validateAdjudicationSession), /nicht gefunden/)
})

test('setup prioritizes saved sessions, resumes them safely, and shows only three primary file inputs', () => {
  const workbench = readFileSync(new URL('../src/AdjudicationWorkbench.tsx', import.meta.url), 'utf8')
  const renderStart = workbench.indexOf('if (!session) return')
  const recoveryCard = workbench.indexOf('className="adjudication-recovery"', renderStart)
  const newSessionDisclosure = workbench.indexOf('className="adjudication-new-session"', renderStart)
  const createStart = workbench.indexOf('const beginNewSession = async')
  const resumeStart = workbench.indexOf('const resumeSavedSession', createStart)
  const createHandler = workbench.slice(createStart, resumeStart)
  assert.ok(renderStart >= 0 && recoveryCard > renderStart && newSessionDisclosure > recoveryCard)
  assert.ok(createStart >= 0 && resumeStart > createStart)
  assert.ok(createHandler.indexOf('setSavedSessions(current =>') >= 0)
  assert.ok(createHandler.indexOf('setSavedSessions(current =>') < createHandler.indexOf('begin(created)'))
  assert.match(createHandler, /sessionKey\(created\)/)
  assert.match(workbench, /listSessions<unknown>\('adjudication::'\)/)
  assert.match(workbench, /\.resume\(async value =>/)
  assert.match(workbench, /Eingabepaket auswählen/)
  assert.match(workbench, /\$\{role\}-Export auswählen/)
  assert.match(workbench, /const roles: ExpertRole\[\] = \['E01', 'E02'\]/)
  assert.match(workbench, /adjudication-backup-import/)
  assert.doesNotMatch(createHandler, /mappingConfirmed|frozenEvidenceConfirmed/)
  assert.doesNotMatch(workbench, /Ich bestätige die Zuordnung|Ich bestätige für Baseline/)
  assert.match(workbench, /Adjudikation starten/)
  assert.match(workbench, /disabled=\{Boolean\(recoveryError\) \|\| savedSessionsLoading\}/)
  assert.match(createHandler, /if \(!inputs\.bundle \|\| !sourcePair \|\| !check\.summary\) return/)
  assert.match(workbench, /attests_completed_frozen_evidence: true as const/)
})

test('adjudication start screen loads shared button styles and defines responsive hierarchy', () => {
  const shell = readFileSync(new URL('../src/AppShell.tsx', import.meta.url), 'utf8')
  const shellStyles = readFileSync(new URL('../src/AppShell.css', import.meta.url), 'utf8')
  const ratingStyles = readFileSync(new URL('../src/RatingWorkbench.css', import.meta.url), 'utf8')
  const adjudicationStyles = readFileSync(new URL('../src/AdjudicationWorkbench.css', import.meta.url), 'utf8')

  assert.match(shell, /import '\.\/AppShell\.css'/)
  assert.match(shellStyles, /\.rating-shell \{[^}]*--rating-line: #c4cec5/)
  assert.match(shellStyles, /\.icon-button \{[^}]*display: inline-flex[^}]*border: 1px solid[^}]*font-weight: 700/)
  assert.match(shellStyles, /\.rating-shell \.submit-button \{[^}]*background: var\(--ph-green\)/)
  assert.doesNotMatch(ratingStyles, /^\.icon-button \{|^\.submit-button \{/m)
  assert.match(adjudicationStyles, /\.adjudication-start \{ width: min\(100%, 680px\);/)
  assert.match(adjudicationStyles, /\.adjudication-start \.submit-button \{[^}]*min-height: 48px[^}]*font-size: 16px/)
  assert.match(adjudicationStyles, /\.adjudication-start \.icon-button \{[^}]*width: 100%[^}]*min-height: 44px/)
  assert.match(adjudicationStyles, /\.adjudication-start \.start-description \{[^}]*line-height: 1\.55/)
})
