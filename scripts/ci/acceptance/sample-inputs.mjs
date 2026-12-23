import assert from 'node:assert/strict'

// Keep only the immutable edit fixture across requests. Each planner and
// worker owns a new object cache, using the engine under measurement.
export function sampleInputs(trees, entries, file) {
  const { gitSnapshot, gitBytes, applyLocalChanges, blobId } = trees
  const { mode, oid } = entries.get(file)
  const original = gitSnapshot(entries).bytes(file)

  function change(edit) {
    const append = Buffer.from('\n// Source validation sample ' + edit + '\n')

    return {
      bytes: Buffer.concat([original, append]),
      mode,
      patch: blobId(append, oid.length)
    }
  }

  function reader(rows) {
    const counts = { calls: 0, objects: 0, bytes: 0 }
    const base = gitSnapshot(rows, {
      git(...args) {
        counts.calls++

        return gitBytes(...args)
      },

      observe({ bytes }) {
        counts.objects++
        counts.bytes += bytes
      }
    })

    return { base, counts }
  }

  function overlay(base, edit) {
    return applyLocalChanges(base, [file], () => edit)
  }

  return {
    change,
    source: { mode, oid },

    scenario(baseEdit, edit) {
      const { base, counts } = reader(entries)

      return {
        base: baseEdit ? overlay(base, change(baseEdit)) : base,
        current: overlay(base, edit),
        counts
      }
    },

    worker(selected, edit) {
      const rows = new Map(Object.entries(selected))
      const { base, counts } = reader(rows)

      if (rows.has(file)) {
        assert.equal(rows.get(file).oid, blobId(edit.bytes, oid.length))
        assert.equal(rows.get(file).mode, edit.mode)
      }

      const snapshot = rows.has(file) ? overlay(base, edit) : base

      return {
        source: snapshot.bytes,

        prefetch: (files) => snapshot.prefetch([...files]),

        counts
      }
    }
  }
}
