import { expect, it, vi } from 'vitest'
import { InputType, PointerKey } from '@asyra/utils'
import { InputSystem } from '../input-system.js'

it('keeps the original pointer when another button is pressed and released during a drag', () => {
  const input = new InputSystem()
  const surface = document.createElement('div')
  const cancel = vi.fn()

  input.registry.register('press', [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN],

      callback: (raw) => {
        raw.onPointerCancel?.(cancel)
      }
    }
  ])
  input.attachBrowserHost(window, surface)
  try {
    const pointer = { pointerId: 12, pointerType: 'mouse', isPrimary: true }

    surface.dispatchEvent(new PointerEvent('pointerdown', pointer))
    surface.dispatchEvent(
      new MouseEvent('mousedown', { button: 0, buttons: 1 })
    )
    surface.dispatchEvent(
      new MouseEvent('mousedown', { button: 2, buttons: 3 })
    )
    surface.dispatchEvent(new MouseEvent('mouseup', { button: 2, buttons: 1 }))
    surface.dispatchEvent(new PointerEvent('pointercancel', pointer))
    expect(cancel).toHaveBeenCalledOnce()
  } finally {
    input.dispose()
  }
})

it('notifies only the matching press once, independently of registrations and later releases', () => {
  const input = new InputSystem()
  const surface = document.createElement('div')
  const cancel = vi.fn()
  const detached = vi.fn()
  const drag = vi.fn()

  const pointer = (type: string, pointerId: number, isPrimary = true) =>
    surface.dispatchEvent(
      new PointerEvent(type, { pointerId, isPrimary, pointerType: 'mouse' })
    )

  const press = (id: number) => {
    pointer('pointerdown', id)
    surface.dispatchEvent(new MouseEvent('mousedown', { buttons: 1 }))
  }

  input.registry.register('press', [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN],

      callback: (raw) => {
        raw.onPointerCancel?.(cancel)
        raw.onPointerCancel?.(detached)()
      }
    }
  ])
  input.registry.register('motion', [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE]
    }
  ])
  input.on('motion', drag)
  input.attachBrowserHost(window, surface)
  try {
    press(1)
    pointer('pointerdown', 3, false)
    pointer('pointercancel', 3, false)
    pointer('pointercancel', 4)
    surface.dispatchEvent(
      new MouseEvent('mousemove', { buttons: 1, clientX: 10 })
    )
    expect(drag).toHaveBeenCalledOnce()
    expect(cancel).not.toHaveBeenCalled()
    pointer('pointercancel', 1)
    pointer('pointercancel', 1)
    expect(cancel).toHaveBeenCalledExactlyOnceWith('pointercancel')
    expect(detached).not.toHaveBeenCalled()
    press(5)
    surface.dispatchEvent(new MouseEvent('mouseup'))
    pointer('pointercancel', 5)
    press(6)
    input.reset()
    pointer('pointercancel', 6)
    expect(cancel).toHaveBeenCalledOnce()
  } finally {
    input.dispose()
  }
})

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
