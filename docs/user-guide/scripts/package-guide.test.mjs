import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  assertBuiltHtml,
  createGuideArchive,
} from './package-guide.mjs'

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
      manifest: { guide_version: '0.1.0-draft' },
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
      guide_version: '0.1.0-draft',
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
  assert.match(instructions, /python3 -m http\.server 8000/)
})
