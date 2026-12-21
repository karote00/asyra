import { PropertyTypes, type PositionData } from '@asyra/utils'
import type { ComputedUpdateBatch } from '@asyra/core'
import core from '../contexts'

interface PositionUpdate {
  elementId: string
  values: Partial<PositionData>
}

export const movementApis = {
  origins(ids: readonly string[]) {
    return core.readElementPropertyValues(ids, PropertyTypes.POSITION, [
      'x',
      'y'
    ])
  },

  preview(updates: ComputedUpdateBatch | readonly PositionUpdate[]) {
    core.updateLocalComputedData(updates)
  },

  commit(updates: PositionUpdate[]) {
    // The displayed point can already equal the requested value. Only Props
    // can decide whether the authored property actually changed.
    core.updateElementProperties(updates)
  }
}
