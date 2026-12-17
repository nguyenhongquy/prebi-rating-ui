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
require.cache[localModulePath] = {
  id: localModulePath,
  filename: localModulePath,
  loaded: true,
  exports: {
    async readSession(key) { return structuredClone(localEntries.get(key)) },
    async writeSession(key, value) { localEntries.set(key, structuredClone(value)) },
  },
}
const {
  ADJUDICATION_BASELINE_ID,
  adjudicationComplete,
  blindedFeedbackForStage,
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
  sha256Text,
  stageProgress,
  validateAdjudicationExport,
  validateAdjudicationInputs,
  validateAdjudicationSession,
} = require(process.env.PREBI_ADJUDICATION_MODULE)
const { AdjudicationPersistence } = require(persistenceModulePath)
const { AdjudicationSummary, AdjudicationFooter } = require(join(dirname(persistenceModulePath), 'AdjudicationProgress.js'))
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

function makeExport(bundle, bundleHash, evaluatorId, expert) {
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
        index === 0 && candidateIndex === 0 ? 'edit' : index === 0 && candidateIndex === 1 ? 'reject' : ['ready', 'edit', 'reject'][candidateIndex],
      ]))
      const scores = expert === 'E01' ? scoreE01 : scoreE02
      return {
        case_id: evaluationCase.case_id,
        reflection_id: evaluationCase.reflection_id,
        display_order: { ...evaluationCase.display_order },
        reference_scores: Object.fromEntries(Object.entries(scores).map(([dimensionId, score]) => [dimensionId, { score }])),
        reference_confirmed_at: now,
        release_readiness: expert === 'E01' ? releaseE01 : releaseE02,
        pairwise_preferences: preferencesFor(evaluationCase, expert, index),
        completed_at: now,
      }
    }),
  }
}

