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

test('the rubric contains four ordered anchors for each dimension', async () => {
  const rubric = await readGuideFile('bewertungsraster.md')
  const section = rubric.match(/## Zwölf Bewertungsanker\n([\s\S]*?)\n## Bewertungsentscheidung/)?.[1]
  assert.ok(section, 'Missing rubric anchor section')
  const dimensions = [...section.matchAll(/^### (.+)\n([\s\S]*?)(?=^### |^Die Anker sind|(?![\s\S]))/gm)]
  assert.deepEqual(dimensions.map(([, title]) => title), [
    'SW — Situationswahrnehmung',
    'UA — Ursachenanalyse',
    'HA — Handlungsalternativen',
  ])
  const descriptions = []
  for (const [, dimension, body] of dimensions) {
    const anchors = [...body.matchAll(/^- \*\*Stufe ([0-3]):\*\* (.+)$/gm)]
    assert.deepEqual(anchors.map(([, level]) => level), ['0', '1', '2', '3'], dimension)
    for (const [, , description] of anchors) {
      assert.ok(description.length > 100, `${dimension} is missing substantive source text`)
      descriptions.push(description)
    }
  }
  assert.equal(descriptions.length, 12)
  assert.equal(new Set(descriptions).size, 12, 'Anchor descriptions must not be duplicated')
  assert.doesNotMatch(section, /<table\b|rubric-scroll|<details\b/)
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

test('segment bands distinguish known in-scope absence from unknown and document scores', async () => {
  const interpretation = (await readGuideFile('ki-ergebnisse-verstehen.md')).replace(/\s+/g, ' ')
  for (const statement of [
    'Nicht jede aktuelle Analyseausgabe enthält solche Segmentbänder; eine Prozesszuordnung allein ist kein Segmentband.',
    'Band 0 bedeutet, dass die betreffende Reflexionsdimension im Segment nicht vorhanden ist.',
    'Die Bänder A, B und C sind geordnete Kategorien für vorhandene Reflexionsprozesse.',
    'Band 0 ist weder mit einer unklaren Zuordnung noch mit einer Textstelle außerhalb des Geltungsbereichs gleichzusetzen.',
    'eine unbekannte Annotation ist keine bekannte Abwesenheit.',
    'Zulässig sind 0, 0,5, 1, 1,5, 2, 2,5 und 3.',
    'Segmentbänder werden nicht in Dokumentwerte umgerechnet oder gemittelt.',
    'Eine mechanische Aggregation von Segmentbändern zu Dokumentwerten ist nicht zulässig.',
  ]) {
    assert.ok(interpretation.includes(statement), `Missing terminology safeguard: ${statement}`)
  }
  assert.match(interpretation, /bekannte Zuordnung innerhalb des Geltungsbereichs/)
  assert.match(interpretation, /Band 0 beschreibt keine geringe Reflexionsqualität des Dokuments/)
  assert.match(interpretation, /Gesamtevidenz des vollständigen Reflexionsdokuments/)
})

test('C07 retains the literal UI label while identifying a document value', async () => {
  const chapter = (await readGuideFile('c07-rueckmeldungen-ueberarbeiten.md')).replace(/\s+/g, ' ')
  assert.match(chapter, /\*\*Band \(0 bis 3 in halben Schritten\)\*\*/)
  assert.match(chapter, /es bezeichnet hier einen Dokumentwert, kein Segmentband/)
  const analysis = (await readGuideFile('c04-analysen-pruefen.md')).replace(/\s+/g, ' ')
  assert.match(analysis, /Segmentierung\*\* und \*\*Klassifikation\*\* jeweils optional auf einer Skala von 1 bis 5/)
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
