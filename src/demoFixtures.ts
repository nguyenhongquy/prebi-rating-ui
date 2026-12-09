import existingBundle from '../public/examples/synthetic-20-reflection-bundle.json'

const longText = [
  'SYNTHETISCHES BEISPIEL: In einer Unterrichtsstunde zur Bruchrechnung beobachtete ich, wie verschiedene Gruppen ihre Lösungswege verglichen.',
  'Einige Lernende verwendeten Zeichnungen, andere erklärten ihre Schritte mit Worten. Während der Austausch zunächst lebhaft verlief, blieben mehrere Fragen offen.',
  'Ich vermute, dass die Arbeitsaufträge unterschiedliche Vorkenntnisse voraussetzten. Meine Beobachtungen allein reichen aber nicht aus, um diese Vermutung sicher zu belegen.',
  'Beim nächsten Mal möchte ich zunächst einzelne Denkwege sammeln und anschließend kleine Gruppen auffordern, ihre Darstellungen miteinander zu vergleichen.',
  'Eine kurze Rückmeldung am Ende der Stunde könnte zeigen, welche Erklärung hilfreich war und welche Fragen weiter bearbeitet werden sollten.',
].join(' ')

export const demoBundle = {
  ...existingBundle,
  reflections: [
    ...existingBundle.reflections.slice(0, 2),
    { ...existingBundle.reflections[2], prepared_text: Array.from({ length: 5 }, () => longText).join('\n\n') },
  ],
}

export function isDemoReflection(id: string, text: string): boolean {
  return demoBundle.reflections.some(reflection => reflection.reflection_id === id && reflection.prepared_text === text)
}
