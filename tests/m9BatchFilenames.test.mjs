import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/m9Export/batchFilenames.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText
const { deriveBatchFilenames, filenameForIdentity } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)

const identity = (reflection_id, reflection_label = 'R001') => ({ reflection_id, reflection_label })
const first = identity('12345678-9abc-4def-8123-000000000001')
const second = identity('12345678-9abd-4def-8123-000000000002')
const third = identity('87654321-aaaa-4def-8123-000000000003')

test('default name uses the label and lowercase compact UUID, never the source filename', () => {
  const item = { ...identity('ABCDEF12-3456-4ABC-A789-0123456789AB', 'R1234'), original_filename: 'private.pdf' }
  assert.equal(deriveBatchFilenames([item]).get(item.reflection_id), 'R1234_abcdef12_Rueckmeldung.pdf')
  assert.equal(filenameForIdentity(item, [item]), 'R1234_abcdef12_Rueckmeldung.pdf')
})

test('same-label distinct UUIDs use eight digits unless their names collide', () => {
  const otherLabel = identity('12345678-9abe-4def-8123-000000000004', 'R002')
  const names = deriveBatchFilenames([first, third, otherLabel])
  assert.equal(names.get(first.reflection_id), 'R001_12345678_Rueckmeldung.pdf')
  assert.equal(names.get(third.reflection_id), 'R001_87654321_Rueckmeldung.pdf')
  assert.equal(names.get(otherLabel.reflection_id), 'R002_12345678_Rueckmeldung.pdf')
  assert.equal(new Set(names.values()).size, names.size)
})

test('prefix collisions extend both names, independently of order and selection', () => {
  const identities = [first, second, third]
  const forward = deriveBatchFilenames(identities)
  const reverse = deriveBatchFilenames([...identities].reverse())
  assert.equal(forward.get(first.reflection_id), 'R001_123456789abc_Rueckmeldung.pdf')
  assert.equal(forward.get(second.reflection_id), 'R001_123456789abd_Rueckmeldung.pdf')
  assert.equal(new Set(forward.values()).size, identities.length)
  for (const item of identities) {
    assert.equal(reverse.get(item.reflection_id), forward.get(item.reflection_id))
    assert.equal(filenameForIdentity(item, identities), forward.get(item.reflection_id))
  }
  assert.notEqual(filenameForIdentity(first, identities), filenameForIdentity(first, [first]))
  assert.equal(filenameForIdentity({ ...first, reflection_id: first.reflection_id.toUpperCase() }, identities), forward.get(first.reflection_id))
})

test('collision resolution can extend to the complete UUID', () => {
  const a = identity('12345678-9abc-4def-8123-000000000001')
  const b = identity('12345678-9abc-4def-8123-000000000002')
  const names = deriveBatchFilenames([a, b])
  assert.equal(names.get(a.reflection_id), 'R001_123456789abc4def8123000000000001_Rueckmeldung.pdf')
  assert.equal(names.get(b.reflection_id), 'R001_123456789abc4def8123000000000002_Rueckmeldung.pdf')
})

test('malformed labels and UUIDs are rejected', () => {
  for (const label of ['R01', 'r001', 'R001\n', 'R001/evil', '', null]) {
    assert.throws(() => deriveBatchFilenames([identity(first.reflection_id, label)]), /label/)
  }
  for (const id of [
    '12345678-9abc-1def-8123-000000000001',
    '12345678-9abc-4def-7123-000000000001',
    '123456789abc4def8123000000000001',
    `${first.reflection_id}\n`,
    null,
  ]) {
    assert.throws(() => deriveBatchFilenames([identity(id)]), /UUID/)
  }
})

test('duplicate or conflicting UUIDs cannot overwrite entries', () => {
  assert.throws(() => deriveBatchFilenames([first, { ...first }]), /Duplicate or conflicting/)
  assert.throws(() => deriveBatchFilenames([first, identity(first.reflection_id.toUpperCase(), 'R002')]), /Duplicate or conflicting/)
  assert.throws(() => filenameForIdentity(identity(first.reflection_id, 'R002'), [first]), /missing from or conflicts/)
  assert.throws(() => filenameForIdentity(third, [first]), /missing from or conflicts/)
  assert.throws(() => filenameForIdentity(first, [first, first]), /Duplicate or conflicting/)
})
