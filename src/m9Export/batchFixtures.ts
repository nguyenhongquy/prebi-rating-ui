import { feedbackFixtures, type FixtureName } from './fixtures.js'
import type { SyntheticExportCandidate } from './batchSnapshot'

export type SyntheticM5MappingRow = {
  bundle_id: string
  reflection_id: string
  reflection_label: string
  original_filename: string
}

function uuidFor(index: number): string {
  const serial = (index + 1).toString(16)
  return `a83f2b91-${serial.padStart(4, '0')}-4aaa-8bbb-${serial.padStart(12, '0')}`
}

function fixtureNameFor(index: number): FixtureName {
  return (['short', 'long', 'edge', 'annotated'] as const)[index % 4]
}

export function createSyntheticBatchWorkspace(size = 10): {
  candidates: SyntheticExportCandidate[]
  mappingRows: SyntheticM5MappingRow[]
} {
  if (!Number.isSafeInteger(size) || size < 1 || size > 100) {
    throw new RangeError('Synthetic workspace size must be from 1 to 100.')
  }
  const bundleIds = Array.from({ length: size }, (_, index) =>
    `b83f2b91-${(index + 1).toString(16).padStart(4, '0')}-4aaa-8bbb-${(index + 1).toString(16).padStart(12, '0')}`)
  const candidates = Array.from({ length: size }, (_, index) => {
    return {
      identity: {
        reflection_id: uuidFor(index),
        reflection_label: index < 2 ? 'R007' : `R${String(index + 1).padStart(3, '0')}`,
      },
      approved: index % 7 !== 6,
      letter: structuredClone(feedbackFixtures[fixtureNameFor(index)]),
    }
  })
  const mappingRows = candidates.map((candidate, index) => ({
    bundle_id: bundleIds[index],
    reflection_id: candidate.identity.reflection_id,
    reflection_label: candidate.identity.reflection_label,
    original_filename: `INTERNAL_SYNTHETIC_${String(index + 1).padStart(3, '0')}.pdf`,
  }))
  return { candidates, mappingRows }
}
