import JSZip from 'jszip'

export type StudentPdfArchiveEntry = {
  filename: string
  blob: Blob
}

export async function assertPdfBlob(value: unknown): Promise<Blob> {
  if (!(value instanceof Blob) || value.type !== 'application/pdf' || value.size < 5) {
    throw new TypeError('PDF_BINARY_INVALID')
  }
  const header = new Uint8Array(await value.slice(0, 5).arrayBuffer())
  if (String.fromCharCode(...header) !== '%PDF-') throw new TypeError('PDF_BINARY_INVALID')
  return value
}

export async function buildStudentPdfArchive(entries: StudentPdfArchiveEntry[]): Promise<Blob> {
  if (!Array.isArray(entries) || entries.length === 0) throw new RangeError('EMPTY_ARCHIVE')
  const zip = new JSZip()
  const filenames = new Set<string>()
  for (const entry of entries) {
    if (!entry || typeof entry.filename !== 'string'
      || !/^R[0-9]{3,}_[a-f0-9]{8,32}_Rueckmeldung\.pdf(?![\s\S])/.test(entry.filename)) {
      throw new TypeError('ARCHIVE_FILENAME_INVALID')
    }
    if (filenames.has(entry.filename)) throw new RangeError('ARCHIVE_FILENAME_DUPLICATE')
    filenames.add(entry.filename)
    const blob = await assertPdfBlob(entry.blob)
    zip.file(entry.filename, blob, { binary: true })
  }
  return zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' })
}
