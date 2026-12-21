import type { Core } from '@asyra/core'
import { MouseButton, type SystemContextSnapshotWithDetail } from '@asyra/utils'
import type { CanvasInput, ModelingInput } from '../common-apis/interaction.js'
import { MemberKeys } from '../domain/member.js'
import { creationTool, type ModelTool } from '../domain/tools.js'
import { CANVAS_DRAG_THRESHOLD } from '../common-apis/interaction.js'
import { InputSystemEvents } from '@asyra/preset'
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

interface PointerState extends Record<string, unknown> {
  start: Pointer
  last?: Pointer
}
interface NavigationSession extends PointerState {
  selectOnClick: boolean
}
interface ModelingSession extends PointerState {
  operation: ModelingState | null
  hit?: MemberHit
  tool?: ModelTool
  direct: boolean
}
interface AreaSession extends PointerState {
  additive: boolean
  select: boolean
}

function detail(input: SystemContextSnapshotWithDetail) {
  return input.detail as
    | { canvas?: CanvasInput; modeling?: ModelingInput; cancelled?: boolean }
    | undefined
}

function navigationTool(input: CanvasInput, tool: ModelTool) {
  const { button, modifiers: m, pan } = input

  if (button === MouseButton.MIDDLE || (button === MouseButton.LEFT && m.alt)) {
    return m.shift ? 'pan' : 'orbit'
  }

  if (button === MouseButton.RIGHT || pan) {
    return 'pan'
  }

  if (m.meta || m.ctrl || m.shift) {
    return null
  }

  return tool === 'pan' || tool === 'orbit' ? tool : null
}

