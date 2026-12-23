import { digest, isDigest } from './identity.mjs'

// Only the verified producer for this exact snapshot may supply the base side.
// Positional references keep transitive paths out of every operation record.
const limit = 12 * 1024 * 1024

function inventory(snapshot) {
  const names = [...snapshot.entries.keys()].sort()
  const tree = digest(
    names.map((file) => {
      const { mode, oid } = snapshot.entries.get(file)

      return [file, mode, oid]
    })
  )

  return { names, tree }
}

export function comparisonFor(snapshot, index) {
  const { names, tree } = inventory(snapshot)
  const ordinals = new Map(names.map((file, i) => [file, i]))
  const rows = []

  for (const id of index.ids) {
    const { operation, semantic } = index.lookup(id)

    // Audit freshness belongs to this attempt. A consumer of its key
    // must always compare against a freshly evaluated base.
    if (
      operation.needs.some((parent) => index.inspect(parent).runner === 'audit')
    ) {
      return
    }

    const paths = index.graph.inputs(id).map((file) => ordinals.get(file))

    if (paths.some((i) => i === undefined)) {
      return
    }

    rows.push([id, operation.events.includes('pr'), semantic, paths])
  }

  const encoded = JSON.stringify({
    tree,
    rows,
    consumers: index.graph.consumedPaths()
  })

  if (Buffer.byteLength(encoded) <= limit) {
    return encoded
  }
}

export function comparisonFrom(encoded, snapshot, current) {
  if (typeof encoded !== 'string' || Buffer.byteLength(encoded) > limit) {
    return
  }

  let data

  try {
    data = JSON.parse(encoded)
  } catch {
    return
  }

  const { names, tree } = inventory(snapshot)

  if (
    data?.tree !== tree ||
    !Array.isArray(data.rows) ||
    !data.rows.length ||
    !Array.isArray(data.consumers) ||
    !data.consumers.every((file) => typeof file === 'string')
  ) {
    return
  }

  const rows = new Map()
  const consumers = new Set(data.consumers)

  for (const row of data.rows) {
    if (!Array.isArray(row) || row.length !== 4) {
      return
    }

    const [id, pr, semantic, paths] = row

    if (
      typeof id !== 'string' ||
      rows.has(id) ||
      typeof pr !== 'boolean' ||
      !isDigest(semantic) ||
      !Array.isArray(paths) ||
      !paths.every((i) => Number.isSafeInteger(i) && i >= 0 && i < names.length)
    ) {
      return
    }

    // A removal or cadence change needs the complete previous operation
    // to verify retirement, movement or a final required execution.
    if (
      pr &&
      (!current.ids.has(id) || !current.inspect(id).events.includes('pr'))
    ) {
      return
    }

    rows.set(id, { semantic, paths })
  }

  return {
    ids: new Set(rows.keys()),

    lookup: (id) => rows.get(id),

    consumes: (file) => consumers.has(file),

    graph: {
      inputs: (id) => rows.get(id).paths.map((i) => names[i])
    }
  }
}
