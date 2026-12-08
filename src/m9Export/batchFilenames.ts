export type M5Identity = {
  reflection_id: string
  reflection_label: string
}

type ValidIdentity = M5Identity & { compactId: string }

function validateIdentity(identity: M5Identity): ValidIdentity {
  if (!identity || typeof identity !== 'object'
    || typeof identity.reflection_label !== 'string'
    || !/^R[0-9]{3,}(?![\s\S])/.test(identity.reflection_label)) {
    throw new Error('Invalid reflection label.')
  }
  if (typeof identity.reflection_id !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/i.test(identity.reflection_id)) {
    throw new Error('Invalid reflection UUID v4.')
  }
  return {
    reflection_id: identity.reflection_id,
    reflection_label: identity.reflection_label,
    compactId: identity.reflection_id.replaceAll('-', '').toLowerCase(),
  }
}

function sharedPrefixLength(left: string, right: string): number {
  let length = 0
  while (length < left.length && left[length] === right[length]) length++
  return length
}

/**
 * Derive names against the complete workspace, not just the export selection.
 * UUIDs are unique across the workspace, even when labels differ.
 */
export function deriveBatchFilenames(identities: readonly M5Identity[]): ReadonlyMap<string, string> {
  if (!Array.isArray(identities)) throw new Error('Invalid workspace identities.')
  const seenIds = new Set<string>()
  const valid = identities.map(identity => {
    const entry = validateIdentity(identity)
    if (seenIds.has(entry.compactId)) throw new Error('Duplicate or conflicting reflection UUID.')
    seenIds.add(entry.compactId)
    return entry
  })

  const sorted = [...valid].sort((a, b) => {
    if (a.reflection_label !== b.reflection_label) return a.reflection_label < b.reflection_label ? -1 : 1
    return a.compactId < b.compactId ? -1 : a.compactId > b.compactId ? 1 : 0
  })
  const filenames = new Map<string, string>()
  for (let index = 0; index < sorted.length; index++) {
    const entry = sorted[index]
    let prefixLength = 8
    for (const neighbor of [sorted[index - 1], sorted[index + 1]]) {
      if (neighbor?.reflection_label === entry.reflection_label) {
        prefixLength = Math.max(prefixLength, sharedPrefixLength(entry.compactId, neighbor.compactId) + 1)
      }
    }
    filenames.set(entry.reflection_id, `${entry.reflection_label}_${entry.compactId.slice(0, prefixLength)}_Rueckmeldung.pdf`)
  }
  return filenames
}

/** Look up one identity using the same full-workspace derivation as batch export. */
export function filenameForIdentity(identity: M5Identity, allIdentities: readonly M5Identity[]): string {
  const filenames = deriveBatchFilenames(allIdentities)
  const wanted = validateIdentity(identity)
  const match = allIdentities.find(entry => entry.reflection_id.toLowerCase() === wanted.reflection_id.toLowerCase())
  if (!match || match.reflection_label !== wanted.reflection_label) {
    throw new Error('Reflection identity is missing from or conflicts with the workspace.')
  }
  return filenames.get(match.reflection_id)!
}
