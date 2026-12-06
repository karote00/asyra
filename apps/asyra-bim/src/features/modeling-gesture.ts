import type { Core } from '@asyra/core'
import type { ModelProjection } from '../derived-state/model.js'
import type { createMemberCommands } from '../common-apis/members.js'
import { dragPlanePoint, draggedMember, workPlaneAxis } from '../domain/drag.js'
import {
  creationTool,
  type CameraView,
  type CreationTool,
  type ModelTool
} from '../domain/tools.js'
import type { Point } from '../geometry/solids.js'

/** Feature-owned gesture intent; canonical writes remain in the command owner. */
export function modelingGesture(
  core: Core,
  model: ModelProjection,
  commands: ReturnType<typeof createMemberCommands>,
  read: () => {
    tool: ModelTool
    view: CameraView
    target: Point
    cameraPosition: Point
    ids: readonly string[]
  },
  select: (ids: readonly string[]) => void
) {
  let gesture: {
    axis: number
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
    beginGesture(point: { x: number; y: number }, hitId: string | null) {
      finish()
      const state = read()
      const tool = creationTool(state.tool)
      const axis = workPlaneAxis(state.view)
      let offset = state.target[axis]
      let normal: Point = [0, 0, 0].map((_, i) =>
        i === axis ? 1 : 0
      ) as unknown as Point
      const ray = core.getSpatialRayAtClientPoint(point)
      const positions = new Map<string, Point>()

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

        if (!surface) {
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
        offset = normal.reduce(
          (sum, value, i) => sum + value * surface.point[i],
          0
        )
        select(ids)
      } else if (ray) {
        const surface = core.raycastSpatial(ray)[0]

        offset = (surface?.point ?? state.target)[axis]
      }

      const start = dragPlanePoint(ray, normal, offset)

      if (!start) {
        return false
      }

      commands.beginEdit()
      gesture = { axis, normal, offset, start, positions, tool: tool?.id }

      return true
    },

    updateGesture(point: { x: number; y: number }) {
      const g = gesture

      if (!g) {
        return
      }

      const end = dragPlanePoint(
        core.getSpatialRayAtClientPoint(point),
        g.normal,
        g.offset
      )

      if (!end) {
        return
      }

      try {
        if (g.tool) {
          const member = draggedMember(g.tool, g.start, end, g.axis)

          if (g.created) {
            commands.edit(g.created, member)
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

    finishGesture: finish
  }
}
