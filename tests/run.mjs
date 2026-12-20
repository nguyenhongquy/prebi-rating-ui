import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const temporaryDirectory = mkdtempSync(join(projectRoot, 'node_modules/.prebi-tests-'))
try {
  cpSync(join(projectRoot, 'schemas'), join(projectRoot, 'node_modules/schemas'), { recursive: true })
  cpSync(join(projectRoot, 'questionnaires'), join(projectRoot, 'node_modules/questionnaires'), { recursive: true })
  const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc')
  const compilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/ratingValidation.ts', 'src/g1Api.ts', '--target', 'ES2022', '--module', 'ES2022', '--moduleResolution', 'Bundler', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (compilation.status !== 0) throw new Error('Could not compile rating validation for tests.')
  const modulePath = join(temporaryDirectory, 'ratingValidation.mjs')
  renameSync(join(temporaryDirectory, 'ratingValidation.js'), modulePath)
  const g1ModulePath = join(temporaryDirectory, 'g1Api.mjs')
  renameSync(join(temporaryDirectory, 'g1Api.js'), g1ModulePath)
  const reviewCompilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/reviewContract.ts', '--target', 'ES2022', '--module', 'CommonJS', '--moduleResolution', 'Node', '--ignoreDeprecations', '6.0', '--esModuleInterop', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (reviewCompilation.status !== 0) throw new Error('Could not compile review contract for tests.')
  const reviewModulePath = join(temporaryDirectory, 'reviewContract.cjs')
  renameSync(join(temporaryDirectory, 'reviewContract.js'), reviewModulePath)
  const pairwiseCompilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/pairwiseEvaluationSession.ts', 'src/pairwiseEvaluationValidation.ts', 'src/lecturerSession.ts', 'src/lecturerService.ts', 'src/lecturerPersistence.ts', 'src/g11Workspace.ts', 'src/researchContracts.ts', 'src/preparationDraft.ts', 'src/preparationReview.ts', 'src/preparationPersistence.ts', 'src/preparationFinalization.ts', 'src/analyticsCorrectionDomain.ts', 'src/analyticsSessionCorrection.ts', 'src/analyticsReviewDraft.ts', 'src/analyticsReviewCompletion.ts', 'src/analyticsReviewPresentation.ts', 'src/analyticsApi.ts', 'src/analyticsGeneration.ts', 'src/feedbackContracts.ts', 'src/studentFeedbackProjection.ts', 'src/studentLetterPresentation.ts', 'src/studentPdfBatchSnapshot.ts', 'src/studentPdfBatchExport.ts', 'src/studentPdfZip.ts', 'src/feedbackReviewDisclosure.ts', 'src/feedbackReviewWorkflow.ts', 'src/feedbackApi.ts', 'src/feedbackGeneration.ts', 'src/feedbackGenerationPresentation.ts', 'src/generationLifecycle.ts', '--target', 'ES2022', '--module', 'CommonJS', '--moduleResolution', 'Node', '--resolveJsonModule', '--ignoreDeprecations', '6.0', '--esModuleInterop', '--strict', '--skipLibCheck', '--lib', 'ES2024,DOM', '--types', 'node', '--rootDir', 'src', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (pairwiseCompilation.status !== 0) throw new Error('Could not compile pairwise evaluation modules for tests.')
  const authorizationCompilation = spawnSync(process.execPath, [compiler, '--ignoreConfig', 'src/workspaceAuthorizations.ts', 'src/lecturerRoutes.ts', '--target', 'ES2022', '--module', 'CommonJS', '--strict', '--skipLibCheck', '--outDir', temporaryDirectory], { cwd: projectRoot, stdio: 'inherit' })
  if (authorizationCompilation.status !== 0) throw new Error('Could not compile workspace authorizations for tests.')
  const testFiles = process.argv.includes('--m9-wp8')
    ? ['tests/m9-wp8.browser.test.mjs']
    : process.argv.includes('--lecturer-pilot-browser')
    ? ['tests/lecturerPilot.browser.test.mjs']
    : process.argv.includes('--m9-wp7')
    ? ['tests/m9-wp7.browser.test.mjs']
    : process.argv.includes('--wp7-export')
    ? ['tests/wp7/generateWorkspace.mjs']
    : process.argv.includes('--m9-wp6')
    ? ['tests/m9-wp6.test.mjs']
    : process.argv.includes('--letter-configuration')
    ? ['tests/researchContracts.test.mjs', 'tests/g11Workspace.test.mjs']
    : process.argv.includes('--wp6-browser')
    ? ['tests/wp6.browser.test.mjs']
    : process.argv.includes('--wp7-browser')
    ? ['tests/wp7.browser.test.mjs']
    : process.argv.includes('--wp7')
    ? ['tests/wp7.test.mjs']
    : process.argv.includes('--cr01')
    ? ['tests/researchContracts.test.mjs', 'tests/studentFeedbackProjection.test.mjs', 'tests/g11Workspace.test.mjs', 'tests/feedbackContracts.test.mjs', 'tests/feedbackGeneration.test.mjs', 'tests/analyticsCorrectionDomain.test.mjs', 'tests/wp3.test.mjs', 'tests/wp4.test.mjs', 'tests/wp6.test.mjs']
    : process.argv.includes('--wp4')
    ? ['tests/wp4.test.mjs']
    : process.argv.includes('--wp5')
    ? ['tests/wp5.test.mjs']
    : process.argv.includes('--wp3')
    ? ['tests/wp3.test.mjs']
    : process.argv.includes('--wp6')
    ? ['tests/wp6.test.mjs']
    : ['tests/ratingValidation.test.mjs', 'tests/reviewContract.test.mjs', 'tests/expertSession.test.mjs', 'tests/reviewSession.test.mjs', 'tests/pairwiseEvaluation.test.mjs', 'tests/lecturerSession.test.mjs', 'tests/lecturerPersistence.test.mjs', 'tests/lecturerApi.test.mjs', 'tests/lecturerRoutes.test.mjs', 'tests/g1Api.test.mjs', 'tests/researchContracts.test.mjs', 'tests/g11Workspace.test.mjs', 'tests/preparation.test.mjs', 'tests/pdfPreparation.test.mjs', 'tests/analyticsCorrectionDomain.test.mjs', 'tests/analyticsReviewDraft.test.mjs', 'tests/analyticsReviewPresentation.test.mjs', 'tests/wp3_parity.test.mjs', 'tests/analyticsApi.test.mjs', 'tests/analyticsGeneration.test.mjs', 'tests/feedbackContracts.test.mjs', 'tests/studentFeedbackProjection.test.mjs', 'tests/feedbackApi.test.mjs', 'tests/feedbackGeneration.test.mjs', 'tests/feedbackGenerationPresentation.test.mjs', 'tests/viteProxy.test.mjs', 'tests/wp3.test.mjs', 'tests/wp4.test.mjs', 'tests/wp6.test.mjs']
  const result = spawnSync(process.execPath, ['--test', ...testFiles], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      PREBI_RATING_VALIDATION_MODULE: pathToFileURL(modulePath).href,
      PREBI_G1_API_MODULE: pathToFileURL(g1ModulePath).href,
      PREBI_REVIEW_MODULE: pathToFileURL(reviewModulePath).href,
      PREBI_PAIRWISE_VALIDATION_MODULE: join(temporaryDirectory, 'pairwiseEvaluationValidation.js'),
      PREBI_PAIRWISE_SESSION_MODULE: join(temporaryDirectory, 'pairwiseEvaluationSession.js'),
      PREBI_LECTURER_SESSION_MODULE: join(temporaryDirectory, 'lecturerSession.js'),
      PREBI_LECTURER_SERVICE_MODULE: join(temporaryDirectory, 'lecturerService.js'),
      PREBI_LECTURER_PERSISTENCE_MODULE: join(temporaryDirectory, 'lecturerPersistence.js'),
      PREBI_LECTURER_ROUTES_MODULE: join(temporaryDirectory, 'lecturerRoutes.js'),
      PREBI_G11_WORKSPACE_MODULE: join(temporaryDirectory, 'g11Workspace.js'),
      PREBI_RESEARCH_CONTRACTS_MODULE: join(temporaryDirectory, 'researchContracts.js'),
      PREBI_PREPARATION_DRAFT_MODULE: join(temporaryDirectory, 'preparationDraft.js'),
      PREBI_PREPARATION_FINALIZATION_MODULE: join(temporaryDirectory, 'preparationFinalization.js'),
      PREBI_PREPARATION_PERSISTENCE_MODULE: join(temporaryDirectory, 'preparationPersistence.js'),
      PREBI_ANALYTICS_CORRECTION_DOMAIN_MODULE: join(temporaryDirectory, 'analyticsCorrectionDomain.js'),
      PREBI_ANALYTICS_SESSION_CORRECTION_MODULE: join(temporaryDirectory, 'analyticsSessionCorrection.js'),
      PREBI_ANALYTICS_REVIEW_DRAFT_MODULE: join(temporaryDirectory, 'analyticsReviewDraft.js'),
      PREBI_ANALYTICS_REVIEW_COMPLETION_MODULE: join(temporaryDirectory, 'analyticsReviewCompletion.js'),
      PREBI_ANALYTICS_REVIEW_PRESENTATION_MODULE: join(temporaryDirectory, 'analyticsReviewPresentation.js'),
      PREBI_ANALYTICS_API_MODULE: join(temporaryDirectory, 'analyticsApi.js'),
      PREBI_ANALYTICS_GENERATION_MODULE: join(temporaryDirectory, 'analyticsGeneration.js'),
      PREBI_FEEDBACK_CONTRACTS_MODULE: join(temporaryDirectory, 'feedbackContracts.js'),
      PREBI_STUDENT_FEEDBACK_PROJECTION_MODULE: join(temporaryDirectory, 'studentFeedbackProjection.js'),
      PREBI_FEEDBACK_REVIEW_DISCLOSURE_MODULE: join(temporaryDirectory, 'feedbackReviewDisclosure.js'),
      PREBI_FEEDBACK_REVIEW_WORKFLOW_MODULE: join(temporaryDirectory, 'feedbackReviewWorkflow.js'),
      PREBI_FEEDBACK_FINALIZATION_MODULE: join(temporaryDirectory, 'feedbackFinalization.js'),
      PREBI_STUDENT_LETTER_PRESENTATION_MODULE: join(temporaryDirectory, 'studentLetterPresentation.js'),
      PREBI_STUDENT_PDF_BATCH_SNAPSHOT_MODULE: join(temporaryDirectory, 'studentPdfBatchSnapshot.js'),
      PREBI_STUDENT_PDF_BATCH_EXPORT_MODULE: join(temporaryDirectory, 'studentPdfBatchExport.js'),
      PREBI_STUDENT_PDF_ZIP_MODULE: join(temporaryDirectory, 'studentPdfZip.js'),
      PREBI_FEEDBACK_API_MODULE: join(temporaryDirectory, 'feedbackApi.js'),
      PREBI_FEEDBACK_GENERATION_MODULE: join(temporaryDirectory, 'feedbackGeneration.js'),
      PREBI_FEEDBACK_GENERATION_PRESENTATION_MODULE: join(temporaryDirectory, 'feedbackGenerationPresentation.js'),
      PREBI_GENERATION_LIFECYCLE_MODULE: join(temporaryDirectory, 'generationLifecycle.js'),
      PREBI_BACKEND_ROOT: process.env.PREBI_BACKEND_ROOT ?? '',
      PREBI_PYTHON: process.env.PREBI_PYTHON ?? 'python3',
      PREBI_STATIC_DIR: join(projectRoot, 'dist-lecturer-pilot'),
    },
  })
  process.exitCode = result.status ?? 1
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true })
  rmSync(join(projectRoot, 'node_modules/schemas'), { recursive: true, force: true })
  rmSync(join(projectRoot, 'node_modules/questionnaires'), { recursive: true, force: true })
}
