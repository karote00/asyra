import { afterEach, vi } from 'vitest'
import { GestureKey, InputType, type RawInputEvent } from '@asyra/utils'
import {
  InputSystem,
  type GestureRule,
  type InputEventCombo
} from '../index.js'

const instances: InputSystem[] = []

export function rule(
  key: GestureKey,
  gesture: GestureRule = {}
): InputEventCombo {
  return { type: InputType.GESTURE, keys: [key], gesture }
}

export function setup(...mappings: InputEventCombo[]) {
  const input = new InputSystem()
  const target = document.createElement('div')

  instances.push(input)
  document.body.append(target)
  target.style.touchAction = 'pan-y'
  input.switchWatchedElement(target, Symbol())
  const seen: RawInputEvent[] = []

  input.registry.register('operation', mappings)
  input.on('operation', (raw) => {
    seen.push(raw)
  })

  function send(
    phase: string,
    id: number,
    x = 5,
    y = 5,
    extra: PointerEventInit = {},
    origin: HTMLElement = target
  ) {
    const event = new PointerEvent(phase, {
      pointerType: 'touch',
      pointerId: id,
      isPrimary: id === 1,
      button: 0,
      clientX: x,
      clientY: y,
      cancelable: true,
      bubbles: true,
      composed: true,
      ...extra
    })

    origin.dispatchEvent(event)

    return event.defaultPrevented
  }

  return { input, target, seen, send }
}

afterEach(() => {
  instances.splice(0).forEach((input) => input.resetRuntime())
  document.body.replaceChildren()
  vi.useRealTimers()
})

export const phases = (key: GestureKey) =>
  (['start', 'update', 'end'] as const).map((phase) => rule(key, { phase }))
