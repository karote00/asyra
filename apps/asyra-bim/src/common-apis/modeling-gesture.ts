import type { Core } from '@asyra/core'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import type { createMemberCommands } from './members.js'
import {
  movementOrigins,
  previewPositions,
  type MovementOrigins
} from './member-movement.js'
import { dragPlanePoint } from '../domain/drag.js'
import {
  creationTool,
  type CreationTool,
  type ModelTool
} from '../domain/tools.js'
import { positionFields, coordinateKeys } from '../domain/member-properties.js'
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
  preview?: ComputedUpdateBatch
  lastPointer?: { x: number; y: number }
  ids?: readonly string[]
  origins?: MovementOrigins
  tool?: CreationTool
  created?: string
  sizing?: Pick<Member, 'position' | 'scale'>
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
  function intersect(g: ModelingState, point: { x: number; y: number }) {
    const end = dragPlanePoint(rayAt(point), g.normal, g.offset)

    if (!end) {
      if (g.tool) {
        preview('The pointer ray does not intersect the construction plane.')
      }

      throw new Error('The pointer ray does not intersect the gesture plane')
    }

    return end
  }

  function present(g: ModelingState, point: { x: number; y: number }) {
    if (
      (!g.origins && !g.ids) ||
      (g.lastPointer?.x === point.x && g.lastPointer.y === point.y)
    ) {
      return
    }

    const end = intersect(g, point)

    if (!g.origins) {
      if (!g.ids || end.every((value, i) => value === g.start[i])) {
        return
      }

      g.origins = movementOrigins(core, model, g.ids)
    }

    const updates = previewPositions(
      g.origins,
      g.start,
      g.latest,
      end,
      g.preview
    )

    g.lastPointer = { ...point }
    if (!updates) {
      return
    }

    g.preview = updates
    g.latest = end
    core.updateLocalComputedData(updates)
  }

  return {
    beginGesture(
      point: { x: number; y: number },
      hitId: string | null,
      plane?: Point,
      selection?: readonly string[]
    ): ModelingState | null {
      const state = read()
      const tool = creationTool(state.tool)
      let offset = 0
      let normal: Point = [0, 1, 0]
      const ray = rayAt(point)
      let ids: ModelingState['ids']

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

        const current = selection ?? state.ids
        const selected = selection !== undefined || current.includes(hitId)

        ids = selected ? current : [hitId]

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
        if (!selected) {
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

      const gesture: ModelingState = {
        normal,
        offset,
        start,
        latest: start,
        ids,
        signs: [1, 1, 1],
        fixed: [null, null, null],
        tool: tool?.id,
        template: tool?.member
      }

      if (tool) {
        core.configureSharedDeliverySequence({
          mode: 'atomic',
          batchPublications: false,
          slices: []
        })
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
      if (g.tool) {
        const end = intersect(g, point)

        if (!g.resize) {
          throw new Error('Missing creation source')
        }

        const sizing = pointerResizeExtents(g.resize, end, g.signs, g.fixed)

        g.signs = sizing.signs

        const member = click
          ? defaultResizeMember(g.resize)
          : resizeMember(g.resize, sizing.extents)

        if (g.created) {
          const { position, scale } = member

          g.sizing = { position, scale }
          core.updateLocalComputedData([
            {
              elementId: g.created,
              values: { ...positionFields(position), scale: [...scale] }
            }
          ])
        } else {
          g.created = commands.add([member])[0]
          select([g.created])
        }
      } else {
        present(g, point)
      }
    },

    commitGesture(g: ModelingState, release?: { x: number; y: number }) {
      if (g.created && g.sizing) {
        commands.edit(g.created, g.sizing)

        return
      }

      if (release) {
        present(g, release)
      }

      if (g.origins) {
        const keys = coordinateKeys.filter((_, i) => g.start[i] !== g.latest[i])

        if (keys.length) {
          commands.move(g.origins.elementIds, keys)
        }
      }
    },

    cancelGesture(g: ModelingState) {
      if (!g.origins) {
        return
      }

      const updates = previewPositions(
        g.origins,
        g.start,
        g.latest,
        g.start,
        g.preview
      )

      if (updates) {
        core.updateLocalComputedData(updates)
      }
    }
  }
}
