import { displayKey, type commands } from './commands.js'
import type { Release } from '../types/commands.js'
import type { Placement } from '../types/customization.js'

// Both native slots and host-owned DOM dispatch through the focused canvas.
// Only workspace slots own button styling.
export function commandButtons(
  registry: Pick<ReturnType<typeof commands>, 'describe' | 'api'>,
  listeners: Set<Release>,
  canvas: HTMLElement,
  context: HTMLElement,
  popupHost: HTMLElement
) {
  return function bindButton(
    place: Placement | null,
    button: HTMLButtonElement,
    id: string,
    customContent = false
  ) {
    if (place) {
      button.style.cssText =
        'cursor:pointer;padding:6px 9px;white-space:nowrap;border-radius:6px'
    }

    function refresh() {
      const command = registry.describe(id)

      button.disabled = !command
      if (!command) {
        return
      }

      const key = command.shortcut ? displayKey(command.shortcut) : ''

      if (!customContent) {
        button.textContent = command.icon ?? command.label
      }

      if (command.active) {
        button.setAttribute('aria-pressed', 'true')
      } else {
        button.removeAttribute('aria-pressed')
      }

      button.title = command.label + (key ? ' (' + key + ')' : '')
      button.setAttribute('aria-label', command.label)
      if (key) {
        button.setAttribute('aria-keyshortcuts', key.toLowerCase())
      } else {
        button.removeAttribute('aria-keyshortcuts')
      }

      if (place) {
        button.style.background = command.active ? '#dbeafe' : 'transparent'
      }
    }

    refresh()
    listeners.add(refresh)

    function execute() {
      context.hidden = true
      if (place === 'popup') {
        popupHost.hidden = true
      }

      canvas.focus({ preventScroll: true })
      void registry.api.executeAction(id)
    }

    button.addEventListener('click', execute)

    return () => {
      listeners.delete(refresh)
      button.removeEventListener('click', execute)
    }
  }
}
