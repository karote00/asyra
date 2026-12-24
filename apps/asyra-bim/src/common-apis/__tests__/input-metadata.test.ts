import { expect, it, vi } from 'vitest'
import { DefaultPointerEventData, InputType, PointerKey } from '@asyra/utils'
import { bindInputMetadata } from '../input-metadata.js'

it('reads the unit from each wheel sample and the current canvas height only for pages', () => {
  const canvas = new EventTarget() as HTMLCanvasElement
  const height = vi.fn().mockReturnValueOnce(600).mockReturnValueOnce(400)
  const listen = vi.spyOn(canvas, 'addEventListener')

  Object.defineProperties(canvas, {
    clientWidth: { value: 800 },
    clientHeight: { get: height }
  })
  const metadata = bindInputMetadata(canvas)

  const scroll = (deltaMode: number, deltaX: number, deltaY: number) =>
    metadata.wheel({
      type: InputType.WHEEL,
      keys: [PointerKey.WHEEL],
      modifiers: { ctrl: false, meta: false, shift: false, alt: false },
      pointer: { ...DefaultPointerEventData, deltaMode, deltaX, deltaY }
    }).delta

  try {
    expect(scroll(1, 0.5, -2)).toEqual({ x: 8, y: -32 })
    expect(scroll(2, -0.25, 0.1)).toEqual({ x: -200, y: 60 })
    expect(scroll(0, -3, 1.5)).toEqual({ x: -3, y: 1.5 })
    expect(scroll(2, 0, 0.1)).toEqual({ x: 0, y: 40 })
    expect(height).toHaveBeenCalledTimes(2)
    expect(listen.mock.calls.map(([name]) => name)).not.toContain('wheel')
  } finally {
    metadata.dispose()
  }
})
