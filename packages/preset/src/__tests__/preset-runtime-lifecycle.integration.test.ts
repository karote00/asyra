import factory from '@asyra/factory'
import { afterEach, describe, expect, it, vi } from 'vitest'
import core from '@asyra/core'
import { Render, renderSceneTreeStore } from '@asyra/render'
import { applyPreset } from '../preset.js'
import { PresetProfiles, PresetDefaults } from '../constants.js'
import { PresetCatalog } from '../catalog.js'
import { InputSystemEvents } from '../events/input-events.js'
import {
  InputSystemPropertyKeys,
  PresetSystemPropertyKeys
} from '../system-property-keys.js'
import { bindPresetProfileProvider } from '../composition/profile-provider.js'

const spatial = vi.hoisted(() => ({
  created: [] as import('@asyra/render-engine/testing').RecordingRenderEngine[],
  options: [] as unknown[],
  fail: false
}))

vi.mock('../spatial/three-engine.js', async () => {
  const { RecordingRenderEngine } = await import('@asyra/render-engine/testing')
  const { RenderEngineCapabilities } = await import('@asyra/render-engine')

  return {
    ThreeEngine: class extends RecordingRenderEngine {
      constructor(_platform?: unknown, options?: unknown) {
        super({
          name: 'official-profile-lifecycle',
          capabilities: Object.values(RenderEngineCapabilities)
        })
        spatial.created.push(this)
        spatial.options.push(options)
        const initialize = this.initialize.bind(this)

        this.initialize = (input) => {
          if (spatial.fail) {
            throw new Error('WebGL initialization rejected')
          }

          return {
            ...initialize(input),
            surface: document.createElement('canvas')
          }
        }

        const destroy = this.destroy.bind(this)

        this.destroy = vi.fn(destroy)
      }
    }
  }
})

const empty = {
  version: '1.0.0',
  props: {},
  sceneTree: { workspace: '', workspaceList: [], elements: {} }
}

const start = async (host: HTMLElement) => {
  core.setRenderer({
    name: 'preset-lifecycle-surface',

    init: async () => ({
      canvas: document.createElement('canvas'),
      instance: null
    }),

    destroy: vi.fn(),

    getCanvas: () => null,

    getInstance: () => null,

    getViewportPosition: () => ({ x: 0, y: 0 }),

    getViewportScale: () => 1,

    setViewportPosition: vi.fn(),
    setViewportScale: vi.fn(),
    resize: vi.fn()
  })
  await core.start(host, { width: 100, height: 100 })
}

afterEach(async () => {
  vi.restoreAllMocks()
  if (core.getRuntimeState() === 'active') {
    await core.resetRuntime()
  }
})

describe('Preset complete Core handoff', () => {
  it('keeps profile installation closed while ordinary registrations remain open', async () => {
    await start(document.createElement('div'))
    expect(core.isCompositionOpen()).toBe(true)
    expect(core.isStartupOpen()).toBe(false)
    expect(() =>
      applyPreset(core, {
        profile: PresetProfiles.CUSTOM,
        defaults: [PresetDefaults.INPUT]
      })
    ).toThrow('unstarted Core')
    const action = core.defineFeature('runtime-action', undefined, {
      api: { read: () => 42 }
    })

    expect(action.api.read()).toBe(42)
    expect(action.dispose()).toBe(true)
    expect(() => core.getFeature('runtime-action')).toThrow()
  })

  it('installs the advertised custom input events and properties without a renderer', () => {
    const descriptor = PresetCatalog.defaults.find(
      (entry) => entry.id === PresetDefaults.INPUT
    )
    const events = vi.spyOn(core, 'registerEvent')
    const properties = vi.spyOn(core, 'defineSystemProperty')

    const result = applyPreset(core, {
      profile: PresetProfiles.CUSTOM,
      defaults: [PresetDefaults.INPUT]
    })

    expect(descriptor?.provides).toEqual(['input-events', 'input-properties'])
    expect(result.appliedDefaults).toEqual([PresetDefaults.INPUT])
    expect(core.hasRenderEngineProvider()).toBe(false)
    expect(core.isCompositionOpen()).toBe(true)
    expect(
      events.mock.calls.map(([value]) =>
        typeof value === 'string' ? value : value.eventName
      )
    ).toEqual(Object.values(InputSystemEvents))
    expect(properties.mock.calls.map(([key]) => key).sort()).toEqual(
      Object.values(InputSystemPropertyKeys).sort()
    )
  })

  it('reapplies all defaults to a fresh Core without retaining prior load subscriptions or managed state', async () => {
    const first = core,
      host = document.createElement('div')

    applyPreset(first, { profile: PresetProfiles.CUSTOM })
    const oldZoom = first.getSystemPropertyObservable<number>(
      PresetSystemPropertyKeys.ZOOM
    )
    const completed = vi.fn()

    oldZoom?.subscribe({ complete: completed })
    await start(host)
    const next = await first.resetRuntime()

    expect(core).toBe(next)
    expect(completed).toHaveBeenCalledOnce()
    expect(host.querySelectorAll('canvas')).toHaveLength(0)
    expect(next.getRegistrations()).toEqual([])
    expect(next.hasSystemProperty(PresetSystemPropertyKeys.ZOOM)).toBe(false)

    applyPreset(next, { profile: PresetProfiles.CUSTOM })
    const reload = vi.spyOn(renderSceneTreeStore, 'reload')

    next.load(empty)
    expect(reload).toHaveBeenCalledOnce()
    expect(next.getUndoHistoryDepth()).toBe(0)
    await start(host)
    await next.resetRuntime()
    expect(host.querySelectorAll('canvas')).toHaveLength(0)
    applyPreset(core, { profile: PresetProfiles.CUSTOM, defaults: [] })
    expect(core.getRegistrations()).toEqual([])
  })
})

