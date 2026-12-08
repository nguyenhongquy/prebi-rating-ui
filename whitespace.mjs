import React from 'react'
import { Document, Page, Text, View, Font, pdf } from '@react-pdf/renderer'

const h = React.createElement
Font.register({ family: 'FigtreeA1', src: '/fonts/Figtree/Figtree-Regular.ttf' })
Font.registerHyphenationCallback(word => [word])

export const cases = [
  { name: 'leading', source: '    Alpha\nBeta\n  Gamma' },
  { name: 'internal', source: 'A B\nA  B\nA    B' },
  { name: 'tabs', source: 'A\tB\nABCD\tB\nA\t\tB' },
  { name: 'blank-trailing', source: 'Alpha   \n\n\nBeta  ' },
  { name: 'boundary', parts: ['Alpha  ', '  Beta'], source: 'Alpha    Beta' },
  { name: 'wrapping', source: 'Start ' + 'word '.repeat(40) + '    End' },
  { name: 'tab-wrapping', source: 'This is a deliberately long prefix exceeding one tab stop\tTarget ' + 'word '.repeat(26) },
  { name: 'unicode-mixed', source: '  e\u0301, Grüße – „Prüfung“ \t  TAB\n\n Ende   ' },
  { name: 'tab-edges', source: '\tLeading\nEnd\t\nA\t \tB\n' + 'word '.repeat(16) + '\tTarget ' + 'word '.repeat(16) },
  { name: 'leading-mixed', source: ' \t  Alpha\n\t  Beta\n  \t\t Gamma\n    ' + 'word '.repeat(30) },
  { name: 'long-leading', source: ' '.repeat(180) + 'VisibleAfterIndent' },
  { name: 'long-internal', source: 'Before' + ' '.repeat(180) + 'After' },
  { name: 'long-tabs', source: 'Before' + '\t'.repeat(50) + 'After' },
]

// Four 12pt Figtree spaces are 11.856pt. Tab stops are every 96pt from the
// text-area left edge; columns are deliberately simple public View layouts.
const spaceAdvance = 12 * 247 / 1000
const tabStop = 96
function adapted(source) {
  return source.split('\n').map((line, index) => {
    const cells = line.split('\t')
    return h(View, { key: index, style: { flexDirection: 'row', minHeight: 16.2 } },
      ...cells.map((cell, cellIndex) => {
        const spaces = cell.match(/^ */)[0].length
        return h(Text, {
          key: cellIndex,
          style: {
            ...(cellIndex < cells.length - 1 ? { width: tabStop } : { flexGrow: 1, flexShrink: 1 }),
            textIndent: spaces * spaceAdvance,
          },
        }, cell)
      }))
  })
}

export function inlineAdvance(source) {
  return source.split('\n').map((line, index) => {
    const spaces = line.match(/^ */)[0].length
    const pieces = line.split(/(\t+)/)
    return h(Text, {
      key: index,
      style: { minHeight: 16.2, textIndent: spaces * spaceAdvance },
    }, ...pieces.map((piece, i) => /^\t+$/.test(piece)
      ? h(Text, { key: i, style: { letterSpacing: 4 * spaceAdvance } }, piece)
      : piece))
  })
}

function groupedRuns(source) {
  return source.split('\n').map((line, index) => {
    const spaces = line.match(/^ */)[0].length
    const pieces = line.split(/([ \t]+)/).flatMap(piece =>
      /^[ \t]+$/.test(piece) ? (piece.match(/ {1,8}|\t{1,8}/g) || []) : [piece])
    return h(Text, {
      key: index,
      style: { minHeight: 16.2, textIndent: spaces * spaceAdvance },
    }, ...pieces.map((piece, i) => /^[ \t]+$/.test(piece)
      ? h(Text, { key: i, style: { letterSpacing: piece[0] === '\t' ? 4 * spaceAdvance : 0 } }, piece)
      : piece))
  })
}

export async function generateWhitespaceA1() {
  const pages = cases.map(test => h(Page, {
    key: test.name, size: 'A4',
    style: { padding: 48, fontFamily: 'FigtreeA1', fontSize: 12, lineHeight: 1.35 },
  },
  h(Text, { style: { fontSize: 16, marginBottom: 12 } }, `Case: ${test.name}`),
  h(Text, { style: { fontSize: 10, marginBottom: 5 } }, 'Native:'),
  test.parts
    ? h(Text, null, ...test.parts.map((part, i) => h(Text, { key: i }, part)))
    : h(Text, null, test.source),
  h(Text, { style: { fontSize: 10, marginTop: 16, marginBottom: 5 } }, 'Adapted:'),
  ...adapted(test.source),
  h(Text, { style: { fontSize: 10, marginTop: 16, marginBottom: 5 } }, 'Inline advance:'),
  ...inlineAdvance(test.source),
  h(Text, { style: { fontSize: 10, marginTop: 16, marginBottom: 5 } }, 'Grouped runs:'),
  ...groupedRuns(test.source)))
  const blob = await pdf(h(Document, null, ...pages)).toBlob()
  return Array.from(new Uint8Array(await blob.arrayBuffer()))
}
