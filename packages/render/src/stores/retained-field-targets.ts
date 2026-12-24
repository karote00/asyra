import type { DataTypes } from '@asyra/utils'
import type { FieldUpdateBatch } from '../types/render-strategy.js'

type Fields = Record<string, DataTypes>
interface Target {
  computedDataSnapshot: Fields
  renderDataSnapshot: object
}

/** Record identities belong to one admitted order. Samples are never retained. */
export class RetainedFieldTargets {
  private readonly computed: Fields[] = []

  private readonly rendered: Fields[] = []

  constructor(entries: readonly Target[]) {
    for (const entry of entries) {
      this.computed.push(entry.computedDataSnapshot)
      this.rendered.push(entry.renderDataSnapshot as Fields)
    }
  }

  write({ keys, after }: FieldUpdateBatch, reverse: boolean) {
    const { computed, rendered } = this
    const size = computed.length

    for (let i = 0; i < size; i++) {
      const target = reverse ? size - 1 - i : i
      const source = computed[target]
      const output = rendered[target]

      for (let j = 0; j < keys.length; j++) {
        const key = keys[j]

        source[key] = output[key] = after[j][i]
      }
    }
  }
}