it('starts the official 3D provider once, retires INPUT and surface ownership, and reapplies to a fresh Core', async () => {
  const host = document.createElement('div')
  const initialCount = spatial.created.length
  const first = core

  applyPreset(first, {
    profile: PresetProfiles['3D'],
    defaults: [PresetDefaults.INPUT]
  })
  expect(spatial.created).toHaveLength(initialCount)
  first.load(empty)
  await first.start(host, { width: 100, height: 100 })
  expect(spatial.created).toHaveLength(initialCount + 1)
  expect(host.querySelectorAll('canvas')).toHaveLength(1)
  const engine = spatial.created.at(-1)

  if (!engine) {
    throw new Error('Missing initialized delegate')
  }

  const next = await first.resetRuntime()

  expect(engine.destroy).toHaveBeenCalledOnce()
  expect(host.querySelectorAll('canvas')).toHaveLength(0)
  expect(next.getRegistrations()).toEqual([])
  expect(next.hasRenderEngineProvider()).toBe(false)
  expect(() =>
    applyPreset(first, { profile: PresetProfiles['3D'], defaults: [] })
  ).toThrow()
  applyPreset(next, { profile: PresetProfiles['3D'], defaults: [] })
  next.load(empty)
  await next.start(host, { width: 100, height: 100 })
  expect(spatial.created).toHaveLength(initialCount + 2)
  expect(spatial.created.at(-1)).not.toBe(engine)
  await next.resetRuntime()
  expect(engine.destroy).toHaveBeenCalledOnce()
  expect(host.querySelectorAll('canvas')).toHaveLength(0)
})

it('preserves official initialization failure without a fallback canvas and cleans the failed generation', async () => {
  const host = document.createElement('div')
  const first = core

  applyPreset(first, { profile: PresetProfiles['3D'], defaults: [] })
  spatial.fail = true
  try {
    await expect(
      first.start(host, { width: 100, height: 100 })
    ).rejects.toThrow('WebGL initialization rejected')
    expect(host.querySelectorAll('canvas')).toHaveLength(0)
    const engine = spatial.created.at(-1)

    if (!engine) {
      throw new Error('Missing initialized delegate')
    }

    expect(engine.destroy).toHaveBeenCalledOnce()
    const next = await first.resetRuntime()

    expect(engine.destroy).toHaveBeenCalledOnce()
    expect(next.hasRenderEngineProvider()).toBe(false)
    expect(next.getRegistrations()).toEqual([])
  } finally {
    spatial.fail = false
  }
})

it('keeps simultaneous official provider lifetimes isolated through Render', async () => {
  const first = new Render(),
    second = new Render()

  for (const render of [first, second]) {
    bindPresetProfileProvider(
      {
        setRenderEngineProvider: (provider) =>
          render.setEngineProvider(provider)
      },
      PresetProfiles['3D']
    )
  }

  try {
    await first.init(100, 100, 0)
    const firstEngine = spatial.created.at(-1)

    await second.init(200, 200, 0)
    const secondEngine = spatial.created.at(-1)

    if (!firstEngine || !secondEngine) {
      throw new Error('Missing delegates')
    }

    expect(firstEngine).not.toBe(secondEngine)
    first.resetRuntime()
    expect(firstEngine.destroy).toHaveBeenCalledOnce()
    expect(secondEngine.destroy).not.toHaveBeenCalled()
    expect(second.getEngine()?.execute({ type: 'flush' }).status).toBe(
      'applied'
    )
    second.resetRuntime()
    expect(secondEngine.destroy).toHaveBeenCalledOnce()
  } finally {
    first.resetRuntime()
    second.resetRuntime()
  }
})

