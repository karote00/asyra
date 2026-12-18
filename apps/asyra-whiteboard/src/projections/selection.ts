import type { Core } from '@asyra/core'

// The same immutable Preset selection may be observed by the overlay,
// controller and SDK. Materialize their ordered array only once.
const snapshots = new WeakMap<ReadonlySet<string>, readonly string[]>()

export function createSelectionView(core: Core) {
  const source = core.getUIPropertySubject<Set<string>>('elementSelection')

  if (!source) {
    throw new Error('Selection UI property is required')
  }

  return {
    membership: () => source.getValue(),

    getValue() {
      const current = source.getValue()

      let ids = snapshots.get(current)

      if (!ids) {
        ids = Array.from(current)
        snapshots.set(current, ids)
      }

      return ids
    },

    subscribe: (notify: () => void) => source.subscribe(notify)
  }
}