async function fixture() {
  const bundle = makeBundle()
  const sourceBundleHash = await sha256Text(canonicalEvaluationJson(bundle))
  const export1 = makeExport(bundle, sourceBundleHash, 'expert-alpha', 'E01')
  const export2 = makeExport(bundle, sourceBundleHash, 'expert-beta', 'E02')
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

test('synthetic E01/E02 imports require explicit mapping, exact hashes, complete matching and attestation', async () => {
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

test('progress reveals only the authorized judgment stage and case', async () => {
  const { session } = await fixture()
  const caseId = session.input_bundle.cases[0].case_id
  const initialReference = stageProgress(session, 'reference', caseId)
  const renderProgress = (stage, progress) => {
    const props = { stage, progress, referenceConfirmedCases: 0, finalized: false }
    return renderToStaticMarkup(createElement(AdjudicationSummary, props)) + renderToStaticMarkup(createElement(AdjudicationFooter, props))
  }
  const changedFeedback = structuredClone(session)
  for (const record of changedFeedback.records) {
    if (record.judgment_type !== 'reference_score') record.status = 'unresolved'
  }
  assert.deepEqual(stageProgress(changedFeedback, 'reference', caseId), initialReference)
  const referenceMarkup = renderProgress('reference', initialReference)
  assert.equal(renderProgress('reference', stageProgress(changedFeedback, 'reference', caseId)), referenceMarkup)
  assert.match(referenceMarkup, /Referenz.*54/)
  assert.doesNotMatch(referenceMarkup, /Freigabe|Paarpräferenz|Gesamt|162/)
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
  const readinessMarkup = renderProgress('readiness', readiness)
  assert.match(readinessMarkup, /Freigabe dieses Falls.*1\/3/)
  assert.doesNotMatch(readinessMarkup, /Paarpräferenz|Gesamt|162/)
  assert.equal(readiness.total, 3)
  assert.equal(readiness.pending, 2)
  assert.throws(() => stageProgress(next, 'pairwise', caseId), /Freigabeurteile/)
  for (const record of disagreements(next, 'release_readiness').filter(record => record.case_id === caseId)) {
    next = setAdjudicationOutcome(next, record.unit_id, 'consensus', record.original_e01, 'Freigabekriterium geprüft.', now)
  }
  assert.equal(stageProgress(next, 'readiness', caseId).complete, 3)
  const pairwise = stageProgress(next, 'pairwise', caseId)
  const pairwiseMarkup = renderProgress('pairwise', pairwise)
  assert.match(pairwiseMarkup, /Paarpräferenz dieses Falls/)
  assert.doesNotMatch(pairwiseMarkup, /Freigabe|Gesamt|162/)
  assert.equal(pairwise.total, 3)
  assert.notDeepEqual(pairwise, stageProgress(next, 'readiness', caseId))
  const otherCaseId = next.input_bundle.cases[1].case_id
  assert.throws(() => stageProgress(next, 'readiness', otherCaseId), /Referenzbestätigung/)

  const finished = finishAll(next)
  assert.equal(stageProgress(finished, 'confirmation', caseId).total, 162)
  assert.match(renderProgress('confirmation', stageProgress(finished, 'confirmation', caseId)), /Gesamt.*162/)
  const referenceRecord = finished.records.find(record => record.case_id === caseId && record.judgment_type === 'reference_score' && record.status === 'consensus')
  const revised = setAdjudicationOutcome(finished, referenceRecord.unit_id, 'consensus', referenceRecord.consensus_value, 'Rubrik erneut geprüft.', now)
  assert.throws(() => stageProgress(revised, 'readiness', caseId), /Referenzbestätigung/)
  assert.throws(() => stageProgress(revised, 'confirmation', caseId), /Gesamtübersicht/)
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
  assert.throws(() => setAdjudicationOutcome(session, readinessMismatch.unit_id, 'consensus', readinessMismatch.original_e01, 'category reason', now), /Referenzbewertung/)
  let next = resolveKind(session, 'reference_score')
  assert.equal(referenceStageComplete(next), true)
  assert.equal(referenceStageConfirmed(next), false)
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E01', now)
  assert.throws(() => setAdjudicationOutcome(next, readinessMismatch.unit_id, 'consensus', readinessMismatch.original_e01, 'category reason', now), /Referenzbewertung/)
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E02', now)
  assert.equal(referenceStageConfirmed(next, evaluationCase.case_id), true)
  const referenceConsensus = next.records.find(record => record.case_id === evaluationCase.case_id && record.judgment_type === 'reference_score' && record.status === 'consensus')
  next = setAdjudicationOutcome(next, referenceConsensus.unit_id, 'consensus', referenceConsensus.consensus_value, 'Rechecked using the rubric anchor.', now)
  assert.equal(referenceStageConfirmed(next, evaluationCase.case_id), false)
  assert.deepEqual(next.reference_confirmations[evaluationCase.case_id], {})
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E01', now)
  next = confirmReferenceStage(next, evaluationCase.case_id, 'E02', now)
  next = setAdjudicationOutcome(next, readinessMismatch.unit_id, 'consensus', readinessMismatch.original_e01, 'category reason', now)
  const pairMismatch = disagreements(next, 'pairwise_preference')[0]
  assert.throws(() => setAdjudicationOutcome(next, pairMismatch.unit_id, 'consensus', 'first', 'pair reason', now), /Freigabeurteile/)
  next = resolveKind(next, 'release_readiness')
  assert.equal(readinessStageComplete(next), true)
  next = setAdjudicationOutcome(next, pairMismatch.unit_id, 'consensus', 'first', 'pair reason', now)
  assert.equal(pairwiseStageComplete(next), false)

  const pairRecord = next.records.find(record => record.judgment_type === 'pairwise_preference')
  const [expectedFirst, expectedSecond] = pairCandidates(evaluationCase.display_order, pairRecord.pair_key)
  assert.equal(pairRecord.candidate_1, expectedFirst)
  assert.equal(pairRecord.candidate_2, expectedSecond)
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
  next = setAdjudicationOutcome(next, editableRecord.unit_id, 'consensus', editableRecord.consensus_value, 'Reconsidered against the pairwise criteria.', now)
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
