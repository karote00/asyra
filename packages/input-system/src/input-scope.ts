import type { ModifierKeys } from '@asyra/utils'
import type { InputSystem } from './input-system.js'

const surfaces = new WeakMap<EventTarget, InputSystem>()
const captures = new Map<symbol, InputSystem>()

export function inputOwner(event: Event) {
  for (const node of event.composedPath()) {
    const owner = surfaces.get(node)

    if (owner) {
      return owner
    }
  }
}

export function captureOwner(owner: symbol) {
  return captures.get(owner)
}

export function attachInputScope(
  input: InputSystem,
  target: HTMLElement,
  owner?: symbol
) {
  const makeFocusable = !target.hasAttribute('tabindex') && target.tabIndex < 0

  if (makeFocusable) {
    target.tabIndex = -1
  }

  surfaces.set(target, input)
  if (owner) {
    captures.set(owner, input)
  }

  return () => {
    if (owner && captures.get(owner) === input) {
      captures.delete(owner)
    }

    if (surfaces.get(target) !== input) {
      return
    }

    surfaces.delete(target)
    if (makeFocusable && target.getAttribute('tabindex') === '-1') {
      target.removeAttribute('tabindex')
    }
  }
}

export function eventModifiers(
  event?: KeyboardEvent | MouseEvent | null
): ModifierKeys {
  return {
    shift: event?.shiftKey ?? false,
    ctrl: event?.ctrlKey ?? false,
    alt: event?.altKey ?? false,
    meta: event?.metaKey ?? false
  }
}
