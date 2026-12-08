import JSZip from 'jszip'

export type PdfArchiveEntry = {
  filename: string
  blob: Blob
}

export async function buildPdfArchive(entries: PdfArchiveEntry[]): Promise<Blob> {
  if (entries.length === 0) throw new RangeError('Cannot create an empty PDF archive.')
  const zip = new JSZip()
  const filenames = new Set<string>()

  for (const entry of entries) {
    if (!/^R\d{3,}_[a-f0-9]{8,32}_Rueckmeldung\.pdf$/.test(entry.filename)) {
      throw new TypeError('Archive entry has an invalid student-facing filename.')
    }
    if (filenames.has(entry.filename)) throw new RangeError('Archive contains a duplicate filename.')
    filenames.add(entry.filename)
    if (!(entry.blob instanceof Blob) || entry.blob.size < 5) throw new TypeError('Archive entry is not a PDF Blob.')
    const bytes = new Uint8Array(await entry.blob.slice(0, 5).arrayBuffer())
    if (String.fromCharCode(...bytes) !== '%PDF-') throw new TypeError('Archive entry does not contain PDF bytes.')
    zip.file(entry.filename, entry.blob, { binary: true })
  }

  return zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' })
}
