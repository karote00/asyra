import { mocks } from '../../spatial/__tests__/host-fixture'
import { InputType, DefaultPointerEventData } from '@asyra/utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../load-scene', async () => {
  const { box } = await import('../../assets/geometry')
  const { part } = await import('../../assets/catalog')
  const { buildSpatialMeshes } = await import('../reference-scene')

  return {
    loadScene: vi.fn(async () => ({
      assemblies: 1,
      meshes: buildSpatialMeshes(
        {
          parts: [part('body', box([1, 1, 1]), 0xffffff, 'plain')],
          labels: [],
          assemblies: []
        },
        {}
      )
    }))
  }
})
import { loadScene } from '../load-scene'
import { startReferenceScene } from '../runtime'
import { startAssetPreview } from '../../preview/runtime'

describe('reference scene session lifetime', () => {
  const cleanup: (() => void)[] = []

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    cleanup.splice(0).forEach((dispose) => dispose())
  })
  it('releases once, ignores a retired resize callback and allows a successor', async () => {
    const callbacks: (() => void)[] = []
    const disconnect = vi.fn()

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback)
        }

        observe() {
          /* The test controls delivery explicitly. */
        }

        disconnect = disconnect
      }
    )
    const host = document.createElement('div')
    const preview = await startReferenceScene(host)

    await expect(
      startReferenceScene(document.createElement('div'))
    ).rejects.toThrow('already active')
    await expect(startAssetPreview(host)).rejects.toThrow('already active')
    expect(mocks.preset).toHaveBeenCalledOnce()
    expect(mocks.preset).toHaveBeenCalledWith(
      expect.objectContaining(mocks.owner),
      expect.objectContaining({
        defaults: ['input'],
        spatial: expect.objectContaining({
          bloom: { strength: 0.315, radius: 8 }
        })
      })
    )
    expect(loadScene).toHaveBeenCalledOnce()
    const { update, shouldUpdate } =
      mocks.owner.registerRenderLayer.mock.calls[0][0]
    const viewChanged = vi.fn()
    const unsubscribe = preview.subscribe(viewChanged)

    expect(mocks.owner.requestRender).toHaveBeenCalledOnce()
    update()
    expect(shouldUpdate()).toBe(false)
    preview.move(1, 0)
    preview.move(1, 0)
    expect(viewChanged).toHaveBeenCalledOnce()
    expect(shouldUpdate()).toBe(true)
    expect(mocks.owner.requestRender).toHaveBeenCalledTimes(2)
    unsubscribe()
    update()
    for (let i = 0; i < 20; i++) {
      preview.focusPlace('tea')
      preview.follow('mina')
      preview.overview()
      preview.move(1, 0)
      preview.move(0, 1, true)
    }

    expect(viewChanged).toHaveBeenCalledOnce()
    expect(mocks.owner.requestRender).toHaveBeenCalledTimes(3)
    const frames = new Map<number, FrameRequestCallback>()
    let frameId = 0
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.set(++frameId, callback)

        return frameId
      })
    const cancelFrame = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id) => {
        frames.delete(id)
      })

    cleanup.push(
      () => requestFrame.mockRestore(),
      () => cancelFrame.mockRestore()
    )
    expect(mocks.owner.registerInputKeyCombinations).toHaveBeenCalledTimes(2)
    const [registration] = Object.values(
      mocks.owner.registerInputKeyCombinations.mock.calls[0][0]
    )
    const onInput = registration[0].callback

    if (!onInput) {
      throw new Error('Missing input callback')
    }

    const start = performance.now()

    onInput({
      type: InputType.KEYBOARD,
      keys: ['W'],
      modifiers: { shift: false, ctrl: false, alt: false, meta: false },
      pointer: DefaultPointerEventData,
      keyboard: {
        phase: 'down',
        changedKey: 'W',
        target: document.body,
        repeat: false,
        isComposing: false
      }
    })
    for (let i = 1; i <= 60; i++) {
      const pending = [...frames.values()]

      frames.clear()
      pending.forEach((callback) => callback(start + (i * 1000) / 60))
    }

    expect(frames.size).toBe(1)
    expect(loadScene).toHaveBeenCalledOnce()
    expect(mocks.owner.defineSystemProperty).not.toHaveBeenCalled()
    expect(mocks.owner.setSystemProperty).not.toHaveBeenCalled()
    expect(mocks.owner.requestRender).toHaveBeenCalled()
    callbacks[0]()
    expect(mocks.owner.resizeRenderer).not.toHaveBeenCalled()
    Object.defineProperty(host, 'clientWidth', { value: 900 })
    callbacks[0]()
    callbacks[0]()
    expect(mocks.owner.resizeRenderer).toHaveBeenCalledOnce()
    await Promise.all([preview.dispose(), preview.dispose()])
    expect(disconnect).toHaveBeenCalledOnce()
    expect(mocks.unregisterInput).toHaveBeenCalledTimes(2)
    expect(frames.size).toBe(0)
    expect(mocks.owner.unregisterRenderLayer).toHaveBeenCalledOnce()
    expect(mocks.owner.resetRuntime).toHaveBeenCalledOnce()
    const successor = await startReferenceScene(document.createElement('div'))

    mocks.owner.resizeRenderer.mockClear()
    callbacks[0]()
    expect(mocks.owner.resizeRenderer).not.toHaveBeenCalled()
    expect(() => preview.overview()).toThrow('disposed')
    callbacks[1]()
    expect(mocks.owner.resizeRenderer).not.toHaveBeenCalled()
    await successor.dispose()
  })
  it('cleans a failed startup before permitting a subsequent session', async () => {
    mocks.owner.start.mockRejectedValueOnce(
      new Error('renderer startup failed')
    )
    await expect(
      startReferenceScene(document.createElement('div'))
    ).rejects.toThrow('renderer startup failed')
    expect(mocks.owner.unregisterRenderLayer).toHaveBeenCalledOnce()
    expect(mocks.owner.resetRuntime).toHaveBeenCalledOnce()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {
          /* No resize delivery is needed in this startup case. */
        }

        disconnect() {
          /* Cleanup work is asserted at the Core owner boundary. */
        }
      }
    )
    const next = await startReferenceScene(document.createElement('div'))

    await next.dispose()
    expect(mocks.owner.resetRuntime).toHaveBeenCalledTimes(2)
  })
})
