import type { Core } from '@asyra/core'
import type { ModelProjection } from '../derived-state/model.js'
import type { createMemberCommands } from '../common-apis/members.js'
import { dragPlanePoint } from '../domain/drag.js'
import {
  creationTool,
  type CreationTool,
  type ModelTool
} from '../domain/tools.js'
import type { Member } from '../domain/member.js'
import {
  createResize,
  resizeMember,
  defaultResizeMember,
  objectResizeFrame,
  creationResizePolicy,
  pointerResizeExtents,
  type ResizeSource
} from '../domain/resize.js'
import type { Point } from '../geometry/solids.js'

/** Feature-owned gesture intent; canonical writes remain in the command owner. */
export function modelingGesture(
  core: Core,
  model: ModelProjection,
  commands: ReturnType<typeof createMemberCommands>,
  read: () => {
    tool: ModelTool
    target: Point
    cameraPosition: Point
    ids: readonly string[]
  },
  select: (ids: readonly string[]) => void,
  rayAt: (point: {
    x: number
    y: number
  }) => ReturnType<Core['getSpatialRayAtClientPoint']>,
  preview: (message: string) => void
) {
  let gesture: {
    template?: Member
    resize?: ResizeSource
    signs: Point
    fixed: readonly (number | null)[]
    normal: Point
    offset: number
    start: Point
    positions: Map<string, Point>
    tool?: CreationTool
    created?: string
  } | null = null

  const finish = (commit = false) => {
    if (!gesture) {
      return
    }

    gesture = null
    if (commit) {
      commands.endEdit()
    } else {
      commands.cancelEdit()
    }
  }

  return {
    beginGesture(
      point: { x: number; y: number },
      hitId: string | null,
      plane?: Point
    ) {
      finish()
      const state = read()
      const tool = creationTool(state.tool)
      let offset = 0
      let normal: Point = [0, 1, 0]
      const ray = rayAt(point)
      const positions = new Map<string, Point>()

      if (tool) {
        const direction = state.target.map(
          (value, i) => value - state.cameraPosition[i]
        )
        const length = Math.hypot(...direction)

        if (!(length > 0)) {
          return false
        }

        normal = direction.map((value) => value / length) as unknown as Point
        offset = normal.reduce(
          (sum, value, i) => sum + value * state.target[i],
          0
        )
      }

      if (!tool) {
        const hit = hitId && model.rows.get(hitId)

        if (!hit) {
          return false
        }

        const ids = state.ids.includes(hit.id) ? state.ids : [hit.id]

        for (const id of ids) {
          const row = model.rows.get(id)

          if (row) {
            positions.set(id, row.member.position)
          }
        }

        const surface =
          ray &&
          core.raycastSpatial(ray).find((value) => value.elementId === hit.id)

        if (!surface && !plane) {
          return false
        }

        const anchor = plane ?? surface?.point

        if (!anchor) {
          return false
        }

        const direction = state.target.map(
          (value, i) => value - state.cameraPosition[i]
        )
        const length = Math.hypot(...direction)

        if (!(length > 0)) {
          return false
        }

        normal = direction.map((value) => value / length) as unknown as Point
        offset = normal.reduce((sum, value, i) => sum + value * anchor[i], 0)
        if (!state.ids.includes(hit.id)) {
          select(ids)
        }
      }

      const start = dragPlanePoint(ray, normal, offset)

      if (!start) {
        if (tool) {
          preview('The pointer ray does not intersect the construction plane.')
        }

        return false
      }

      commands.beginEdit()
      gesture = {
        normal,
        offset,
        start,
        positions,
        signs: [1, 1, 1],
        fixed: [null, null, null],
        tool: tool?.id,
        template: tool?.member
      }

      if (tool) {
        try {
          gesture.resize = createResize(
            tool.member,
            model.preparation.prepare(tool.member).shape,
            start,
            objectResizeFrame(tool.member)
          )
          const policy = creationResizePolicy(gesture.resize, normal)

          gesture.fixed = policy.fixed
          gesture.created = commands.add([
            resizeMember(gesture.resize, [0.1, 0.1, 0.1])
          ])[0]
          select([gesture.created])
        } catch (error) {
          finish()
          throw error
        }
      }

      return true
    },

    updateGesture(point: { x: number; y: number }, click = false) {
      const g = gesture

      if (!g) {
        return
      }

      const end = dragPlanePoint(rayAt(point), g.normal, g.offset)

      if (!end) {
        if (g.tool) {
          preview('The pointer ray does not intersect the construction plane.')
        }

        finish()

        return
      }

      try {
        if (g.tool) {
          if (!g.resize) {
            throw new Error('Missing creation source')
          }

          const sizing = pointerResizeExtents(g.resize, end, g.signs, g.fixed)

          g.signs = sizing.signs

          const member = click
            ? defaultResizeMember(g.resize)
            : resizeMember(g.resize, sizing.extents)

          if (g.created) {
            commands.edit(g.created, {
              position: member.position,
              deformation: member.deformation
            })
          } else {
            g.created = commands.add([member])[0]
            select([g.created])
          }
        } else {
          commands.move(
            new Map(
              [...g.positions].map(([id, position]) => [
                id,
                position.map(
                  (v, i) => v + end[i] - g.start[i]
                ) as unknown as Point
              ])
            )
          )
        }
      } catch (error) {
        finish()
        throw error
      }
    },

    hasCreationPoint() {
      return Boolean(gesture?.tool)
    },

    createdId() {
      return gesture?.created
    },

    finishGesture: finish
  }
}
