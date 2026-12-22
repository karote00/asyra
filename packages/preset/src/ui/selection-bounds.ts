import { SCENE_TREE_ACTIONS } from '@asyra/utils'
import type { PropertyRegistration } from '@asyra/ui-context'
import {
  measurePlanarBounds,
  type GroupBounds,
  type PlanarBasis
} from '../planar-bounds.js'

export const selectionBoundsKey = 'selectionBounds'
export const layoutKeys = ['x', 'y', 'width', 'height'] as const
const geometryKeys = [
  ...layoutKeys,
  'scaleX',
  'scaleY',
  'rotation',
  'skewX',
  'skewY'
]
export const transforms = new Set(geometryKeys)

export type SelectionBounds = ReturnType<typeof measurePlanarBounds>

// One binding per live input. A new selection or hierarchy refresh replaces
// the basis without copying computed fields into another editable record.
export function createSelectionBounds() {
  const bases = new WeakMap<GroupBounds, PlanarBasis>()

  const basisFor = (input: GroupBounds) => bases.get(input)

  const property: PropertyRegistration<SelectionBounds> = {
    defaultValue: null,
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
      keys: [...geometryKeys, selectionBoundsKey],
      onSelectionChange: true
    },

    compute: ({ elements }) =>
      elements.length ? measurePlanarBounds(elements, basisFor) : null
  }

  return {
    property,

    bind(input: GroupBounds, basis: PlanarBasis) {
      bases.set(input, basis)
    }
  }
}

export type BindSelectionBasis = ReturnType<
  typeof createSelectionBounds
>['bind']
