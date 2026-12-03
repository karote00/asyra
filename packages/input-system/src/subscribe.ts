import {
  type SwitchInputSystemWatchedElementEvent,
  EventTypes,
  subscribeToSynchronousEvent,
  switchInputSystemWatchedElement,
  subscribeToRenderPointerCaptureStart,
  subscribeToRenderPointerCaptureEnd
} from '@asyra/reactive-events'
import { captureOwner } from './input-scope.js'
import inputSystem, { type InputSystem } from './input-system.js'

// The event may be replayed to observers. Only the synchronous owner can
// resolve the request, and the bus never retains a reference to the editor.
const pending = new Map<symbol, (element: HTMLElement) => void>()

export function requestInputAttachment(
  input: InputSystem,
  element: HTMLElement,
  interactionOwner?: symbol,
  keyboardTarget?: HTMLElement
) {
  const request = Symbol('input-attachment')

  pending.set(request, (target) =>
    input.switchWatchedElement(target, interactionOwner, keyboardTarget)
  )
  try {
    switchInputSystemWatchedElement(element, request)
  } finally {
    pending.delete(request)
  }
}

export const initInputSystemSubscribe = () => {
  subscribeToSynchronousEvent<SwitchInputSystemWatchedElementEvent>(
    EventTypes.SWITCH_INPUT_SYSTEM_WATCHED_ELEMENT,
    ({ payload }) => {
      if (payload.request) {
        pending.get(payload.request)?.(payload.watchedElement)
      } else {
        inputSystem.switchWatchedElement(payload.watchedElement)
      }

      return false
    }
  )

  subscribeToRenderPointerCaptureStart(({ payload, interactionOwner }) => {
    if (!payload.blockInput) {
      return
    }

    const target = interactionOwner
      ? captureOwner(interactionOwner)
      : inputSystem

    target?.setPointerCaptureBlock(true, payload.targetId)
  })

  subscribeToRenderPointerCaptureEnd(({ payload, interactionOwner }) => {
    if (!payload.blockInput) {
      return
    }

    const target = interactionOwner
      ? captureOwner(interactionOwner)
      : inputSystem

    target?.setPointerCaptureBlock(false, payload.targetId)
  })
}