it('delivers detached App presentation settings to the deferred concrete owner', async () => {
  const hemisphere: [number, number, number] = [0xabcdef, 0x123456, 2]
  const lighting = {
    hemisphere,
    keyPosition: [1, 2, 3] as const,
    fillPosition: [-1, 2, -3] as const,
    shadowExtent: 8,
    shadowFar: 40,
    castShadows: false
  }
  const first = core

  applyPreset(first, {
    profile: PresetProfiles['3D'],
    defaults: [],
    spatial: { lighting, softwareShadowFallback: false }
  })
  hemisphere[2] = 99
  lighting.shadowFar = 500
  first.load(empty)
  await first.start(document.createElement('div'), { width: 100, height: 100 })
  expect(spatial.options.at(-1)).toEqual({
    softwareShadowFallback: false,
    lighting: {
      ...lighting,
      hemisphere: [0xabcdef, 0x123456, 2],
      shadowFar: 40
    }
  })
  expect(Object.isFrozen(spatial.options.at(-1))).toBe(true)
  await first.resetRuntime()
})

it('keeps spatial options frozen when composing a custom pointer mode', async () => {
  applyPreset(core, {
    profile: PresetProfiles['3D'],
    defaults: [PresetDefaults.INPUT],
    enginePointerEvents: 'move',
    spatial: { softwareShadowFallback: false }
  })
  core.load(empty)
  await core.start(document.createElement('div'), { width: 100, height: 100 })
  const options = spatial.options.at(-1)

  expect(options).toEqual({
    enginePointerEvents: 'move',
    softwareShadowFallback: false
  })
  expect(Object.isFrozen(options)).toBe(true)
  await core.resetRuntime()
})

it('publishes the final preview without computing selection properties twice', async () => {
  applyPreset(core, {
    profile: PresetProfiles['2D'],
    defaults: [PresetDefaults.UI_CONTEXT]
  })
  await start(document.createElement('div'))
  const ui = core.getPresetDependencies().uiContext
  const recompute = vi.spyOn(ui, 'recomputeSelectionProperties')

  core.runTransaction(() => {
    const preview = core.beginSelectionPreview('element')

    preview.update(['right'])
    preview.update(['left', 'right'])
    preview.update(['left'])
    expect(recompute).toHaveBeenCalledTimes(3)
    preview.commit()
  })
  expect(recompute).toHaveBeenCalledTimes(3)
  expect(ui.get('elementSelection')).toEqual(new Set(['left']))
  core.runTransaction(() => core.selectElements(['left', 'right']))
  expect(recompute).toHaveBeenCalledTimes(4)
  core.runTransaction(() => core.selectElements([]))
  expect(recompute).toHaveBeenCalledTimes(5)
})

it('keeps the planar selection outline out of UI Context registration', async () => {
  applyPreset(core, {
    profile: PresetProfiles['2D'],
    defaults: [PresetDefaults.UI_CONTEXT]
  })
  await start(document.createElement('div'))

  const { registry } = core.getPresetDependencies().uiContext

  expect(registry.getRegistration('elementSelection')).toBeDefined()
  expect(registry.getRegistration('selectionBounds')).toBeUndefined()
})

it('installs spatial UI Context and selection without a two-dimensional overlay', async () => {
  const first = core
  const layers = vi.spyOn(first, 'registerRenderLayer')
  const result = applyPreset(first, {
    profile: PresetProfiles['3D'],
    defaults: [PresetDefaults.UI_CONTEXT]
  })

  expect(result.appliedDefaults).toEqual([
    PresetDefaults.SELECTION,
    PresetDefaults.UI_CONTEXT
  ])
  expect(first.getSelection('element')).toBeDefined()
  expect(first.hasSharedDataChannel('sceneTree')).toBe(true)
  expect(first.getUIProperty('elementDataMap')).toEqual({})
  expect(first.getUIProperty('flattenedElementIds')).toEqual([])
  expect(layers).not.toHaveBeenCalled()
  await first.start(document.createElement('div'), { width: 100, height: 100 })
  const next = await first.resetRuntime()

  expect(next.getSelection('element')).toBeUndefined()
  expect(next.getUIProperty('elementDataMap')).toBeUndefined()
})

