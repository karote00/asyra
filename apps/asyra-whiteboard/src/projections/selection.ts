import type { Core } from '@asyra/core'

// One stable array per Core selection revision for controller and SDK readers.
export function createSelectionView(core: Core) {
  const source = core.getUIPropertySubject<Set<string>>('elementSelection')

  if (!source) {
    throw new Error('Selection UI property is required')
  }

  let membership = source.getValue()
  let ids: readonly string[] = Array.from(membership)

  return {
    getValue() {
      const current = source.getValue()

      if (current !== membership) {
        membership = current
        ids = Array.from(current)
      }

      return ids
    },

    subscribe: (notify: () => void) => source.subscribe(notify)
  }
}
