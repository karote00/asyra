import { MapRegistry } from '@asyra/utils'
import type { RenderStrategy } from '../types/render-strategy.js'

type DirectBatch = NonNullable<RenderStrategy['directPropertyBatch']>
export class RenderStrategyRegistry {
  private readonly groups = new Map<
    string,
    { keys: ReadonlySet<string>; update: DirectBatch['update'] }
  >()

  private strategies = new MapRegistry<string, RenderStrategy>()

  register(type: string, strategy: RenderStrategy): void {
    const batch = strategy.directPropertyBatch
    const keys = new Set(
      batch?.keys.filter(
        (key) =>
          key !== 'children' && strategy.directPropertyKeys?.includes(key)
      )
    )

    this.strategies.register(type, strategy, {
      duplicateErrorMessage: `Render strategy for "${type}" is already registered`
    })
    if (batch && keys.size) {
      this.groups.set(type, { keys, update: batch.update })
    }
  }

  resolveDirectBatch(type: string, changes: readonly { key: string }[]) {
    const group = this.groups.get(type)

    if (!group || !changes.length || changes.length > group.keys.size) {
      return
    }

    const seen = new Set<string>()

    for (const { key } of changes) {
      if (!group.keys.has(key) || seen.has(key)) {
        return
      }

      seen.add(key)
    }

    return group.update
  }

  unregister(type: string): boolean {
    this.groups.delete(type)

    return this.strategies.delete(type)
  }

  get(type: string): RenderStrategy | undefined {
    return this.strategies.get(type)
  }

  has(type: string): boolean {
    return this.strategies.has(type)
  }

  supportsDirectProperty(type: string, key: string): boolean {
    return (
      this.strategies
        .get(type)
        ?.directPropertyKeys?.some((propertyKey) => propertyKey === key) ===
      true
    )
  }
}

export const renderStrategyRegistry = new RenderStrategyRegistry()

export default renderStrategyRegistry
