import systemContext from '@asyra/system-context'
import { describe, expect, it, vi } from 'vitest'
import { Core } from '../core.js'

const PROPERTY_KEY = 'preset-cleanup-test-property'

const createCoreForTest = (requestRender = vi.fn()) =>
  new Core({
    inputSystem: {} as never,
    factory: {
      registerTransactionReplayHandler: vi.fn(() => () => undefined),
      subscribeToCommitCapture: vi.fn(() => () => undefined),
      subscribeToTransactionStatus: vi.fn(() => () => undefined),
      reportPersistenceStatus: vi.fn()
    } as never,
    props: {} as never,
    render: {
      getViewportPosition: () => ({ x: 0, y: 0 }),

      getViewportScale: () => 1,

      requestRender
    } as never,
    sceneTree: {} as never,
    selection: {} as never,
    systemContext
  })

describe('Core system-property lifecycle facade', () => {
  it('requests one render after a successful managed property update', () => {
    const requestRender = vi.fn()
    const core = createCoreForTest(requestRender)

    try {
      core.defineSystemProperty(PROPERTY_KEY, 1)

      core.setSystemProperty(PROPERTY_KEY, 2)

      expect(requestRender).toHaveBeenCalledTimes(1)
    } finally {
      systemContext.unregisterProperty(PROPERTY_KEY)
    }
  })

  it('uses one property namespace for both registration methods', () => {
    const core = createCoreForTest()

    try {
      const original = core.defineSystemProperty(PROPERTY_KEY, 1)

      expect(() => core.registerSystemProperty(PROPERTY_KEY, 2)).toThrow(
        /already registered/
      )
      expect(core.getSystemPropertyObservable(PROPERTY_KEY)).toBe(original)
      expect(core.unregisterSystemProperty(PROPERTY_KEY)).toBe(true)
      const replacement = core.registerSystemProperty(PROPERTY_KEY, 2)

      expect(replacement).not.toBe(original)
      expect(() => core.defineSystemProperty(PROPERTY_KEY, 3)).toThrow(
        /already registered/
      )
      expect(core.getSystemProperty(PROPERTY_KEY)).toBe(2)
    } finally {
      systemContext.unregisterProperty(PROPERTY_KEY)
    }
  })

  it('reports and unregisters a managed property while composition is open', () => {
    const core = createCoreForTest()

    try {
      expect(core.hasSystemProperty(PROPERTY_KEY)).toBe(false)
      core.defineSystemProperty(PROPERTY_KEY, 1)
      expect(core.hasSystemProperty(PROPERTY_KEY)).toBe(true)
      expect(core.unregisterSystemProperty(PROPERTY_KEY)).toBe(true)
      expect(core.hasSystemProperty(PROPERTY_KEY)).toBe(false)
      expect(core.unregisterSystemProperty(PROPERTY_KEY)).toBe(false)
    } finally {
      systemContext.unregisterProperty(PROPERTY_KEY)
    }
  })

  it('supports unregister and re-registration on a running Core', async () => {
    const core = createCoreForTest()

    core.defineSystemProperty(PROPERTY_KEY, 1)
    core.setRenderer({
      name: 'system-property-test-renderer',
      init: vi.fn(async () => ({ canvas: null, instance: null })),
      destroy: vi.fn(),

      getViewportPosition: () => ({ x: 0, y: 0 }),

      getViewportScale: () => 1,

      setViewportPosition: vi.fn(),
      setViewportScale: vi.fn(),
      resize: vi.fn(),

      getCanvas: () => null,

      getInstance: () => null
    })
    try {
      await core.start(document.createElement('div'), { width: 1, height: 1 })

      core.unregisterSystemProperty(PROPERTY_KEY)
      expect(core.hasSystemProperty(PROPERTY_KEY)).toBe(false)
      core.defineSystemProperty(PROPERTY_KEY, 2)
      expect(core.hasSystemProperty(PROPERTY_KEY)).toBe(true)
    } finally {
      systemContext.unregisterProperty(PROPERTY_KEY)
    }
  })
})
