import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  assertBuiltHtml,
  buildCommittedGuideHtml,
  createGuideArchive,
} from './package-guide.mjs'

async function createCommittedGuideFixture(t) {
  const repositoryDirectory = await mkdtemp(join(tmpdir(), 'prebi-guide-source-'))
  t.after(() => rm(repositoryDirectory, { recursive: true, force: true }))
  const bookDirectory = join(repositoryDirectory, 'docs', 'user-guide')
  await mkdir(bookDirectory, { recursive: true })
  await mkdir(join(repositoryDirectory, 'docs', 'design'), { recursive: true })
  await writeFile(join(bookDirectory, 'README.md'), 'committed guide source\n')
  await writeFile(join(bookDirectory, '.gitignore'), '_build/\n')
  await writeFile(join(repositoryDirectory, 'docs', 'design', 'm10-c1-implementation-report.md'), 'committed report\n')
  await writeFile(join(repositoryDirectory, 'docs', 'design', 'm10-c2a-content-traceability.md'), 'committed traceability\n')
  await writeFile(join(repositoryDirectory, 'docs', 'design', 'm10-c2a-implementation-report.md'), 'committed report\n')
  execFileSync('git', ['init', '-q'], { cwd: repositoryDirectory })
  execFileSync('git', ['config', 'user.name', 'Guide Test'], { cwd: repositoryDirectory })
  execFileSync('git', ['config', 'user.email', 'guide-test@example.invalid'], { cwd: repositoryDirectory })
  execFileSync('git', ['add', 'docs/user-guide/README.md', 'docs/user-guide/.gitignore', 'docs/design/m10-c1-implementation-report.md', 'docs/design/m10-c2a-content-traceability.md', 'docs/design/m10-c2a-implementation-report.md'], {
    cwd: repositoryDirectory,
  })
  execFileSync('git', ['commit', '-qm', 'test guide source'], { cwd: repositoryDirectory })
  return { repositoryDirectory, bookDirectory }
}

test('missing build output fails explicitly before archive creation', async t => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'prebi-guide-missing-'))
  t.after(() => rm(temporaryDirectory, { recursive: true, force: true }))
  const htmlDirectory = join(temporaryDirectory, 'missing-html')
  const archivePath = join(temporaryDirectory, 'dist', 'guide.zip')

  await assert.rejects(assertBuiltHtml(htmlDirectory), /Built HTML output is missing or incomplete/)
  await assert.rejects(
    createGuideArchive({
      htmlDirectory,
      archivePath,
      manifest: { guide_version: '0.3.0-draft' },
    }),
    /Built HTML output is missing or incomplete/,
  )
})

test('archive contains built HTML, generated metadata, and German viewing guidance', async t => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'prebi-guide-archive-'))
  t.after(() => rm(temporaryDirectory, { recursive: true, force: true }))
  const htmlDirectory = join(temporaryDirectory, 'html-source')
  const archivePath = join(temporaryDirectory, 'dist', 'guide.zip')
  await mkdir(htmlDirectory, { recursive: true })
  await writeFile(join(htmlDirectory, 'index.html'), '<!doctype html><title>guide</title>')
  await writeFile(join(htmlDirectory, 'myst.search.json'), '[]')

  await createGuideArchive({
    htmlDirectory,
    archivePath,
    manifest: {
      guide_version: '0.3.0-draft',
      documentation_reference: {
        frontend_commit: '0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84',
        status: 'provisional',
        historical_backend_commit: '52b9a55704a9f9219ab262f99f92012093c9d80f',
      },
      build_metadata: { documentation_source_commit: 'a'.repeat(40) },
    },
  })

  const entries = execFileSync('unzip', ['-Z1', archivePath], { encoding: 'utf8' })
    .trim()
    .split('\n')
  assert.ok(entries.includes('html/index.html'))
  assert.ok(entries.includes('html/myst.search.json'))
  assert.ok(entries.includes('release-manifest.json'))
  assert.ok(entries.includes('ANSEHEN.txt'))

  const extracted = join(temporaryDirectory, 'extracted')
  await mkdir(extracted)
  execFileSync('unzip', ['-q', archivePath, '-d', extracted])
  const manifest = JSON.parse(await readFile(join(extracted, 'release-manifest.json'), 'utf8'))
  const instructions = await readFile(join(extracted, 'ANSEHEN.txt'), 'utf8')
  assert.equal(manifest.build_metadata.documentation_source_commit, 'a'.repeat(40))
  assert.equal(manifest.documentation_reference.status, 'provisional')
  assert.match(instructions, /python3 -m http\.server 8000 --bind 127\.0\.0\.1/)
})

test('packaging build replaces stale HTML before recording its committed source revision', async t => {
  const { repositoryDirectory, bookDirectory } = await createCommittedGuideFixture(t)
  const htmlDirectory = join(bookDirectory, '_build', 'html')
  await mkdir(htmlDirectory, { recursive: true })
  await writeFile(join(htmlDirectory, 'index.html'), 'stale output from another revision')
  await writeFile(join(htmlDirectory, 'myst.search.json'), 'stale search index')
  const expectedCommit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repositoryDirectory,
    encoding: 'utf8',
  }).trim()
  let buildCount = 0

  const sourceCommit = await buildCommittedGuideHtml({
    repositoryDirectory,
    bookDirectory,
    runCommand: async (command, args, cwd) => {
      assert.equal(command, 'npm')
      assert.deepEqual(args, ['run', 'build'])
      assert.equal(cwd, bookDirectory)
      buildCount += 1
      await mkdir(htmlDirectory, { recursive: true })
      await writeFile(join(htmlDirectory, 'index.html'), `fresh output from ${expectedCommit}`)
      await writeFile(join(htmlDirectory, 'myst.search.json'), '[]')
    },
  })

  assert.equal(buildCount, 1)
  assert.equal(sourceCommit, expectedCommit)
  assert.equal(await readFile(join(htmlDirectory, 'index.html'), 'utf8'), `fresh output from ${expectedCommit}`)
})

test('packaging refuses source changes made during the fresh build', async t => {
  const { repositoryDirectory, bookDirectory } = await createCommittedGuideFixture(t)
  await assert.rejects(
    buildCommittedGuideHtml({
      repositoryDirectory,
      bookDirectory,
      runCommand: async () => {
        await writeFile(join(bookDirectory, 'README.md'), 'changed while building\n')
        await mkdir(join(bookDirectory, '_build', 'html'), { recursive: true })
        await writeFile(join(bookDirectory, '_build', 'html', 'index.html'), 'misattributed output')
        await writeFile(join(bookDirectory, '_build', 'html', 'myst.search.json'), '[]')
      },
    }),
    /uncommitted guide sources/,
  )
})

test('packaging refuses uncommitted retained C2a evidence sources', async t => {
  for (const filename of ['m10-c2a-content-traceability.md', 'm10-c2a-implementation-report.md']) {
    const { repositoryDirectory, bookDirectory } = await createCommittedGuideFixture(t)
    await writeFile(join(repositoryDirectory, 'docs', 'design', filename), 'uncommitted evidence\n')

    await assert.rejects(
      buildCommittedGuideHtml({
        repositoryDirectory,
        bookDirectory,
        runCommand: async () => {
          throw new Error('build must not run for dirty C2a evidence')
        },
      }),
      /uncommitted guide sources/,
    )
  }
})
