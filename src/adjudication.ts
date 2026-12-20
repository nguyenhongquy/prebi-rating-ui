import type { CandidateLabel, GeneratedFeedback, PairKey, PairPreference, PairwiseInputBundle, ReleaseChoice } from './pairwiseEvaluationTypes'
import { canonicalEvaluationJson, isValidReferenceScore, pairCandidates, validateEvaluationBundle } from './pairwiseEvaluationValidation'

export const ADJUDICATION_BASELINE_ID = 'hcii27-independent-v1'
export const ADJUDICATION_PROTOCOL_ID = 'hcii27_expert_adjudication'
export const ADJUDICATION_PROTOCOL_VERSION = '1.0.0'
export const ADJUDICATION_SCHEMA_VERSION = '1.3.0'
export type AdjudicationSchemaVersion = '1.2.0' | typeof ADJUDICATION_SCHEMA_VERSION
export const REASON_VOCABULARY_VERSION = '1.0.0'
export const REFERENCE_RATIONALE_STARTER = 'Die gewählte Punktzahl entspricht den Bewertungsrubrikkriterien für diese Dimension, weil …'
export const FROZEN_REFERENCE_SHA256 = 'c6611946bed40b956540d46c7d54b3765efa1c13c04ec4df761da7771e7e68d3'
export const EXPECTED_CASE_COUNT = 18
export const EXPECTED_JUDGMENT_COUNT = 162
export const RUBRIC_AMBIGUITY_CATEGORIES = ['unclear', 'incorrect', 'illogical'] as const

export type ExpertRole = 'E01' | 'E02'
export type JudgmentKind = 'reference_score' | 'release_readiness' | 'pairwise_preference'
export type AdjudicationStage = 'reference' | 'readiness' | 'pairwise' | 'confirmation'
export type JudgmentValue = number | ReleaseChoice | PairPreference
export type DecisionStatus = 'agreed_without_adjudication' | 'consensus' | 'unresolved' | 'pending'
export type PrimaryReason = 'assessment_accuracy' | 'improvement_guidance' | 'clarity_completeness' | 'reflection_fit' | 'clarity_structure' | 'other'
export type RubricAmbiguityCategory = typeof RUBRIC_AMBIGUITY_CATEGORIES[number]

export const readinessReasons: Record<ReleaseChoice, Record<'assessment_accuracy' | 'improvement_guidance' | 'clarity_completeness' | 'other', string>> = {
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
}

export function pairwiseReasons(value: PairPreference): Record<'reflection_fit' | 'improvement_guidance' | 'clarity_structure' | 'other', string> {
  return value === 'tie' ? {
    reflection_fit: 'Beide Rückmeldungen passen in vergleichbarem Maße zur Reflexion.',
    improvement_guidance: 'Beide Rückmeldungen bieten vergleichbar hilfreiche Verbesserungshinweise.',
    clarity_structure: 'Beide Rückmeldungen sind hinsichtlich Verständlichkeit und Struktur vergleichbar.',
    other: 'Sonstiger Grund',
  } : {
    reflection_fit: 'Dieses Feedback passt besser zur Reflexion.',
    improvement_guidance: 'Dieses Feedback bietet hilfreichere Verbesserungshinweise.',
    clarity_structure: 'Dieses Feedback ist verständlicher und besser strukturiert.',
    other: 'Sonstiger Grund',
  }
}

export type SourceExport = {
  evaluator_id: string
  sha256: string
  raw_json: string
}

export type Attestation = {
  baseline_id: typeof ADJUDICATION_BASELINE_ID
  researcher_id: string
  source_export_sha256: Record<ExpertRole, string>
  evaluator_mapping: Record<ExpertRole, string>
  attests_completed_frozen_evidence: true
  attested_at: string
}

export type AdjudicationRecord = {
  unit_id: string
  case_id: string
  judgment_type: JudgmentKind
  dimension_id?: string
  candidate_id?: string
  pair_key?: PairKey
  candidate_1?: string
  candidate_2?: string
  original_e01: JudgmentValue
  original_e02: JudgmentValue
  status: DecisionStatus
  consensus_value?: JudgmentValue
  rationale?: string
  primary_reason?: PrimaryReason
  reason_vocabulary_version?: typeof REASON_VOCABULARY_VERSION
  rubric_ambiguity?: { dimension_id: string; categories?: RubricAmbiguityCategory[]; explanation?: string }
}

export type BlindedFeedbackCandidate = {
  label: CandidateLabel
  feedback: GeneratedFeedback
}

export type Confirmation = {
  decision_version: number
  confirmed_at: string
}

export type AdjudicationSession = {
  kind: 'prebi_expert_adjudication_session'
  schema_version: AdjudicationSchemaVersion
  protocol_id: typeof ADJUDICATION_PROTOCOL_ID
  protocol_version: typeof ADJUDICATION_PROTOCOL_VERSION
  baseline_id: typeof ADJUDICATION_BASELINE_ID
  source_bundle_sha256: string
  input_bundle: PairwiseInputBundle
  source_exports: Record<ExpertRole, SourceExport>
  attestation: Attestation
  records: AdjudicationRecord[]
  reference_revisions: Record<string, number>
  decision_revision: number
  reference_confirmations: Record<string, Partial<Record<ExpertRole, Confirmation>>>
  final_confirmations: Partial<Record<ExpertRole, Confirmation>>
  revision: {
    number: number
    supersedes_export_sha256: string | null
    reason: string | null
  }
  finalized_at: string | null
  started_at: string
  updated_at: string
}

export type AdjudicationExport = {
  kind: 'prebi_expert_adjudication_export'
  schema_version: AdjudicationSchemaVersion
  protocol_id: typeof ADJUDICATION_PROTOCOL_ID
  protocol_version: typeof ADJUDICATION_PROTOCOL_VERSION
  baseline_id: typeof ADJUDICATION_BASELINE_ID
  source_bundle_sha256: string
  input_bundle: PairwiseInputBundle
  source_exports: Record<ExpertRole, SourceExport>
  attestation: Attestation
  records: AdjudicationRecord[]
  reference_revisions: Record<string, number>
  decision_revision: number
  reference_confirmations: Record<string, Partial<Record<ExpertRole, Confirmation>>>
  final_confirmations: Record<ExpertRole, Confirmation>
  revision: AdjudicationSession['revision']
  finalized_at: string
  started_at: string
  updated_at: string
}

type ExportInput = {
  E01: SourceExport
  E02: SourceExport
}

const roles: ExpertRole[] = ['E01', 'E02']
const candidateLabels: CandidateLabel[] = ['A', 'B', 'C']
const pairKeys: PairKey[] = ['A-B', 'A-C', 'B-C']
const releaseChoices: ReleaseChoice[] = ['ready', 'edit', 'reject']
const pairPreferences: PairPreference[] = ['first', 'second', 'tie']

function object(value: unknown, error: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(error)
  return value as Record<string, unknown>
}

function exactKeys(value: unknown, required: string[], optional: string[], error: string): Record<string, unknown> {
  const record = object(value, error)
  if (required.some(key => !Object.hasOwn(record, key)) || Object.keys(record).some(key => !required.includes(key) && !optional.includes(key))) {
    throw new Error(error)
  }
  return record
}

function validHash(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
}

function validTimestamp(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(`Ungültiger Zeitstempel: ${field}.`)
}

