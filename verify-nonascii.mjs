import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const repo = resolve(process.env.WP5_BASELINE_REPO || '.')
const out = dirname(fileURLToPath(import.meta.url))
const pdfjs = await import(pathToFileURL(`${repo}/node_modules/pdfjs-dist/legacy/build/pdf.mjs`))
const results = JSON.parse(await readFile(`${out}/results.json`, 'utf8'))
const source = 'A\u00a0B C\u2003D'
const normalization = results.normalizations.find(item => item.source === source)
assert.equal(normalization?.output, source)
const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await readFile(`${out}/whitespace.pdf`)) })
try {
  const page = await (await loadingTask.promise).getPage(9)
  const items = (await page.getTextContent({ disableNormalization: true })).items
  const prefix = items.find(item => item.str === 'A B C')
  const suffix = items.find(item => item.str === ' D')
  assert.ok(prefix && suffix, 'Expected PDF.js text items not found')
  const gap = suffix.transform[4] - (prefix.transform[4] + prefix.width)
  console.log(JSON.stringify({ source, presentation: normalization.output, prefix: prefix.str,
    prefixEndX: prefix.transform[4] + prefix.width, suffix: suffix.str, suffixStartX: suffix.transform[4], gap }, null, 2))
  assert.ok(gap > 0.1, 'CR01 failure: U+2003 em space has no visible advance in the actual PDF')
} finally {
  await loadingTask.destroy()
}
