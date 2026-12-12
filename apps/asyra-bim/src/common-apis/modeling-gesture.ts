import type { Core } from '@asyra/core'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import type { createMemberCommands, MemberPositionUpdate } from './members.js'
import { readMemberSource } from './member-source.js'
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

export interface ModelingState {
  template?: Member
  resize?: ResizeSource
  signs: Point
  fixed: readonly (number | null)[]
  normal: Point
  offset: number
  start: Point
  latest: Point
  positions: Map<string, Point>
  tool?: CreationTool
  created?: string
}

/** Domain interpretation only; Framework session handlers own operation state. */
export function modelingOperation(
  core: Core,
  model: MemberGeometry,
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
  return {
    beginGesture(
      point: { x: number; y: number },
      hitId: string | null,
      plane?: Point
    ): ModelingState | null {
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
          return null
        }

        normal = direction.map((value) => value / length) as unknown as Point
        offset = normal.reduce(
          (sum, value, i) => sum + value * state.target[i],
          0
        )
      }

      if (!tool) {
        if (!hitId || !model.rows.has(hitId)) {
          return null
        }

        const ids = state.ids.includes(hitId) ? state.ids : [hitId]

        for (const [id, member] of readMemberSource(core, ids, ['position'])) {
          positions.set(id, member.position)
        }

        const anchor =
          plane ??
          (ray &&
            core.raycastSpatial(ray).find((value) => value.elementId === hitId)
              ?.point)

        if (!anchor) {
          return null
        }

        const direction = state.target.map(
          (value, i) => value - state.cameraPosition[i]
        )
        const length = Math.hypot(...direction)

        if (!(length > 0)) {
          return null
        }

        normal = direction.map((value) => value / length) as unknown as Point
        offset = normal.reduce((sum, value, i) => sum + value * anchor[i], 0)
        if (!state.ids.includes(hitId)) {
          select(ids)
        }
      }

      const start = dragPlanePoint(ray, normal, offset)

      if (!start) {
        if (tool) {
          preview('The pointer ray does not intersect the construction plane.')
        }

        return null
      }

      core.configureSharedDeliverySequence({
        mode: 'atomic',
        batchPublications: false,
        slices: []
      })
      const gesture: ModelingState = {
        normal,
        offset,
        start,
        latest: start,
        positions,
        signs: [1, 1, 1],
        fixed: [null, null, null],
        tool: tool?.id,
        template: tool?.member
      }

      if (tool) {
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
      }

      return gesture
    },

    updateGesture(
      g: ModelingState,
      point: { x: number; y: number },
      click = false
    ) {
      const end = dragPlanePoint(rayAt(point), g.normal, g.offset)

      if (!end) {
        if (g.tool) {
          preview('The pointer ray does not intersect the construction plane.')
        }

        throw new Error('The pointer ray does not intersect the gesture plane')
      }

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
          commands.edit(
            g.created,
            {
              position: member.position,
              scale: member.scale
            },
            {
              sharedDelivery: 'immediate',
              history: { mode: 'replace-latest', key: 'model.create:resize' }
            }
          )
        } else {
          g.created = commands.add([member])[0]
          select([g.created])
        }
      } else {
        if (end.every((value, axis) => value === g.latest[axis])) {
          return
        }

        const dx = end[0] - g.start[0],
          dy = end[1] - g.start[1],
          dz = end[2] - g.start[2]
        const updates: MemberPositionUpdate[] = []

        const moveX = end[0] !== g.latest[0],
          moveY = end[1] !== g.latest[1],
          moveZ = end[2] !== g.latest[2]

        g.positions.forEach((position, elementId) => {
          const values: MemberPositionUpdate['values'] = {}

          if (moveX) {
            values.x = position[0] + dx
          }

          if (moveY) {
            values.y = position[1] + dy
          }

          if (moveZ) {
            values.z = position[2] + dz
          }

          updates.push({ elementId, values })
        })
        commands.move(updates)
        g.latest = end
      }
    }
  }
}
