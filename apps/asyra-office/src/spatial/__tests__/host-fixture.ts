import type { RawInputEvent } from '@asyra/utils'
import { vi } from 'vitest'

// Keep Core UI state and reset real while isolating browser rendering.
const mocks = vi.hoisted(() => {
  const unregisterInput = vi.fn()
  const owner = {
    registerInputKeyCombinations: vi.fn(
      (
        _config: Record<
          string,
          { callback?: (raw: RawInputEvent) => unknown }[]
        >
      ) => unregisterInput
    ),
    requestRender: vi.fn(),
    defineSystemProperty: vi.fn(),
    setSystemProperty: vi.fn(),
    registerRenderLayer: vi.fn(),
    unregisterRenderLayer: vi.fn(),
    defineFeature: vi.fn((_id, _events, options) => ({ api: options.api })),
    load: vi.fn(),
    start: vi.fn().mockResolvedValue(undefined),
    resizeRenderer: vi.fn(),
    resetRuntime: vi.fn()
  }

  return { owner, preset: vi.fn(), unregisterInput }
})

vi.mock('@asyra/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@asyra/core')>()

  mocks.owner.resetRuntime.mockImplementation(async () => {
    await actual.default.resetRuntime()

    return mocks.owner
  })

  return {
    ...actual,
    default: {
      ...mocks.owner,

      getPresetDependencies: () => ({
        render: { requestRender: mocks.owner.requestRender }
      }),

      getCanvas: () => document.createElement('canvas'),

      getSessionManager: () => ({}),

      defineUIProperty: (
        ...args: Parameters<typeof actual.default.defineUIProperty>
      ) => actual.default.defineUIProperty(...args),

      setUIProperty: (
        ...args: Parameters<typeof actual.default.setUIProperty>
      ) => actual.default.setUIProperty(...args),

      getUIProperty: (key: string) => actual.default.getUIProperty(key),

      onUIPropertyChange: (
        ...args: Parameters<typeof actual.default.onUIPropertyChange>
      ) => actual.default.onUIPropertyChange(...args)
    }
  }
})
vi.mock('@asyra/preset', () => ({
  applyPreset: mocks.preset,
  PresetDefaults: { INPUT: 'input' },
  PresetProfiles: { '3D': '3D' }
}))

export { mocks }
