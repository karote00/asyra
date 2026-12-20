import { PropertyTypes, type PositionData } from '@asyra/utils'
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
  // Resolve only the position owner once for the lifetime of this gesture.
  targets(ids: string[]): MovementTarget[] {
    const [xs, ys] = core.readElementPropertyValues(
      ids,
      PropertyTypes.POSITION,
      ['x', 'y']
    )

    return ids.map((elementId, index) => {
      const x = xs[index],
        y = ys[index]
      const view = core.getElementComputedReader(elementId)
      const shownX = view?.get('x'),
        shownY = view?.get('y')

      if (
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        typeof shownX !== 'number' ||
        typeof shownY !== 'number'
      ) {
        throw new Error('Missing move target position')
      }

      const authored = { x, y }

      return {
        elementId,
        authored,
        presented:
          shownX === x && shownY === y ? authored : { x: shownX, y: shownY }
      }
    })
  },

  preview(updates: PositionUpdate[]) {
    core.updateLocalComputedData(updates)
  },

  commit(updates: PositionUpdate[]) {
    // The displayed point can already equal the requested value. Only Props
    // can decide whether the authored property actually changed.
    core.updateElementProperties(updates)
  }
}
