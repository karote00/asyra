import { expect, it, vi } from 'vitest'
import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import { Render } from '../render.js'
import { RenderContainer } from '../types/render-object.js'

it('observes registered layer state once and retires its source without product commands', async () => {
  const engine = new RecordingRenderEngine({ name: 'state-layer-test' })
  const render = new Render({ engine })

  await render.init(800, 600, 0xffffff)

  let notify = () => undefined

  const unsubscribe = vi.fn()
  const subscribe = vi.fn((changed: () => void) => {
    notify = changed

    return unsubscribe
  })
  const request = vi.spyOn(render, 'requestRender')

  render.registerLayer({
    name: 'state-layer',
    layer: new RenderContainer(),
    subscribe
  })
  render.registerLayer({ name: 'other-layer', layer: new RenderContainer() })
  expect(subscribe).toHaveBeenCalledTimes(1)
  request.mockClear()
  notify()
  expect(request).toHaveBeenCalledTimes(1)
  render.unregisterLayer('state-layer')
  expect(unsubscribe).toHaveBeenCalledTimes(1)
  request.mockClear()
  notify()
  expect(request).not.toHaveBeenCalled()
  render.resetRuntime()
})

it('retires registered state subscriptions on reset even when cleanup throws', () => {
  const render = new Render()

  let notify = () => undefined

  const cleanup = vi.fn(() => {
    throw new Error('source cleanup failure')
  })

  render.registerLayer({
    name: 'throwing-source',
    layer: new RenderContainer(),

    subscribe: (changed: () => void) => {
      notify = changed

      return cleanup
    }
  })
  const request = vi.spyOn(render, 'requestRender')

  expect(() => render.resetRuntime()).toThrow()
  expect(cleanup).toHaveBeenCalledTimes(1)
  request.mockClear()
  notify()
  expect(request).not.toHaveBeenCalled()
})

it('rejects duplicate sources without rebinding and retires before replacement', () => {
  const render = new Render()
  const notifications: (() => void)[] = []
  const cleanup = vi.fn()
  const subscribe = vi.fn((changed: () => void) => {
    notifications.push(changed)

    return cleanup
  })
  const source = {
    name: 'replaceable-source',
    layer: new RenderContainer(),
    subscribe
  }

  render.registerLayer(source)
  expect(() => render.registerLayer(source)).toThrow()
  expect(subscribe).toHaveBeenCalledTimes(1)
  render.unregisterLayer(source.name)
  render.registerLayer(source)
  const request = vi.spyOn(render, 'requestRender')

  notifications[0]()
  expect(request).not.toHaveBeenCalled()
  notifications[1]()
  expect(request).toHaveBeenCalledTimes(1)
  render.dispose()
  expect(cleanup).toHaveBeenCalledTimes(2)
  request.mockClear()
  notifications[1]()
  expect(request).not.toHaveBeenCalled()
})

it('retires a failed subscription before propagating its error', () => {
  const render = new Render()

  let notify = () => undefined

  expect(() =>
    render.registerLayer({
      name: 'failed-source',
      layer: new RenderContainer(),

      subscribe(changed) {
        notify = changed
        throw new Error('subscription failed')
      }
    })
  ).toThrow('subscription failed')
  const request = vi.spyOn(render, 'requestRender')

  notify()
  expect(request).not.toHaveBeenCalled()
  render.registerLayer({ name: 'failed-source', layer: new RenderContainer() })
  render.resetRuntime()
})
