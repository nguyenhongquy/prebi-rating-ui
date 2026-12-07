import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const backendRoot = process.env.PREBI_G1_BACKEND_PATH
const backendCommit = '52b9a55704a9f9219ab262f99f92012093c9d80f'
const contracts = createRequire(import.meta.url)(process.env.PREBI_FEEDBACK_CONTRACTS_MODULE)
const api = createRequire(import.meta.url)(process.env.PREBI_FEEDBACK_API_MODULE)

function filesUnder(root) {
  const found = []
  for (const name of readdirSync(root)) {
    const path = join(root, name)
    if (statSync(path).isDirectory()) found.push(...filesUnder(path))
    else found.push(path)
  }
  return found.sort()
}

function canonicalCases() {
  const frontendFixtures = join(projectRoot, 'schemas/g1.1/fixtures/feedback-generation')
  const backendFixtures = join(
    backendRoot,
    'src/reflection_assessment_feedback/resources/fixtures/feedback-generation',
  )
  const cases = []
  for (const [version, names] of [
    ['1.0.0', [['request.json', 'artifact.json']]],
    ['1.1.0', [['g1-request.json', 'g1-artifact.json'], ['g11-request.json', 'g11-artifact.json']]],
  ]) {
    for (const [requestName, artifactName] of names) {
      const directory = join(frontendFixtures, version)
      const request = JSON.parse(readFileSync(join(directory, requestName), 'utf8'))
      const artifact = JSON.parse(readFileSync(join(directory, artifactName), 'utf8'))
      cases.push({ version, request, artifact })
    }
  }
  assert.equal(filesUnder(frontendFixtures).length, filesUnder(backendFixtures).length)
  return cases
}

function frontendValid(caseData) {
  try {
    if (caseData.version === '1.0.0') {
      return contracts.getFeedbackArtifactValidator('1.0.0')(caseData.artifact)
    }
    const request = caseData.request
    api.createFeedbackGenerationRequest(
      request.condition,
      request.confirmed_analytics,
      request.confirmed_analytics_reference,
    )
    contracts.validateFeedbackArtifact(caseData.artifact, {
      condition: request.condition,
      documentId: request.confirmed_analytics.document_id,
      confirmedAnalyticsReference: request.confirmed_analytics_reference,
      confirmedAnalytics: request.confirmed_analytics,
      allowSyntheticCommit: true,
    })
    return true
  } catch {
    return false
  }
}

function backendValid(cases) {
  const python = join(backendRoot, '.venv/bin/python')
  const result = spawnSync(
    python,
    [join(projectRoot, 'tests/m7_wp7/backend_validate.py')],
    { cwd: backendRoot, input: JSON.stringify(cases), encoding: 'utf8' },
  )
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}

