import { blobId } from './trees.mjs'
import { digest, scope as domain } from './identity.mjs'

const sets = ['modules', 'reads', 'relative', 'computedReads']

function encode(record) {
  const copy = { ...record }

  for (const field of sets) {
    copy[field] = [...record[field]]
  }

  return JSON.parse(JSON.stringify(copy))
}

function decode(record) {
  const copy = { ...record }

  for (const field of sets) {
    copy[field] = new Set(record[field])
  }

  return copy
}

const syntaxScope = (identity) => digest([domain(identity), 'source-graph-v6'])

// A producer-authenticated index can substitute immutable parser results.
// It never supplies an operation outcome or a resolved dependency edge.
export function syntaxIndex({ identity, priorIndex, observeSyntax, measure }) {
  const scope = syntaxScope(identity)
  const saved = priorIndex?.content
  const priorScope = priorIndex?.sourceRequest
    ? syntaxScope({ ...identity, request: priorIndex.sourceRequest })
    : scope
  let previous = {}
  let priorData = {}

  if (
    !identity.fork &&
    saved?.scope === priorScope &&
    priorIndex?.authenticate?.(saved) === true &&
    digest(saved) === priorIndex.digest
  ) {
    previous = saved.records
    priorData = saved.data ?? {}
  }

  const hasPrevious = Object.keys(previous).length > 0
  const used = new Map()
  const records = {}
  const data = {}
  let parsing = false

  function forTree(snapshot) {
    const key = (file) => digest([file, snapshot.entries.get(file).oid])

    const object = (file) => snapshot.entries.get(file)?.oid

    function control(file) {
      const oid = object(file)

      if (!oid) {
        return
      }

      if (Object.hasOwn(data, oid)) {
        return data[oid]
      }

      const bytes = priorData[oid]

      if (
        typeof bytes === 'string' &&
        blobId(Buffer.from(bytes), oid.length) === oid
      ) {
        data[oid] = bytes

        return bytes
      }
    }

    function read(file) {
      if (parsing) {
        return snapshot.read(file)
      }

      const bytes = control(file) ?? snapshot.read(file)
      const oid = object(file)

      if (
        oid &&
        !/(?:^|\/)(?:\.env|\.npmrc)/.test(file) &&
        blobId(Buffer.from(bytes), oid.length) === oid
      ) {
        data[oid] = bytes
      }

      return bytes
    }

    function prefetch(files) {
      if (!hasPrevious) {
        snapshot.prefetch?.(files.filter((file) => control(file) === undefined))
      }
    }

    function prepare(files) {
      const missing = files.filter(
        (file) => !used.has(key(file)) && !Object.hasOwn(previous, key(file))
      )

      if (missing.length) {
        snapshot.prefetch?.(missing)
      }
    }

    function syntax(file, parse) {
      const id = key(file)

      if (!used.has(id)) {
        const known = Object.hasOwn(previous, id)
        let row

        parsing = true
        try {
          row = known
            ? previous[id]
            : encode(measure ? measure('syntax', parse) : parse())
        } finally {
          parsing = false
        }

        records[id] = row
        used.set(id, decode(row))
        observeSyntax?.({
          file,
          oid: snapshot.entries.get(file).oid,
          reused: known
        })
      }

      return used.get(id)
    }

    return { prepare, syntax, read, prefetch }
  }

  function save() {
    const content = { scope, records, data }

    return { content, digest: digest(content) }
  }

  return { forTree, save }
}