function releasePoint(
  input: SystemContextSnapshotWithDetail,
  state: PointerState
) {
  const value = detail(input)
  const point = value?.canvas?.point

  if (
    value?.cancelled ||
    !point ||
    !state.last ||
    (point.x === state.last.x && point.y === state.last.y)
  ) {
    return undefined
  }

  return point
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
  const drag = InputSystemEvents.INPUT_DRAG

  const click = (
    input: SystemContextSnapshotWithDetail,
    state: PointerState,
    toggle: boolean
  ) => {
    const intent = detail(input)

    if (!intent?.cancelled && intent?.canvas && !state.last) {
      ports.select(ports.pick(intent.canvas.point, intent.canvas.alternateId), {
        toggle
      })
    }
  }

  function navigation(kind: 'pan' | 'orbit', name: string, priority: number) {
    core.defineFeature<Record<string, never>, NavigationSession>(name, drag, {
      priority,
      exclusive: true,
      session: {
        onStart(input) {
          const canvas = detail(input)?.canvas

          if (!canvas || navigationTool(canvas, ports.tool()) !== kind) {
            return null
          }

          ports.hover(null)

          return {
            start: canvas.point,
            selectOnClick:
              canvas.button === MouseButton.LEFT &&
              !canvas.modifiers.alt &&
              !canvas.pan
          }
        },

        onUpdate(input, state) {
          const point = detail(input)?.canvas?.point

          if (!point) {
            return
          }

          if (!state.last) {
            ports.beginNavigation(state.start)
          }

          const from = state.last ?? state.start
          const dx = point.x - from.x,
            dy = point.y - from.y

          if (kind === 'pan') {
            ports.pan(dx, dy)
          } else {
            ports.orbit(-dx * 0.006, -dy * 0.006)
          }

          state.last = point
        },

        onEnd(input, state) {
          ports.endNavigation()
          if (state.selectOnClick) {
            click(input, state, false)
          }
        },

        onCancel: () => {
          ports.endNavigation()

          return undefined
        }
      }
    })
  }

  navigation('pan', MemberKeys.panGesture, 12)
  navigation('orbit', MemberKeys.orbitGesture, 11)

  const finishTool = (state: ModelingSession) => {
    if (state.tool && !state.direct) {
      ports.completeTool(state.tool)
    }
  }

  function fail(state: ModelingSession) {
    if (state.operation) {
      operation.cancelGesture(state.operation)
    }
  }

  const updateModel = (
    input: SystemContextSnapshotWithDetail,
    state: ModelingSession
  ) => {
    const intent = detail(input)
    const point = intent?.modeling?.point ?? intent?.canvas?.point

    if (!point) {
      return
    }

    if (!state.operation && state.hit && !state.last) {
      state.operation = operation.beginGesture(
        state.start,
        state.hit.id,
        state.hit.plane,
        state.hit.selected
      )
    }

    if (state.operation) {
      operation.updateGesture(state.operation, point, intent?.modeling?.click)
    }

    state.last = point
  }

  core.defineFeature<Record<string, never>, ModelingSession>(
    MemberKeys.createGesture,
    drag,
    {
      priority: 10,
      exclusive: true,
      session: {
        onStart(input) {
          const intent = detail(input)
          const canvas = intent?.canvas
          const point = intent?.modeling?.point ?? canvas?.point
          const tool = ports.tool()

          if (
            !point ||
            !creationTool(tool) ||
            canvas?.modifiers.ctrl ||
            canvas?.modifiers.meta
          ) {
            return null
          }

          if (canvas) {
            ports.hover(null)
          }

          const model = operation.beginGesture(point, null)

          return model
            ? {
                start: point,
                tool,
                direct: !!intent?.modeling,
                operation: model
              }
            : null
        },

        onUpdate: updateModel,

        onEnd(input, state) {
          try {
            if (!state.operation) {
              return
            }

            const point = releasePoint(input, state)

            if (
              !state.direct &&
              !detail(input)?.cancelled &&
              (!state.last || point)
            ) {
              operation.updateGesture(
                state.operation,
                point ?? state.start,
                !state.last
              )
            }

            operation.commitGesture(state.operation)
          } catch (error) {
            fail(state)
            throw error
          } finally {
            finishTool(state)
          }
        },

        onCancel(_input, state) {
          try {
            fail(state)
          } finally {
            finishTool(state)
          }

          return undefined
        }
      }
    }
  )

  core.defineFeature<Record<string, never>, ModelingSession>(
    MemberKeys.moveGesture,
    drag,
    {
      priority: 8,
      exclusive: true,
      session: {
        onStart(input) {
          const intent = detail(input)
          const direct = intent?.modeling

          if (direct) {
            const model = operation.beginGesture(
              direct.point,
              direct.hitId ?? null,
              direct.plane
            )

            return model
              ? { start: direct.point, direct: true, operation: model }
              : null
          }

          const canvas = intent?.canvas

          if (!canvas || ports.tool() !== 'select') {
            return null
          }

          const { ctrl, meta, shift } = canvas.modifiers

          if (ctrl || meta || shift) {
            return null
          }

          const hit = ports.moveTarget(canvas.point, canvas.alternateId)

          if (!hit) {
            return null
          }

          if (!hit.selected) {
            ports.select(hit.id, { toggle: false })
          }

          ports.hover(null)

          return {
            start: canvas.point,
            direct: false,
            operation: null,
            hit: hit.selected ? hit : { ...hit, selected: [hit.id] }
          }
        },

        onUpdate: updateModel,

        onEnd(input, state) {
          const intent = detail(input)
          const point = intent?.canvas?.point
          let release = releasePoint(input, state)

          if (
            !state.operation &&
            state.hit &&
            point &&
            !state.last &&
            !intent?.cancelled &&
            Math.hypot(point.x - state.start.x, point.y - state.start.y) >=
              CANVAS_DRAG_THRESHOLD
          ) {
            state.operation = operation.beginGesture(
              state.start,
              state.hit.id,
              state.hit.plane,
              state.hit.selected
            )
            release = point
          }

          if (!state.operation) {
            if (state.hit && !state.last && !intent?.cancelled) {
              const hit = state.hit

              if (hit.clickId !== undefined || hit.selected?.length !== 1) {
                ports.select(hit.clickId === undefined ? hit.id : hit.clickId, {
                  toggle: false
                })
              }
            }

            return
          }

          try {
            operation.commitGesture(state.operation, release)
          } catch (error) {
            fail(state)
            throw error
          }
        },

        onCancel: (_input, state) => {
          fail(state)

          return undefined
        }
      }
    }
  )

  function area(state: PointerState, point: Pointer): Marquee {
    const rect = ports.rect()

    return {
      start: { x: state.start.x - rect.left, y: state.start.y - rect.top },
      end: { x: point.x - rect.left, y: point.y - rect.top }
    }
  }

  core.defineFeature<Record<string, never>, AreaSession>(
    MemberKeys.areaGesture,
    drag,
    {
      priority: 6,
      exclusive: true,
      session: {
        onStart(input) {
          const canvas = detail(input)?.canvas

          if (!canvas || canvas.button !== MouseButton.LEFT) {
            return null
          }

          const { ctrl, meta, shift } = canvas.modifiers
          const additive = ctrl || meta || shift

          if (!additive && ports.tool() !== 'select') {
            return null
          }

          ports.hover(null)

          return {
            start: canvas.point,
            additive,
            select: !creationTool(ports.tool())
          }
        },

        onUpdate(input, state) {
          const point = detail(input)?.canvas?.point

          if (!point) {
            return
          }

          state.last = point
          ports.marquee(area(state, point))
        },

        onEnd(input, state) {
          try {
            if (state.last) {
              ports.selectArea(
                area(state, releasePoint(input, state) ?? state.last),
                state.additive
              )
            } else if (state.select) {
              click(input, state, state.additive)
            }
          } finally {
            ports.marquee(null)
          }
        },

        onCancel: () => {
          ports.marquee(null)

          return undefined
        }
      }
    }
  )
}
