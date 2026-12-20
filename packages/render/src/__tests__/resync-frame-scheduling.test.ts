// @vitest-environment node
import { expect, it, vi } from 'vitest'
import sceneTree from '@asyra/scene-tree'
import render from '../render.js'

it('consumes scheduling state after resync without drawing and schedules the next coalesced edit', async () => {
  let layer: { shouldUpdate?: () => boolean; update?: () => unknown } = {}
  const request = vi
    .spyOn(render, 'requestRender')
    .mockImplementation(() => undefined)
  const update = vi
    .spyOn(render, 'updateElement')
    .mockImplementation(() => undefined)

  vi.spyOn(render, 'registerLayer').mockImplementation((value) => {
    layer = value
  })
  vi.spyOn(render, 'registerTeardownCleanup').mockReturnValue(() => undefined)
  vi.spyOn(render, 'addElement').mockReturnValue({} as never)
  vi.spyOn(render, 'getElementById').mockReturnValue({} as never)
  const element = {
    save: vi.fn(() => ({ id: 'shape', type: 'shape', visible: true })),
    getAllComputedData: vi.fn(() => ({ color: '#000000' }))
  }

  vi.spyOn(sceneTree, 'getElementById').mockReturnValue(element as never)
  const { RenderSceneTree } = await import('../stores/scene-tree.js')
  const store = new RenderSceneTree()

  try {
    store.addElementById('shape')
    store.updateElement('shape', 'computed', 'color', '#000000', '#ff0000')
    expect(request).toHaveBeenCalledTimes(1)
    expect(
      store.updateElement('shape', 'computed', 'color', '#ffffff', '#000000')
        .status
    ).toBe('resynced')
    expect(store.hasPendingChanges()).toBe(false)
    update.mockClear()
    element.save.mockClear()
    element.getAllComputedData.mockClear()
    expect(layer.shouldUpdate?.()).toBe(true)
    expect(layer.update?.()).toBe(false)
    expect(update).not.toHaveBeenCalled()
    expect(layer.shouldUpdate?.()).toBe(false)
    request.mockClear()
    store.updateElement('shape', 'computed', 'color', '#000000', '#00ff00')
    store.updateElement('shape', 'computed', 'color', '#00ff00', '#0000ff')
    expect(request).toHaveBeenCalledTimes(1)
    expect(layer.shouldUpdate?.()).toBe(true)
    expect(layer.update?.()).toBe(true)
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]?.[4]).toMatchObject({ color: '#0000ff' })
    expect(element.save).not.toHaveBeenCalled()
    expect(element.getAllComputedData).not.toHaveBeenCalled()
    expect(layer.shouldUpdate?.()).toBe(false)
  } finally {
    vi.restoreAllMocks()
  }
})
