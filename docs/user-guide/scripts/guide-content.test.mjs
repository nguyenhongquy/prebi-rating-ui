import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const guideDirectory = fileURLToPath(new URL('..', import.meta.url))
const readGuideFile = filename => readFile(join(guideDirectory, filename), 'utf8')

test('navigation retains C01-C12 and groups the lecturer guide content', async () => {
  const [navigation, index] = await Promise.all([
    readGuideFile('myst.yml'),
    readGuideFile('index.md'),
  ])
  for (const [number, title, filename] of [
    ['01', 'Anwendung starten', 'c01-anwendung-starten.md'],
    ['02', 'Reflexionen vorbereiten', 'c02-reflexionen-vorbereiten.md'],
    ['03', 'Reflexionsanalysen erstellen', 'c03-reflexionsanalysen-erstellen.md'],
    ['04', 'Analysen prüfen und bestätigen', 'c04-analysen-pruefen.md'],
    ['05', 'Rückmeldungen generieren', 'c05-rueckmeldungen-generieren.md'],
    ['06', 'Rückmeldungen vergleichen', 'c06-rueckmeldungen-vergleichen.md'],
    ['07', 'Rückmeldungen prüfen und überarbeiten', 'c07-rueckmeldungen-ueberarbeiten.md'],
    ['08', 'Rückmeldungen freigeben oder ablehnen', 'c08-rueckmeldungen-freigeben.md'],
    ['09', 'Rückmeldungen exportieren', 'c09-rueckmeldungen-exportieren.md'],
    ['10', 'Forschungsdaten sichern und wiederherstellen', 'c10-forschungsdaten-sichern.md'],
    ['11', 'Arbeit unterbrechen und fortsetzen', 'c11-arbeit-fortsetzen.md'],
    ['12', 'Datenschutz und häufige Fragen', 'c12-datenschutz.md'],
  ]) {
    assert.ok(navigation.includes(`C${number} – ${title}`), `Missing C${number} navigation label`)
    assert.ok(navigation.includes(filename), `Missing C${number} page`)
    assert.ok(index.includes(`C${number} – ${title}`), `Missing C${number} landing-page link`)
  }
  for (const group of [
    'Erste Schritte',
    'Schritt-für-Schritt-Anleitung',
    'Fachliche Grundlagen',
    'Hilfe und Datensicherheit',
    'Legacy-Demo (keine G1.1-Anleitung)',
  ]) {
    assert.ok(navigation.includes(group), `Missing navigation group: ${group}`)
  }
  for (const filename of [
    'arbeitsablauf.md',
    'bewertungsraster.md',
    'ki-ergebnisse-verstehen.md',
    'glossar.md',
  ]) {
    assert.ok(navigation.includes(filename), `Missing foundation page: ${filename}`)
    assert.ok(index.includes(`(${filename})`), `Missing landing-page link to ${filename}`)
  }
})

