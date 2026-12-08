import { spawnSync } from 'node:child_process'
import { mkdtempSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const temporaryDirectory = mkdtempSync(join(projectRoot, 'node_modules/.prebi-tests-'))
try {
  const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc')
  const compilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/ratingValidation.ts', 'src/g1Api.ts', '--target', 'ES2022', '--module', 'ES2022', '--moduleResolution', 'Bundler', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (compilation.status !== 0) throw new Error('Could not compile rating validation for tests.')
  const m9Compilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/m9Export/feedback.ts', '--target', 'ES2022', '--module', 'ES2022', '--moduleResolution', 'Bundler', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (m9Compilation.status !== 0) throw new Error('Could not compile the M9 feedback model for tests.')
  const m9BatchDirectory = join(temporaryDirectory, 'm9-batch')
  const m9BatchCompilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/m9Export/batchFilenames.ts', 'src/m9Export/feedback.ts', 'src/m9Export/fixtures.ts', 'src/m9Export/batchSnapshot.ts', 'src/m9Export/zipExport.ts', 'src/m9Export/batchExport.ts', 'src/m9Export/batchFixtures.ts', '--target', 'ES2022', '--module', 'ES2022', '--moduleResolution', 'Bundler', '--strict', '--skipLibCheck', '--outDir', m9BatchDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (m9BatchCompilation.status !== 0) throw new Error('Could not compile M9 batch modules for tests.')
  const modulePath = join(temporaryDirectory, 'ratingValidation.mjs')
  renameSync(join(temporaryDirectory, 'ratingValidation.js'), modulePath)
  const m9ModulePath = join(temporaryDirectory, 'feedback.mjs')
  renameSync(join(temporaryDirectory, 'feedback.js'), m9ModulePath)
  const g1ModulePath = join(temporaryDirectory, 'g1Api.mjs')
  renameSync(join(temporaryDirectory, 'g1Api.js'), g1ModulePath)
  const reviewCompilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/reviewContract.ts', '--target', 'ES2022', '--module', 'CommonJS', '--moduleResolution', 'Node', '--ignoreDeprecations', '6.0', '--esModuleInterop', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (reviewCompilation.status !== 0) throw new Error('Could not compile review contract for tests.')
  const reviewModulePath = join(temporaryDirectory, 'reviewContract.cjs')
  renameSync(join(temporaryDirectory, 'reviewContract.js'), reviewModulePath)
  const pairwiseCompilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/pairwiseEvaluationSession.ts', 'src/pairwiseEvaluationValidation.ts', 'src/lecturerSession.ts', 'src/lecturerService.ts', 'src/lecturerPersistence.ts', '--target', 'ES2022', '--module', 'CommonJS', '--moduleResolution', 'Node', '--ignoreDeprecations', '6.0', '--esModuleInterop', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (pairwiseCompilation.status !== 0) throw new Error('Could not compile pairwise evaluation modules for tests.')
  const result = spawnSync(process.execPath, ['--test', 'tests/ratingValidation.test.mjs', 'tests/reviewContract.test.mjs', 'tests/expertSession.test.mjs', 'tests/reviewSession.test.mjs', 'tests/pairwiseEvaluation.test.mjs', 'tests/lecturerSession.test.mjs', 'tests/lecturerPersistence.test.mjs', 'tests/lecturerApi.test.mjs', 'tests/g1Api.test.mjs', 'tests/m9Export.test.mjs', 'tests/m9BatchFilenames.test.mjs', 'tests/m9BatchExport.test.mjs'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      PREBI_RATING_VALIDATION_MODULE: pathToFileURL(modulePath).href,
      PREBI_M9_FEEDBACK_MODULE: pathToFileURL(m9ModulePath).href,
      PREBI_M9_FILENAME_MODULE: pathToFileURL(join(m9BatchDirectory, 'batchFilenames.js')).href,
      PREBI_M9_BATCH_SNAPSHOT_MODULE: pathToFileURL(join(m9BatchDirectory, 'batchSnapshot.js')).href,
      PREBI_M9_BATCH_EXPORT_MODULE: pathToFileURL(join(m9BatchDirectory, 'batchExport.js')).href,
      PREBI_M9_ZIP_EXPORT_MODULE: pathToFileURL(join(m9BatchDirectory, 'zipExport.js')).href,
      PREBI_M9_BATCH_FIXTURES_MODULE: pathToFileURL(join(m9BatchDirectory, 'batchFixtures.js')).href,
      PREBI_G1_API_MODULE: pathToFileURL(g1ModulePath).href,
      PREBI_REVIEW_MODULE: pathToFileURL(reviewModulePath).href,
      PREBI_PAIRWISE_VALIDATION_MODULE: join(temporaryDirectory, 'pairwiseEvaluationValidation.js'),
      PREBI_PAIRWISE_SESSION_MODULE: join(temporaryDirectory, 'pairwiseEvaluationSession.js'),
      PREBI_LECTURER_SESSION_MODULE: join(temporaryDirectory, 'lecturerSession.js'),
      PREBI_LECTURER_SERVICE_MODULE: join(temporaryDirectory, 'lecturerService.js'),
      PREBI_LECTURER_PERSISTENCE_MODULE: join(temporaryDirectory, 'lecturerPersistence.js'),
    },
  })
  process.exitCode = result.status ?? 1
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true })
}