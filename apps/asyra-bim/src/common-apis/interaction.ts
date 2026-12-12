import type { Core } from '@asyra/core'
import type { MouseButton, RawInputEvent } from '@asyra/utils'
import { MemberKeys } from '../domain/member.js'
import type { Point } from '../geometry/solids.js'
import type { ModelingState } from './modeling-gesture.js'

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

  const input = (
    value: { modeling?: ModelingInput; canvas?: CanvasInput } = {}
  ) => ({
    ...core.getSystemContextSnapshot(),
    detail: value
  })

  const state = () =>
    manager
      .getActiveSession(MemberKeys.gesture)
      ?.states.get(MemberKeys.gesture) as
      { operation?: ModelingState } | undefined

  return {
    beginGesture: (point: Pointer, hitId: string | null, plane?: Point) =>
      manager.handleStart(
        MemberKeys.gesture,
        input({ modeling: { point, hitId, plane } })
      ),

    updateGesture: (point: Pointer, click = false) =>
      manager.handleUpdate(
        MemberKeys.gesture,
        input({ modeling: { point, click } })
      ),

    finishGesture: (commit = false) =>
      commit
        ? manager.handleEnd(MemberKeys.gesture, input())
        : manager.cancelActiveSessions(input()),

    // InputSystem has no right-button move key; native transport uses the same session queue.
    pointerInput: (phase: 'start' | 'update' | 'end', canvas: CanvasInput) =>
      manager.handleSessionInput(
        MemberKeys.gesture,
        phase,
        () => input({ canvas }),
        `${MemberKeys.gesture}.${phase}`
      ),

    hasCreationPoint: () => Boolean(state()?.operation?.tool),

    createdId: () => state()?.operation?.created
  }
}