test('backend schemas and fixtures match the pinned source byte-for-byte', { skip: !backendRoot }, () => {
  const dirty = execFileSync(
    'git',
    ['-C', backendRoot, 'status', '--porcelain', '--untracked-files=normal'],
    { encoding: 'utf8' },
  )
  assert.equal(dirty, '')
  assert.equal(execFileSync('git', ['-C', backendRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), backendCommit)
  assert.match(
    readFileSync(join(projectRoot, 'schemas/g1.1/README.md'), 'utf8'),
    new RegExp(backendCommit),
  )

  const mappings = [
    [
      join(projectRoot, 'schemas/g1.1/feedback-generation-1.0.0.schema.json'),
      join(backendRoot, 'src/reflection_assessment_feedback/resources/schemas/feedback-generation/1.0.0.json'),
    ],
    [
      join(projectRoot, 'schemas/g1.1/feedback-generation-1.1.0.schema.json'),
      join(backendRoot, 'src/reflection_assessment_feedback/resources/schemas/feedback-generation/1.1.0.json'),
    ],
  ]
  for (const [frontend, backend] of mappings) {
    assert.deepEqual(readFileSync(frontend), readFileSync(backend))
  }

  const frontendRoot = join(projectRoot, 'schemas/g1.1/fixtures/feedback-generation')
  const backendFixtureRoot = join(
    backendRoot,
    'src/reflection_assessment_feedback/resources/fixtures/feedback-generation',
  )
  const frontendFiles = filesUnder(frontendRoot)
  const backendFiles = filesUnder(backendFixtureRoot)
  assert.deepEqual(
    frontendFiles.map(path => relative(frontendRoot, path)),
    backendFiles.map(path => relative(backendFixtureRoot, path)),
  )
  for (let index = 0; index < frontendFiles.length; index++) {
    assert.equal(
      createHash('sha256').update(readFileSync(frontendFiles[index])).digest('hex'),
      createHash('sha256').update(readFileSync(backendFiles[index])).digest('hex'),
    )
  }

  for (const args of [
    ['scripts/generate_feedback_schema.py', '--check'],
    ['scripts/generate_feedback_schema.py', '--version', '1.1.0', '--check'],
  ]) {
    execFileSync(join(backendRoot, '.venv/bin/python'), args, {
      cwd: backendRoot,
      stdio: 'pipe',
    })
  }
})

test('canonical validators agree on valid fixtures and executable contract mutations', { skip: !backendRoot }, () => {
  const cases = canonicalCases()
  const validCases = cases.map((item, index) => ({ ...item, id: `canonical-${index}` }))
  const g1Case = structuredClone(cases.find(item => item.version === '1.1.0' && item.request.condition === 'G1'))

  const invalidCases = []
  const addMutation = (id, mutateRequest, mutateArtifact) => {
    const item = structuredClone(g1Case)
    item.id = id
    mutateRequest?.(item.request)
    mutateArtifact?.(item.artifact)
    invalidCases.push(item)
  }
  addMutation('unsupported-condition', request => { request.condition = 'G2' })
  addMutation('changed-reflection-text', request => { request.confirmed_analytics.document_text += ' changed' })
  addMutation('artifact-condition-mismatch', undefined, artifact => { artifact.provenance.condition = 'G1.1' })
  addMutation('artifact-document-mismatch', undefined, artifact => { artifact.document_id = 'other-document' })
  addMutation('artifact-reference-mismatch', undefined, artifact => {
    artifact.confirmed_analytics_reference.confirmed_at = '2026-12-01T10:01:00.000Z'
  })
  addMutation('invalid-score', undefined, artifact => {
    artifact.output.assessment.component_assessments[0].band = 1.25
  })
  addMutation('unknown-evidence', undefined, artifact => {
    artifact.output.assessment.component_assessments[0].evidence_segment_ids = ['not-a-source-segment']
  })
  addMutation('duplicate-evidence', undefined, artifact => {
    artifact.output.assessment.component_assessments[0].evidence_segment_ids = ['s1', 's1']
  })
  addMutation('missing-intermediate-explanation', undefined, artifact => {
    artifact.output.assessment.component_assessments[0].band = 1.5
    artifact.output.assessment.component_assessments[0].intermediate_score_explanation = null
  })
  addMutation('invalid-timestamp', undefined, artifact => {
    artifact.provenance.generation_timestamp = '2026-02-29T10:00:00.001Z'
  })

  const allCases = [...validCases, ...invalidCases]
  const frontendResults = allCases.map(frontendValid)
  const backendResults = backendValid(allCases)
  assert.deepEqual(frontendResults, Array(allCases.length).fill(true).map((_, index) => index < validCases.length))
  assert.deepEqual(backendResults, frontendResults)

  const pair = cases.filter(item => item.version === '1.1.0').map(item => item.artifact)
  assert.equal(contracts.compareFeedbackPair(pair[0], null).complete, false)
  const nonzeroSyntheticIdentity = artifact => ({
    ...structuredClone(artifact),
    provenance: {
      ...structuredClone(artifact.provenance),
      backend_commit: 'a'.repeat(40),
    },
  })
  const comparable = contracts.compareFeedbackPair(
    nonzeroSyntheticIdentity(pair[0]),
    nonzeroSyntheticIdentity(pair[1]),
  )
  assert.equal(comparable.complete, true)
  assert.equal(comparable.comparable, true)
  assert.deepEqual(comparable.reasons, [])
  const mismatchedReference = nonzeroSyntheticIdentity(pair[1])
  mismatchedReference.confirmed_analytics_reference.confirmed_at = '2026-12-01T10:01:00.000Z'
  const noncomparable = contracts.compareFeedbackPair(nonzeroSyntheticIdentity(pair[0]), mismatchedReference)
  assert.equal(noncomparable.complete, true)
  assert.equal(noncomparable.comparable, false)
  assert.ok(noncomparable.reasons.includes('source_mismatch'))
  for (const [field, value] of [
    ['model_name', 'different-model'],
    ['rubric_version', '9.9.9'],
    ['pipeline_version', '9.9.9'],
    ['backend_commit', 'b'.repeat(40)],
  ]) {
    const mismatch = nonzeroSyntheticIdentity(pair[1])
    mismatch.provenance[field] = value
    const result = contracts.compareFeedbackPair(nonzeroSyntheticIdentity(pair[0]), mismatch)
    assert.equal(result.complete, true)
    assert.equal(result.comparable, false)
    assert.ok(result.reasons.includes('configuration_mismatch'), field)
  }
})

test('Unicode code-point and whitespace boundaries stay aligned', { skip: !backendRoot }, () => {
  const canonical = structuredClone(
    canonicalCases().find(item => item.version === '1.1.0' && item.request.condition === 'G1'),
  )
  const source = canonical.request.confirmed_analytics
  assert.equal(source.document_text, '  Ä😀é\n 第二行')
  assert.equal(source.original_text, source.document_text)
  assert.equal(source.segments[0].text, source.document_text)

  const atLimit = structuredClone(canonical)
  const acceptedText = '😀'.repeat(15_000)
  atLimit.request.confirmed_analytics.document_text = acceptedText
  atLimit.request.confirmed_analytics.original_text = acceptedText
  atLimit.request.confirmed_analytics.segments[0].text = acceptedText
  atLimit.request.confirmed_analytics.segments[0].char_offset_end = 15_000
  assert.equal(
    api.createFeedbackGenerationRequest(
      'G1',
      atLimit.request.confirmed_analytics,
      atLimit.request.confirmed_analytics_reference,
    ).confirmed_analytics.document_text,
    acceptedText,
  )
  assert.deepEqual(backendValid([atLimit]), [true])

  const overLimit = structuredClone(atLimit)
  const rejectedText = `${acceptedText}😀`
  overLimit.request.confirmed_analytics.document_text = rejectedText
  overLimit.request.confirmed_analytics.original_text = rejectedText
  overLimit.request.confirmed_analytics.segments[0].text = rejectedText
  overLimit.request.confirmed_analytics.segments[0].char_offset_end = 15_001
  assert.throws(() => api.createFeedbackGenerationRequest(
    'G1',
    overLimit.request.confirmed_analytics,
    overLimit.request.confirmed_analytics_reference,
  ))
  assert.deepEqual(backendValid([overLimit]), [false])
})

test('F06 six-digit UTC generation timestamps have backend and frontend parity', { skip: !backendRoot }, () => {
  const item = structuredClone(
    canonicalCases().find(candidate => candidate.version === '1.1.0' && candidate.request.condition === 'G1'),
  )
  item.artifact.provenance.generation_timestamp = '2026-12-06T19:59:42.065914Z'
  assert.deepEqual(backendValid([item]), [true])
  assert.equal(contracts.getFeedbackArtifactValidator('1.1.0')(item.artifact), true)
  assert.equal(frontendValid(item), true)
})
