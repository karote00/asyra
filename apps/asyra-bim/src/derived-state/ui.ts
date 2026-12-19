import {
  coordinateKeys,
  type MemberCoordinates
} from '../domain/member-properties.js'
import type { Core } from '@asyra/core'
import { fillKeys, fillValue, type FillFields } from '../domain/fill.js'
import { MIXED_STRING, SCENE_TREE_ACTIONS } from '@asyra/utils'
import { MemberKeys, type Member } from '../domain/member.js'
import { groupCenter } from '../render-layers/member-geometry.js'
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
  group?: boolean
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
  type Presented = Omit<Member, 'position' | 'fill'> &
    MemberCoordinates &
    FillFields

  const members = (context: ComputeContext) =>
    context.elements as unknown as (Presented & { id: string })[]

  const groupLayout = () =>
    core.getUIProperty<InspectorLayout>(ViewKeys.inspectorLayout)?.group

  const first = (context: ComputeContext) =>
    groupLayout() ? undefined : members(context)[0]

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

      compute: (context) => (groupLayout() ? '' : aggregate(context, read))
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
  core.defineUIProperty(ViewKeys.movementTargets, {
    defaultValue: [] as string[],
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
      onSelectionChange: true
    },

    compute: ({ elements }) => elements.map(({ id }) => id)
  })
  core.defineUIProperty<Record<string, unknown> | null>(
    ViewKeys.inspectorGeometry,
    {
      defaultValue: null,
      aggregate: true,
      triggers: { action, key: 'geometry', onSelectionChange: true },

      // A nested control needs its current field on the first layout render.
      // Covered descendants contribute to movement, never to group dimensions.
      compute: (context) => {
        const owner = members(context)[0]

        return owner &&
          context.selectedIds.size === 1 &&
          context.selectedIds.has(owner.id)
          ? (owner.geometry as unknown as Record<string, unknown>)
          : null
      }
    }
  )
  core.defineUIProperty<InspectorLayout>(ViewKeys.inspectorLayout, {
    defaultValue: { ids: [], dimensions: 'none', geometryFields: [] },
    aggregate: true,
    triggers: {
      action,
      keys: ['geometry', 'scale', 'role'],
      onSelectionChange: true
    },

    compute: (context) => {
      const ids = [...context.selectedIds]
      const tree = core.getUIProperty<ElementViewMap>(ViewKeys.tree)

      if (ids.some((id) => tree?.[id]?.type === MemberKeys.group)) {
        return { ids, group: true, dimensions: 'none', geometryFields: [] }
      }

      const member = members(context)[0]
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
      triggers: { action, keys: [...fillKeys], onSelectionChange: true },

      compute: (context) => {
        const value = first(context)

        return value ? fillValue(value.fillColor, value.fillOpacity) : null
      }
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
    const key = coordinateKeys[axis]

    core.defineUIProperty<string | number>(
      inspectorFieldKey(`position-${axis}`),
      {
        defaultValue: '',
        aggregate: true,
        triggers: {
          action,
          keys: [key, 'geometry', 'scale', 'rotation'],
          onSelectionChange: true
        },

        compute: (context) => {
          if (!groupLayout()) {
            return aggregate(context, (member) => member[key])
          }

          // Groups own hierarchy, not a second stored transform. Their pivot is
          // the center of their current world bounds. Compare selected roots only.
          let value: number | undefined

          // Compare selected leaves in the retained UI inputs first. A mixed
          // axis cannot be made uniform by adding a group's pivot.
          const groups = model.groupExtents
          const onlyGroups =
            groups &&
            groups.size === context.selectedIds.size &&
            [...context.selectedIds].every((id) => groups.has(id))

          if (context.selectedIds.size > 1 && !onlyGroups) {
            for (const member of members(context)) {
              if (!context.selectedIds.has(member.id)) {
                continue
              }

              const next = member[key]

              if (value !== undefined && value !== next) {
                return MIXED_STRING
              }

              value = next
            }
          }

          for (const id of context.selectedIds) {
            if (!model.hierarchy.rows.get(id)?.group) {
              continue
            }

            const next = groupCenter(model, id, axis)

            if (next === undefined) {
              return ''
            }

            if (value !== undefined && value !== next) {
              return MIXED_STRING
            }

            value = next
          }

          return value ?? ''
        }
      }
    )
    defineField(
      `rotation-${axis}`,
      'rotation',
      (member) => rotationDegrees(member.rotation)[axis]
    )
  }

  defineField('fill-color', 'fillColor', (member) => member.fillColor)
  defineField(
    'fill-opacity',
    'fillOpacity',
    (member) => member.fillOpacity * 100
  )
  defineField('role', 'role', (member) => member.role)
}
