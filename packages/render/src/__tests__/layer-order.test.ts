// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { RecordingRenderEngine } from '@asyra/render-engine/testing'
import { Render } from '../render.js'
import { RenderContainer } from '../types/render-object.js'

it('synchronizes layer updates and root order once per change without replacing engine handles', async () => {
  const engine = new RecordingRenderEngine({ name: 'ordering' })
  const render = new Render({ engine })
  const order: string[] = []
  const a = new RenderContainer()
  const b = new RenderContainer()

  const update = (name: string) => () => {
    order.push(name)

    return true
  }

  const ready = vi.fn(() => true)
  const registration = Object.freeze({
    name: 'a',
    layer: a,
    zIndex: 1,
    update: update('a')
  })

  render.registerLayer(registration)
  render.registerLayer({
    name: 'b',
    layer: b,
    zIndex: 2,
    shouldUpdate: ready,
    update: update('b')
  })
  await render.init(10, 10, 0)
  const first = a.getEngineHandle()
  const second = b.getEngineHandle()
  const request = vi.spyOn(render, 'requestRender')

  try {
    expect(first).toBeTruthy()
    render.updateLayers()
    expect(order.splice(0)).toEqual(['a', 'b'])
    const start = engine.getOperations().length

    render.setLayerOrder('a', 3)
    expect(request).toHaveBeenCalledOnce()
    expect(
      engine
        .getOperations()
        .slice(start)
        .filter((op) => op.type === 'append-child')
    ).toMatchObject([
      { command: { child: second } },
      { command: { child: first } }
    ])
    expect(a.getEngineHandle()).toBe(first)
    expect(a.zIndex).toBe(3)
    render.updateLayers()
    expect(order.splice(0)).toEqual(['b', 'a'])
    const count = engine.getOperations().length

    render.setLayerOrder('a', 3)
    expect(request).toHaveBeenCalledOnce()
    expect(engine.getOperations()).toHaveLength(count)
    render.setLayerOrder('a', 4)
    expect(
      engine
        .getOperations()
        .slice(count)
        .filter(
          (op) => op.type === 'append-child' || op.type === 'remove-child'
        )
    ).toHaveLength(0)
    render.setLayerOrder('a', 2)
    render.updateLayers()
    expect(order.splice(0)).toEqual(['a', 'b'])
    ready.mockReturnValue(false)
    render.updateLayers()
    expect(order).toEqual(['a'])
    expect(ready).toHaveBeenCalledTimes(4)
    expect(render.unregisterLayer('a')).toBe(true)
    render.registerLayer(registration)
    expect(a.zIndex).toBe(1)
  } finally {
    render.dispose()
  }
})

it('rejects missing layers, non-visual work and non-finite orders without invalidating the frame', () => {
  const render = new Render()
  const work = vi.fn(() => false)
  const layer = new RenderContainer()

  render.registerLayer({ name: 'work', layer: {}, update: work })
  render.registerLayer({ name: 'view', layer })
  render.requestRender = vi.fn()
  expect(() => render.setLayerOrder('work', 2)).toThrow(/container/i)
  expect(() => render.setLayerOrder('missing', 2)).toThrow(/not found/)
  expect(() => render.setLayerOrder('view', NaN)).toThrow(TypeError)
  expect(render.requestRender).not.toHaveBeenCalled()
  expect(layer.zIndex).toBe(0)
  render.updateLayers()
  expect(work).toHaveBeenCalledOnce()
})

it('restores the previous stacking and accepts a retry if a root attachment fails', async () => {
  const engine = new RecordingRenderEngine({ name: 'retry' })
  const render = new Render({ engine })
  const a = new RenderContainer()
  const b = new RenderContainer()
  const order: string[] = []

  const update = (name: string) => () => {
    order.push(name)

    return true
  }

  render.registerLayer({ name: 'a', layer: a, update: update('a') })
  render.registerLayer({ name: 'b', layer: b, update: update('b') })
  await render.init(20, 20, 0)
  const execute = engine.execute.bind(engine)
  let reject = true

  engine.execute = vi.fn((command) => {
    if (command.type === 'append-child' && reject) {
      reject = false
      throw new Error('Attachment rejected')
    }

    return execute(command)
  })
  try {
    expect(() => render.setLayerOrder('a', 5)).toThrow('Attachment rejected')
    expect(a.zIndex).toBe(0)
    expect(
      engine
        .getOperations()
        .filter((op) => op.type === 'append-child')
        .slice(-2)
    ).toMatchObject([
      { command: { child: a.getEngineHandle() } },
      { command: { child: b.getEngineHandle() } }
    ])
    render.updateLayers()
    expect(order.splice(0)).toEqual(['a', 'b'])
    render.setLayerOrder('a', 5)
    render.updateLayers()
    expect(order).toEqual(['b', 'a'])
  } finally {
    render.dispose()
  }
})

it('keeps prototype callbacks and their receiver when reordering a layer', () => {
  class Overlay {
    readonly name = 'overlay'

    readonly layer = new RenderContainer()

    ready = false

    updates = 0

    shouldUpdate() {
      return this.ready
    }

    update() {
      this.updates++

      return true
    }
  }

  const render = new Render()
  const overlay = new Overlay()

  render.registerLayer(overlay)
  render.setLayerOrder(overlay.name, 3)
  render.updateLayers()
  expect(overlay.updates).toBe(0)
  overlay.ready = true
  render.updateLayers()
  expect(overlay.updates).toBe(1)
  render.dispose()
})

it('keeps the applied order independent of later edits to the registration', () => {
  const render = new Render()
  const registration = {
    name: 'overlay',
    layer: new RenderContainer(),
    zIndex: 1
  }

  render.registerLayer(registration)
  render.requestRender = vi.fn()
  registration.zIndex = 5
  render.setLayerOrder(registration.name, 5)
  expect(registration.layer.zIndex).toBe(5)
  render.setLayerOrder(registration.name, 5)
  expect(render.requestRender).toHaveBeenCalledOnce()
  render.dispose()
})
