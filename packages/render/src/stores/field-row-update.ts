import type { RenderStrategyRegistry } from '../registries/render-strategy.js'
import type {
  DirectFieldChange,
  DirectFieldRowsUpdate
} from '../types/render-strategy.js'

/** Resolve once for a homogeneous publication. Group callbacks require
 * explicit membership. A single direct field keeps its ordinary callback. */
export function resolveFieldRowUpdate(
  registry: RenderStrategyRegistry,
  type: string,
  changes: readonly DirectFieldChange[]
): DirectFieldRowsUpdate | undefined {
  const strategy = registry?.get?.(type)

  if (!strategy) {
    return
  }

  if (changes.length !== 1) {
    const group = strategy.directPropertyBatch

    if (
      group?.updateMany &&
      registry.resolveDirectBatch(type, changes) === group.update
    ) {
      return group.updateMany
    }

    return
  }

  const key = changes[0].key
  const update = strategy.updateProperty

  if (
    key === 'children' ||
    !update ||
    !strategy.directPropertyKeys?.includes(key)
  ) {
    return
  }

  return (graphics, rows) => {
    for (let i = 0; i < rows.length; i++) {
      const field = rows[i].changes[0]

      update.call(strategy, graphics[i], key, field.before, field.after)
    }

    return true
  }
}
