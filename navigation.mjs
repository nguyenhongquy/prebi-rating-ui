import React from 'react'
import { Document, Page, Text, View, Link, Font, pdf } from '@react-pdf/renderer'

const h = React.createElement
Font.register({ family: 'FigtreeProbe', src: '/fonts/Figtree/Figtree-Regular.ttf' })
Font.registerHyphenationCallback(word => [word])
const segment = (id, body, context) => [
  h(View, { key: `${id}-anchor`, id, minPresenceAhead: 60, wrap: false, style: { height: 0 } }),
  h(View, { key: `${id}-body` },
    h(Text, { fixed: true, style: { fontSize: 10 } }, `${id} · ${context}`),
    h(Text, null, body)),
]
export async function generate() {
  const words = Array.from({ length: 720 }, (_, index) => `Testwort${index}`).join(' ')
  const document = h(Document, null, h(Page, {
    size: 'A4', style: { fontFamily: 'FigtreeProbe', fontSize: 12, padding: 48, lineHeight: 1.35 },
  },
  h(Text, null, 'Synthetischer Stage-A-Test'),
  ...segment('S1', 'Erster kurzer Abschnitt.', 'Im Fokus · SW'),
  ...segment('S2', 'Zweiter kurzer Abschnitt.', 'Außerhalb des Fokus · UA'),
  h(View, { style: { height: 650 } }),
  ...segment('S3', words, 'Im Fokus · SW'),
  ...segment('S4', 'Letzter kurzer Abschnitt.', 'Fokus ungewiss · HA'),
  h(Text, null, ...['S1', 'S2', 'S3', 'S4'].flatMap(id => [h(Link, { key: id, src: `#${id}` }, id), ' ']))))
  const blob = await pdf(document).toBlob()
  return Array.from(new Uint8Array(await blob.arrayBuffer()))
}

export async function generateWhitespace() {
  const text = '    Beginn   mehrere  Räume\n\nZweite Zeile e\u0301, Grüße – „Prüfung“\tTAB.\n Ende   '
  const document = h(Document, null, h(Page, {
    size: 'A4', style: { padding: 48, fontFamily: 'FigtreeProbe', fontSize: 12 },
  }, h(Text, null, text)))
  const blob = await pdf(document).toBlob()
  return Array.from(new Uint8Array(await blob.arrayBuffer()))
}
