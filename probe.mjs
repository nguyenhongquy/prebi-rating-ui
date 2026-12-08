import React from 'react'
import { Document, Page, Text, View, Link, Font, pdf } from '@react-pdf/renderer'

const h = React.createElement
Font.register({ family: 'FigtreeCR01', src: '/fonts/Figtree/Figtree-Regular.ttf' })
Font.registerHyphenationCallback(word => [word])

export function presentation(source) {
  return source.split(/(\r\n|\r|\n)/).map((part, i) =>
    i % 2 ? part : part.replace(/\u2003/g, ' ').replace(/[ \t]+/g, ' ').replace(/^ | $/g, '')).join('')
}

export const cases = [
  { name: 'long-spaces', source: 'Before' + ' '.repeat(180) + 'After' },
  { name: 'long-tabs', source: 'Before' + '\t'.repeat(50) + 'After' },
  { name: 'long-leading', source: ' '.repeat(180) + 'VisibleAfterIndent' },
  { name: 'ordinary', source: '    Alpha   Beta\t\tGamma   ' },
  { name: 'paragraphs', source: 'Alpha   \n\n\nBeta  \nGamma' },
  { name: 'unicode', source: '  e\u0301, Grüße – „Prüfung“ \t  TAB\n\n Ende   ' },
  { name: 'boundary', parts: ['Alpha  ', '  Beta'], source: 'Alpha    Beta' },
  { name: 'wrapping', source: 'Start ' + 'word '.repeat(40) + '    End' },
  { name: 'other-whitespace', source: 'A\u00a0B C\u2003D' },
  { name: 'substantive-unicode', source: 'Grüße 漢字 😀 Ende' },
]

async function asBytes(document) {
  const blob = await pdf(document).toBlob()
  return Array.from(new Uint8Array(await blob.arrayBuffer()))
}
const pageStyle = { fontFamily: 'FigtreeCR01', fontSize: 12, padding: 48, lineHeight: 1.35 }

export async function generateWhitespace() {
  const pages = cases.map(test => h(Page, {
    key: test.name, size: 'A4', style: pageStyle,
  },
  h(Text, { style: { fontSize: 16, marginBottom: 16 } }, `Case: ${test.name}`),
  test.parts
    ? h(View, null, ...test.parts.map((part, i) => h(Text, { key: i }, presentation(part))))
    : h(Text, null, presentation(test.source))))
  return asBytes(h(Document, null, ...pages))
}

const segment = (id, body, context) => [
  h(View, { key: `${id}-anchor`, id, minPresenceAhead: 60, wrap: false, style: { height: 0 } }),
  h(View, { key: `${id}-body` },
    h(Text, { fixed: true, style: { fontSize: 10 } }, `${id} · ${context}`),
    h(Text, null, presentation(body))),
]
export async function generateNavigation() {
  const words = Array.from({ length: 720 }, (_, index) => `Testwort${index}`).join(' ')
  const document = h(Document, null, h(Page, { size: 'A4', style: pageStyle },
    h(Text, null, 'Synthetischer CR01-Test'),
    ...segment('S1', '    Erster\tkurzer Abschnitt.  ', 'Im Fokus · SW'),
    ...segment('S2', '  Zweiter\t\tkurzer Abschnitt.', 'Außerhalb des Fokus · UA'),
    h(View, { style: { height: 650 } }),
    ...segment('S3', `  Start\t${words}\n\n  Ende`, 'Im Fokus · SW'),
    ...segment('S4', 'Letzter kurzer Abschnitt.', 'Fokus ungewiss · HA'),
    h(Text, null, ...['S1', 'S2', 'S3', 'S4'].flatMap(id =>
      [h(Link, { key: id, src: `#${id}` }, id), ' ']))))
  return asBytes(document)
}
