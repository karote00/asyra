import { coordinateKeys } from '../domain/member-properties.js'
import type { Core } from '@asyra/core'
import { FillKinds, parseColor, rgbaToHex } from '@asyra/utils'
import type { Geometry, Member, MemberPropertyField } from '../domain/member.js'
import { rotationDegrees, rotationFromDegrees } from '../domain/rotation.js'
import {
  createResize,
  objectResizeFrame,
  resizeValues
} from '../domain/resize.js'
import type { Point } from '../geometry/solids.js'
import {
  groupCenter,
  type MemberGeometry
} from '../render-layers/member-geometry.js'
import type { createMemberCommands } from './members.js'
import { readMemberSource } from './member-source.js'

export type MemberField =
  | { property: 'position'; axis: number }
  | { property: 'rotation' | 'scale'; axis: number }
  | { property: 'geometry'; path: readonly string[] }
  | { property: 'fill'; key: 'color' | 'opacity' }
  | { property: 'role' }

/** Construct the changed geometry value; untouched branches retain their identity. */
function replaceNumber(
  value: unknown,
  path: readonly string[],
  next: number,
  depth = 0
): unknown {
  if (depth === path.length) {
    if (typeof value !== 'number') {
      throw new Error('Expected a numeric geometry field')
    }

    return next
  }

  const key = path[depth]

  if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) {
    throw new Error('Geometry field is unavailable')
  }

  const record = value as Record<string, unknown>
  const updated = replaceNumber(record[key], path, next, depth + 1)

  if (Array.isArray(value)) {
    const result = value.slice()

    result[Number(key)] = updated

    return result
  }

  return { ...record, [key]: updated }
}

/** UI submits field intent; Framework owns mutation, publication and history. */
export function createPropertyCommands(
  core: Core,
  model: MemberGeometry,
  commands: Pick<ReturnType<typeof createMemberCommands>, 'editMany'>
) {
  return {
    editFill(
      ids: readonly string[],
      input: { color: string; opacity: number }
    ) {
      const color = parseColor(input.color, { allowBrowser: true })

      if (!color) {
        return
      }

      const fill = {
        kind: FillKinds.SOLID,
        color: rgbaToHex(color),
        opacity: input.opacity
      }

      commands.editMany(ids.map((id) => ({ id, values: { fill } })))
    },

    editField(ids: readonly string[], field: MemberField, text: string) {
      if (!text.trim()) {
        throw new Error('A value is required')
      }

      if (
        'axis' in field &&
        (!Number.isInteger(field.axis) || field.axis < 0 || field.axis > 2)
      ) {
        throw new Error('Invalid property axis')
      }

      const numeric =
        field.property !== 'role' &&
        !(field.property === 'fill' && field.key === 'color')
      const value = Number(text)

      if (numeric && !Number.isFinite(value)) {
        throw new Error('A finite value is required')
      }

      if (field.property === 'position') {
        const axis = coordinateKeys[field.axis]

        const updates = ids.flatMap((id) => {
          const row = model.hierarchy.rows.get(id)

          if (!row?.group) {
            return [{ id, values: { [axis]: value } }]
          }

          const center = groupCenter(model, id, field.axis)

          if (center === undefined) {
            throw new Error('An empty group has no position')
          }

          const offset = value - center

          if (!offset) {
            return []
          }

          const positions = readMemberSource(core, row.members, ['position'])

          return row.members.map((child) => {
            const member = positions.get(child)

            if (!member) {
              throw new Error('Missing group member position')
            }

            return {
              id: child,
              values: { [axis]: member.position[field.axis] + offset }
            }
          })
        })

        return commands.editMany(updates)
      }

      let fields: readonly MemberPropertyField[] =
        field.property === 'scale'
          ? ['position', 'rotation', 'scale', 'geometry']
          : [field.property]

      if (field.property === 'role') {
        fields = []
      }

      const sources = fields.length
        ? readMemberSource(core, ids, fields)
        : undefined

      commands.editMany(
        ids.map((id) => {
          if (!model.rows.has(id)) {
            throw new Error('Member is unavailable')
          }

          const source = sources?.get(id)
          let values: Partial<Member>

          if (field.property === 'role') {
            values = { role: text }
          } else {
            if (!source) {
              throw new Error('Member source is unavailable')
            }

            switch (field.property) {
              case 'rotation': {
                const angles = rotationDegrees(source.rotation)

                angles[field.axis] = value
                values = { rotation: rotationFromDegrees(angles) }
                break
              }

              case 'fill': {
                const color = text.startsWith('#') ? text : `#${text}`

                values = {
                  fill: {
                    ...source.fill,
                    [field.key]: field.key === 'opacity' ? value / 100 : color
                  }
                }
                break
              }

              case 'geometry':
                values = {
                  geometry: replaceNumber(
                    source.geometry,
                    field.path,
                    value
                  ) as Geometry
                }
                break
              case 'scale': {
                const current = createResize(
                  source,
                  model.preparation.prepare(source).shape,
                  source.position,
                  objectResizeFrame(source)
                )
                const size = current.size.map((v, i) =>
                  i === field.axis ? value : v
                ) as unknown as Point
                const anchor = source.position.map(
                  (v, i) =>
                    v +
                    current.frame.reduce(
                      (offset, direction, j) =>
                        offset + direction[i] * current.min[j],
                      0
                    )
                ) as unknown as Point

                values = resizeValues({ ...current, anchor }, size)
                break
              }
            }
          }

          return { id, values }
        })
      )
    }
  }
}
