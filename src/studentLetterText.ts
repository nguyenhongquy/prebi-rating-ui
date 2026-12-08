const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' })

export function letterText(source: string): string {
  const display = source.split(/(\r\n|\r|\n)/).map((part, index) =>
    index % 2 ? part : part.replace(/\u2003/g, ' ').replace(/[ \t]+/g, ' ').replace(/^ | $/g, ''),
  ).join('')
  for (const { segment } of graphemes.segment(display)) {
    if (segment === '\n' || segment === '\r' || segment === '\r\n') continue
    const points = Array.from(segment)
    const allowedCombining = segment === 'e\u0301' || /^[aAoOuU]\u0308$/u.test(segment)
    const cp = points[0].codePointAt(0)!
    if (!(points.length === 1 && ((cp >= 0x20 && cp <= 0x7e)
      || (cp >= 0xa0 && cp <= 0xff && cp !== 0xad)
      || '–—„“”‚‘’…•€−™'.includes(segment))) && !allowedCombining) {
      throw new Error(`Nicht unterstütztes Zeichen im PDF: ${JSON.stringify(segment)}`)
    }
  }
  return display
}

export function letterHyphenation(word: string) {
  const parts = Array.from(graphemes.segment(word), ({ segment }) => segment)
  return (parts.length > 35 ? parts : [word]).map(string => ({ string, hyphen: null }))
}
