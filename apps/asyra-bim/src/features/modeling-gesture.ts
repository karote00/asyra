import type { Core } from '@asyra/core'
import type { ModelProjection } from '../derived-state/model.js'
import type { createMemberCommands } from '../common-apis/members.js'
import { dragPoint, draggedMember, workPlaneAxis } from '../domain/drag.js'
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
    ids: readonly string[]
  },
  select: (ids: readonly string[]) => void
) {
  let gesture: {
    axis: number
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
      let offset = axis === 1 ? 0 : state.target[axis]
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

        offset = hit.member.position[axis]
        select(ids)
      }

      const start = dragPoint(
        core.getSpatialRayAtClientPoint(point),
        axis,
        offset
      )

      if (!start) {
        return false
      }

      commands.beginEdit()
      gesture = { axis, offset, start, positions, tool: tool?.id }

      return true
    },

    updateGesture(point: { x: number; y: number }) {
      const g = gesture

      if (!g) {
        return
      }

      const end = dragPoint(
        core.getSpatialRayAtClientPoint(point),
        g.axis,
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