it('projects a spatial edit once through the canonical applied changes owner', async () => {
  const first = core

  first.definePropertyComponent({
    type: 'spatial-test-position',
    defaults: { position: [0, 0, 0] },
    persistKeys: ['position'],
    valueKeys: ['position']
  })
  first.defineComponent({
    type: 'spatial-test-item',
    idPrefix: 'spatial-test-item',
    namePrefix: 'Spatial test item',
    properties: [
      { name: 'placement', type: 'spatial-test-position', alias: ['position'] }
    ]
  })
  first.registerRenderStrategy('spatial-test-item', () => undefined)
  applyPreset(first, {
    profile: PresetProfiles['3D'],
    defaults: [PresetDefaults.UI_CONTEXT]
  })
  first.load(empty)
  await first.start(document.createElement('div'), { width: 100, height: 100 })
  const id = core.runTransaction(() =>
    first.createElement({ type: 'spatial-test-item' })
  )
  const { sceneTree } = first.getPresetDependencies()
  const detail = vi.spyOn(sceneTree, 'projectLocalComputedDataFromChanges')
  const resolveAgain = vi.spyOn(
    sceneTree,
    'projectLocalComputedDataFromPropertyIds'
  )

  core.runTransaction(() =>
    first.updateElementProperties(
      [{ elementId: id, values: { position: [1, 2, 3] } }],
      { sharedDelivery: 'immediate' }
    )
  )
  expect(first.getElementComputedData(id, ['position'])).toEqual({
    position: [1, 2, 3]
  })
  expect(detail).toHaveBeenCalledTimes(1)
  expect(resolveAgain).not.toHaveBeenCalled()
})

it('projects applied fields once and preserves unrelated live values through replay', async () => {
  core.definePropertyComponent({
    type: 'test-placement',
    defaults: { x: 0, y: 0 },
    persistKeys: ['x', 'y'],
    valueKeys: ['x', 'y']
  })
  core.defineComponent({
    type: 'test-item',
    idPrefix: 'test-item',
    namePrefix: 'Test item',
    properties: [
      { name: 'placement', type: 'test-placement', alias: ['x', 'y'] }
    ]
  })
  core.registerRenderStrategy('test-item', () => undefined)
  applyPreset(core, {
    profile: PresetProfiles.CUSTOM,
    defaults: [PresetDefaults.UI_CONTEXT]
  })
  core.load(empty)
  await start(document.createElement('div'))
  const id = core.runTransaction(() =>
    core.createElement({ type: 'test-item' })
  )
  const { sceneTree } = core.getPresetDependencies()
  const detail = vi.spyOn(sceneTree, 'projectLocalComputedDataFromChanges')
  const full = vi.spyOn(sceneTree, 'projectLocalComputedDataFromPropertyIds')
  const depth = core.getUndoHistoryDepth()

  core.updateLocalComputedData([{ elementId: id, values: { y: 99 } }])

  const read = () => core.getElementComputedData(id, ['x', 'y'])

  expect(read()).toEqual({ x: 0, y: 99 })
  core.runTransaction(() =>
    core.updateElementProperties([{ elementId: id, values: { x: 5 } }], {
      sharedDelivery: 'immediate'
    })
  )
  expect(detail).toHaveBeenCalledOnce()
  expect(full).not.toHaveBeenCalled()
  expect(read()).toEqual({ x: 5, y: 99 })
  expect(core.getUndoHistoryDepth()).toBe(depth + 1)
  factory.undo()
  expect(read()).toEqual({ x: 0, y: 99 })
  factory.redo()
  expect(read()).toEqual({ x: 5, y: 99 })
  expect(full).not.toHaveBeenCalled()
})

it('delivers ordered ranked previews once without requesting mutable copies until commit', async () => {
  applyPreset(core, {
    profile: PresetProfiles['2D'],
    defaults: [PresetDefaults.UI_CONTEXT]
  })
  await start(document.createElement('div'))
  const selection = core.getSelection('element')

  if (!selection) {
    throw new Error('Expected element selection')
  }

  const ui = core.getPresetDependencies().uiContext
  const recompute = vi.spyOn(ui, 'recomputeSelectionProperties')
  const reads = vi.spyOn(selection, 'getSelectedIds')

  const read = () => ui.get<Set<string>>('elementSelection')

  const resolve = (id: string) => id

  const depth = core.getUndoHistoryDepth()

  core.runTransaction(() => {
    const preview = core.beginSelectionPreview('element')

    reads.mockClear()
    preview.updateRanked(
      { reset: true, added: [{ rank: 1, id: 'right' }], removed: [] },
      resolve
    )
    const first = read()

    preview.updateRanked(
      { reset: false, added: [{ rank: 0, id: 'left' }], removed: [] },
      resolve
    )
    expect(first?.has('left')).toBe(false)
    expect(read()?.has('left')).toBe(true)
    expect(recompute).toHaveBeenCalledTimes(2)
    expect(reads.mock.calls).not.toContainEqual([])
    expect(core.getUndoHistoryDepth()).toBe(depth)
    preview.commit()
  })
  expect(recompute).toHaveBeenCalledTimes(2)
  expect(core.getUndoHistoryDepth()).toBe(depth + 1)
  expect([...selection.getSelectedIds()]).toEqual(['left', 'right'])
  expect([...(read() ?? [])]).toEqual(['left', 'right'])
  factory.undo()
  expect(selection.getSelectedIds().size).toBe(0)
  factory.redo()
  expect([...(read() ?? [])]).toEqual(['left', 'right'])
})
