import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const spikeDir = dirname(fileURLToPath(import.meta.url))
const frontendRoot = resolve(spikeDir, '..')
const backendRoot = resolve(process.env.PREBI_BACKEND_ROOT ?? join(frontendRoot, '..', 'prebi-g1-backend'))
const tempDir = mkdtempSync(join(frontendRoot, 'node_modules/.prebi-m6-s01-'))
let model
let corrections

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: frontendRoot, encoding: 'utf8', ...options })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status ?? 'unknown'}`)
  return result.stdout ?? ''
}

function classification(scope, scope_confidence, process_labels = [], scope_explanation = null, boundary_uncertainty = null) {
  return model.createSegmentClassification(
    scope,
    scope_confidence,
    process_labels,
    scope_explanation,
    boundary_uncertainty
  )
}

function deserializeSnapshot(value) {
  return model.createSegmentSnapshot(
    value.segment_id,
    value.text,
    value.char_offset_start,
    value.char_offset_end,
    value.order,
    classification(
      value.scope,
      value.scope_confidence,
      value.process_labels.map(label => model.createProcessLabel(
        label.label,
        label.confidence,
        label.explanation,
        label.source
      )),
      value.scope_explanation,
      value.boundary_uncertainty
    )
  )
}

function deserializeArtifact(value) {
  const metadata = model.createAnalyticsMetadata(
    value.metadata.schema_version,
    value.metadata.codebook_version,
    value.metadata.prompt_version,
    value.metadata.model_identifier,
    value.metadata.analysis_timestamp
  )
  const segments = value.segments.map(segment => {
    const snapshot = deserializeSnapshot(segment)
    const history = (segment.edit_history ?? []).map(edit => model.createSegmentEdit(
      edit.timestamp,
      edit.actor,
      edit.operation,
      edit.before.map(deserializeSnapshot),
      edit.after.map(deserializeSnapshot),
      edit.rationale
    ))
    return model.createSegmentAnalytics(snapshot, history)
  })
  return model.createReflectionAnalytics(
    value.document_id,
    value.original_text,
    value.document_text,
    segments,
    value.state,
    metadata,
    value.next_segment_number
  )
}

function canonicalize(value, key = '') {
  if (Array.isArray(value)) return value.map(item => canonicalize(item))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map(name => [name, canonicalize(value[name], name)])
    )
  }
  if (key === 'timestamp' && typeof value === 'string') return '<generated timestamp>'
  return value
}

function comparePythonAndTypeScript(pythonWorking) {
  const source = deserializeArtifact(JSON.parse(readFileSync(join(spikeDir, 'reference-original.json'), 'utf8')))
  let actual = corrections.initializeWorkingState(source)
  actual = corrections.correctText(actual, 's1', 'Corrected 😀 e\u0301 ', {
    actor: 'lecturer',
    timestamp: '2026-11-30T12:30:01Z',
    rationale: 'synthetic text correction',
  })
  actual = corrections.correctClassification(
    actual,
    's2',
    classification('out_of_scope', 'confirmed'),
    { actor: 'lecturer', timestamp: '2026-11-30T12:30:02Z', rationale: 'synthetic classification correction' }
  )
  const left = classification('in_scope', 'confirmed', [
    model.createProcessLabel('HA', 'confirmed', null, 'lecturer'),
  ])
  const right = classification(
    'uncertain',
    'uncertain',
    [],
    'Unclear process evidence.',
    'Boundary needs review.'
  )
  actual = corrections.splitSegment(actual, 's1', 10, left, right, {
    actor: 'lecturer',
    timestamp: '2026-11-30T12:30:03Z',
    rationale: 'synthetic split',
  })
  actual = corrections.correctClassification(actual, 's1', left, {
    actor: 'lecturer',
    timestamp: '2026-11-30T12:30:04Z',
    rationale: 'synthetic left classification',
  })
  actual = corrections.correctClassification(actual, 's3', right, {
    actor: 'lecturer',
    timestamp: '2026-11-30T12:30:05Z',
    rationale: 'synthetic right classification',
  })
  actual = corrections.mergeSegments(
    actual,
    's1',
    's3',
    classification('in_scope', 'confirmed'),
    { actor: 'lecturer', timestamp: '2026-11-30T12:30:06Z', rationale: 'synthetic merge' }
  )

  assert.deepEqual(canonicalize(actual), canonicalize(deserializeArtifact(pythonWorking)))
  return actual
}

async function validateThroughM3Parser(researchContracts, workspaceModule, original, working, backendCommit) {
  const timestamp = '2026-11-30T12:30:00Z'
  const reflection = {
    reflection_id: original.document_id,
    reflection_label: 'R001',
    prepared_text: original.original_text,
  }
  let session = researchContracts.createResearchSession(
    'L03',
    '550e8400-e29b-41d4-a716-446655440002',
    reflection,
    '550e8400-e29b-41d4-a716-446655440003',
    timestamp
  )
  session = researchContracts.beginAnalyticsRequest(session, 'm6-s01-synthetic', timestamp)
  session = researchContracts.finishAnalyticsRequest(
    session,
    'm6-s01-synthetic',
    'succeeded',
    timestamp,
    {
      original,
      reviewed: working,
      source_schema_version: '1.0.0',
      source_model_version: '0.2.0',
      source_commit: backendCommit,
    }
  )
  researchContracts.parseResearchSession(session)
  const restored = researchContracts.parseWorkspaceExport({
    kind: 'prebi_workspace_export',
    schema_version: '1.0.0',
    exported_at: timestamp,
    lecturer_id: 'L03',
    application_version: '0.1.0',
    sessions: [session],
  })
  assert.equal(restored.sessions.length, 1)

  const records = new Map()
  const storage = {
    readSession: async key => records.get(key),
    writeSession: async (key, value) => records.set(key, value),
    listSessions: async prefix => [...records.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => ({ key, value })),
    replaceSessions: async (prefix, entries) => {
      for (const key of records.keys()) if (key.startsWith(prefix)) records.delete(key)
      for (const entry of entries) records.set(entry.key, entry.value)
    },
    writeSessionsAtomically: async entries => {
      for (const entry of entries) records.set(entry.key, entry.value)
    },
  }
  const workspace = new workspaceModule.G11Workspace(storage)
  workspace.writable = true
  assert.equal(await workspace.restore(restored, false), 'restored')
  assert.equal((await workspace.load(session.session_id)).analytics.reviewed.document_text, working.document_text)
  assert.equal((await workspace.exportWorkspace()).sessions.length, 1)
  return 'M3 parser and M4 workspace export/restore accepted the artifacts using an in-memory store.'
}

try {
  run('uv', [
    'run',
    '--project',
    backendRoot,
    'python',
    join(spikeDir, 'reference_generator.py'),
    '--backend-root',
    backendRoot,
    '--output-dir',
    spikeDir,
  ])

  cpSync(join(frontendRoot, 'schemas'), join(tempDir, 'schemas'), { recursive: true })
  cpSync(join(frontendRoot, 'questionnaires'), join(tempDir, 'questionnaires'), { recursive: true })
  writeFileSync(join(tempDir, 'package.json'), '{"type":"commonjs"}\n')
  const compiler = join(frontendRoot, 'node_modules/typescript/bin/tsc')
  run(process.execPath, [
    compiler,
    '--ignoreConfig',
    'spike-m6-s01/analyticsModels.ts',
    'spike-m6-s01/analyticsCorrections.ts',
    'spike-m6-s01/analyticsTests.ts',
    'src/researchContracts.ts',
    'src/g11Workspace.ts',
    '--target',
    'ES2023',
    '--module',
    'CommonJS',
    '--moduleResolution',
    'Node',
    '--resolveJsonModule',
    '--ignoreDeprecations',
    '6.0',
    '--esModuleInterop',
    '--strict',
    '--skipLibCheck',
    '--lib',
    'ES2024,DOM',
    '--types',
    'node',
    '--rootDir',
    frontendRoot,
    '--outDir',
    tempDir,
  ])

  const require = createRequire(join(tempDir, 'package.json'))
  model = require(join(tempDir, 'spike-m6-s01/analyticsModels.js'))
  corrections = require(join(tempDir, 'spike-m6-s01/analyticsCorrections.js')).AnalyticsCorrections
  const tests = require(join(tempDir, 'spike-m6-s01/analyticsTests.js')).AnalyticsCompatibilityTests
  const researchContracts = require(join(tempDir, 'src/researchContracts.js'))
  const workspaceModule = require(join(tempDir, 'src/g11Workspace.js'))
  const testResults = tests.runAll()
  for (const result of testResults.results) {
    console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.test}: ${result.message}`)
  }
  if (testResults.failed !== 0 || testResults.total !== 10) {
    throw new Error(`TypeScript prototype tests: ${testResults.passed}/${testResults.total} passed.`)
  }

  const original = JSON.parse(readFileSync(join(spikeDir, 'reference-original.json'), 'utf8'))
  const pythonWorking = JSON.parse(readFileSync(join(spikeDir, 'reference-working.json'), 'utf8'))
  const backendCommit = readFileSync(join(spikeDir, 'backend-source.txt'), 'utf8')
    .match(/^backend_commit=([0-9a-f]{40})$/m)?.[1]
  assert.ok(backendCommit, 'Backend reference commit SHA is missing.')
  const typescriptWorking = comparePythonAndTypeScript(pythonWorking)
  console.log('PASS Python/TypeScript output comparison after identical corrections (generated timestamps normalized).')
  console.log(await validateThroughM3Parser(
    researchContracts,
    workspaceModule,
    original,
    JSON.parse(JSON.stringify(typescriptWorking)),
    backendCommit
  ))

  const resultsText = [
    `TypeScript tests: ${testResults.passed}/${testResults.total} passed (${((testResults.passed / testResults.total) * 100).toFixed(1)}% pass rate; code coverage not measured).`,
    'Python/TypeScript normalized output comparison: PASS.',
    'M3 parser and M4 workspace export/restore validation: PASS (in-memory store; not IndexedDB/browser recovery).',
    `Backend source commit: ${backendCommit}.`,
    ...testResults.results.map(result => `${result.passed ? 'PASS' : 'FAIL'} ${result.test}: ${result.message}`),
  ].join('\n') + '\n'
  writeFileSync(join(spikeDir, 'test-results.txt'), resultsText)
  console.log(`\n${testResults.passed}/${testResults.total} TypeScript tests passed. Code coverage was not measured.`)
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}
