import type { Core } from '@asyra/core'
import {
  EntityTypes,
  MIXED_STRING,
  SCENE_TREE_ACTIONS,
  type ComputedAttrs
} from '@asyra/utils'
import { isFillVisible, type BoardValues } from '../domain/model'

const styleFields = [
  'radius',
  'fill',
  'opacity',
  'fillOpacity',
  'border',
  'borderWidth',
  'borderStyle',
  'fontSize',
  'textColor',
  'textAlign',
  'verticalAlign'
] as const satisfies readonly (keyof BoardValues)[]

const geometryFields = ['x', 'y', 'width', 'height', 'rotation'] as const
export const inspectorFields = [
  ...geometryFields,
  ...styleFields,
  'fillVisible'
] as const

export type InspectorField = (typeof inspectorFields)[number]

export function supportsInspectorField(
  selection: InspectorSelection | undefined,
  key: InspectorField
) {
  if (!selection) {
    return false
  }

  if (selection === 'group') {
    return geometryFields.some((field) => field === key)
  }

  return (
    selection !== 'arrow' ||
    (key !== 'fill' && key !== 'fillOpacity' && key !== 'fillVisible')
  )
}

export const SELECTED_GROUP_LAYOUTS = 'selectedGroupLayouts'

export type GroupLayouts = Record<
  string,
  { x: number; y: number; width: number; height: number }
>
export const INSPECTOR_SELECTION = 'inspectorSelection'

export type InspectorSelection = 'group' | 'arrow' | 'object'

export function registerInspectorProperties(core: Core) {
  // Kinds are immutable. Resolve capabilities on membership changes before
  // React mounts fields, even when the board projection is still publishing.
  core.defineUIProperty<InspectorSelection | undefined>(INSPECTOR_SELECTION, {
    defaultValue: undefined,
    triggers: { onSelectionChange: true },

    compute: ({
      selectedIds,
      elements
    }: {
      selectedIds: Set<string>
      elements: (ComputedAttrs & Pick<BoardValues, 'kind'>)[]
    }) => {
      for (const id of selectedIds) {
        if (core.getElementMetadata(id)?.type === EntityTypes.GROUP) {
          return 'group'
        }
      }

      return elements.some((element) => element.kind === 'arrow')
        ? 'arrow'
        : 'object'
    }
  })
  const triggers = {
    action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
    onSelectionChange: true
  }

  // UIContext already tracks nested group layout dependencies. The overlay
  // consumes that same geometric result, independently of stroke/ink bounds.
  core.defineUIProperty<GroupLayouts>(SELECTED_GROUP_LAYOUTS, {
    defaultValue: {},
    aggregate: true,
    triggers: { ...triggers, keys: [...geometryFields] },

    compute: ({ elements }) => {
      const result: GroupLayouts = {}

      if (core.getUIProperty(INSPECTOR_SELECTION) === 'group') {
        for (const { id, x, y, width, height } of elements) {
          if (core.getElementMetadata(id)?.type === EntityTypes.GROUP) {
            result[id] = { x, y, width, height }
          }
        }
      }

      return result
    }
  })
  for (const key of styleFields) {
    core.defineUIProperty<
      BoardValues[typeof key] | typeof MIXED_STRING | undefined
    >(key, {
      defaultValue: undefined,
      aggregate: true,
      triggers: { ...triggers, key }
    })
  }

  // Visibility depends on the color and kind as well as the stored eye flag.
  core.defineUIProperty<boolean | typeof MIXED_STRING | undefined>(
    'fillVisible',
    {
      defaultValue: undefined,
      aggregate: true,
      triggers: { ...triggers, keys: ['fill', 'fillVisible'] },

      compute: ({
        elements
      }: {
        selectedIds: Set<string>
        elements: (ComputedAttrs &
          Pick<BoardValues, 'kind' | 'fill' | 'fillVisible'>)[]
      }) => {
        const first = elements[0]

        if (!first) {
          return undefined
        }

        const visible = isFillVisible(first)

        for (let index = 1; index < elements.length; index++) {
          const item = elements[index]

          if (item && isFillVisible(item) !== visible) {
            return MIXED_STRING
          }
        }

        return visible
      }
    }
  )
}
