import { sourceListings } from '../operations/inputs.mjs'
import { moduleManifest, bundleView } from '../operations/module-manifest.mjs'
import assert from 'node:assert/strict'
import { digest } from './identity.mjs'

export function inventoryKey(snapshot, files = [...snapshot.entries.keys()]) {
  return digest(
    [...files].sort().map((file) => {
      const { oid, mode } = snapshot.entries.get(file)

      return [file, mode, oid]
    })
  )
}

// A repository adopting operation manifests has no earlier graph. The
// reviewed input set binds this comparison to one exact predecessor.
// It carries no executable definitions and cannot issue a passing result.
export function initialComparison(identity, state, forbidden) {
  const { base, current, effective } = state
  const catalog = 'scripts/ci/operations/catalog.mjs'

  if (base.entries.has(catalog)) {
    return null
  }

  const record = JSON.parse(current.read('scripts/ci/transition.json'))

  assert.ok(current.entries.has(catalog), 'Missing operation catalog')
  assert.equal(identity.base, record.base, 'Unreviewed predecessor')
  assert.equal(
    inventoryKey(base),
    record.inventory,
    'Different predecessor inventory'
  )
  const deleted = new Set(
    effective.filter((file) => !current.entries.has(file))
  )

  assert.equal(
    inventoryKey(base, deleted),
    record.removed,
    'Review changed retirements'
  )
  assert.ok(
    record.successors.length &&
      record.successors.every((f) => current.entries.has(f)),
    'Missing replacement evidence'
  )
  const previous = sourceListings(base.entries.keys(), forbidden)
  const listings = new Map()

  function listingChanged({ path, members }) {
    if (!listings.has(path)) {
      const before = [...(previous.get(path) ?? [])].sort()

      listings.set(path, digest(before) !== digest(members))
    }

    return listings.get(path)
  }

  function kind(tree, folders, file) {
    return (
      tree.entries.get(file)?.mode ??
      (folders.has(file) ? 'directory' : 'missing')
    )
  }

  const changed = new Set(effective)
  const views = new Map()

  function equalView(file, read, build) {
    const key = String(build) + ' ' + file

    if (!views.has(key)) {
      const before = base.entries.get(file)
      const after = current.entries.get(file)

      views.set(
        key,
        Boolean(
          before &&
          after &&
          before.mode === after.mode &&
          moduleManifest(read(base, file), build) ===
            moduleManifest(read(current, file), build)
        )
      )
    }

    return views.get(key)
  }

  return {
    removed: (file) => deleted.has(file),

    affects(operation, read) {
      for (const file of operation.inputs) {
        if (!changed.has(file)) {
          continue
        }

        if (
          !operation.moduleManifests?.includes(file) ||
          !equalView(file, read, bundleView(operation))
        ) {
          return true
        }
      }

      return (
        operation.directories.some(listingChanged) ||
        [...operation.presence, ...operation.absent].some(
          (f) =>
            kind(base, state.previous, f) !== kind(current, state.folders, f)
        )
      )
    }
  }
}
