import { expect, it, vi } from 'vitest'
import { InputType, ModifierKey, PointerKey } from '@asyra/utils'
import { InputSystem } from '../input-system.js'

it('delivers trackpad zoom and pan through wheel bindings without latching modifiers', () => {
  const input = new InputSystem()
  const surface = document.createElement('div')
  const wheel = { type: InputType.WHEEL, keys: [PointerKey.WHEEL] }
  const samples = vi.fn()
  const zoom = vi.fn()

  input.registry.register('navigate', [wheel])
  input.registry.register('zoom', [{ ...wheel, modifiers: [ModifierKey.CTRL] }])
  input.on('navigate', samples).on('zoom', zoom)
  input.attachBrowserHost(window, surface)
  try {
    for (const data of [
      { ctrlKey: true, deltaMode: 1, deltaY: -10 },
      { shiftKey: true, deltaMode: 2, deltaX: 7, deltaY: 0.25, deltaZ: -1 },
      { ctrlKey: true, deltaMode: 0, deltaY: 10 }
    ]) {
      const event = new WheelEvent('wheel', { cancelable: true, ...data })

      surface.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }

    expect(samples).toHaveBeenCalledTimes(3)
    expect(samples.mock.calls[1][0]).toMatchObject({
      keys: [PointerKey.WHEEL],
      pointer: { deltaMode: 2, deltaX: 7, deltaY: 0.25, deltaZ: -1 },
      modifiers: { ctrl: false, shift: true, meta: false, alt: false }
    })
    expect(zoom.mock.calls.map(([raw]) => raw.pointer)).toMatchObject([
      { deltaMode: 1, deltaY: -10 },
      { deltaMode: 0, deltaY: 10 }
    ])

    input.registry.unregister('navigate')
    const unmatched = new WheelEvent('wheel', { cancelable: true, deltaY: 5 })

    surface.dispatchEvent(unmatched)
    expect(unmatched.defaultPrevented).toBe(true)
    expect(samples).toHaveBeenCalledTimes(3)
    expect(zoom).toHaveBeenCalledTimes(2)
  } finally {
    input.dispose()
  }
})
