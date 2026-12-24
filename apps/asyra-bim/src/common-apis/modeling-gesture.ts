import type { Core } from '@asyra/core'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import type { createMemberCommands } from './members.js'
import {
  movementTargets,
  positionChanges,
  previewPositions,
  type MovementTarget
} from './member-movement.js'
import { dragPlanePoint } from '../domain/drag.js'
import {
  creationTool,
  type CreationTool,
  type ModelTool
} from '../domain/tools.js'
import { positionFields } from '../domain/member-properties.js'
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
  targets?: readonly MovementTarget[]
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
      let targets: ModelingState['targets']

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
        targets = movementTargets(core, model, ids)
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

      const gesture: ModelingState = {
        normal,
        offset,
        start,
        latest: start,
        targets,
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
      const end = intersect(g, point)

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
      } else if (g.targets) {
        const updates = previewPositions(
          g.targets,
          g.start,
          g.latest,
          end,
          g.preview
        )

        if ('fields' in updates) {
          g.preview = updates
        } else if (!updates.length) {
          return
        }

        // Record the attempted point before dispatch so cancellation can
        // also restore a partially observed update if a consumer throws.
        g.latest = end
        core.updateLocalComputedData(updates)
      }
    },

    commitGesture(g: ModelingState, release?: { x: number; y: number }) {
      if (g.created && g.sizing) {
        commands.edit(g.created, g.sizing)

        return
      }

      if (!g.targets) {
        return
      }

      const end = release ? intersect(g, release) : g.latest

      // A release-only return to the origin has no authored change for that
      // axis. Retire its preview without overwriting the original presentation.
      if (release) {
        const restored: [number, number, number] = [
          g.latest[0],
          g.latest[1],
          g.latest[2]
        ]

        for (let i = 0; i < 3; i++) {
          if (end[i] === g.start[i]) {
            restored[i] = g.start[i]
          }
        }

        const reset = positionChanges(g.targets, g.start, g.latest, restored)

        if (reset.length) {
          core.updateLocalComputedData(reset)
        }
      }

      const updates = positionChanges(g.targets, g.start, g.start, end)

      if (updates.length) {
        commands.move(updates)
      }
    },

    cancelGesture(g: ModelingState) {
      if (!g.targets) {
        return
      }

      const updates = positionChanges(g.targets, g.start, g.latest, g.start)

      if (updates.length) {
        core.updateLocalComputedData(updates)
      }
    }
  }
}
