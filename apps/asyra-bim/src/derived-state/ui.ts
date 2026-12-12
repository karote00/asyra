import {
  coordinateKeys,
  type MemberCoordinates
} from '../domain/member-properties.js'
import type { Core } from '@asyra/core'
import { MIXED_STRING, SCENE_TREE_ACTIONS } from '@asyra/utils'
import { type Member } from '../domain/member.js'
import { rotationDegrees } from '../domain/rotation.js'
import { isIdentityScale } from '../geometry/scale.js'
import { ViewKeys } from '../init/view-keys.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'

export interface InspectorValue extends Record<string, unknown> {
  value: string
  mixed: boolean
}
export interface GeometryField {
  path: string[]
  label: string
  unit: string
}
export interface InspectorLayout extends Record<string, unknown> {
  ids: string[]
  dimensions: 'geometry' | 'extent' | 'none'
  geometryFields: GeometryField[]
}
export interface ElementView {
  id: string
  name: string
  type: string
  parentId?: string
  children?: string[]
  lock?: boolean
  visible?: boolean
}
export type ElementViewMap = Record<string, ElementView>

export const inspectorFieldKey = (name: string) => `model.inspector.${name}`

type ComputeContext = Parameters<
  NonNullable<Parameters<Core['defineUIProperty']>[1]['compute']>
>[0]
const action = SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA

/** Product definitions only. Preset/UI Context own dispatch and subscriptions. */
export function registerModelUI(core: Core, model: MemberGeometry) {
  type Presented = Omit<Member, 'position'> & MemberCoordinates

  const members = (context: ComputeContext) =>
    context.elements as unknown as (Presented & { id: string })[]

  const first = (context: ComputeContext) => members(context)[0]

  const aggregate = (
    context: ComputeContext,
    read: (member: Presented) => number | string
  ): number | string => {
    let value: number | string | undefined

    for (const member of members(context)) {
      const next = read(member)

      if (value === undefined) {
        value = next
      } else if (next !== value) {
        return MIXED_STRING
      }
    }

    return value ?? ''
  }

  const defineField = (
    name: string,
    key: keyof Presented,
    read: (member: Presented) => string | number
  ) =>
    core.defineUIProperty<string | number>(inspectorFieldKey(name), {
      defaultValue: '',
      aggregate: true,
      triggers: { action, key, onSelectionChange: true },

      compute: (context) => aggregate(context, read)
    })

  core.defineUIProperty(ViewKeys.selectedIds, {
    defaultValue: [] as string[],
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      onSelectionChange: true
    },

    compute: ({ selectedIds }) => [...selectedIds]
  })
  core.defineUIProperty<string | null>(ViewKeys.selected, {
    defaultValue: null,
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      onSelectionChange: true
    },

    compute: ({ selectedIds }) =>
      selectedIds.size === 1 ? [...selectedIds][0] : null
  })
  core.defineUIProperty(ViewKeys.selectedMembers, {
    defaultValue: [] as string[],
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      onSelectionChange: true
    },

    compute: ({ elements }) => elements.map(({ id }) => id)
  })
  core.defineUIProperty<InspectorLayout>(ViewKeys.inspectorLayout, {
    defaultValue: { ids: [], dimensions: 'none', geometryFields: [] },
    aggregate: true,
    triggers: {
      action,
      keys: ['geometry', 'scale', 'role'],
      onSelectionChange: true
    },

    compute: (context) => {
      const ids = core.getUIProperty<string[]>(ViewKeys.selectedMembers) ?? []
      const member = first(context)
      const geometryFields: GeometryField[] = []
      let dimensions: InspectorLayout['dimensions'] = 'none'

      if (member) {
        if (
          !isIdentityScale(member.scale) ||
          member.geometry.kind === 'affine-solid'
        ) {
          dimensions = 'extent'
        } else if (ids.length === 1) {
          dimensions = 'geometry'

          const visit = (value: unknown, path: string[], label: string) => {
            if (typeof value === 'number') {
              geometryFields.push({
                path,
                label,
                unit: ['profile', 'cornerRatio'].includes(path[0]) ? '' : 'm'
              })
            } else if (value && typeof value === 'object') {
              for (const [part, child] of Object.entries(value)) {
                visit(
                  child,
                  [...path, part],
                  `${label} ${Array.isArray(value) ? Number(part) + 1 : part}`
                )
              }
            }
          }

          for (const [key, value] of Object.entries(member.geometry)) {
            if (key === 'kind') {
              continue
            }

            const label =
              member.role === 'beam' && key === 'height'
                ? 'Length'
                : key
                    .replace(/([A-Z])/g, ' $1')
                    .replace(/^./, (c) => c.toUpperCase())

            visit(value, [key], label)
          }
        }
      }

      return { ids, dimensions, geometryFields }
    }
  })
  core.defineUIProperty(ViewKeys.inspectorLocked, {
    defaultValue: false,
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      onSelectionChange: true
    },

    compute: ({ elements }) => {
      const rows = core.getUIProperty<ElementViewMap>(ViewKeys.tree)

      return elements.some(({ id }) => {
        let row = rows?.[id]

        while (row) {
          if (row.lock) {
            return true
          }

          row = row.parentId ? rows?.[row.parentId] : undefined
        }

        return false
      })
    }
  })
  core.defineUIProperty<Record<string, unknown> | null>(
    ViewKeys.inspectorFill,
    {
      defaultValue: null,
      aggregate: true,
      triggers: { action, key: 'fill', onSelectionChange: true },

      compute: (context) => first(context)?.fill ?? null
    }
  )
  core.defineUIProperty<Record<string, unknown> | null>(
    ViewKeys.inspectorGeometry,
    {
      defaultValue: null,
      aggregate: true,
      triggers: { action, key: 'geometry', onSelectionChange: true },

      compute: (context) =>
        (first(context)?.geometry as unknown as Record<string, unknown>) ?? null
    }
  )
  core.defineUIProperty<Record<string, number | string>>(
    ViewKeys.inspectorExtents,
    {
      defaultValue: {},
      aggregate: true,
      triggers: {
        action,
        keys: ['geometry', 'scale'],
        onSelectionChange: true
      },

      compute: (context) => {
        const member = first(context)

        if (
          !member ||
          (isIdentityScale(member.scale) &&
            member.geometry.kind !== 'affine-solid')
        ) {
          return {}
        }

        const extents: Record<string, number | string> = {}

        for (const member of members(context)) {
          const size = model.readObjectExtents(member.id, member)

          size.forEach((value, axis) => {
            extents[axis] =
              extents[axis] === undefined || extents[axis] === value
                ? value
                : MIXED_STRING
          })
          if (Object.values(extents).every((value) => value === MIXED_STRING)) {
            break
          }
        }

        return extents
      }
    }
  )
  for (let axis = 0; axis < 3; axis++) {
    defineField(
      `position-${axis}`,
      coordinateKeys[axis],
      (member) => member[coordinateKeys[axis]]
    )
    defineField(
      `rotation-${axis}`,
      'rotation',
      (member) => rotationDegrees(member.rotation)[axis]
    )
  }

  defineField('fill-color', 'fill', (member) => member.fill.color)
  defineField('fill-opacity', 'fill', (member) => member.fill.opacity * 100)
  defineField('role', 'role', (member) => member.role)
}
