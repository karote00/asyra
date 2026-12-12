// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import type { EnginePlatform } from '../spatial/three-engine.js'
import { createSpatialRenderEngine } from '../spatial/lazy-engine.js'

const native = vi.hoisted(() => ({ create: vi.fn() }))

vi.mock('../spatial/webgpu-platform.js', () => ({
  createWebGPUPlatform: native.create
}))

it('releases a native driver prepared after deferred startup was retired', async () => {
  let resolve!: (platform: EnginePlatform) => void
  let started!: () => void
  const entered = new Promise<void>((yes) => {
    started = yes
  })
  const pending = new Promise<EnginePlatform>((yes) => {
    resolve = yes
  })
  const dispose = vi.fn()
  const createDriver = vi.fn(() => ({ dispose }))

  native.create.mockImplementation(() => {
    started()

    return pending
  })
  const engine = createSpatialRenderEngine({}, { backend: 'webgpu' })
  const starting = engine.initialize({
    host: document.createElement('div'),
    width: 640,
    height: 480
  })
  const rejected = expect(starting).rejects.toThrow(/retired/)

  await entered
  engine.destroy()
  resolve({ createDriver, dispose } as unknown as EnginePlatform)
  await rejected
  engine.destroy()
  expect(createDriver).not.toHaveBeenCalled()
  expect(dispose).toHaveBeenCalledTimes(1)
})

it('releases the prepared native driver when initialization admission fails', async () => {
  const dispose = vi.fn()

  native.create.mockResolvedValue({ dispose })
  const engine = createSpatialRenderEngine({}, { backend: 'webgpu' })

  await expect(
    engine.initialize({
      host: document.createElement('div'),
      width: 0,
      height: 480
    })
  ).rejects.toThrow()
  engine.destroy()
  expect(dispose).toHaveBeenCalledTimes(1)
})
