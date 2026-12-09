import { spawnSync } from 'node:child_process'
import { access, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptDirectory = dirname(fileURLToPath(import.meta.url))
const bookDirectory = resolve(scriptDirectory, '..')
const repositoryDirectory = resolve(bookDirectory, '../..')
const archiveName = 'prebi-user-guide-0.3.0-draft.zip'
const archiveInstructions = `PReBi-Benutzerhandbuch 0.3.0 (Entwurf)

Ansicht
1. Entpacken Sie das ZIP-Archiv in einen lokalen Ordner.
2. Öffnen Sie ein Terminal in diesem Ordner und wechseln Sie in den Ordner html.
3. Starten Sie dort einen lokalen HTTP-Server, zum Beispiel:

   python3 -m http.server 8000 --bind 127.0.0.1

4. Öffnen Sie http://127.0.0.1:8000/ im Browser.

Die Seiten und Bilder werden vom lokalen Server bereitgestellt. Das Theme kann
optionale Schrift- oder Darstellungsressourcen von externen CDNs anfordern.
Die vorläufige Prüfung mit blockierten externen Browseranfragen ist keine
abschließende Offline- oder Freigabequalifikation.

Dieser Inhalt ist ein Entwurf. Die Anwendungskompatibilität ist nicht
qualifiziert; die Dokumentationsabnahme steht aus.
`

export async function assertBuiltHtml(htmlDirectory) {
  try {
    await access(join(htmlDirectory, 'index.html'))
    await access(join(htmlDirectory, 'myst.search.json'))
  } catch (error) {
    throw new Error(
      `Built HTML output is missing or incomplete at ${htmlDirectory}; run "npm run build" first.`,
      { cause: error },
    )
  }
}

function runArchiveTool(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || result.stderr.trim() || `exit status ${result.status}`
    throw new Error(`Could not create guide archive with ${command}: ${detail}`, { cause: result.error })
  }
}

export async function createGuideArchive({ htmlDirectory, archivePath, manifest }) {
  await assertBuiltHtml(htmlDirectory)
  await mkdir(dirname(archivePath), { recursive: true })
  const stagingDirectory = await mkdtemp(join(dirname(archivePath), '.prebi-guide-package-'))
  const temporaryArchive = join(stagingDirectory, basename(archivePath))
  try {
    await cp(htmlDirectory, join(stagingDirectory, 'html'), { recursive: true })
    await writeFile(join(stagingDirectory, 'release-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    await writeFile(join(stagingDirectory, 'ANSEHEN.txt'), archiveInstructions)
    runArchiveTool('zip', [
      '-qr',
      temporaryArchive,
      'html',
      'release-manifest.json',
      'ANSEHEN.txt',
    ], stagingDirectory)
    await rename(temporaryArchive, archivePath)
  } finally {
    await rm(stagingDirectory, { recursive: true, force: true })
  }
}

function run(command, args, cwd, options = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: options.stdio,
  })
  if (result.error || result.status !== 0) {
    const detail = result.error?.message || result.stderr?.trim() || `exit status ${result.status}`
    throw new Error(`${command} ${args.join(' ')} failed: ${detail}`, { cause: result.error })
  }
  return result.stdout?.trim() || ''
}

function assertCleanSources(repositoryDirectory) {
  const changes = run('git', [
    'status',
    '--porcelain',
    '--untracked-files=all',
    '--',
    'docs/user-guide',
    'docs/design/m10-c1-implementation-report.md',
    'docs/design/m10-c2a-content-traceability.md',
    'docs/design/m10-c2a-implementation-report.md',
  ], repositoryDirectory)
  if (changes) {
    throw new Error('Refusing to build/package uncommitted guide sources; commit the source first.')
  }
  return run('git', ['rev-parse', 'HEAD'], repositoryDirectory)
}

export async function buildCommittedGuideHtml({
  repositoryDirectory,
  bookDirectory,
  runCommand = run,
}) {
  const sourceCommit = assertCleanSources(repositoryDirectory)
  const htmlDirectory = resolve(bookDirectory, '_build/html')
  await rm(htmlDirectory, { recursive: true, force: true })
  await runCommand('npm', ['run', 'build'], bookDirectory, { stdio: 'inherit' })

  const builtFromCommit = assertCleanSources(repositoryDirectory)
  if (builtFromCommit !== sourceCommit) {
    throw new Error(`Documentation source changed during build (${sourceCommit} -> ${builtFromCommit}).`)
  }
  await assertBuiltHtml(htmlDirectory)
  return sourceCommit
}

async function installedPackageVersion(name) {
  const packageFile = join(bookDirectory, 'node_modules', name, 'package.json')
  const contents = JSON.parse(await readFile(packageFile, 'utf8'))
  return contents.version
}

async function main() {
  const archivePath = resolve(bookDirectory, 'dist', archiveName)
  const candidateArchive = resolve(bookDirectory, 'dist', `.${archiveName}.candidate-${process.pid}`)
  await mkdir(dirname(archivePath), { recursive: true })
  await rm(archivePath, { force: true })
  await rm(candidateArchive, { force: true })
  try {
    const sourceCommit = await buildCommittedGuideHtml({ repositoryDirectory, bookDirectory })
    const htmlDirectory = resolve(bookDirectory, '_build/html')
    const packageJson = JSON.parse(await readFile(join(bookDirectory, 'package.json'), 'utf8'))
    const [mystmd, playwright, npm] = await Promise.all([
      installedPackageVersion('mystmd'),
      installedPackageVersion('playwright'),
      Promise.resolve(run('npm', ['--version'], repositoryDirectory)),
    ])
    if (mystmd !== packageJson.devDependencies.mystmd
        || playwright !== packageJson.devDependencies.playwright) {
      throw new Error('Installed documentation tools do not match the pinned package.json versions.')
    }
    const manifestTemplate = JSON.parse(await readFile(join(bookDirectory, 'release-manifest.json'), 'utf8'))
    const manifest = {
      ...manifestTemplate,
      build_metadata: {
        documentation_source_commit: sourceCommit,
        generated_at: new Date().toISOString(),
        runtime: { node: process.version, npm },
        tools: { mystmd, playwright },
      },
    }
    await createGuideArchive({ htmlDirectory, archivePath: candidateArchive, manifest })
    run(process.execPath, [
      join(scriptDirectory, 'verify-guide-archive.mjs'),
      candidateArchive,
    ], repositoryDirectory, { stdio: 'inherit' })
    const verifiedSourceCommit = assertCleanSources(repositoryDirectory)
    if (verifiedSourceCommit !== sourceCommit) {
      throw new Error(`Documentation source changed during archive verification (${sourceCommit} -> ${verifiedSourceCommit}).`)
    }
    await rename(candidateArchive, archivePath)
    console.log(`Created ${archivePath} from documentation commit ${sourceCommit}`)
  } catch (error) {
    await rm(candidateArchive, { force: true })
    await rm(archivePath, { force: true })
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
