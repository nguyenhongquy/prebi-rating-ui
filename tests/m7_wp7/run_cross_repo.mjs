import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../../', import.meta.url))
const backendRoot = process.env.PREBI_G1_BACKEND_PATH
if (!backendRoot) throw new Error('Set PREBI_G1_BACKEND_PATH to the approved clean backend worktree.')

const temporaryDirectory = mkdtempSync(join(projectRoot, 'node_modules/.prebi-wp7-'))
try {
  cpSync(join(projectRoot, 'schemas'), join(temporaryDirectory, 'schemas'), { recursive: true })
  cpSync(join(projectRoot, 'questionnaires'), join(temporaryDirectory, 'questionnaires'), { recursive: true })

  const compiler = createRequire(import.meta.url).resolve('typescript/bin/tsc')
  const compilation = spawnSync(process.execPath, [
    compiler,
    '--ignoreConfig',
    'src/ratingValidation.ts',
    'src/researchContracts.ts',
    'src/feedbackContracts.ts',
    'src/feedbackApi.ts',
    '--target', 'ES2022',
    '--module', 'CommonJS',
    '--moduleResolution', 'Node',
    '--resolveJsonModule',
    '--ignoreDeprecations', '6.0',
    '--esModuleInterop',
    '--strict',
    '--skipLibCheck',
    '--lib', 'ES2024,DOM',
    '--types', 'node',
    '--rootDir', 'src',
    '--outDir', join(temporaryDirectory, 'src'),
  ], { cwd: projectRoot, stdio: 'inherit' })
  assert.equal(compilation.status, 0, 'Could not compile frontend contract validators.')

  const result = spawnSync(process.execPath, ['--test', 'tests/m7_wp7/cross_repo.test.mjs'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      PREBI_G1_BACKEND_PATH: backendRoot,
      PREBI_FEEDBACK_CONTRACTS_MODULE: join(temporaryDirectory, 'src/feedbackContracts.js'),
      PREBI_FEEDBACK_API_MODULE: join(temporaryDirectory, 'src/feedbackApi.js'),
      NODE_PATH: [process.env.NODE_PATH, join(projectRoot, 'node_modules')].filter(Boolean).join(':'),
    },
  })
  assert.equal(result.status, 0, 'Cross-repository contract verification failed.')
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true })
}
