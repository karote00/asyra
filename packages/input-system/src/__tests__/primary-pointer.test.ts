import { expect, it, vi } from 'vitest'
import { InputType, PointerKey } from '@asyra/utils'
import { InputSystem } from '../input-system.js'

it.each(['pointercancel', 'lostpointercapture'])(
  'clears the primary drag on %s and applies the threshold again on the next press',
  (interruption) => {
    const input = new InputSystem()
    const surface = document.createElement('div')
    const update = vi.fn()

    const mouse = (type: string, clientX: number) =>
      surface.dispatchEvent(new MouseEvent(type, { buttons: 1, clientX }))

    input.registry.register('drag.update', [
      {
        type: InputType.POINTER,
        keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],
        dragThreshold: 4
      }
    ])
    input.on('drag.update', update)
    input.attachBrowserHost(window, surface)
    try {
      mouse('mousedown', 10)
      mouse('mousemove', 14)
      surface.dispatchEvent(new Event(interruption))
      mouse('mousemove', 26)
      mouse('mousedown', 30)
      mouse('mousemove', 33)
      mouse('mousemove', 34)
      surface.dispatchEvent(new MouseEvent('mouseup', { clientX: 34 }))
      mouse('mousemove', 40)
      expect(update.mock.calls.map(([raw]) => raw.pointer.clientX)).toEqual([
        14, 34
      ])
    } finally {
      input.dispose()
    }
  }
)
