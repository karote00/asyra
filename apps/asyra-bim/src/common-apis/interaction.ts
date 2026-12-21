import type { Core } from '@asyra/core'
import type { MouseButton, RawInputEvent } from '@asyra/utils'
import { InputSystemEvents } from '@asyra/preset'
import { MemberKeys } from '../domain/member.js'
import type { Point } from '../geometry/solids.js'
import type { ModelingState } from './modeling-gesture.js'

export const CANVAS_DRAG_THRESHOLD = 4

interface Pointer {
  x: number
  y: number
}

export interface CanvasInput {
  point: Pointer
  button: MouseButton
  modifiers: RawInputEvent['modifiers']
  pan: boolean
  alternateId: string | null
}

export interface ModelingInput {
  point: Pointer
  hitId?: string | null
  plane?: Point
  click?: boolean
}

export function createGestureCommands(core: Core) {
  const manager = core.getSessionManager()

  const input = (value: { modeling?: ModelingInput } = {}) => ({
    ...core.getSystemContextSnapshot(),
    detail: value
  })

  const state = () =>
    manager
      .getActiveSession(InputSystemEvents.INPUT_DRAG)
      ?.states.get(MemberKeys.createGesture) as
      { operation?: ModelingState } | undefined

  return {
    beginGesture: (point: Pointer, hitId: string | null, plane?: Point) =>
      manager.handleStart(
        InputSystemEvents.INPUT_DRAG,
        input({ modeling: { point, hitId, plane } })
      ),

    updateGesture: (point: Pointer, click = false) =>
      manager.handleUpdate(
        InputSystemEvents.INPUT_DRAG,
        input({ modeling: { point, click } })
      ),

    finishGesture: (commit = false) =>
      commit
        ? manager.handleEnd(InputSystemEvents.INPUT_DRAG, input())
        : manager.cancelActiveSessions(input()),

    hasCreationPoint: () => Boolean(state()?.operation?.tool),

    createdId: () => state()?.operation?.created
  }
}
