function canonical(text) {
  return text.normalize('NFC').replace(/\u00a0/g, ' ').replace(/\r\n|\r/g, '\n')
}

function assertValid(condition, message) {
  if (!condition) throw new Error(`PDF postflight: ${message}`)
}

function linesFromItems(items, pageWidth, pageHeight) {
  const lines = []
  for (const item of items) {
    if (!item.str) continue
    const [,,,, x, y] = item.transform
    assertValid(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(item.width), 'invalid geometry')
    assertValid(x >= 47.9 && x + item.width <= pageWidth - 47.9 && y >= 47.9 && y <= pageHeight - 47.9,
      `text outside page margins at ${x},${y}, width ${item.width}`)
    assertValid(item.width > 0, 'zero-width visible text')
    let line = lines.find(entry => Math.abs(entry.y - y) < 0.1)
    if (!line) {
      line = { y, text: '', lastX: -Infinity }
      lines.push(line)
    }
    assertValid(x >= line.lastX - 0.5, 'overlapping or reordered text geometry')
    line.text += item.str
    line.lastX = x + item.width
  }
  return lines
}

export function verifyLines(expected, lines) {
  expected = canonical(expected)
  let positions = new Set([0])
  for (let i = 0; i < lines.length; i++) {
    const text = canonical(lines[i].text)
    const next = new Set()
    for (const original of positions) {
      const candidates = [original]
      if (i > 0 && expected[original] === ' ') candidates.push(original + 1)
      if (i > 0 && expected[original] === '\n') {
        let end = original
        while (expected[end] === '\n') end++
        const distance = lines[i - 1].y - lines[i].y
        if (Math.abs(distance - (end - original) * 16.2) < 0.2) candidates.push(end)
      }
      for (const position of candidates) {
        if (expected.startsWith(text, position)) next.add(position + text.length)
      }
    }
    positions = next
  }
  assertValid(positions.has(expected.length), 'text differs from expected content or explicit line structure')
}

async function pageLines(doc, number) {
  const page = await doc.getPage(number)
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent({ disableNormalization: true })
  return { page, lines: linesFromItems(content.items, viewport.width, viewport.height) }
}

export async function releaseValidated(blob, specification, pdfjs) {
  const document = await pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: false,
  }).promise
  try {
    if (specification.pages) {
      assertValid(document.numPages === specification.pages.length, 'unexpected page count')
      for (let i = 0; i < specification.pages.length; i++) {
        const { lines } = await pageLines(document, i + 1)
        const { heading, content } = specification.pages[i]
        if (heading) {
          assertValid(lines[0]?.text === heading, `wrong heading on page ${i + 1}`)
          lines.shift()
        }
        verifyLines(content, lines)
      }
    }
    if (specification.navigation) {
      const ids = ['S1', 'S2', 'S3', 'S4']
      const pages = []
      const links = []
      const destinations = {}
      for (let i = 1; i <= document.numPages; i++) {
        const { page, lines } = await pageLines(document, i)
        pages.push(lines)
        links.push(...(await page.getAnnotations()).map(annotation => annotation.dest))
      }
      assertValid(JSON.stringify(links) === JSON.stringify(ids), 'links differ')
      for (const id of ids) {
        const dest = await document.getDestination(id)
        assertValid(Boolean(dest), `missing destination ${id}`)
        const page = (await document.getPageIndex(dest[0])) + 1
        const target = pages[page - 1].find(line => line.text.startsWith(`${id} ·`))
        assertValid(target && dest[3] >= target.y && dest[3] - target.y < 30, `wrong destination ${id}`)
        destinations[id] = page
      }
      assertValid(destinations.S1 === 1 && destinations.S2 === 1 && destinations.S3 === 2, 'wrong boundary pages')
      const strings = pages.map(lines => lines.map(line => line.text).join(' '))
      for (let i = destinations.S3; i < destinations.S4; i++) {
        assertValid(strings[i].includes('S3 · Im Fokus · SW'), 'missing continuation context')
      }
      const words = strings.join(' ').match(/Testwort\d+/g) || []
      assertValid(words.length === 720 && words.every((word, i) => word === `Testwort${i}`), 'navigation content differs')
    }
    assertValid(Boolean(specification.pages || specification.navigation), 'empty validation specification')
    return blob
  } finally {
    await document.destroy()
  }
}
