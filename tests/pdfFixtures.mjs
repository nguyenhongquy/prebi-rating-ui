import { createHash } from 'node:crypto'

const passwordPadding = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex')

function md5(data) {
  return createHash('md5').update(data).digest()
}

function rc4(key, data) {
  const state = Array.from({ length: 256 }, (_, index) => index)
  let j = 0
  for (let i = 0; i < 256; i++) {
    j = (j + state[i] + key[i % key.length]) % 256
    ;[state[i], state[j]] = [state[j], state[i]]
  }
  let i = 0
  j = 0
  return Buffer.from(data.map(byte => {
    i = (i + 1) % 256
    j = (j + state[i]) % 256
    ;[state[i], state[j]] = [state[j], state[i]]
    return byte ^ state[(state[i] + state[j]) % 256]
  }))
}

function passwordBytes(password) {
  return Buffer.concat([Buffer.from(password, 'latin1'), passwordPadding]).subarray(0, 32)
}

function stream(data, dictionary = '') {
  return Buffer.concat([Buffer.from(`<< ${dictionary} /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream')])
}

export function syntheticPdf(content, { password = null, image = false, unicode = false } = {}) {
  const id = Buffer.from('00112233445566778899aabbccddeeff', 'hex')
  let encryption = ''
  let body = Buffer.from(content, 'ascii')
  if (password !== null) {
    const owner = rc4(md5(passwordBytes('owner')).subarray(0, 5), passwordBytes(password))
    const permissions = Buffer.alloc(4)
    permissions.writeInt32LE(-4)
    const key = md5(Buffer.concat([passwordBytes(password), owner, permissions, id])).subarray(0, 5)
    const objectNumber = Buffer.from([5, 0, 0, 0, 0])
    body = rc4(md5(Buffer.concat([key, objectNumber])).subarray(0, 10), body)
    const user = rc4(key, passwordPadding)
    encryption = `<< /Filter /Standard /V 1 /R 2 /Length 40 /O <${owner.toString('hex')}> /U <${user.toString('hex')}> /P -4 >>`
  }
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> ${image ? '/XObject << /Im1 6 0 R >>' : ''} >> /Contents 5 0 R >>`),
    Buffer.from(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica ${unicode ? '/ToUnicode 6 0 R' : ''} >>`),
    stream(body),
  ]
  if (image) objects.push(stream(Buffer.from([255, 0, 0]), '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8'))
  if (unicode) objects.push(stream(Buffer.from('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /SyntheticUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n2 beginbfchar\n<01> <03B1>\n<02> <D83DDE00>\nendbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend')))
  if (password !== null) objects.push(Buffer.from(encryption))
  const chunks = [Buffer.from('%PDF-1.4\n')]
  const offsets = [0]
  let offset = chunks[0].length
  objects.forEach((object, index) => {
    offsets.push(offset)
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`), object, Buffer.from('\nendobj\n')])
    chunks.push(chunk)
    offset += chunk.length
  })
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}`
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>] ${password !== null ? `/Encrypt ${objects.length} 0 R` : ''} >>\nstartxref\n${offset}\n%%EOF\n`
  return Buffer.concat([...chunks, Buffer.from(xref + trailer)])
}

export function syntheticMultiPagePdf(contents) {
  if (contents.length < 2) throw new RangeError('A multi-page synthetic PDF needs at least two pages.')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${contents.map((_, index) => `${3 + index * 3} 0 R`).join(' ')}] /Count ${contents.length} >>`,
    ...contents.flatMap((content, index) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${4 + index * 3} 0 R >> >> /Contents ${5 + index * 3} 0 R >>`,
      `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`,
      `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
    ]),
  ]
  const chunks = [Buffer.from('%PDF-1.4\n')]
  const offsets = [0]
  let offset = chunks[0].length
  for (const [index, object] of objects.entries()) {
    offsets.push(offset)
    const chunk = Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`)
    chunks.push(chunk)
    offset += chunk.length
  }
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}`
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`
  return Buffer.concat([...chunks, Buffer.from(xref + trailer)])
}

export const columnsPdf = () => syntheticPdf('BT /F1 12 Tf 40 730 Td (LEFT TOP) Tj ET\nBT /F1 12 Tf 40 700 Td (LEFT BOTTOM) Tj ET\nBT /F1 12 Tf 320 730 Td (RIGHT TOP) Tj ET\nBT /F1 12 Tf 320 700 Td (RIGHT BOTTOM) Tj ET')
export const pseudonymPdf = () => syntheticPdf('BT /F1 12 Tf 40 730 Td (Student Example: pseudonym required.) Tj ET')
export const imageOnlyPdf = () => syntheticPdf('q 100 0 0 100 100 500 cm /Im1 Do Q', { image: true })
export const passwordPdf = () => syntheticPdf('BT /F1 12 Tf 40 730 Td (Protected synthetic reflection.) Tj ET', { password: 'test-password' })
export const unicodePdf = () => syntheticPdf('BT /F1 12 Tf 40 730 Td (\\001\\002) Tj ET', { unicode: true })
