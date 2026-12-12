import { MapRegistry } from '@asyra/utils'
import type { RenderStrategy } from '../types/render-strategy.js'

type DirectBatch = NonNullable<RenderStrategy['directPropertyBatch']>
export class RenderStrategyRegistry {
  private readonly groups = new Map<
    string,
    { bits: ReadonlyMap<string, number>; update: DirectBatch['update'] }
  >()

  private strategies = new MapRegistry<string, RenderStrategy>()

  register(type: string, strategy: RenderStrategy): void {
    const batch = strategy.directPropertyBatch
    const bits = batch ? new Map<string, number>() : undefined

    if (batch && bits) {
      // Cap membership at the width of the duplicate check. All other keys
      // keep the ordinary ordered route, including structural updates.
      for (const key of batch.keys) {
        if (bits.size === 32) {
          break
        }

        if (
          key !== 'children' &&
          !bits.has(key) &&
          strategy.directPropertyKeys?.includes(key)
        ) {
          bits.set(key, 1 << bits.size)
        }
      }
    }

    this.strategies.register(type, strategy, {
      duplicateErrorMessage: `Render strategy for "${type}" is already registered`
    })
    if (batch && bits && bits.size > 1) {
      this.groups.set(type, { bits, update: batch.update })
    }
  }

  resolveDirectBatch(type: string, changes: readonly { key: string }[]) {
    const group = this.groups.get(type)

    if (!group || changes.length < 2 || changes.length > group.bits.size) {
      return
    }

    let seen = 0

    for (const { key } of changes) {
      const bit = group.bits.get(key)

      if (!bit || seen & bit) {
        return
      }

      seen |= bit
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
