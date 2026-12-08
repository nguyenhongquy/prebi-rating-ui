import React from 'react'
import { Document, Page, Text, View, Link, Font, pdf } from '@react-pdf/renderer'

const h = React.createElement
Font.register({ family: 'FigtreeCR01', src: '/fonts/Figtree/Figtree-Regular.ttf' })
const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' })
Font.registerHyphenationCallback(word => {
  const parts = Array.from(graphemes.segment(word), ({ segment }) => segment)
  return (parts.length > 35 ? parts : [word]).map(string => ({ string, hyphen: null }))
})

function checkGrapheme(grapheme) {
  if (grapheme === '\n' || grapheme === '\r' || grapheme === '\r\n') return
  const points = Array.from(grapheme)
  const allowedCombining = grapheme === 'e\u0301' || /^[aAoOuU]\u0308$/u.test(grapheme)
  if (points.length !== 1 && !allowedCombining) throw new Error(`Unsupported grapheme ${JSON.stringify(grapheme)}`)
  const cp = points[0].codePointAt(0)
  const allowed = (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff && cp !== 0xad)
    || '–—„“”‚‘’…•€−™'.includes(grapheme) || allowedCombining
  if (!allowed) throw new Error(`Unsupported grapheme ${JSON.stringify(grapheme)}`)
}

function safeText(source) {
  for (const { segment } of graphemes.segment(presentation(source))) {
    checkGrapheme(segment)
  }
  return [presentation(source)]
}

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
  { name: 'german-typography', source: 'Grüße, Straße: „Prüfung“ – 12,50 €; § 3, 5 %, 20 °C.' },
  { name: 'spacing-control', source: 'A\u00a0B CD' },
  { name: 'realistic-word', source: 'Start Unterrichtsreflexionsentwicklung Ende' },
  { name: 'common-symbols', source: '€ £ $ % + − = ° § © ® ™ – — „ “ ‚ ‘ ’ …' },
  { name: 'german-umlauts', source: 'äöü ÄÖÜ a\u0308o\u0308u\u0308 A\u0308O\u0308U\u0308 ß' },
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
    ? h(View, null, ...test.parts.map((part, i) => h(Text, { key: i }, ...safeText(part))))
    : h(Text, null, ...safeText(test.source))))
  return asBytes(h(Document, null, ...pages))
}

export async function generateSingle(source, disableBreak = false) {
  const content = safeText(source)
  const props = disableBreak ? { hyphenationCallback: word => [{ string: word, hyphen: null }] } : null
  return asBytes(h(Document, null, h(Page, { size: 'A4', style: pageStyle }, h(Text, props, ...content))))
}

const segment = (id, body, context) => [
  h(View, { key: `${id}-anchor`, id, minPresenceAhead: 60, wrap: false, style: { height: 0 } }),
  h(View, { key: `${id}-body` },
    h(Text, { fixed: true, style: { fontSize: 10 } }, `${id} · ${context}`),
    h(Text, null, ...safeText(body))),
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
