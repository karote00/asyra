import { expect, it } from 'vitest'
import { InputSystem } from '@asyra/input-system'
import { InputType, PointerKey } from '@asyra/utils'
import { InputSystemEvents as events } from '../events/input-events.js'

it('routes a canvas drag to the three session names and keeps wheel input independent', () => {
  const input = new InputSystem()
  const canvas = document.createElement('canvas')
  const down = PointerKey.LEFT_MOUSE_DOWN

  const pointer = (...keys: PointerKey[]) => ({ type: InputType.POINTER, keys })

  const seen: string[] = []

  input.registry.registerKeyCombinations({
    [events.INPUT_DRAG_START]: [pointer(down)],
    [events.INPUT_DRAG_UPDATE]: [pointer(down, PointerKey.LEFT_MOUSE_MOVE)],
    [events.INPUT_DRAG_END]: [pointer(PointerKey.LEFT_MOUSE_UP)],
    [events.INPUT_WHEEL_SCROLL]: [
      { type: InputType.WHEEL, keys: [PointerKey.WHEEL] }
    ]
  })
  for (const name of input.registry.getEventNames()) {
    input.on(name, () => {
      seen.push(name)
    })
  }

  input.attachBrowserHost(window, canvas)
  try {
    canvas.dispatchEvent(new MouseEvent('mousedown', { buttons: 1 }))
    canvas.dispatchEvent(
      new MouseEvent('mousemove', { buttons: 1, clientX: 12 })
    )
    canvas.dispatchEvent(new MouseEvent('mouseup', { clientX: 12 }))
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 3 }))
    expect(seen).toEqual([
      events.INPUT_DRAG + '.start',
      events.INPUT_DRAG + '.update',
      events.INPUT_DRAG + '.end',
      'input.wheel.scroll'
    ])
  } finally {
    input.dispose()
  }
})
