import { expect, it, vi } from 'vitest'
import { InputType, MouseButton, PointerKey } from '@asyra/utils'
import { InputSystem } from '../input-system.js'

it('admits middle-button drag phases through the pointer registry', () => {
  const input = new InputSystem()
  const target = document.createElement('div')
  const start = vi.fn(),
    update = vi.fn(),
    end = vi.fn()

  input.registry.register('test.middle.start', [
    { type: InputType.POINTER, keys: [PointerKey.MIDDLE_MOUSE_DOWN] }
  ])
  input.registry.register('test.middle.update', [
    {
      type: InputType.POINTER,
      keys: [PointerKey.MIDDLE_MOUSE_DOWN, PointerKey.MIDDLE_MOUSE_MOVE]
    }
  ])
  input.registry.register('test.middle.end', [
    { type: InputType.POINTER, keys: [PointerKey.MIDDLE_MOUSE_UP] }
  ])
  input
    .on('test.middle.start', start)
    .on('test.middle.update', update)
    .on('test.middle.end', end)
  input.attachBrowserHost(window, target)
  try {
    target.dispatchEvent(
      new MouseEvent('mousedown', {
        button: 1,
        buttons: 4,
        clientX: 10,
        clientY: 10
      })
    )
    target.dispatchEvent(
      new MouseEvent('mousemove', {
        button: 1,
        buttons: 4,
        clientX: 40,
        clientY: 30
      })
    )
    target.dispatchEvent(
      new MouseEvent('mouseup', {
        button: 1,
        buttons: 0,
        clientX: 40,
        clientY: 30
      })
    )
    expect(start).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(1)
    expect(end).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        pointer: expect.objectContaining({
          button: MouseButton.MIDDLE,
          clientX: 40,
          clientY: 30
        })
      })
    )
    target.dispatchEvent(
      new MouseEvent('mousemove', {
        button: 1,
        buttons: 0,
        clientX: 50,
        clientY: 30
      })
    )
    expect(update).toHaveBeenCalledTimes(1)
  } finally {
    input.detachBrowserHost()
  }
})
