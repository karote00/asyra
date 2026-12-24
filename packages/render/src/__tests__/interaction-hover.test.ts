import { it, expect, vi } from 'vitest'
import { RenderInteractionBridge } from '../interaction/interaction-bridge.js'
import { InteractionTargetRegistry } from '../registries/interaction-target.js'
import { RenderInteractionHandlerRegistry } from '../registries/render-interaction-handler.js'

it('dispatches overlay press and release from the last valid pointer move only', () => {
  const targets = new InteractionTargetRegistry()
  const handlers = new RenderInteractionHandlerRegistry()
  const hitTest = vi.fn(() => true)

  targets.register({ id: 'a', type: 'handle', hitTest })
  const handler = vi.fn()

  handlers.register('a', { eventType: 'pointerdown', handler })
  handlers.register('a', { eventType: 'pointerup', handler })
  const canvas = new EventTarget()
  const point = { x: 15, y: 20 }
  const bridge = new RenderInteractionBridge(
    () => ({ canvas: point, workspace: point, client: point }),
    targets,
    handlers
  )

  bridge.attach(canvas as HTMLCanvasElement)

  const fire = (type: string, pointerId = 1) =>
    canvas.dispatchEvent(
      Object.assign(new Event(type), {
        pointerId,
        button: 0,
        clientX: 15,
        clientY: 20
      })
    )

  fire('pointerdown')
  expect(hitTest).not.toHaveBeenCalled()
  fire('pointermove')
  fire('pointerdown', 2)
  fire('pointerdown')
  fire('pointerup')
  expect(handler.mock.calls.map(([event]) => event.type)).toEqual([
    'pointerdown',
    'pointerup'
  ])
  targets.update('a', { zIndex: 4 })
  fire('pointerdown')
  expect(handler).toHaveBeenCalledTimes(2)
  expect(hitTest).toHaveBeenCalledOnce()
  bridge.detach()
})