export async function sha256Text(value: string): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error('Die SHA-256-Prüfung ist nicht verfügbar. Öffnen Sie die App über HTTPS oder localhost.')
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function parseSource(source: SourceExport, role: ExpertRole): Record<string, unknown> {
  if (typeof source.raw_json !== 'string' || typeof source.evaluator_id !== 'string' || !validHash(source.sha256)) {
    throw new Error(`${role}-Export enthält ungültige Identitäts- oder Prüfsummendaten.`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(source.raw_json) as unknown
  } catch {
    throw new Error(`${role}-Export enthält kein gültiges JSON.`)
  }
  const exportData = object(parsed, `${role}-Export ist ungültig.`)
  if (exportData.evaluator_id !== source.evaluator_id) throw new Error(`${role}-Zuordnung stimmt nicht mit der Bewertungs-ID im Export überein.`)
  return exportData
}

function readCaseMap(value: unknown, bundle: PairwiseInputBundle, role: ExpertRole): Map<string, Record<string, unknown>> {
  if (!Array.isArray(value) || value.length !== EXPECTED_CASE_COUNT) throw new Error(`${role}-Export muss genau ${EXPECTED_CASE_COUNT} vollständige Fälle enthalten.`)
  const cases = new Map<string, Record<string, unknown>>()
  for (const rawCase of value) {
    const entry = exactKeys(rawCase,
      ['case_id', 'reflection_id', 'display_order', 'reference_scores', 'reference_confirmed_at', 'release_readiness', 'pairwise_preferences', 'completed_at'],
      ['explanations'],
      `Ein Fall im ${role}-Export enthält unbekannte oder fehlende Felder.`)
    if (typeof entry.case_id !== 'string' || typeof entry.reflection_id !== 'string' || cases.has(entry.case_id)) {
      throw new Error(`${role}-Export enthält doppelte oder ungültige Fall-IDs.`)
    }
    validTimestamp(entry.reference_confirmed_at, 'reference_confirmed_at')
    validTimestamp(entry.completed_at, 'case completed_at')
    cases.set(entry.case_id, entry)
  }
  const expectedIds = new Set(bundle.cases.map(item => item.case_id))
  if (cases.size !== expectedIds.size || [...cases.keys()].some(id => !expectedIds.has(id))) {
    throw new Error(`${role}-Export enthält fehlende, zusätzliche oder abweichende Fall-IDs.`)
  }
  return cases
}

function validateSourceExport(
  source: SourceExport,
  role: ExpertRole,
  bundle: PairwiseInputBundle,
  bundleHash: string,
): Map<string, Record<string, unknown>> {
  const exportData = exactKeys(parseSource(source, role),
    ['schema_version', 'protocol_id', 'protocol_version', 'reference_score_protocol', 'evaluator_id', 'input_bundle_sha256', 'completion_status', 'started_at', 'updated_at', 'completed_at', 'completed_case_count', 'total_case_count', 'cases'],
    [],
    `${role}-Export verwendet kein unterstütztes unabhängiges Exportformat.`)
  if (exportData.schema_version !== '1.2.0'
    || exportData.protocol_id !== bundle.protocol_id
    || exportData.protocol_version !== bundle.protocol_version
    || typeof exportData.input_bundle_sha256 !== 'string'
    || exportData.input_bundle_sha256.toLowerCase() !== bundleHash.toLowerCase()
    || exportData.completion_status !== 'complete'
    || exportData.completed_case_count !== EXPECTED_CASE_COUNT
    || exportData.total_case_count !== EXPECTED_CASE_COUNT) {
    throw new Error(`${role}-Export ist unvollständig oder gehört nicht zum identischen Evaluationspaket und Protokoll.`)
  }
  if (typeof exportData.evaluator_id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(exportData.evaluator_id)) {
    throw new Error(`${role}-Export hat eine ungültige Bewertungs-ID.`)
  }
  validTimestamp(exportData.started_at, 'started_at')
  validTimestamp(exportData.updated_at, 'updated_at')
  validTimestamp(exportData.completed_at, 'completed_at')

  const referenceProtocol = exactKeys(exportData.reference_score_protocol,
    ['protocol_id', 'protocol_version', 'rubric_version'], [],
    `${role}-Export enthält keine gültige Referenzrubrikbindung.`)
  const expectedReference = bundle.reference_scoring
  if (referenceProtocol.protocol_id !== expectedReference.protocol_id
    || referenceProtocol.protocol_version !== expectedReference.protocol_version
    || referenceProtocol.rubric_version !== expectedReference.rubric_version) {
    throw new Error(`${role}-Export verwendet eine abweichende Referenzrubrik oder ein anderes Protokoll.`)
  }

  const byId = readCaseMap(exportData.cases, bundle, role)
  const dimensions = expectedReference.dimensions.map(dimension => dimension.dimension_id)
  for (const evaluationCase of bundle.cases) {
    const item = byId.get(evaluationCase.case_id)!
    if (item.reflection_id !== evaluationCase.reflection_id) throw new Error(`${role}-Export verknüpft Fall ${evaluationCase.case_id} mit einer anderen Reflexion.`)
    const order = exactKeys(item.display_order, ['A', 'B', 'C'], [], `${role}-Export enthält eine ungültige Kandidatenreihenfolge.`)
    if ((['A', 'B', 'C'] as const).some(label => order[label] !== evaluationCase.display_order[label])) {
      throw new Error(`${role}-Export enthält eine abweichende Kandidatenzuordnung für Fall ${evaluationCase.case_id}.`)
    }

    const scores = exactKeys(item.reference_scores, dimensions, [], `${role}-Export enthält unvollständige Referenzbewertungen.`)
    for (const dimensionId of dimensions) {
      const score = exactKeys(scores[dimensionId], ['score'], ['comment'], `${role}-Export enthält einen ungültigen Referenzwert.`)
      if (!isValidReferenceScore(score.score) || (score.comment !== undefined && typeof score.comment !== 'string')) {
        throw new Error(`${role}-Export enthält einen ungültigen Referenzwert.`)
      }
    }

    const candidateIds = evaluationCase.candidates.map(candidate => candidate.candidate_id)
    const readiness = exactKeys(item.release_readiness, candidateIds, [], `${role}-Export enthält unvollständige Freigabeentscheidungen.`)
    if (Object.values(readiness).some(value => !releaseChoices.includes(value as ReleaseChoice))) throw new Error(`${role}-Export enthält eine ungültige Freigabekategorie.`)

    if (item.explanations !== undefined) {
      const explanations = exactKeys(item.explanations, [], candidateIds, `${role}-Export enthält eine ungültige Begründungszuordnung.`)
      if (Object.values(explanations).some(value => typeof value !== 'string')) throw new Error(`${role}-Export enthält eine ungültige Begründung.`)
    }

    if (!Array.isArray(item.pairwise_preferences) || item.pairwise_preferences.length !== pairKeys.length) {
      throw new Error(`${role}-Export enthält unvollständige Paarvergleiche.`)
    }
    const preferences = new Map<string, Record<string, unknown>>()
    for (const rawPreference of item.pairwise_preferences) {
      const preference = exactKeys(rawPreference,
        ['candidate_1', 'candidate_2', 'preference', 'preferred_candidate_id'],
        [],
        `${role}-Export enthält einen ungültigen Paarvergleich.`)
      if (typeof preference.candidate_1 !== 'string' || typeof preference.candidate_2 !== 'string') throw new Error(`${role}-Export enthält ungültige Kandidaten-IDs.`)
      const pairKey = pairKeys.find(key => {
        const [first, second] = pairCandidates(evaluationCase.display_order, key)
        return first === preference.candidate_1 && second === preference.candidate_2
      })
      if (!pairKey || preferences.has(pairKey) || !pairPreferences.includes(preference.preference as PairPreference)) {
        throw new Error(`${role}-Export enthält doppelte oder falsch orientierte Paarvergleiche.`)
      }
      const expectedPreferred = preference.preference === 'tie'
        ? null
        : preference.preference === 'first' ? preference.candidate_1 : preference.candidate_2
      if (preference.preferred_candidate_id !== expectedPreferred) throw new Error(`${role}-Export enthält eine inkonsistente Paarpräferenz.`)
      preferences.set(pairKey, preference)
    }
    if (preferences.size !== pairKeys.length) throw new Error(`${role}-Export enthält fehlende Paarvergleiche.`)
  }
  return byId
}

function requireExpectedBundle(value: unknown): PairwiseInputBundle {
  const bundle = validateEvaluationBundle(value)
  if (bundle.cases.length !== EXPECTED_CASE_COUNT) throw new Error(`Das Evaluationspaket muss genau ${EXPECTED_CASE_COUNT} Fälle enthalten.`)
  if (new Set(bundle.cases.map(item => item.reflection_id)).size !== EXPECTED_CASE_COUNT) {
    throw new Error(`Das Evaluationspaket muss genau ${EXPECTED_CASE_COUNT} unterschiedliche Reflexions-IDs enthalten.`)
  }
  const dimensionIds = bundle.reference_scoring.dimensions.map(dimension => dimension.dimension_id)
  if (dimensionIds.length !== 3 || !['SW', 'UA', 'HA'].every(id => dimensionIds.includes(id))) {
    throw new Error('Das Evaluationspaket muss die drei genehmigten Dimensionen SW, UA und HA enthalten.')
  }
  return bundle
}

export function blindedFeedbackForStage(
  bundle: PairwiseInputBundle,
  caseId: string,
  stage: 'reference' | 'readiness' | 'pairwise' | 'confirmation',
): BlindedFeedbackCandidate[] | null {
  if (stage === 'reference' || stage === 'confirmation') return null
  const evaluationCase = bundle.cases.find(item => item.case_id === caseId)
  if (!evaluationCase) throw new Error('Unbekannter Evaluationsfall.')
  return candidateLabels.map(label => {
    const candidateId = evaluationCase.display_order[label]
    const candidate = evaluationCase.candidates.find(item => item.candidate_id === candidateId)
    if (!candidate) throw new Error('Die verblindete Feedbackzuordnung fehlt.')
    return { label, feedback: candidate.feedback }
  })
}

function valueFor(
  evaluationCase: PairwiseInputBundle['cases'][number],
  sourceCase: Record<string, unknown>,
  type: JudgmentKind,
  key: string,
): JudgmentValue {
  if (type === 'reference_score') {
    const scores = object(sourceCase.reference_scores, 'Referenzbewertungen sind ungültig.')
    return object(scores[key], 'Referenzwert ist ungültig.').score as number
  }
  if (type === 'release_readiness') return object(sourceCase.release_readiness, 'Freigabeentscheidungen sind ungültig.')[key] as ReleaseChoice
  const pair = (sourceCase.pairwise_preferences as Array<Record<string, unknown>>).find(item => {
    const [first, second] = pairCandidates(evaluationCase.display_order, key as PairKey)
    return item.candidate_1 === first && item.candidate_2 === second
  })
  if (!pair) throw new Error(`Paarvergleich ${key} fehlt.`)
  return pair.preference as PairPreference
}

function buildRecords(bundle: PairwiseInputBundle, e01: Map<string, Record<string, unknown>>, e02: Map<string, Record<string, unknown>>): AdjudicationRecord[] {
  const records: AdjudicationRecord[] = []
  for (const evaluationCase of bundle.cases) {
    const sourceCase1 = e01.get(evaluationCase.case_id)!
    const sourceCase2 = e02.get(evaluationCase.case_id)!
    const units: Array<{ judgment_type: JudgmentKind; key: string; extra: Partial<AdjudicationRecord> }> = [
      ...bundle.reference_scoring.dimensions.map(dimension => ({
        judgment_type: 'reference_score' as const,
        key: dimension.dimension_id,
        extra: { dimension_id: dimension.dimension_id },
      })),
      ...evaluationCase.candidates.map(candidate => ({
        judgment_type: 'release_readiness' as const,
        key: candidate.candidate_id,
        extra: { candidate_id: candidate.candidate_id },
      })),
      ...pairKeys.map(pairKey => {
        const [candidate1, candidate2] = pairCandidates(evaluationCase.display_order, pairKey)
        return {
          judgment_type: 'pairwise_preference' as const,
          key: pairKey,
          extra: { pair_key: pairKey, candidate_1: candidate1, candidate_2: candidate2 },
        }
      }),
    ]
    for (const unit of units) {
      const original1 = valueFor(evaluationCase, sourceCase1, unit.judgment_type, unit.key)
      const original2 = valueFor(evaluationCase, sourceCase2, unit.judgment_type, unit.key)
      const agreement = original1 === original2
      records.push({
        unit_id: JSON.stringify([unit.judgment_type, evaluationCase.case_id, unit.key]),
        case_id: evaluationCase.case_id,
        judgment_type: unit.judgment_type,
        ...unit.extra,
        original_e01: original1,
        original_e02: original2,
        status: agreement ? 'agreed_without_adjudication' : 'pending',
        ...(agreement ? { consensus_value: original1 } : {}),
      })
    }
  }
  if (records.length !== EXPECTED_JUDGMENT_COUNT) throw new Error(`Es wurden nicht genau ${EXPECTED_JUDGMENT_COUNT} Urteileinheiten erstellt.`)
  return records
}

function originalSourceComments(
  session: Pick<AdjudicationSession, 'source_exports'>,
  kind: 'reference' | 'readiness',
): Map<string, Map<string, Partial<Record<ExpertRole, string>>>> {
  const commentsByCase = new Map<string, Map<string, Partial<Record<ExpertRole, string>>>>()
  for (const role of roles) {
    const exportData = parseSource(session.source_exports[role], role)
    if (!Array.isArray(exportData.cases)) throw new Error(`${role}-Originalexport enthält keine Fälle.`)
    for (const rawCase of exportData.cases) {
      const sourceCase = object(rawCase, `${role}-Originalexport enthält einen ungültigen Fall.`)
      if (typeof sourceCase.case_id !== 'string') throw new Error(`${role}-Originalexport enthält eine ungültige Fall-ID.`)
      const entries = kind === 'reference'
        ? object(sourceCase.reference_scores, `${role}-Originalexport enthält ungültige Referenzbewertungen.`)
        : sourceCase.explanations === undefined ? {} : object(sourceCase.explanations, `${role}-Originalexport enthält ungültige Freigabebegründungen.`)
      for (const [key, value] of Object.entries(entries)) {
        const comment = kind === 'reference' ? object(value, `${role}-Originalexport enthält einen ungültigen Referenzwert.`).comment : value
        if (comment !== undefined && typeof comment !== 'string') {
          throw new Error(`${role}-Originalexport enthält einen ungültigen ${kind === 'reference' ? 'Referenzkommentar' : 'Freigabekommentar'}.`)
        }
        if (typeof comment !== 'string' || !comment.trim()) continue
        const caseComments = commentsByCase.get(sourceCase.case_id) ?? new Map<string, Partial<Record<ExpertRole, string>>>()
        const unitComments = caseComments.get(key) ?? {}
        unitComments[role] = comment.trim()
        caseComments.set(key, unitComments)
        commentsByCase.set(sourceCase.case_id, caseComments)
      }
    }
  }
  return commentsByCase
}

export function originalReferenceComments(session: Pick<AdjudicationSession, 'source_exports'>) {
  return originalSourceComments(session, 'reference')
}

export function originalReadinessComments(session: Pick<AdjudicationSession, 'source_exports'>) {
  return originalSourceComments(session, 'readiness')
}

function attestationValue(value: unknown): Attestation {
  const attestation = exactKeys(value,
    ['baseline_id', 'researcher_id', 'source_export_sha256', 'evaluator_mapping', 'attests_completed_frozen_evidence', 'attested_at'],
    [],
    'Die Forscherattestierung ist ungültig.')
  if (attestation.baseline_id !== ADJUDICATION_BASELINE_ID
    || typeof attestation.researcher_id !== 'string'
    || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(attestation.researcher_id)
    || attestation.attests_completed_frozen_evidence !== true) {
    throw new Error('Die Forscherattestierung muss die genehmigte Baseline und den abgeschlossenen, eingefrorenen Evidenzstand ausdrücklich bestätigen.')
  }
  const sourceHashes = exactKeys(attestation.source_export_sha256, roles, [], 'Die attestierten Export-Prüfsummen sind ungültig.')
  const evaluatorMapping = exactKeys(attestation.evaluator_mapping, roles, [], 'Die Expertenzuordnung ist ungültig.')
  if (roles.some(role => !validHash(sourceHashes[role])
    || typeof evaluatorMapping[role] !== 'string'
    || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(evaluatorMapping[role] as string))) {
    throw new Error('Die Attestierung muss beide Export-Prüfsummen und Bewertungs-IDs enthalten.')
  }
  if (evaluatorMapping.E01 === evaluatorMapping.E02) throw new Error('E01 und E02 müssen unterschiedlichen Bewertungs-IDs zugeordnet sein.')
  validTimestamp(attestation.attested_at, 'attested_at')
  return attestation as unknown as Attestation
}

function normalizeExportInput(value: unknown): ExportInput {
  const raw = exactKeys(value, roles, [], 'Es müssen genau die unabhängigen E01- und E02-Exporte geladen werden.')
  const normalize = (role: ExpertRole): SourceExport => {
    const source = exactKeys(raw[role], ['evaluator_id', 'sha256', 'raw_json'], [], `${role}-Export ist ungültig.`)
    if (typeof source.evaluator_id !== 'string'
      || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(source.evaluator_id)
      || !validHash(source.sha256)
      || typeof source.raw_json !== 'string') throw new Error(`${role}-Export enthält ungültige Identitäts- oder Prüfsummendaten.`)
    return source as unknown as SourceExport
  }
  return { E01: normalize('E01'), E02: normalize('E02') }
}

async function validateSourcePair(bundle: PairwiseInputBundle, bundleHash: string, sourceInput: unknown) {
  const sources = normalizeExportInput(sourceInput)
  if (await sha256Text(canonicalEvaluationJson(bundle.reference_scoring)) !== FROZEN_REFERENCE_SHA256) {
    throw new Error('Referenzrubrik oder Bewertungsleitfaden weichen vom eingefrorenen WP01-Vertrag ab.')
  }
  if (!validHash(bundleHash)) throw new Error('Die Quellenpaket-Prüfsumme ist ungültig.')
  const expectedHash = await sha256Text(canonicalEvaluationJson(bundle))
  if (expectedHash !== bundleHash) throw new Error('Die Prüfsumme des eingefrorenen Evaluationspakets stimmt nicht.')
  const [e01Hash, e02Hash] = await Promise.all([sha256Text(sources.E01.raw_json), sha256Text(sources.E02.raw_json)])
  if (e01Hash !== sources.E01.sha256 || e02Hash !== sources.E02.sha256) throw new Error('Eine unabhängige Exportdatei stimmt nicht mit ihrer SHA-256-Prüfsumme überein.')
  if (sources.E01.evaluator_id === sources.E02.evaluator_id) throw new Error('E01 und E02 müssen unterschiedliche Bewertungs-IDs haben.')
  const e01 = validateSourceExport(sources.E01, 'E01', bundle, bundleHash)
  const e02 = validateSourceExport(sources.E02, 'E02', bundle, bundleHash)
  return { e01, e02, sources }
}

async function validateSources(bundle: PairwiseInputBundle, bundleHash: string, sources: ExportInput, attestation: Attestation) {
  const validated = await validateSourcePair(bundle, bundleHash, sources)
  if (sources.E01.sha256 !== attestation.source_export_sha256.E01 || sources.E02.sha256 !== attestation.source_export_sha256.E02) {
    throw new Error('Die attestierten Prüfsummen stimmen nicht mit den geladenen E01/E02-Exporten überein.')
  }
  if (sources.E01.evaluator_id !== attestation.evaluator_mapping.E01 || sources.E02.evaluator_id !== attestation.evaluator_mapping.E02) {
    throw new Error('Die attestierte E01/E02-Zuordnung stimmt nicht mit den Bewertungs-IDs überein.')
  }
  return validated
}

function expectedSessionKeys() {
  return [
    'kind', 'schema_version', 'protocol_id', 'protocol_version', 'baseline_id', 'source_bundle_sha256', 'input_bundle',
    'source_exports', 'attestation', 'records', 'reference_revisions', 'decision_revision', 'reference_confirmations',
    'final_confirmations', 'revision', 'finalized_at', 'started_at', 'updated_at',
  ]
}

export async function validateAdjudicationInputs(bundleValue: unknown, sourceBundleHash: string, sources: ExportInput) {
  const bundle = requireExpectedBundle(bundleValue)
  const validated = await validateSourcePair(bundle, sourceBundleHash, sources)
  return {
    case_count: bundle.cases.length,
    judgment_count: buildRecords(bundle, validated.e01, validated.e02).length,
    evaluator_mapping: {
      E01: validated.sources.E01.evaluator_id,
      E02: validated.sources.E02.evaluator_id,
    },
    source_bundle_sha256: sourceBundleHash,
    source_export_sha256: {
      E01: validated.sources.E01.sha256,
      E02: validated.sources.E02.sha256,
    },
  }
}

function finalConfirmationMap(value: unknown, session: AdjudicationSession): Partial<Record<ExpertRole, Confirmation>> {
  const raw = object(value, 'Expertenbestätigungen sind ungültig.')
  if (Object.keys(raw).some(role => !roles.includes(role as ExpertRole))) throw new Error('Es liegt eine ungültige Expertenbestätigung vor.')
  const confirmations: Partial<Record<ExpertRole, Confirmation>> = {}
  for (const role of roles) {
    if (raw[role] === undefined) continue
    const item = exactKeys(raw[role], ['decision_version', 'confirmed_at'], [], 'Eine Expertenbestätigung ist ungültig.')
    if (item.decision_version !== session.decision_revision) throw new Error('Eine Expertenbestätigung bezieht sich auf einen veralteten Entscheidungsstand.')
    validTimestamp(item.confirmed_at, 'confirmed_at')
    confirmations[role] = item as unknown as Confirmation
  }
  return confirmations
}

function referenceConfirmationMap(value: unknown, session: AdjudicationSession): AdjudicationSession['reference_confirmations'] {
  const caseIds = session.input_bundle.cases.map(item => item.case_id)
  const raw = exactKeys(value, caseIds, [], 'Referenzbestätigungen müssen für genau alle Fälle gespeichert werden.')
  const confirmations: AdjudicationSession['reference_confirmations'] = {}
  for (const caseId of caseIds) {
    const rawCase = object(raw[caseId], `Referenzbestätigungen für ${caseId} sind ungültig.`)
    if (Object.keys(rawCase).some(role => !roles.includes(role as ExpertRole))) throw new Error(`Ungültige Referenzbestätigung für ${caseId}.`)
    const caseConfirmations: Partial<Record<ExpertRole, Confirmation>> = {}
    for (const role of roles) {
      if (rawCase[role] === undefined) continue
      const item = exactKeys(rawCase[role], ['decision_version', 'confirmed_at'], [], 'Eine Referenzbestätigung ist ungültig.')
      if (item.decision_version !== session.reference_revisions[caseId]) throw new Error(`Die Referenzbestätigung für ${caseId} bezieht sich auf einen veralteten Stand.`)
      validTimestamp(item.confirmed_at, 'confirmed_at')
      caseConfirmations[role] = item as unknown as Confirmation
    }
    confirmations[caseId] = caseConfirmations
  }
  return confirmations
}

function normalizedRecords(value: unknown, expected: AdjudicationRecord[], allowPending: boolean): AdjudicationRecord[] {
  if (!Array.isArray(value) || value.length !== EXPECTED_JUDGMENT_COUNT || expected.length !== EXPECTED_JUDGMENT_COUNT) {
    throw new Error(`Die Adjudikation muss genau ${EXPECTED_JUDGMENT_COUNT} Urteileinheiten enthalten.`)
  }
  const byId = new Map(expected.map(item => [item.unit_id, item]))
  const seen = new Set<string>()
  return value.map(raw => {
    const input = exactKeys(raw,
      ['unit_id', 'case_id', 'judgment_type', 'original_e01', 'original_e02', 'status'],
      ['dimension_id', 'candidate_id', 'pair_key', 'candidate_1', 'candidate_2', 'consensus_value', 'rationale', 'primary_reason', 'reason_vocabulary_version', 'rubric_ambiguity'],
      'Ein Adjudikationsurteil enthält unbekannte oder fehlende Felder.')
    if (typeof input.unit_id !== 'string' || seen.has(input.unit_id)) throw new Error('Die Adjudikation enthält doppelte oder ungültige Urteileinheiten.')
    seen.add(input.unit_id)
    const source = byId.get(input.unit_id)
    if (!source || input.case_id !== source.case_id || input.judgment_type !== source.judgment_type
      || input.original_e01 !== source.original_e01 || input.original_e02 !== source.original_e02
      || input.dimension_id !== source.dimension_id || input.candidate_id !== source.candidate_id
      || input.pair_key !== source.pair_key || input.candidate_1 !== source.candidate_1 || input.candidate_2 !== source.candidate_2) {
      throw new Error('Ein Originalurteil oder eine stabile Urteilszuordnung wurde verändert.')
    }
    const disagreement = source.original_e01 !== source.original_e02
    if (input.rubric_ambiguity !== undefined) {
      const ambiguity = exactKeys(input.rubric_ambiguity, ['dimension_id'], ['categories', 'explanation'], 'Die Rubrik-Unklarheit ist ungültig.')
      if (source.judgment_type !== 'reference_score'
        || !['SW', 'UA', 'HA'].includes(String(ambiguity.dimension_id))
        || ambiguity.dimension_id !== source.dimension_id) {
        throw new Error('Die Rubrik-Unklarheit benötigt eine gültige zugehörige Dimension.')
      }
      if (ambiguity.categories !== undefined && !validRubricAmbiguityCategories(ambiguity.categories)) {
        throw new Error('Die Rubrik-Unklarheit enthält ungültige oder doppelte Kategorien.')
      }
      if (ambiguity.explanation !== undefined && typeof ambiguity.explanation !== 'string') {
        throw new Error('Der optionale Rubrikkommentar muss Text sein.')
      }
    }
    const status = input.status as DecisionStatus
    if (!['agreed_without_adjudication', 'consensus', 'unresolved', 'pending'].includes(status)
      || (!allowPending && status === 'pending')) throw new Error('Ein Adjudikationsstatus ist ungültig oder unvollständig.')
    if (!disagreement) {
      if (status !== 'agreed_without_adjudication' || input.consensus_value !== source.original_e01 || input.rationale !== undefined || input.primary_reason !== undefined || input.reason_vocabulary_version !== undefined) {
        throw new Error('Identische Originalurteile müssen unverändert als Übereinstimmung übernommen werden.')
      }
    } else {
      if (status === 'agreed_without_adjudication') throw new Error('Abweichende Originalurteile dürfen nicht als Übereinstimmung übernommen werden.')
      if (status === 'pending') {
        if (input.consensus_value !== undefined || input.rationale !== undefined || input.primary_reason !== undefined || input.reason_vocabulary_version !== undefined) throw new Error('Offene Urteile dürfen kein vorgetäuschtes Ergebnis enthalten.')
      } else {
        validateNewOutcome(source, status, input.consensus_value, input.rationale, input.primary_reason)
        if (status === 'consensus' && source.judgment_type !== 'reference_score') {
          if (input.reason_vocabulary_version !== REASON_VOCABULARY_VERSION) throw new Error('Die Version des Begründungsvokabulars fehlt oder wird nicht unterstützt.')
        } else if (input.primary_reason !== undefined || input.reason_vocabulary_version !== undefined) {
          throw new Error('Für dieses Urteil darf kein strukturierter Konsensgrund gespeichert werden.')
        }
      }
    }
    return input as unknown as AdjudicationRecord
  })
}

function validRubricAmbiguityCategories(value: unknown): value is RubricAmbiguityCategory[] {
  return Array.isArray(value)
    && value.length > 0
    && value.every(category => (RUBRIC_AMBIGUITY_CATEGORIES as readonly unknown[]).includes(category))
    && new Set(value).size === value.length
}

function validValue(record: AdjudicationRecord, value: unknown): value is JudgmentValue {
  if (record.judgment_type === 'reference_score') return isValidReferenceScore(value)
  if (record.judgment_type === 'release_readiness') return releaseChoices.includes(value as ReleaseChoice)
  return pairPreferences.includes(value as PairPreference)
}

function recordComplete(record: AdjudicationRecord): boolean {
  return record.status !== 'pending'
}

function recordsFor(session: AdjudicationSession, kind: JudgmentKind): AdjudicationRecord[] {
  return session.records.filter(record => record.judgment_type === kind)
}

export function referenceStageComplete(session: AdjudicationSession, caseId?: string): boolean {
  return recordsFor(session, 'reference_score').filter(record => !caseId || record.case_id === caseId).every(recordComplete)
}

export function referenceStageConfirmed(session: AdjudicationSession, caseId?: string): boolean {
  const caseIds = caseId ? [caseId] : session.input_bundle.cases.map(item => item.case_id)
  return caseIds.every(id => referenceStageComplete(session, id)
    && roles.every(role => session.reference_confirmations[id]?.[role]?.decision_version === session.reference_revisions[id]))
}

export function readinessStageComplete(session: AdjudicationSession, caseId?: string): boolean {
  return recordsFor(session, 'release_readiness').filter(record => !caseId || record.case_id === caseId).every(recordComplete)
}

export function pairwiseStageComplete(session: AdjudicationSession, caseId?: string): boolean {
  return recordsFor(session, 'pairwise_preference').filter(record => !caseId || record.case_id === caseId).every(recordComplete)
}

export function adjudicationComplete(session: AdjudicationSession): boolean {
  return session.records.length === EXPECTED_JUDGMENT_COUNT
    && session.records.every(recordComplete)
    && referenceStageConfirmed(session)
}

export function stageProgress(session: AdjudicationSession, stage: AdjudicationStage, caseId: string) {
  if (!session.input_bundle.cases.some(item => item.case_id === caseId)) throw new Error('Unbekannter Evaluationsfall.')
  if ((stage === 'readiness' || stage === 'pairwise') && !referenceStageConfirmed(session, caseId)) {
    throw new Error('Feedbackurteile sind erst nach der gemeinsamen Referenzbestätigung zugänglich.')
  }
  if (stage === 'pairwise' && !readinessStageComplete(session, caseId)) {
    throw new Error('Paarpräferenzen sind erst nach Abschluss der Freigabeurteile zugänglich.')
  }
  if (stage === 'confirmation' && !adjudicationComplete(session)) {
    throw new Error('Die Gesamtübersicht ist erst nach Abschluss der Adjudikation zugänglich.')
  }
  const records = session.records.filter(record => {
    if (stage === 'confirmation') return true
    if (stage === 'reference') return record.judgment_type === 'reference_score'
    return record.case_id === caseId && record.judgment_type === (stage === 'readiness' ? 'release_readiness' : 'pairwise_preference')
  })
  return {
    total: records.length,
    complete: records.filter(recordComplete).length,
    unresolved: records.filter(record => record.status === 'unresolved').length,
    pending: records.filter(record => record.status === 'pending').length,
    agreed: records.filter(record => record.status === 'agreed_without_adjudication').length,
  }
}

export function createAdjudicationSession(
  bundleValue: unknown,
  sourceBundleHash: string,
  sourceExports: ExportInput,
  attestationValueInput: unknown,
  now = new Date().toISOString(),
): Promise<AdjudicationSession> {
  return createAdjudicationSessionAsync(bundleValue, sourceBundleHash, sourceExports, attestationValueInput, now)
}

async function createAdjudicationSessionAsync(
  bundleValue: unknown,
  sourceBundleHash: string,
  sourceExports: ExportInput,
  attestationValueInput: unknown,
  now: string,
): Promise<AdjudicationSession> {
  const bundle = requireExpectedBundle(bundleValue)
  const attestation = attestationValue(attestationValueInput)
  const sources = normalizeExportInput(structuredClone(sourceExports))
  const { e01, e02 } = await validateSources(bundle, sourceBundleHash, sources, attestation)
  const evaluator1 = parseSource(sources.E01, 'E01').evaluator_id
  const evaluator2 = parseSource(sources.E02, 'E02').evaluator_id
  if (evaluator1 !== sources.E01.evaluator_id || evaluator2 !== sources.E02.evaluator_id) throw new Error('Die Expertenzuordnung stimmt nicht mit den Exporten überein.')
  validTimestamp(now, 'now')
  const session: AdjudicationSession = {
    kind: 'prebi_expert_adjudication_session',
    schema_version: ADJUDICATION_SCHEMA_VERSION,
    protocol_id: ADJUDICATION_PROTOCOL_ID,
    protocol_version: ADJUDICATION_PROTOCOL_VERSION,
    baseline_id: ADJUDICATION_BASELINE_ID,
    source_bundle_sha256: sourceBundleHash,
    input_bundle: bundle,
    source_exports: sources,
    attestation,
    records: buildRecords(bundle, e01, e02),
    reference_revisions: Object.fromEntries(bundle.cases.map(item => [item.case_id, 0])),
    decision_revision: 0,
    reference_confirmations: Object.fromEntries(bundle.cases.map(item => [item.case_id, {}])),
    final_confirmations: {},
    revision: { number: 1, supersedes_export_sha256: null, reason: null },
    finalized_at: null,
    started_at: now,
    updated_at: now,
  }
  return validateAdjudicationSession(session)
}

export async function validateAdjudicationSession(value: unknown): Promise<AdjudicationSession> {
  const version = object(value, 'Die Adjudikationssitzung ist ungültig.').schema_version
  if (version === '1.0.0' || version === '1.1.0') throw new Error(`Legacy-Adjudikation ${version} wird nicht automatisch migriert. Bewahren Sie das Original auf und klären Sie die weitere Verwendung.`)
  const raw = exactKeys(value, expectedSessionKeys(), [], 'Die Adjudikationssitzung enthält unbekannte oder fehlende Felder.')
  if (raw.kind !== 'prebi_expert_adjudication_session'
    || (raw.schema_version !== '1.2.0' && raw.schema_version !== ADJUDICATION_SCHEMA_VERSION)
    || raw.protocol_id !== ADJUDICATION_PROTOCOL_ID
    || raw.protocol_version !== ADJUDICATION_PROTOCOL_VERSION
    || raw.baseline_id !== ADJUDICATION_BASELINE_ID) throw new Error('Die Adjudikationssitzung verwendet eine nicht unterstützte Version.')
  const bundle = requireExpectedBundle(raw.input_bundle)
  if (typeof raw.source_bundle_sha256 !== 'string' || !validHash(raw.source_bundle_sha256)) throw new Error('Die Quellenpaket-Prüfsumme ist ungültig.')
  const sourcesObject = exactKeys(raw.source_exports, roles, [], 'Die E01/E02-Quellenexporte fehlen.')
  const sources = {
    E01: exactKeys(sourcesObject.E01, ['evaluator_id', 'sha256', 'raw_json'], [], 'Der E01-Quellenexport ist ungültig.') as unknown as SourceExport,
    E02: exactKeys(sourcesObject.E02, ['evaluator_id', 'sha256', 'raw_json'], [], 'Der E02-Quellenexport ist ungültig.') as unknown as SourceExport,
  }
  const attestation = attestationValue(raw.attestation)
  const { e01, e02 } = await validateSources(bundle, raw.source_bundle_sha256, sources, attestation)
  const expectedRecords = buildRecords(bundle, e01, e02)
  const revision = object(raw.revision, 'Die Versionsverknüpfung ist ungültig.')
  const revisionNumber = revision.number
  if (Object.keys(revision).length !== 3 || !Object.hasOwn(revision, 'number') || !Object.hasOwn(revision, 'supersedes_export_sha256') || !Object.hasOwn(revision, 'reason')
    || typeof revisionNumber !== 'number' || !Number.isSafeInteger(revisionNumber) || revisionNumber < 1
    || (revisionNumber === 1 && (revision.supersedes_export_sha256 !== null || revision.reason !== null))
    || (revisionNumber > 1 && (!validHash(revision.supersedes_export_sha256) || typeof revision.reason !== 'string' || !revision.reason.trim()))) {
    throw new Error('Die Adjudikationsversion oder deren Korrekturverknüpfung ist ungültig.')
  }
  const caseIds = bundle.cases.map(item => item.case_id)
  const referenceRevisions = exactKeys(raw.reference_revisions, caseIds, [], 'Referenzversionsnummern müssen für genau alle Fälle vorhanden sein.')
  if (Object.values(referenceRevisions).some(version => !Number.isSafeInteger(version) || Number(version) < 0)
    || !Number.isSafeInteger(raw.decision_revision) || Number(raw.decision_revision) < 0) throw new Error('Die Entscheidungsversionsnummer ist ungültig.')
  const session = {
    ...(raw as unknown as AdjudicationSession),
    schema_version: raw.schema_version === '1.2.0' && raw.finalized_at !== null ? '1.2.0' : ADJUDICATION_SCHEMA_VERSION,
    input_bundle: bundle,
    source_exports: sources,
    attestation,
    reference_revisions: referenceRevisions as Record<string, number>,
    records: normalizedRecords(raw.records, expectedRecords, raw.finalized_at === null),
    reference_confirmations: {},
    final_confirmations: {},
  } as AdjudicationSession
  session.reference_confirmations = referenceConfirmationMap(raw.reference_confirmations, session)
  session.final_confirmations = finalConfirmationMap(raw.final_confirmations, session)
  validTimestamp(session.started_at, 'started_at')
  validTimestamp(session.updated_at, 'updated_at')

  const hasBothFinal = roles.every(role => session.final_confirmations[role]?.decision_version === session.decision_revision)
  if (session.finalized_at !== null) {
    validTimestamp(session.finalized_at, 'finalized_at')
    if (!hasBothFinal || !adjudicationComplete(session)) throw new Error('Eine finalisierte Adjudikation benötigt vollständige Urteile und zwei aktuelle Expertenbestätigungen.')
  } else if (hasBothFinal) {
    throw new Error('Der vollständig bestätigte Entscheidungsstand muss als finalisiert markiert sein.')
  }
  return session
}

function ensureEditable(session: AdjudicationSession): void {
  if (session.finalized_at) throw new Error('Finalisierte Adjudikationen sind unveränderlich. Erstellen Sie eine verknüpfte Korrekturversion.')
}

function validateNewOutcome(record: AdjudicationRecord, status: 'consensus' | 'unresolved', value: unknown, rationale: unknown, reason: unknown): void {
  if (record.status === 'agreed_without_adjudication') throw new Error('Identische Originalurteile werden unverändert übernommen und können nicht bearbeitet werden.')
  if (status === 'consensus' && !validValue(record, value)) throw new Error('Der Konsenswert liegt außerhalb der genehmigten Urteilskategorien.')
  if (status === 'unresolved' && value !== undefined) throw new Error('Ein ungelöstes Urteil darf keinen Konsenswert enthalten.')
  if (status === 'consensus' && record.judgment_type !== 'reference_score') {
    const choices = record.judgment_type === 'release_readiness'
      ? readinessReasons[value as ReleaseChoice]
      : pairwiseReasons(value as PairPreference)
    if (typeof reason !== 'string' || !Object.hasOwn(choices, reason)) throw new Error('Wählen Sie genau einen gültigen Hauptgrund.')
  } else if (reason !== undefined) throw new Error('Für dieses Urteil darf kein strukturierter Konsensgrund gespeichert werden.')
  const required = record.judgment_type === 'reference_score' || status === 'unresolved' || reason === 'other'
  if ((rationale !== undefined && typeof rationale !== 'string') || (required && (typeof rationale !== 'string' || !rationale.trim()))) {
    throw new Error('Für Referenzurteile, ungelöste Urteile und „Sonstiger Grund“ ist eine kriteriumsbezogene Begründung erforderlich.')
  }
  if (record.judgment_type === 'reference_score' && typeof rationale === 'string' && rationale.trim().startsWith(REFERENCE_RATIONALE_STARTER)
    && !rationale.trim().slice(REFERENCE_RATIONALE_STARTER.length).trim()) throw new Error('Der Begründungsvorschlag muss ergänzt oder ersetzt werden.')
}

export function setAdjudicationOutcome(
  session: AdjudicationSession,
  unitId: string,
  status: 'consensus' | 'unresolved',
  value: JudgmentValue | undefined,
  rationale: string,
  now = new Date().toISOString(),
  reason?: PrimaryReason,
): AdjudicationSession {
  ensureEditable(session)
  const index = session.records.findIndex(record => record.unit_id === unitId)
  if (index < 0) throw new Error('Unbekannte Urteileinheit.')
  const record = session.records[index]
  validateNewOutcome(record, status, value, rationale, reason)
  if (record.judgment_type !== 'reference_score' && !referenceStageConfirmed(session, record.case_id)) {
    throw new Error('Feedbackurteile sind erst nach vollständiger und gemeinsam bestätigter Referenzbewertung dieses Falls zugänglich.')
  }
  if (record.judgment_type === 'pairwise_preference' && !readinessStageComplete(session, record.case_id)) {
    throw new Error('Paarpräferenzen sind erst nach Abschluss aller Freigabeurteile dieses Falls zugänglich.')
  }
  validTimestamp(now, 'now')
  const records = [...session.records]
  records[index] = {
    ...record,
    status,
    ...(status === 'consensus' ? { consensus_value: value } : {}),
    ...(reason ? { primary_reason: reason, reason_vocabulary_version: REASON_VOCABULARY_VERSION } : {}),
  }
  if (rationale.trim()) records[index].rationale = rationale.trim()
  else delete records[index].rationale
  if (status === 'unresolved') delete records[index].consensus_value
  if (!reason) {
    delete records[index].primary_reason
    delete records[index].reason_vocabulary_version
  }
  const isReference = record.judgment_type === 'reference_score'
  return {
    ...session,
    records,
    reference_revisions: isReference
      ? { ...session.reference_revisions, [record.case_id]: session.reference_revisions[record.case_id] + 1 }
      : session.reference_revisions,
    decision_revision: session.decision_revision + 1,
    reference_confirmations: isReference
      ? { ...session.reference_confirmations, [record.case_id]: {} }
      : session.reference_confirmations,
    final_confirmations: {},
    finalized_at: null,
    updated_at: now,
  }
}

export function setRubricAmbiguity(
  session: AdjudicationSession,
  unitId: string,
  ambiguity: AdjudicationRecord['rubric_ambiguity'],
  now = new Date().toISOString(),
): AdjudicationSession {
  ensureEditable(session)
  const index = session.records.findIndex(record => record.unit_id === unitId)
  if (index < 0) throw new Error('Unbekannte Urteileinheit.')
  const record = session.records[index]
  if (record.judgment_type !== 'reference_score') throw new Error('Rubrik-Unklarheiten können nur für Referenzurteile markiert werden.')
  if (ambiguity && (!['SW', 'UA', 'HA'].includes(ambiguity.dimension_id)
    || record.dimension_id !== ambiguity.dimension_id
    || (ambiguity.explanation !== undefined && typeof ambiguity.explanation !== 'string'))) {
    throw new Error('Die Rubrik-Unklarheit benötigt eine gültige zugehörige Dimension.')
  }
  if (ambiguity && ambiguity.categories === undefined
    && (!record.rubric_ambiguity || record.rubric_ambiguity.categories !== undefined)) {
    throw new Error('Wählen Sie mindestens eine Rubrikproblematik aus.')
  }
  if (ambiguity && ambiguity.categories !== undefined && !validRubricAmbiguityCategories(ambiguity.categories)) {
    throw new Error('Wählen Sie gültige, nicht doppelte Rubrikproblematiken aus.')
  }
  validTimestamp(now, 'now')
  const records = [...session.records]
  records[index] = { ...record }
  if (ambiguity) records[index].rubric_ambiguity = { ...ambiguity }
  else delete records[index].rubric_ambiguity
  return {
    ...session, records,
    reference_revisions: { ...session.reference_revisions, [record.case_id]: session.reference_revisions[record.case_id] + 1 },
    decision_revision: session.decision_revision + 1,
    reference_confirmations: { ...session.reference_confirmations, [record.case_id]: {} },
    final_confirmations: {},
    updated_at: now,
  }
}

export function confirmReferenceStage(session: AdjudicationSession, caseId: string, expert: ExpertRole, now = new Date().toISOString()): AdjudicationSession {
  ensureEditable(session)
  if (!session.input_bundle.cases.some(item => item.case_id === caseId) || !roles.includes(expert) || !referenceStageComplete(session, caseId)) {
    throw new Error('Alle Referenzurteile des Falls müssen vor der gemeinsamen Bestätigung abgeschlossen sein.')
  }
  validTimestamp(now, 'now')
  return {
    ...session,
    reference_confirmations: {
      ...session.reference_confirmations,
      [caseId]: { ...session.reference_confirmations[caseId], [expert]: { decision_version: session.reference_revisions[caseId], confirmed_at: now } },
    },
    updated_at: now,
  }
}

export function confirmFinalStage(session: AdjudicationSession, expert: ExpertRole, now = new Date().toISOString()): AdjudicationSession {
  ensureEditable(session)
  if (!roles.includes(expert) || !adjudicationComplete(session)) throw new Error('Vor der gemeinsamen Finalisierung müssen alle 162 Urteile vollständig und die Referenzbewertung bestätigt sein.')
  validTimestamp(now, 'now')
  const finalConfirmations = { ...session.final_confirmations, [expert]: { decision_version: session.decision_revision, confirmed_at: now } }
  const finalized = roles.every(role => finalConfirmations[role]?.decision_version === session.decision_revision)
  return {
    ...session,
    final_confirmations: finalConfirmations,
    finalized_at: finalized ? now : null,
    updated_at: now,
  }
}

export function createCorrectionRevision(session: AdjudicationSession, reason: string, now = new Date().toISOString(), previousExportJson?: string): Promise<AdjudicationSession> {
  return createCorrectionRevisionAsync(session, reason, now, previousExportJson)
}

async function createCorrectionRevisionAsync(session: AdjudicationSession, reason: string, now: string, previousExportJson?: string): Promise<AdjudicationSession> {
  if (!session.finalized_at || !adjudicationComplete(session)) throw new Error('Nur eine vollständig bestätigte und finalisierte Version kann korrigiert werden.')
  if (typeof reason !== 'string' || !reason.trim()) throw new Error('Für eine Korrekturversion ist ein Grund erforderlich.')
  validTimestamp(now, 'now')
  const previous = createAdjudicationExport(session)
  let serializedPrevious = JSON.stringify(previous, null, 2)
  if (session.schema_version === '1.2.0') {
    if (previousExportJson === undefined) throw new Error('Für eine Korrektur der Version 1.2.0 wird der ursprünglich exportierte Adjudikationsexport benötigt.')
    let parsed: unknown
    try {
      parsed = JSON.parse(previousExportJson) as unknown
    } catch {
      throw new Error('Der ursprüngliche Adjudikationsexport enthält kein gültiges JSON.')
    }
    const validated = await validateAdjudicationExport(parsed)
    if (canonicalEvaluationJson(validated) !== canonicalEvaluationJson(previous)) {
      throw new Error('Der ursprüngliche Adjudikationsexport passt nicht zum finalisierten Sitzungsstand.')
    }
    serializedPrevious = previousExportJson
  }
  const previousHash = await sha256Text(serializedPrevious)
  return validateAdjudicationSession({
    ...session,
    schema_version: ADJUDICATION_SCHEMA_VERSION,
    decision_revision: session.decision_revision + 1,
    final_confirmations: {},
    finalized_at: null,
    revision: {
      number: session.revision.number + 1,
      supersedes_export_sha256: previousHash,
      reason: reason.trim(),
    },
    updated_at: now,
  })
}

export function createAdjudicationExport(session: AdjudicationSession): AdjudicationExport {
  if (!session.finalized_at || !adjudicationComplete(session)
    || roles.some(role => session.final_confirmations[role]?.decision_version !== session.decision_revision)) {
    throw new Error('Der Export ist gesperrt: vollständige Urteile und aktuelle Bestätigungen von E01 und E02 sind erforderlich.')
  }
  return {
    kind: 'prebi_expert_adjudication_export',
    schema_version: session.schema_version,
    protocol_id: ADJUDICATION_PROTOCOL_ID,
    protocol_version: ADJUDICATION_PROTOCOL_VERSION,
    baseline_id: ADJUDICATION_BASELINE_ID,
    source_bundle_sha256: session.source_bundle_sha256,
    input_bundle: session.input_bundle,
    source_exports: session.source_exports,
    attestation: session.attestation,
    records: session.records,
    reference_revisions: session.reference_revisions,
    decision_revision: session.decision_revision,
    reference_confirmations: session.reference_confirmations,
    final_confirmations: session.final_confirmations as Record<ExpertRole, Confirmation>,
    revision: session.revision,
    finalized_at: session.finalized_at,
    started_at: session.started_at,
    updated_at: session.updated_at,
  }
}

export async function validateAdjudicationExport(value: unknown): Promise<AdjudicationExport> {
  const output = exactKeys(value,
    ['kind', 'schema_version', 'protocol_id', 'protocol_version', 'baseline_id', 'source_bundle_sha256', 'input_bundle', 'source_exports', 'attestation', 'records', 'reference_revisions', 'decision_revision', 'reference_confirmations', 'final_confirmations', 'revision', 'finalized_at', 'started_at', 'updated_at'],
    [],
    'Der Adjudikationsexport enthält unbekannte oder fehlende Felder.')
  if (output.kind !== 'prebi_expert_adjudication_export') throw new Error('Die Datei ist kein WP04-Adjudikationsexport.')
  const session = await validateAdjudicationSession({
    ...output,
    kind: 'prebi_expert_adjudication_session',
    finalized_at: output.finalized_at,
  })
  if (!adjudicationComplete(session) || !session.finalized_at) throw new Error('Der Adjudikationsexport ist unvollständig oder nicht finalisiert.')
  return { ...output, schema_version: session.schema_version, records: session.records } as unknown as AdjudicationExport
}
