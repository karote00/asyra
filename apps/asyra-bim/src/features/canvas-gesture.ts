import type { Core } from '@asyra/core'
import {
  MouseButton,
  SessionCancelPolicies,
  type SystemContextSnapshotWithDetail
} from '@asyra/utils'
import type { CanvasInput, ModelingInput } from '../common-apis/interaction.js'
import { MemberKeys } from '../domain/member.js'
import { creationTool, type ModelTool } from '../domain/tools.js'
import type { Point } from '../geometry/solids.js'
import type { Marquee } from '../render-layers/selection-feedback.js'
import type {
  modelingOperation,
  ModelingState
} from '../common-apis/modeling-gesture.js'
import type { MemberHit } from '../common-apis/selection.js'

interface Pointer {
  x: number
  y: number
}

interface CanvasState extends Record<string, unknown> {
  start: Pointer
  last: Pointer
  kind: ModelTool
  moved: boolean
  additive: boolean
  select: boolean
  hit: string | null
  plane?: Point
  operation: ModelingState | null
  direct: boolean
}

export function canvasGesture(
  core: Pick<Core, 'defineFeature'>,
  operation: ReturnType<typeof modelingOperation>,
  ports: {
    tool: () => ModelTool
    rect: () => DOMRect
    pick: (point: Pointer, alternateId?: string | null) => string | null
    moveTarget: (point: Pointer, alternateId: string | null) => MemberHit | null
    select: (id: string | null, options: { toggle: boolean }) => void
    selectArea: (value: Marquee, additive: boolean) => void
    marquee: (value: Marquee | null) => void
    hover: (id: string | null) => void
    beginNavigation: (point: Pointer) => void
    endNavigation: () => void
    pan: (dx: number, dy: number) => void
    orbit: (dx: number, dy: number) => void
    completeTool: (tool: ModelTool) => void
  }
) {
  const detail = (input: SystemContextSnapshotWithDetail) =>
    input.detail as
      | {
          canvas?: CanvasInput
          modeling?: ModelingInput
        }
      | undefined

  const area = (state: CanvasState, point: Pointer): Marquee => {
    const rect = ports.rect()

    return {
      start: { x: state.start.x - rect.left, y: state.start.y - rect.top },
      end: { x: point.x - rect.left, y: point.y - rect.top }
    }
  }

  const finish = (state: CanvasState) => {
    ports.endNavigation()
    ports.marquee(null)
    if (!state.direct && creationTool(state.kind)) {
      ports.completeTool(state.kind)
    }
  }

  core.defineFeature<Record<string, never>, CanvasState>(
    MemberKeys.gesture,
    MemberKeys.gesture,
    {
      priority: 8,
      exclusive: true,
      cancelPolicy: SessionCancelPolicies.ROLLBACK,
      session: {
        onStart(input) {
          const intent = detail(input)
          const direct = intent?.modeling
          const canvas = intent?.canvas
          const point = direct?.point ?? canvas?.point

          if (!point) {
            return null
          }

          const tool = ports.tool()
          let kind = tool
          let additive = false
          let select = false
          let hit = direct?.hitId ?? null
          let plane = direct?.plane

          if (canvas) {
            const { button, modifiers: m, pan } = canvas

            if (
              button === MouseButton.MIDDLE ||
              (button === MouseButton.LEFT && m.alt)
            ) {
              kind = m.shift ? 'pan' : 'orbit'
            } else if (button === MouseButton.RIGHT || pan) {
              kind = 'pan'
            } else if (m.ctrl || m.meta || (m.shift && !creationTool(tool))) {
              kind = 'select'
            }

            additive = m.ctrl || m.meta || m.shift
            select =
              button === MouseButton.LEFT &&
              !m.alt &&
              !pan &&
              tool !== 'pan' &&
              !creationTool(tool)
            const target =
              kind === 'select' && !additive
                ? ports.moveTarget(point, canvas.alternateId)
                : null

            hit = target?.id ?? null
            plane = target?.plane
            ports.hover(null)
          }

          const model =
            direct || creationTool(kind)
              ? operation.beginGesture(point, hit, plane)
              : null

          if ((direct || creationTool(kind)) && !model) {
            return null
          }

          return {
            start: point,
            last: point,
            kind,
            moved: false,
            additive,
            select,
            hit,
            plane,
            operation: model,
            direct: Boolean(direct)
          }
        },

        onUpdate(input, state) {
          const intent = detail(input)
          const point = intent?.modeling?.point ?? intent?.canvas?.point

          if (!point) {
            return
          }

          if (state.direct) {
            if (state.operation) {
              operation.updateGesture(
                state.operation,
                point,
                intent?.modeling?.click
              )
            }

            return
          }

          if (
            !state.moved &&
            Math.hypot(point.x - state.start.x, point.y - state.start.y) < 4
          ) {
            return
          }

          if (!state.moved) {
            if (state.kind === 'select' && state.hit && !state.additive) {
              state.operation = operation.beginGesture(
                state.start,
                state.hit,
                state.plane
              )
            }

            if (state.kind === 'pan' || state.kind === 'orbit') {
              ports.beginNavigation(state.start)
            }
          }

          state.moved = true
          if (state.operation) {
            operation.updateGesture(state.operation, point)
          } else if (state.kind === 'select') {
            ports.marquee(area(state, point))
          } else if (state.kind === 'pan') {
            ports.pan(point.x - state.last.x, point.y - state.last.y)
          } else if (state.kind === 'orbit') {
            ports.orbit(
              -(point.x - state.last.x) * 0.006,
              -(point.y - state.last.y) * 0.006
            )
          }

          state.last = point
        },

        onEnd(input, state) {
          try {
            if (!state.direct) {
              const canvas = detail(input)?.canvas
              const point = canvas?.point ?? state.last

              if (state.operation) {
                operation.updateGesture(
                  state.operation,
                  state.moved ? point : state.start,
                  Boolean(creationTool(state.kind)) && !state.moved
                )
              } else if (state.moved && state.kind === 'select') {
                ports.selectArea(area(state, point), state.additive)
              } else if (!state.moved && state.select) {
                ports.select(ports.pick(point, canvas?.alternateId), {
                  toggle: state.additive
                })
              }
            }

            if (state.operation) {
              operation.commitGesture(state.operation)
            }
          } catch (error) {
            // A failed end rolls back the transaction without calling onCancel.
            if (state.operation) {
              operation.cancelGesture(state.operation)
            }

            throw error
          } finally {
            finish(state)
          }
        },

        onCancel(_input, state) {
          try {
            if (state.operation) {
              operation.cancelGesture(state.operation)
            }
          } finally {
            finish(state)
          }

          return SessionCancelPolicies.ROLLBACK
        }
      }
    }
  )
}
