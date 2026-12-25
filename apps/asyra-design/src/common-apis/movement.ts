import { PropertyTypes, type PositionData } from '@asyra/utils'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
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

  commit(ids: readonly string[], keys: readonly ('x' | 'y')[]) {
    core.syncComputedToProperty(ids, keys)
  }
}
