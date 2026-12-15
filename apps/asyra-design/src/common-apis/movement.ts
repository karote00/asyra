import {
  PropertyTypes,
  type EVENT_OPTIONS,
  type PositionData
} from '@asyra/utils'
import { getActiveCollaborationHandle } from '../collaboration/session-observation'
import core from '../contexts'

export interface MovementTarget {
  readonly elementId: string
  readonly authored: PositionData
  readonly presented: PositionData
}

interface PositionUpdate {
  elementId: string
  values: Partial<PositionData>
}

export const movementApis = {
  observeSharedDelivery: (activate: () => void) =>
    getActiveCollaborationHandle()?.observeSharedDelivery(activate),

  // Resolve only the position owner once for the lifetime of this gesture.
  targets(ids: string[]): MovementTarget[] {
    const positions = core.readElementPropertyTargets(
      ids.map((elementId) => ({
        elementId,
        propertyName: PropertyTypes.POSITION,
        path: []
      }))
    )

    return positions.map(({ effective }, index) => {
      const elementId = ids[index]
      const { x, y } = effective
      const view = core.getElementComputedData(elementId, ['x', 'y'])

      if (
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        typeof view?.x !== 'number' ||
        typeof view.y !== 'number'
      ) {
        throw new Error('Missing move target position')
      }

      const authored = { x, y }

      return {
        elementId,
        authored,
        presented:
          view.x === x && view.y === y ? authored : { x: view.x, y: view.y }
      }
    })
  },

  preview(updates: PositionUpdate[]) {
    core.updateLocalComputedData(updates)
  },

  commit(updates: PositionUpdate[], options?: EVENT_OPTIONS) {
    // The displayed point can already equal the requested value. Only Props
    // can decide whether the authored property actually changed.
    core.updateElementProperties(updates, options)
  }
}