test('the rubric contains exactly four anchor rows across SW, UA and HA', async () => {
  const rubric = await readGuideFile('bewertungsraster.md')
  const table = rubric.match(/<table\b[^>]*>[\s\S]*?<\/table>/)?.[0]
  assert.ok(table, 'Missing the single 4-by-3 anchor table')

  const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) => row)
  assert.equal(rows.length, 5, 'Expected one header and four anchor rows')
  const cells = rows.map(row => [...row.matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/g)]
    .map(([, cell]) => cell.replace(/<[^>]+>/g, '').trim()))
  assert.deepEqual(cells[0], [
    'Hauptanker',
    'SW — Situationswahrnehmung',
    'UA — Ursachenanalyse',
    'HA — Handlungsalternativen',
  ])
  const anchors = cells.slice(1)
  assert.deepEqual(anchors.map(row => row[0]), ['0', '1', '2', '3'])
  for (const [index, row] of anchors.entries()) {
    assert.equal(row.length, 4, `Anchor ${index} must have one cell for each of SW, UA and HA`)
    for (const cell of row.slice(1)) {
      assert.ok(cell.length > 100, `Anchor ${index} is missing substantive source text`)
    }
  }
  assert.match(rubric, /:::\{div\}\s*\n:class:\s*rubric-scroll/)
  assert.match(rubric, /min-width: 64rem/)
  assert.ok(rubric.includes('0, 0.5, 1, 1.5, 2, 2.5 und 3'))
  const normalizedRubric = rubric.replace(/\s+/g, ' ')
  assert.ok(normalizedRubric.includes(
    'Die Bewertungsskala ist ordinal: Höhere Werte stehen für eine stärker ausgeprägte Reflexionsleistung. Die Zwischenwerte sind eine Bewertungskonvention. Sie bedeuten nicht, dass die Abstände zwischen den Bewertungsstufen gleich groß sind.',
  ))
  assert.match(normalizedRubric, /zulässig sind Mittelung, Rundung, arithmetische Interpolation/)
  assert.match(normalizedRubric, /oder ein Gesamtwert/)
})

test('research-use guidance defers independent research assessments to the protocol', async () => {
  for (const filename of ['bewertungsraster.md', 'ki-ergebnisse-verstehen.md']) {
    const text = (await readGuideFile(filename)).replace(/\s+/g, ' ')
    assert.ok(text.includes(
      'Diese Erläuterungen dienen der allgemeinen Orientierung und der informierten Prüfung von Rückmeldungen. Für unabhängige Bewertungen im Rahmen der Forschung gelten die Vorgaben des Forschungsprotokolls.',
    ), `Missing research-use boundary in ${filename}`)
  }
})

test('guide release remains draft and preserves C2a archive provenance', async () => {
  const manifest = JSON.parse(await readGuideFile('release-manifest.json'))
  assert.equal(manifest.guide_version, '0.3.0-draft')
  assert.equal(manifest.release_status, 'draft')
  assert.deepEqual(manifest.application_compatibility, {
    status: 'not_qualified',
    frontend_commit: null,
    backend_commit: null,
  })
  assert.equal(manifest.documentation_acceptance, 'pending')
  assert.equal(manifest.documentation_reference.frontend_commit, '0b9b975d1226ff4eeb71c1b98bd7aee8359d4b84')
  assert.equal(manifest.documentation_reference.historical_backend_commit, '52b9a55704a9f9219ab262f99f92012093c9d80f')
  assert.deepEqual(manifest.previous_release, {
    guide_version: '0.2.0-draft',
    documentation_source_commit: 'e74d94d514e67cb384e564e0ee6e8e5632103e2f',
    archive_sha256: '0f32d1c0cae4619ea603cdc7eb535ba6dc066f9e8da1e563a4495d5ca5bdecfb',
  })
})

test('research-sensitive explanations are visibly marked for human review', async () => {
  const [rubric, interpretation, traceability] = await Promise.all([
    readGuideFile('bewertungsraster.md'),
    readGuideFile('ki-ergebnisse-verstehen.md'),
    readGuideFile('c2b-content-traceability.md'),
  ])
  assert.match(rubric, /fachliche und forschungsbezogene Prüfung durch Menschen/)
  assert.match(interpretation, /ausdrückliche menschliche pädagogische und\s+forschungsbezogene Prüfung/)
  assert.match(traceability, /explicit human pedagogical and research review/)
  assert.match(traceability, /no new criteria, condition-specific clues, actual research\s+data/i)
})

test('the approved student-facing disclosure remains exact', async () => {
  const letterChapter = (await readGuideFile('c09-rueckmeldungen-exportieren.md'))
    .replace(/^>\s?/gm, '')
    .replace(/\s+/g, ' ')
  assert.ok(letterChapter.includes(
    'Diese Rückmeldung wurde KI-gestützt erstellt und von einer Lehrperson zur Weitergabe freigegeben.',
  ))
})
