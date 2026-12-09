export const WP5_STRESS_COUNTS = [330, 340, 350, 360]

export function createExpandedWp5Fixture(snapshot) {
  const fixture = structuredClone(snapshot)
  fixture.reflectionLabel = 'R123'
  fixture.configuration = {
    title: 'Synthetischer Titel', salutation: 'Liebe Studierende,', introduction: 'Einleitung',
    reflection_heading: 'Reflexion', section_headings: { strengths: 'Stärken', weaknesses: 'Hinweise', suggestions: 'Nächste Schritte' },
    closing: 'Mit freundlichen Grüßen', signature: 'Das Team',
  }
  const long = Array.from({ length: 720 }, (_, index) => `Testwort${index}`).join(' ')
  fixture.content = {
    scope: 'annotated_reflection_and_feedback',
    segments: [
      { display_id: 'S1', text: '  Grüße,\t Straße: „Prüfung“ – 12,50 €; äöü a\u0308o\u0308u\u0308 ß.\n\nZweite\u2003Zeile.  ', scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertain: false, process_labels: [] },
      { display_id: 'S2', text: 'Zweiter Abschnitt. Unterrichtsreflexionsentwicklung.\rErsteCR\r\nZweiteCRLF\nDritteLF', scope: 'out_of_scope', scope_confidence: 'uncertain', boundary_uncertain: true, process_labels: [{ label: 'UA', confidence: 'uncertain' }] },
      { display_id: 'S3', text: long, scope: 'uncertain', scope_confidence: 'confirmed', boundary_uncertain: false, process_labels: [{ label: 'SW', confidence: 'confirmed' }, { label: 'HA', confidence: 'uncertain' }] },
      { display_id: 'S4', text: 'Letzter Abschnitt.', scope: 'in_scope', scope_confidence: 'confirmed', boundary_uncertain: false, process_labels: [{ label: 'SW', confidence: 'confirmed' }, { label: 'UA', confidence: 'confirmed' }, { label: 'HA', confidence: 'confirmed' }] },
    ],
    sections: [
      { category: 'strengths', items: [{ message: 'Ein Beleg, <nicht interpretiert>. https://example.invalid', references: ['S2', 'S1', 'S3', 'S4'] }, { message: '', references: [] }, { message: 'Ein Beleg, <nicht interpretiert>.', references: [] }] },
      { category: 'weaknesses', items: [{ message: 'Weitere Hinweise.', references: [] }] },
      { category: 'suggestions', items: [{ message: 'Ein nächster Schritt.', references: [] }] },
    ],
  }
  fixture.researchOnly = 'SENTINEL_RESEARCH_ONLY'
  return fixture
}

export function createStressWp5Fixture(fixture) {
  const stress = structuredClone(fixture)
  for (const [index, segment] of stress.content.segments.entries()) {
    segment.text = Array.from({ length: WP5_STRESS_COUNTS[index] }, (_, word) => `Abschnitt${index + 1}wort${word}`).join(' ')
  }
  stress.content.sections = [{ category: 'strengths', items: [{ message: Array.from({ length: 950 }, (_, i) => `Rueckmeldung${i}`).join(' '), references: ['S1', 'S2', 'S3', 'S4'] }] }]
  return stress
}
