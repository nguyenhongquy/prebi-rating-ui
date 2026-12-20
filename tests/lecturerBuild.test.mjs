import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const buildRoot = join(projectRoot, 'dist-lecturer-pilot')

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(entries.map(entry => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? listFiles(path) : [path]
  }))
  return nested.flat()
}

test('lecturer artifact includes only lecturer entry assets and nonsecret source manifest', async () => {
  const files = await listFiles(buildRoot)
  const relativeFiles = files.map(path => relative(buildRoot, path).replaceAll('\\', '/'))
  assert.ok(relativeFiles.includes('lecturer.html'))
  assert.ok(relativeFiles.includes('PReBi_Logo.png'))
  assert.ok(relativeFiles.includes('ph-ludwigsburg-logo.png'))
  assert.ok(relativeFiles.includes('fonts/Figtree/Figtree-Regular.ttf'))
  assert.equal(relativeFiles.some(path => path.includes('/examples/')), false)
  assert.equal(relativeFiles.some(path => /synthetic|pairwise|expert|ratingworkbench|reviewworkbench/i.test(path)), false)

  const manifest = JSON.parse(await readFile(join(buildRoot, 'prebi-build-manifest.json'), 'utf8'))
  assert.deepEqual(Object.keys(manifest).sort(), ['build_variant', 'frontend_commit', 'frontend_worktree_clean'])
  assert.equal(manifest.build_variant, 'lecturer-pilot')
  assert.equal(manifest.frontend_commit, execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: projectRoot, encoding: 'utf8' }).trim())
  assert.match(manifest.frontend_commit, /^[0-9a-f]{40}$/)
  assert.equal(typeof manifest.frontend_worktree_clean, 'boolean')

  const JavaScript = await Promise.all(files
    .filter(path => path.endsWith('.js') || path.endsWith('.mjs'))
    .map(path => readFile(path, 'utf8')))
  const bundle = JavaScript.join('\n')
  for (const excludedModule of [
    'PairwiseEvaluationWorkbench',
    'RatingWorkbench',
    'ReviewWorkbench',
    'G1Workbench',
    'LecturerWorkbench',
  ]) {
    assert.equal(bundle.includes(excludedModule), false, `${excludedModule} leaked into lecturer output`)
  }
  for (const excludedRoute of ['workflow=pairwise', 'workflow=evaluation', 'workflow=review', 'workflow=g1&']) {
    assert.equal(bundle.includes(excludedRoute), false, `${excludedRoute} leaked into lecturer output`)
  }
  for (const excludedInterface of ['Expertenevaluation', 'Expertenbewertung', 'Dozierenden-Demo', 'G1 Feedback erstellen']) {
    assert.equal(bundle.includes(excludedInterface), false, `${excludedInterface} leaked into lecturer output`)
  }
})
