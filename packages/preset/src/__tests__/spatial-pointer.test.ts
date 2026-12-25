// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { setup, camera, box } from './fixtures/spatial-engine.js'

describe('Spatial pointer targeting', () => {
  it.each(['none', 'move'] as const)(
    'limits automatic spatial picks to the requested events - %s',
    (mode) => {
      const { engine, canvas, add } = setup({ enginePointerEvents: mode })

      add(camera)
      const target = add(box)
      const queries = vi.spyOn(engine, 'query')
      const listener = vi.fn()

      engine.subscribeToInteraction(listener)
      for (const type of [
        'pointerover',
        'pointerdown',
        'pointerup',
        'pointerout',
        'pointercancel'
      ]) {
        canvas.dispatchEvent(
          new MouseEvent(type, { clientX: 320, clientY: 240 })
        )
      }

      expect(queries).not.toHaveBeenCalled()
      expect(listener).not.toHaveBeenCalled()
      canvas.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 320, clientY: 240 })
      )
      expect(queries).toHaveBeenCalledTimes(mode === 'move' ? 1 : 0)
      expect(listener).toHaveBeenCalledTimes(mode === 'move' ? 1 : 0)
      expect(
        engine.query({ type: 'hit-test', point: { x: 320, y: 240 } })
      ).toMatchObject({ type: 'hit', target })
      engine.destroy()
    }
  )

  it('normalizes pointer coordinates and removes listeners on teardown', () => {
    const { engine, canvas, add } = setup()

    add(camera)
    const target = add(box)
    const listener = vi.fn()

    engine.subscribeToInteraction(listener)
    const event = new MouseEvent('pointerdown', {
      clientX: 320,
      clientY: 240,
      button: 0
    })

    canvas.dispatchEvent(event)
    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'pointerdown',
        target,
        position: { x: 320, y: 240 }
      })
    )
    expect(listener.mock.calls[0][0].target).toBe(target)
    engine.destroy()
    canvas.dispatchEvent(event)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
