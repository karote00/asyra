// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { BaseSelection } from '@asyra/selection'
import { propertyRegistry, default as uiContext } from '@asyra/ui-context'
import { renderSceneTreeStore, renderSelectionStore } from '@asyra/render'
import {
  EntityTypes,
  PROPS_ACTIONS,
  SCENE_TREE_ACTIONS,
  subscribeToDiagnosticCounters,
  type PropsChange,
  type SceneTreeChange,
  type SelectionChange
} from '@asyra/utils'
import {
  EventTypes,
  type UpdateComputedDataBatchEvent,
  publishAppliedEventBatch,
  publishEvent,
  publishEventsToObservers,
  publishLocalSceneTreeChanges,
  runTransaction
} from '@asyra/reactive-events'
import { registerSelections } from '../selection/register-default-selections.js'
import {
  projectLocalComputedEventToRender,
  registerDefaultDataChannelObservers
} from '../subscriptions/data-channel.js'
import type { PresetCoreAPIs, PresetDependencies } from '../types.js'
import { VECTOR_COMPONENT_DEFINITION } from '../components/vector.js'
import {
  SelectionActions,
  SelectionChannels,
  SelectionEventNames
} from '../selection/channels.js'

const projectionOwner = Symbol('test Scene Tree projection')

const projectSceneChanges = (
  changes: readonly unknown[],
  owner = projectionOwner
) => publishLocalSceneTreeChanges(changes as readonly SceneTreeChange[], owner)

interface TestDataChannelObserver {
  onBatch?: (changes: readonly unknown[]) => void
  onChange?: (change: unknown) => void
}

const deliverObserverChanges = (
  observer: TestDataChannelObserver | undefined,
  changes: readonly unknown[]
): void => {
  if (observer?.onBatch) {
    observer.onBatch(changes)

    return
  }

  changes.forEach((change) => observer?.onChange?.(change))
}

const createDeps = (owner = projectionOwner): PresetDependencies =>
  ({
    uiContext,
    renderSelectionStore,
    renderSceneTreeStore,
    sceneTree: {
      projectionOwner: owner,

      getElementById: () => undefined,

      getAllElements: () => new Map(),

      currentWorkspace: undefined
    },
    systemContext: {
      getManagedProperty: () => undefined,

      getSystemContextSnapshot: () => ({
        primaryTool: 'select',
        mousePosition: { x: 0, y: 0 }
      })
    },
    render: {
      getElementById: () => undefined,

      getViewportPosition: () => ({ x: 0, y: 0 }),

      getViewportScale: () => 1,

      getMousePosInWorkspace: () => ({ x: 0, y: 0 }),

      zoomTo: () => undefined,

      panTo: () => undefined
    }
  }) as unknown as PresetDependencies

const VECTOR_TYPE = VECTOR_COMPONENT_DEFINITION.type

describe('Preset Selection Subscriptions', () => {
  it('submits canonical planar field rows once and preserves order when a strategy declines', () => {
    const attempt = vi
      .spyOn(renderSceneTreeStore, 'tryUpdateFieldRows')
      .mockReturnValue(true)
    const single = vi
      .spyOn(renderSceneTreeStore, 'updateElementBatch')
      .mockReturnValue({ status: 'applied', elementId: 'first' })
    const core = { getSelection: () => undefined } as unknown as PresetCoreAPIs
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      {
        renderScene: true,
        profile: '2D'
      }
    )
    const events = ['first', 'second'].map<UpdateComputedDataBatchEvent>(
      (id, i) => ({
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          id,
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: EventTypes.UPDATE_COMPUTED_DATA,
          changes: [
            { owner: 'computed' as const, key: 'x', before: i, after: i + 1 },
            { owner: 'computed' as const, key: 'y', before: i, after: i + 2 }
          ]
        }
      })
    )

    try {
      publishAppliedEventBatch(events)
      expect(attempt).toHaveBeenCalledOnce()
      expect(attempt.mock.calls[0][0][0]).toBe(events[0].payload)
      expect(attempt.mock.calls[0][0][1]).toBe(events[1].payload)
      expect(single).not.toHaveBeenCalled()
      attempt.mockReturnValue(false)
      publishAppliedEventBatch(events)
      expect(single.mock.calls.map(([id, changes]) => [id, changes])).toEqual(
        events.map(({ payload }) => [payload.id, payload.changes])
      )
    } finally {
      dispose()
      attempt.mockRestore()
      single.mockRestore()
    }
  })

  it('does not project an applied field twice and still projects structural changes', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const projectLocalComputedDataFromPropertyIds = vi.fn()
    const deps = {
      ...createDeps(),
      sceneTree: {
        ...createDeps().sceneTree,
        projectLocalComputedDataFromPropertyIds
      }
    } as unknown as PresetDependencies
    const changes: PropsChange[] = [
      {
        action: PROPS_ACTIONS.UPDATE_PROPERTY,
        eventName: EventTypes.UPDATE_PROPERTY,
        id: 'fill-1',
        key: 'color',
        before: '#cccccc',
        after: '#ff0000',
        options: {
          undoable: false,
          sharedDelivery: 'immediate'
        }
      },
      {
        action: PROPS_ACTIONS.UPDATE_PROPERTY,
        eventName: EventTypes.UPDATE_PROPERTY,
        id: 'fill-1',
        key: 'opacity',
        before: 1,
        after: 0.8,
        options: {
          undoable: false,
          sharedDelivery: 'immediate'
        }
      },
      {
        action: PROPS_ACTIONS.UPDATE_PROPERTY,
        eventName: EventTypes.UPDATE_PROPERTY,
        id: 'gradient-stop-1',
        key: 'color',
        before: '#000000',
        after: '#00ff00',
        options: {
          undoable: false,
          sharedDelivery: 'immediate'
        }
      }
    ]

    const dispose = registerDefaultDataChannelObservers(core, deps, undefined, {
      propertyProjection: true
    })

    expect(observers.get('preset.sceneTree.props')).toBeDefined()
    deliverObserverChanges(observers.get('preset.sceneTree.props'), changes)
    expect(projectLocalComputedDataFromPropertyIds).not.toHaveBeenCalled()
    deliverObserverChanges(observers.get('preset.sceneTree.props'), [
      {
        action: PROPS_ACTIONS.ADD_PROPERTY,
        eventName: EventTypes.ADD_PROPERTY,
        data: [{ id: 'fill-1' }, { id: 'gradient-stop-1' }, { id: 'fill-1' }]
      }
    ])
    expect(projectLocalComputedDataFromPropertyIds).toHaveBeenCalledOnce()
    expect(projectLocalComputedDataFromPropertyIds).toHaveBeenCalledWith([
      'fill-1',
      'gradient-stop-1'
    ])

    dispose()
    expect(observers.has('preset.sceneTree.props')).toBe(false)
  })

  it('projects local computed scalar, batch, and patch events without accepting raw owners', () => {
    const scalar = vi.spyOn(renderSceneTreeStore, 'updateElement')
    const batch = vi.spyOn(renderSceneTreeStore, 'updateElementBatch')
    const patch = vi.spyOn(renderSceneTreeStore, 'updateElementPatch')

    scalar.mockReturnValue({ status: 'applied', elementId: 'vector-1' })
    batch.mockReturnValue({ status: 'applied', elementId: 'vector-1' })
    patch.mockReturnValue({ status: 'applied', elementId: 'vector-1' })

    try {
      projectLocalComputedEventToRender({
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          id: 'vector-1',
          owner: 'computed',
          key: 'x',
          before: 0,
          after: 12
        }
      })
      projectLocalComputedEventToRender({
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: EventTypes.UPDATE_COMPUTED_DATA,
          id: 'vector-1',
          changes: [
            {
              owner: 'computed',
              key: 'y',
              before: 0,
              after: 18
            }
          ]
        }
      })
      projectLocalComputedEventToRender({
        type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
        payload: {
          id: 'vector-1',
          patch: {
            values: {
              width: {
                before: 20,
                after: 24
              }
            }
          }
        }
      })
      projectLocalComputedEventToRender({
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          id: 'vector-1',
          owner: 'raw',
          key: 'visible',
          before: true,
          after: false
        }
      })
      projectLocalComputedEventToRender({
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: EventTypes.UPDATE_COMPUTED_DATA,
          id: 'vector-1',
          changes: [
            {
              owner: 'computed',
              key: 'x',
              before: 12,
              after: 14
            },
            {
              owner: 'raw',
              key: 'visible',
              before: true,
              after: false
            }
          ]
        }
      })

      expect(scalar).toHaveBeenCalledTimes(1)
      expect(scalar).toHaveBeenCalledWith(
        'vector-1',
        'computed',
        'x',
        0,
        12,
        undefined
      )
      expect(batch).toHaveBeenCalledTimes(1)
      expect(batch).toHaveBeenCalledWith(
        'vector-1',
        [
          {
            owner: 'computed',
            key: 'y',
            before: 0,
            after: 18
          }
        ],
        undefined
      )
      expect(patch).toHaveBeenCalledTimes(1)
      expect(patch).toHaveBeenCalledWith(
        'vector-1',
        {
          values: {
            width: {
              before: 20,
              after: 24
            }
          }
        },
        undefined
      )
    } finally {
      scalar.mockRestore()
      batch.mockRestore()
      patch.mockRestore()
    }
  })

  it('registers one ordinary computed batch projection lifetime and excludes shared computed evidence', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const renderBatch = vi
      .spyOn(renderSceneTreeStore, 'updateElementBatch')
      .mockReturnValue({ status: 'applied', elementId: 'vector-1' })
    const renderPatch = vi
      .spyOn(renderSceneTreeStore, 'updateElementPatch')
      .mockReturnValue({ status: 'applied', elementId: 'vector-2' })
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', ['vector-1', 'vector-2'])
    uiContext.set('elementDataMap', {
      'vector-1': {
        id: 'vector-1',
        type: VECTOR_TYPE,
        visible: true,
        lock: false
      },
      'vector-2': {
        id: 'vector-2',
        type: VECTOR_TYPE,
        visible: true
      }
    })
    const uiSet = vi.spyOn(uiContext, 'set')
    const ordinaryComputedEvents = [
      {
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: EventTypes.UPDATE_COMPUTED_DATA,
          id: 'vector-1',
          changes: [
            {
              owner: 'computed',
              key: 'visible',
              before: true,
              after: false
            },
            {
              owner: 'computed',
              key: 'lock',
              before: false,
              after: true
            }
          ]
        }
      },
      {
        type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
        payload: {
          id: 'vector-2',
          patch: {
            values: {
              visible: {
                before: true,
                after: false
              }
            }
          }
        }
      }
    ] as const

    let disposeRender = () => undefined

    let disposeUIContext = () => undefined

    try {
      // Preset installs Render and UI context as two independent defaults.
      // One ordinary computed batch must still reach each singleton projection
      // exactly once.
      disposeRender = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { renderScene: true }
      )
      disposeUIContext = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { uiContext: true }
      )
      renderBatch.mockClear()
      renderPatch.mockClear()
      uiSet.mockClear()

      publishEventsToObservers(ordinaryComputedEvents)

      expect(renderBatch).toHaveBeenCalledOnce()
      expect(renderPatch).toHaveBeenCalledOnce()
      expect(
        uiSet.mock.calls.filter(([property]) => property === 'elementDataMap')
      ).toHaveLength(0)
      expect(uiContext.get('elementDataMap')).toEqual({
        'vector-1': {
          id: 'vector-1',
          type: VECTOR_TYPE,
          visible: false,
          lock: true
        },
        'vector-2': {
          id: 'vector-2',
          type: VECTOR_TYPE,
          visible: false
        }
      })

      const renderBatchCallCount = renderBatch.mock.calls.length
      const renderPatchCallCount = renderPatch.mock.calls.length
      const uiSetCallCount = uiSet.mock.calls.length
      const sharedComputedChanges = ordinaryComputedEvents.map(
        ({ payload }) => payload
      )

      deliverObserverChanges(
        observers.get('preset.render.sceneTree'),
        sharedComputedChanges
      )
      expect(observers.has('preset.uiContext.sceneTree')).toBe(false)

      expect(renderBatch).toHaveBeenCalledTimes(renderBatchCallCount)
      expect(renderPatch).toHaveBeenCalledTimes(renderPatchCallCount)
      expect(uiSet).toHaveBeenCalledTimes(uiSetCallCount)

      disposeUIContext()
      disposeRender()
      publishEventsToObservers(ordinaryComputedEvents)

      expect(renderBatch).toHaveBeenCalledTimes(renderBatchCallCount)
      expect(renderPatch).toHaveBeenCalledTimes(renderPatchCallCount)
      expect(uiSet).toHaveBeenCalledTimes(uiSetCallCount)
    } finally {
      disposeUIContext()
      disposeRender()
      uiSet.mockRestore()
      renderBatch.mockRestore()
      renderPatch.mockRestore()
      reload.mockRestore()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('projects local root binding changes to Render and one UI row without hierarchy work', () => {
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: vi.fn(),
      unregisterDataChannelObserver: vi.fn()
    } as unknown as PresetCoreAPIs
    const deps = createDeps()
    const scan = vi.spyOn(deps.sceneTree, 'getAllElements')
    const lookup = vi.spyOn(deps.sceneTree, 'getElementById')
    const binding = vi
      .spyOn(renderSceneTreeStore, 'updateElementPropertyBindings')
      .mockReturnValue({ status: 'applied', elementId: 'a' })
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', ['a', 'b'])
    const original = {
      a: {
        id: 'a',
        type: VECTOR_TYPE,
        props: { fills: 'shared', strokes: 'stroke' }
      },
      b: { id: 'b', type: VECTOR_TYPE, props: { fills: 'shared' } }
    }

    uiContext.set('elementDataMap', original)
    const dispose = registerDefaultDataChannelObservers(core, deps, undefined, {
      renderScene: true,
      uiContext: true
    })
    const set = vi.spyOn(uiContext, 'set')

    scan.mockClear()
    lookup.mockClear()
    try {
      const changes = [{ key: 'fills', before: 'shared', after: 'local' }]

      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_PROPERTY_BINDINGS,
          eventName: EventTypes.UPDATE_ELEMENT_PROPERTY_BINDINGS,
          id: 'a',
          changes
        }
      ])
      expect(binding).toHaveBeenCalledExactlyOnceWith('a', changes)
      const current = uiContext.get('elementDataMap') as typeof original

      expect(current.a.props).toEqual({ fills: 'local', strokes: 'stroke' })
      expect(current.b).toBe(original.b)
      expect(original.a.props.fills).toBe('shared')
      expect(
        set.mock.calls.some(([key]) => key === 'flattenedElementIds')
      ).toBe(false)
      expect(scan).not.toHaveBeenCalled()
      expect(lookup).not.toHaveBeenCalled()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_PROPERTY_BINDINGS,
          eventName: EventTypes.UPDATE_ELEMENT_PROPERTY_BINDINGS,
          id: 'a',
          changes: [{ key: 'fills', before: 'local', after: 'shared' }]
        }
      ])
      expect(uiContext.get('elementDataMap')).toEqual(original)
    } finally {
      dispose()
      set.mockRestore()
      binding.mockRestore()
      reload.mockRestore()
      scan.mockRestore()
      lookup.mockRestore()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('registers the applied projection before rebuild and retires it on disposal', () => {
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: vi.fn(),
      unregisterDataChannelObserver: vi.fn()
    } as unknown as PresetCoreAPIs
    const move = vi
      .spyOn(renderSceneTreeStore, 'moveElements')
      .mockReturnValue({ status: 'applied' })

    const publish = () =>
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
          eventName: EventTypes.MOVE_ELEMENTS,
          moves: []
        }
      ])

    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(publish)

    let dispose: () => void = () => undefined

    try {
      dispose = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { renderScene: true }
      )
      expect(move).toHaveBeenCalledTimes(1)
      dispose()
      publish()
      expect(move).toHaveBeenCalledTimes(1)
      dispose = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { renderScene: true }
      )
      expect(move).toHaveBeenCalledTimes(2)
      publish()
      expect(move).toHaveBeenCalledTimes(3)
      expect(reload).toHaveBeenCalledTimes(2)
    } finally {
      dispose()
      move.mockRestore()
      reload.mockRestore()
    }
  })

  it.each([EntityTypes.GROUP, EntityTypes.FRAME, 'custom-container'])(
    'projects all canonical descendants of a loaded %s container',
    (type) => {
      const core = {
        getSelection: () => undefined,

        registerDataChannelObserver: vi.fn(),
        unregisterDataChannelObserver: vi.fn()
      } as unknown as PresetCoreAPIs
      const rows = [
        {
          id: 'workspace',
          type: EntityTypes.WORKSPACE,
          children: ['outer', 'sibling']
        },
        { id: 'outer', type, parentId: 'workspace', children: ['nested'] },
        { id: 'nested', type, parentId: 'outer', children: ['leaf'] },
        { id: 'leaf', type: VECTOR_TYPE, parentId: 'nested' },
        { id: 'sibling', type: VECTOR_TYPE, parentId: 'workspace' }
      ]
      const elements = new Map(
        rows.map((data) => [
          data.id,
          {
            get: (key: string) => data[key as keyof typeof data],

            save: vi.fn(() => data)
          }
        ])
      )
      const dependencies = {
        ...createDeps(),
        sceneTree: {
          ...createDeps().sceneTree,
          currentWorkspace: elements.get('workspace'),

          getElementById: (id: string) => elements.get(id),

          getAllElements: () => elements
        }
      } as unknown as PresetDependencies

      propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
      propertyRegistry.register('elementDataMap', { defaultValue: {} })
      const dispose = registerDefaultDataChannelObservers(
        core,
        dependencies,
        undefined,
        { uiContext: true }
      )

      try {
        // The event subject may replay the preceding load at registration.
        elements.forEach((element) => element.save.mockClear())
        publishEventsToObservers([{ type: EventTypes.FILE_LOAD_COMPLETE }])
        expect(uiContext.get('flattenedElementIds')).toEqual([
          'outer',
          'nested',
          'leaf',
          'sibling'
        ])
        expect(
          Object.keys(
            uiContext.get<Record<string, unknown>>('elementDataMap') ?? {}
          )
        ).toEqual(['outer', 'nested', 'leaf', 'sibling'])
        // The load snapshot feeds both projections once; pointer movement never rebuilds this index.
        expect(elements.get('leaf')?.save).toHaveBeenCalledOnce()
        rows[0].children = []
        for (const id of ['outer', 'nested', 'leaf', 'sibling']) {
          elements.delete(id)
        }

        publishEventsToObservers([{ type: EventTypes.FILE_LOAD_COMPLETE }])
        expect(uiContext.get('flattenedElementIds')).toEqual([])
        expect(uiContext.get('elementDataMap')).toEqual({})
      } finally {
        dispose()
        propertyRegistry.unregister('flattenedElementIds')
        propertyRegistry.unregister('elementDataMap')
      }
    }
  )

  it('propagates a file-load Render rebuild failure to the lifecycle caller', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const reloadFailure = new Error('file-load Render rebuild failed')
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementationOnce(() => undefined)
    let dispose: (() => void) | undefined

    try {
      dispose = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { renderScene: true }
      )
      reload.mockImplementation(() => {
        throw reloadFailure
      })

      expect(() =>
        publishEvent({ type: EventTypes.FILE_LOAD_COMPLETE })
      ).toThrow(reloadFailure)
    } finally {
      dispose?.()
      reload.mockRestore()
    }
  })

  it('clears Render projection state and visual nodes once when the render observer is disposed', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const projectionStore =
      renderSceneTreeStore as typeof renderSceneTreeStore & {
        clearProjection: () => void
      }
    const clearProjection = vi
      .spyOn(projectionStore, 'clearProjection')
      .mockImplementation(() => undefined)
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)

    try {
      const disposeRender = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { renderScene: true }
      )

      disposeRender()
      disposeRender()
      expect(clearProjection).toHaveBeenCalledTimes(1)

      const disposeSelection = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { selection: true }
      )

      disposeSelection()
      expect(clearProjection).toHaveBeenCalledTimes(1)
    } finally {
      reload.mockRestore()
      clearProjection.mockRestore()
    }
  })

  it('clears Render projection and visual nodes when registration rebuild rolls back', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const projectionStore =
      renderSceneTreeStore as typeof renderSceneTreeStore & {
        clearProjection: () => void
      }
    const clearProjection = vi
      .spyOn(projectionStore, 'clearProjection')
      .mockImplementation(() => undefined)
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => {
        throw new Error('authoritative rebuild failed')
      })

    try {
      expect(() =>
        registerDefaultDataChannelObservers(core, createDeps(), undefined, {
          renderScene: true
        })
      ).toThrow('authoritative rebuild failed')
      expect(observers.has('preset.render.sceneTree')).toBe(false)
      expect(clearProjection).toHaveBeenCalledTimes(1)
    } finally {
      reload.mockRestore()
      clearProjection.mockRestore()
    }
  })

  it('routes applied canonical Scene Tree deltas without projecting local computed evidence', async () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const dependencies = createDeps()
    const add = vi.spyOn(renderSceneTreeStore, 'addElements')
    const remove = vi.spyOn(renderSceneTreeStore, 'removeElements')
    const scalar = vi.spyOn(renderSceneTreeStore, 'updateElement')
    const batch = vi.spyOn(renderSceneTreeStore, 'updateElementBatch')
    const patch = vi.spyOn(renderSceneTreeStore, 'updateElementPatch')
    const move = vi.spyOn(renderSceneTreeStore, 'moveElements')
    const subtree = vi.spyOn(renderSceneTreeStore, 'applySubtreeChange')
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)

    add.mockReturnValue([{ status: 'applied', elementId: 'vector-1' }])
    remove.mockReturnValue([{ status: 'removed', elementId: 'vector-1' }])
    scalar.mockReturnValue({ status: 'resynced', elementId: 'vector-1' })
    batch.mockReturnValue({ status: 'applied', elementId: 'vector-1' })
    patch.mockReturnValue({ status: 'failed', elementId: 'vector-1' })
    move.mockReturnValue({ status: 'applied', elementId: 'vector-1' })
    subtree.mockReturnValue({ status: 'removed', elementId: 'group-1' })

    const counters: string[] = []
    const unsubscribe = subscribeToDiagnosticCounters((name) => {
      counters.push(name)
    })

    const dispose = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { renderScene: true }
    )

    try {
      const moves = [
        {
          elementId: 'vector-1',
          before: { parentId: 'workspace-1', index: 0 },
          after: { parentId: 'group-1', index: 0 }
        }
      ]
      const subtreeChange = {
        action: SCENE_TREE_ACTIONS.REMOVE_SUBTREE,
        undoAction: SCENE_TREE_ACTIONS.RESTORE_SUBTREE,
        eventName: EventTypes.CHANGE_SUBTREE,
        elementId: 'group-1',
        rootParentChildrenAfter: [],
        removed: [
          {
            elementId: 'group-1',
            parentId: 'workspace-1',
            index: 0,
            data: { id: 'group-1', type: EntityTypes.GROUP }
          }
        ]
      }
      const restoreSubtreeChange = {
        ...subtreeChange,
        action: SCENE_TREE_ACTIONS.RESTORE_SUBTREE,
        undoAction: SCENE_TREE_ACTIONS.REMOVE_SUBTREE
      }

      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: { id: 'vector-1', type: 'vector' },
          parentId: 'group-1',
          index: 1
        },
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
          eventName: 'update-computed',
          id: 'vector-1',
          owner: 'computed',
          key: 'visible',
          before: true,
          after: false,
          options: { undoable: false }
        },
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
          eventName: EventTypes.UPDATE_ELEMENT_DATA,
          id: 'vector-1',
          changes: [
            {
              key: 'name',
              before: 'Vector',
              after: 'Renamed Vector'
            },
            {
              key: 'visible',
              before: true,
              after: false
            }
          ],
          options: { undoable: false }
        },
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
          eventName: 'update-computed',
          id: 'vector-1',
          changes: [{ owner: 'computed', key: 'y', before: 0, after: 20 }],
          options: { undoable: false }
        },
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_PATCH,
          eventName: 'update-computed-patch',
          id: 'vector-1',
          patch: {
            records: {
              points: {
                set: {
                  p1: { after: { id: 'p1', x: 0, y: 0 } }
                }
              }
            }
          },
          options: { undoable: false }
        },
        {
          action: SCENE_TREE_ACTIONS.REMOVE_ELEMENT,
          data: { id: 'vector-1', type: 'vector' },
          parentId: 'group-1',
          index: 1
        },
        {
          action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
          eventName: EventTypes.MOVE_ELEMENTS,
          moves
        },
        subtreeChange,
        restoreSubtreeChange
      ])

      expect(add).toHaveBeenCalledWith([
        {
          data: { id: 'vector-1', type: 'vector' },
          parentId: 'group-1',
          index: 1
        }
      ])
      expect(scalar).not.toHaveBeenCalled()
      expect(batch).toHaveBeenCalledTimes(1)
      expect(batch).toHaveBeenCalledWith(
        'vector-1',
        [
          {
            owner: 'raw',
            key: 'name',
            before: 'Vector',
            after: 'Renamed Vector'
          },
          {
            owner: 'raw',
            key: 'visible',
            before: true,
            after: false
          }
        ],
        { undoable: false }
      )
      expect(patch).not.toHaveBeenCalled()
      expect(remove).toHaveBeenCalledWith([
        {
          data: { id: 'vector-1', type: 'vector' },
          parentId: 'group-1',
          index: 1
        }
      ])
      expect(move).toHaveBeenCalledWith(moves)
      expect(subtree).toHaveBeenNthCalledWith(1, subtreeChange)
      expect(subtree).toHaveBeenNthCalledWith(2, restoreSubtreeChange)
      expect(counters).toEqual([
        'render-projection-outcome-applied',
        'render-projection-outcome-applied',
        'render-projection-outcome-removed',
        'render-projection-outcome-applied',
        'render-projection-outcome-removed',
        'render-projection-outcome-removed'
      ])
    } finally {
      dispose()
      unsubscribe()
      add.mockRestore()
      remove.mockRestore()
      scalar.mockRestore()
      batch.mockRestore()
      patch.mockRestore()
      move.mockRestore()
      subtree.mockRestore()
      reload.mockRestore()
    }
  })

  it('routes one canonical Scene addition batch through one Render relationship batch', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const addSingle = vi.spyOn(renderSceneTreeStore, 'addElementById')
    const addBatch = vi
      .spyOn(renderSceneTreeStore, 'addElements')
      .mockReturnValue([
        { status: 'applied', elementId: 'child-a' },
        { status: 'applied', elementId: 'child-b' }
      ])
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { renderScene: true }
    )

    try {
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
          eventName: EventTypes.ADD_ELEMENTS,
          undoType: EventTypes.REMOVE_ELEMENTS,
          undoAction: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
          entries: [
            {
              data: { id: 'child-b', type: 'vector' },
              parentId: 'group-1',
              index: 1
            },
            {
              data: { id: 'child-a', type: 'vector' },
              parentId: 'group-1',
              index: 0
            }
          ]
        }
      ])

      expect(addBatch).toHaveBeenCalledOnce()
      expect(addBatch).toHaveBeenCalledWith([
        {
          data: { id: 'child-b', type: 'vector' },
          parentId: 'group-1',
          index: 1
        },
        {
          data: { id: 'child-a', type: 'vector' },
          parentId: 'group-1',
          index: 0
        }
      ])
      expect(addSingle).not.toHaveBeenCalled()
    } finally {
      dispose()
      addSingle.mockRestore()
      addBatch.mockRestore()
      reload.mockRestore()
    }
  })

  it('projects each formal Scene Tree batch without exposing later canonical additions', () => {
    interface Observer {
      onBatch?: (changes: readonly unknown[]) => void
      onChange?: (change: unknown) => void
    }
    const observers = new Map<string, Observer>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: Observer & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const dependencies = createDeps()
    const getAllElements = vi.fn(() => {
      throw new Error('formal batch projection must not scan canonical state')
    })

    dependencies.sceneTree.getAllElements = getAllElements
    const addBatch = vi
      .spyOn(renderSceneTreeStore, 'addElements')
      .mockImplementation((additions) =>
        additions.map(({ data }) => ({
          status: 'applied',
          elementId: data.id
        }))
      )
    const remove = vi
      .spyOn(renderSceneTreeStore, 'removeElements')
      .mockImplementation((entries) =>
        entries.map(({ data }) => ({
          status: 'removed',
          elementId: data.id
        }))
      )
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', [])
    uiContext.set('elementDataMap', {})
    const dispose = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { renderScene: true, uiContext: true }
    )
    const uiSet = vi.spyOn(uiContext, 'set')
    const firstBatch = [
      {
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: {
          children: [],
          id: 'group-1',
          parentId: 'workspace-1',
          type: EntityTypes.GROUP
        },
        index: 0,
        options: { sharedDelivery: 'transaction-end' },
        parentId: 'workspace-1'
      },
      {
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: {
          id: 'child-a',
          parentId: 'group-1',
          type: VECTOR_TYPE
        },
        index: 0,
        options: { sharedDelivery: 'transaction-end' },
        parentId: 'group-1'
      }
    ]
    const secondBatch = [
      {
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: {
          id: 'child-b',
          parentId: 'group-1',
          type: VECTOR_TYPE
        },
        index: 1,
        options: { sharedDelivery: 'transaction-end' },
        parentId: 'group-1'
      },
      {
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: {
          id: 'child-c',
          parentId: 'group-1',
          type: VECTOR_TYPE
        },
        index: 2,
        options: { sharedDelivery: 'transaction-end' },
        parentId: 'group-1'
      }
    ]

    try {
      projectSceneChanges(firstBatch)

      expect(addBatch).toHaveBeenCalledTimes(2)
      expect(uiSet.mock.calls.map(([property]) => property)).toEqual([
        'flattenedElementIds'
      ])
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'group-1',
        'child-a'
      ])
      expect(uiContext.get('elementDataMap')).toEqual({
        'group-1': {
          children: ['child-a'],
          id: 'group-1',
          parentId: 'workspace-1',
          type: EntityTypes.GROUP
        },
        'child-a': {
          id: 'child-a',
          parentId: 'group-1',
          type: VECTOR_TYPE
        }
      })

      projectSceneChanges(secondBatch)

      expect(uiContext.get('flattenedElementIds')).toEqual([
        'group-1',
        'child-a',
        'child-b',
        'child-c'
      ])
      expect(
        (uiContext.get<Record<string, { children?: string[] }>>(
          'elementDataMap'
        ) ?? {})['group-1']?.children
      ).toEqual(['child-a', 'child-b', 'child-c'])
      expect(addBatch).toHaveBeenCalledTimes(3)
      expect(addBatch).toHaveBeenNthCalledWith(3, [
        {
          data: {
            id: 'child-b',
            parentId: 'group-1',
            type: VECTOR_TYPE
          },
          parentId: 'group-1',
          index: 1
        },
        {
          data: {
            id: 'child-c',
            parentId: 'group-1',
            type: VECTOR_TYPE
          },
          parentId: 'group-1',
          index: 2
        }
      ])
      expect(uiSet.mock.calls.map(([property]) => property)).toEqual([
        'flattenedElementIds',
        'flattenedElementIds'
      ])
      expect(getAllElements).not.toHaveBeenCalled()

      const beforePropertyMap =
        uiContext.get<Record<string, Record<string, unknown>>>(
          'elementDataMap'
        ) ?? {}
      const beforePropertyHierarchy = uiContext.get<string[]>(
        'flattenedElementIds'
      )

      uiSet.mockClear()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
          eventName: EventTypes.UPDATE_ELEMENT_DATA,
          id: 'child-a',
          changes: [
            {
              key: 'name',
              before: 'Child A',
              after: 'Renamed child'
            }
          ],
          options: { undoable: false }
        }
      ])

      const afterPropertyMap =
        uiContext.get<Record<string, Record<string, unknown>>>(
          'elementDataMap'
        ) ?? {}

      expect(uiSet.mock.calls.map(([property]) => property)).toEqual([])
      expect(uiContext.get('flattenedElementIds')).toBe(beforePropertyHierarchy)
      expect(afterPropertyMap['group-1']).toBe(beforePropertyMap['group-1'])
      expect(afterPropertyMap['child-a']).toEqual({
        ...beforePropertyMap['child-a'],
        name: 'Renamed child'
      })

      uiSet.mockClear()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
          eventName: 'update-computed',
          id: 'child-a',
          owner: 'computed',
          key: 'x',
          before: 0,
          after: 10,
          options: { undoable: false }
        }
      ])
      expect(uiSet).not.toHaveBeenCalled()

      uiSet.mockClear()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
          eventName: EventTypes.REMOVE_ELEMENTS,
          undoType: EventTypes.ADD_ELEMENTS,
          undoAction: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
          entries: [
            {
              data: {
                id: 'child-a',
                parentId: 'group-1',
                type: VECTOR_TYPE
              },
              parentId: 'group-1',
              index: 0
            },
            {
              data: {
                id: 'child-c',
                parentId: 'group-1',
                type: VECTOR_TYPE
              },
              parentId: 'group-1',
              index: 2
            }
          ]
        }
      ])

      expect(remove).toHaveBeenCalledOnce()
      expect(remove).toHaveBeenCalledWith([
        {
          data: {
            id: 'child-a',
            parentId: 'group-1',
            type: VECTOR_TYPE
          },
          parentId: 'group-1',
          index: 0
        },
        {
          data: {
            id: 'child-c',
            parentId: 'group-1',
            type: VECTOR_TYPE
          },
          parentId: 'group-1',
          index: 2
        }
      ])
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'group-1',
        'child-b'
      ])
      expect(
        (uiContext.get<Record<string, { children?: string[] }>>(
          'elementDataMap'
        ) ?? {})['group-1']?.children
      ).toEqual(['child-b'])
      expect(uiSet.mock.calls.map(([property]) => property)).toEqual([
        'flattenedElementIds'
      ])
      expect(getAllElements).not.toHaveBeenCalled()
    } finally {
      dispose()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
      addBatch.mockRestore()
      remove.mockRestore()
      reload.mockRestore()
      uiSet.mockRestore()
    }
  })

  it('reuses unchanged flattened subtrees when grouping known roots', () => {
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: vi.fn(),
      unregisterDataChannelObserver: vi.fn()
    } as unknown as PresetCoreAPIs

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )
    const counters = new Map<string, number>()
    const unsubscribe = subscribeToDiagnosticCounters((name, value) =>
      counters.set(name, (counters.get(name) ?? 0) + value)
    )

    const add = (id: string, parentId: string, index: number) => ({
      action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
      data: { id, parentId },
      parentId,
      index
    })

    try {
      projectSceneChanges([
        add('a', 'workspace', 0),
        add('b', 'workspace', 1),
        ...Array.from({ length: 1000 }, (_, i) => add(`leaf-${i}`, 'a', i))
      ])
      const before = uiContext.get<string[]>('flattenedElementIds') ?? []

      counters.clear()
      projectSceneChanges([
        add('wrapper', 'workspace', 0),
        {
          action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
          moves: ['a', 'b'].map((elementId, index) => ({
            elementId,
            before: { parentId: 'workspace', index: index + 1 },
            after: { parentId: 'wrapper', index }
          }))
        }
      ])
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'wrapper',
        ...before
      ])
      expect(
        counters.get('ui-context-hierarchy-node-visit') ?? 0
      ).toBeLessThanOrEqual(3)
    } finally {
      unsubscribe()
      dispose()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('matches complete derivation for nested tail additions and interior or malformed boundaries', () => {
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: vi.fn(),
      unregisterDataChannelObserver: vi.fn()
    } as unknown as PresetCoreAPIs

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )

    const entry = (
      id: string,
      parentId: string,
      index: number,
      type = 'custom-container'
    ) => ({ data: { id, parentId, type }, parentId, index })

    const add = (...entries: ReturnType<typeof entry>[]) => ({
      action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
      entries
    })

    const sequence = [
      add(entry('a', 'workspace', 0), entry('b', 'workspace', 1)),
      add(
        entry('c', 'b', 0),
        entry('d', 'c', 0, 'rect'),
        entry('e', 'b', 1, 'rect')
      ),
      {
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: { id: 'f', parentId: 'b' }
      },
      add(entry('g', 'workspace', 2), entry('h', 'g', 0)),
      [
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          ...entry('indexed', 'workspace', 3)
        },
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: { id: 'appended', parentId: 'workspace' }
        }
      ],
      add(entry('interior', 'a', 0)),
      add(entry('before', 'b', 0)),
      {
        action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
        moves: [
          {
            elementId: 'h',
            before: { parentId: 'g', index: 0 },
            after: { parentId: 'a', index: 1 }
          }
        ]
      },
      {
        action: SCENE_TREE_ACTIONS.REMOVE_ELEMENT,
        data: { id: 'before' },
        parentId: 'b'
      },
      // Duplicate and unordered membership cannot use the admitted-tail shortcut.
      add(entry('g', 'workspace', 2)),
      add(entry('last', 'g', 1), entry('first', 'g', 0)),
      add({
        ...entry('future-parent', 'workspace', 3),
        data: {
          id: 'future-parent',
          parentId: 'workspace',
          type: 'custom-container',
          children: ['future-child']
        }
      }),
      add(entry('future-child', 'future-parent', 0))
    ]

    const run = (cold: boolean) => {
      uiContext.set('elementDataMap', {})
      uiContext.set('flattenedElementIds', [])
      const snapshots: { ids: unknown; rows: unknown; json: string }[] = []

      for (const change of sequence) {
        if (cold) {
          uiContext.getSubject('elementDataMap')?.next({
            ...uiContext.get<Record<string, unknown>>('elementDataMap')
          })
          uiContext
            .getSubject('flattenedElementIds')
            ?.next([...(uiContext.get<string[]>('flattenedElementIds') ?? [])])
        }

        projectSceneChanges(Array.isArray(change) ? change : [change])
        snapshots.forEach(({ ids, rows, json }) =>
          expect(JSON.stringify({ ids, rows })).toBe(json)
        )
        const ids = uiContext.get('flattenedElementIds')
        const rows = uiContext.get('elementDataMap')

        snapshots.push({ ids, rows, json: JSON.stringify({ ids, rows }) })
      }

      return snapshots
    }

    try {
      const warm = run(false)

      expect(warm[1].ids).toEqual(['a', 'b', 'c', 'd', 'e'])
      expect(warm[3].ids).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
      expect(warm.map(({ json }) => json)).toEqual(
        run(true).map(({ json }) => json)
      )
    } finally {
      dispose()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('invalidates tail preparation after failed input and reentrant publication', () => {
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: vi.fn(),
      unregisterDataChannelObserver: vi.fn()
    } as unknown as PresetCoreAPIs

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', [])
    uiContext.set('elementDataMap', {})
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )

    const add = (id: string, index: number) =>
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: { id, parentId: 'workspace' },
          parentId: 'workspace',
          index
        }
      ])

    const counters = new Map<string, number>()
    const stop = subscribeToDiagnosticCounters((name, value) =>
      counters.set(name, (counters.get(name) ?? 0) + value)
    )
    let reseed = false
    const subject =
      uiContext.getSubject<Record<string, unknown>>('elementDataMap')
    const subscription = subject?.subscribe((value) => {
      if (!reseed) {
        return
      }

      reseed = false
      subject.next({ ...value })
    })

    try {
      add('a', 0)
      reseed = true
      add('b', 1)
      counters.clear()
      add('c', 2)
      expect(counters.get('ui-context-membership-prepare')).toBe(1)
      expect(uiContext.get('flattenedElementIds')).toEqual(['a', 'b', 'c'])
      // A failure before publication must retire the existing preparation too.
      const readIdentity = vi.fn((): string => {
        throw new Error('Failed descriptor read')
      })
      const beforeFailure = uiContext.get('flattenedElementIds')
      const broken = {
        get id(): string {
          return readIdentity()
        },

        parentId: 'workspace'
      }

      // Observer failure is isolated by the event bus after canonical apply.
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: broken,
          parentId: 'workspace',
          index: 3
        }
      ])
      expect(readIdentity).toHaveBeenCalledTimes(1)
      expect(uiContext.get('flattenedElementIds')).toBe(beforeFailure)
      counters.clear()
      add('d', 3)
      expect(counters.get('ui-context-membership-prepare')).toBe(1)
      expect(uiContext.get('flattenedElementIds')).toEqual(['a', 'b', 'c', 'd'])
    } finally {
      subscription?.unsubscribe()
      stop()
      dispose()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it.each([32, 1024])(
    'does not revisit %i unrelated identities during continuous tail creation',
    (count) => {
      const core = {
        getSelection: () => undefined,

        registerDataChannelObserver: vi.fn(),
        unregisterDataChannelObserver: vi.fn()
      } as unknown as PresetCoreAPIs

      propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
      propertyRegistry.register('elementDataMap', { defaultValue: {} })
      uiContext.set('flattenedElementIds', [])
      uiContext.set('elementDataMap', {})
      const dispose = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        {
          uiContext: true
        }
      )

      const entry = (id: string, parentId: string, index: number) => ({
        data: { id, parentId },
        parentId,
        index
      })

      const existing = Array.from(
        { length: count },
        (_, index) => `unrelated-${index}`
      )

      try {
        projectSceneChanges([
          {
            action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
            entries: [
              entry('background', 'workspace', 0),
              ...existing.map((id, index) => entry(id, 'background', index)),
              entry('target', 'workspace', 1)
            ]
          }
        ])
        const snapshots: { ids: string[]; rows: unknown; json: string }[] = []
        const originalGet = Map.prototype.get
        let unrelatedVisits = 0
        let observing = true
        const get = vi.spyOn(Map.prototype, 'get').mockImplementation(function (
          this: Map<unknown, unknown>,
          key: unknown
        ) {
          if (
            observing &&
            typeof key === 'string' &&
            key.startsWith('unrelated-')
          ) {
            unrelatedVisits++
          }

          return originalGet.call(this, key)
        })

        try {
          for (let batch = 0; batch < 3; batch++) {
            projectSceneChanges([
              {
                action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
                entries: [entry(`added-${batch}`, 'target', batch)]
              }
            ])
            // Snapshot assertions run outside the counted owner execution.
            observing = false
            const ids = uiContext.get<string[]>('flattenedElementIds') ?? []
            const rows = uiContext.get('elementDataMap')

            expect(ids).toEqual([
              'background',
              ...existing,
              'target',
              ...Array.from({ length: batch + 1 }, (_, i) => `added-${i}`)
            ])
            snapshots.forEach((snapshot) =>
              expect(
                JSON.stringify({ ids: snapshot.ids, rows: snapshot.rows })
              ).toBe(snapshot.json)
            )
            snapshots.push({ ids, rows, json: JSON.stringify({ ids, rows }) })
            observing = true
          }
        } finally {
          get.mockRestore()
        }

        expect(unrelatedVisits).toBe(0)
      } finally {
        dispose()
        propertyRegistry.unregister('flattenedElementIds')
        propertyRegistry.unregister('elementDataMap')
      }
    }
  )

  it.each([32, 1024])(
    'does not reread %i unchanged rows across structural publications',
    (count) => {
      const observers = new Map<string, TestDataChannelObserver>()
      const core = {
        getSelection: () => undefined,

        registerDataChannelObserver: (
          registration: TestDataChannelObserver & { name: string }
        ) => observers.set(registration.name, registration),

        unregisterDataChannelObserver: (name: string) => observers.delete(name)
      } as unknown as PresetCoreAPIs
      let parentReads = 0
      const ids = Array.from(
        { length: count },
        (_, index) => `existing-${index}`
      )
      const initial = Object.fromEntries([
        ['group', { id: 'group', parentId: 'workspace', children: ids }],
        ...ids.map((id) => [
          id,
          {
            id,

            get parentId() {
              parentReads++

              return 'group'
            }
          }
        ])
      ])

      propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
      propertyRegistry.register('elementDataMap', { defaultValue: {} })
      uiContext.set('flattenedElementIds', ['group', ...ids])
      uiContext.set('elementDataMap', initial)
      const dispose = registerDefaultDataChannelObservers(
        core,
        createDeps(),
        undefined,
        { uiContext: true }
      )

      const append = (id: string, index: number) =>
        projectSceneChanges([
          {
            action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
            data: { id, parentId: 'group' },
            parentId: 'group',
            index
          }
        ])

      try {
        append('first', count)
        expect(parentReads).toBeGreaterThanOrEqual(count)
        const before =
          uiContext.get<Record<string, { children?: string[] }>>(
            'elementDataMap'
          )

        parentReads = 0
        append('second', count + 1)
        expect(uiContext.get('flattenedElementIds')).toEqual([
          'group',
          ...ids,
          'first',
          'second'
        ])
        expect(before?.group.children).toEqual([...ids, 'first'])
        expect(initial.group.children).toEqual(ids)
        expect(parentReads).toBe(0)
      } finally {
        dispose()
        propertyRegistry.unregister('flattenedElementIds')
        propertyRegistry.unregister('elementDataMap')
      }
    }
  )

  it.each(['raw', 'computed'] as const)(
    'matches cold membership over %s edits and invalidates reseeded or retired observers',
    (owner) => {
      const core = {
        getSelection: () => undefined,

        registerDataChannelObserver: vi.fn(),
        unregisterDataChannelObserver: vi.fn()
      } as unknown as PresetCoreAPIs
      const counters = new Map<string, number>()
      const unsubscribe = subscribeToDiagnosticCounters((name, value) => {
        counters.set(name, (counters.get(name) ?? 0) + value)
      })

      propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
      propertyRegistry.register('elementDataMap', { defaultValue: {} })

      const register = () =>
        registerDefaultDataChannelObservers(core, createDeps(), undefined, {
          uiContext: true
        })

      let dispose = register()

      const add = (id: string, parentId: string, index: number) => ({
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: { id, parentId },
        parentId,
        index
      })

      const sequence = [
        [add('a', 'workspace', 0), add('b', 'workspace', 1)],
        [add('x', 'a', 0), add('y', 'a', 1)],
        [
          {
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
            id: 'x',
            changes: [{ key: 'name', after: 'Renamed' }]
          }
        ],
        [
          {
            action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
            moves: [
              {
                elementId: 'x',
                before: { parentId: 'a', index: 0 },
                after: { parentId: 'b', index: 0 }
              }
            ]
          }
        ],
        [
          {
            action: SCENE_TREE_ACTIONS.REMOVE_ELEMENT,
            data: { id: 'y' },
            parentId: 'a'
          }
        ],
        [add('y', 'a', 0)],
        [
          {
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
            id: 'x',
            changes: [{ key: 'parentId', after: 'a' }]
          }
        ],
        [
          {
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
            id: 'a',
            changes: [{ key: 'children', after: ['x', 'y'] }]
          }
        ]
      ]
      const expected = [
        ['a', 'b'],
        ['a', 'x', 'y', 'b'],
        ['a', 'x', 'y', 'b'],
        ['a', 'y', 'b', 'x'],
        ['a', 'b', 'x'],
        ['a', 'y', 'b', 'x'],
        ['a', 'y', 'x', 'b'],
        ['a', 'x', 'y', 'b']
      ]

      const run = (cold: boolean) => {
        uiContext.set('elementDataMap', {})
        uiContext.set('flattenedElementIds', [])
        counters.clear()
        const snapshots = sequence.map((changes, index) => {
          if (cold) {
            uiContext.getSubject('elementDataMap')?.next({
              ...uiContext.get<Record<string, unknown>>('elementDataMap')
            })
            uiContext
              .getSubject('flattenedElementIds')
              ?.next([
                ...(uiContext.get<string[]>('flattenedElementIds') ?? [])
              ])
          }

          changes.forEach((change) => {
            if ('changes' in change && owner === 'computed') {
              publishEvent({
                type: EventTypes.UPDATE_COMPUTED_DATA,
                payload: {
                  id: change.id,
                  changes: change.changes.map((entry) => ({
                    ...entry,
                    before: undefined,
                    owner: 'computed' as const
                  }))
                }
              })
            } else {
              projectSceneChanges([
                {
                  ...change,
                  ...('changes' in change
                    ? { action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA }
                    : {})
                }
              ])
            }
          })
          const ids = uiContext.get<string[]>('flattenedElementIds') ?? []

          expect(ids).toEqual(expected[index])

          return JSON.stringify({
            ids,
            rows: uiContext.get('elementDataMap')
          })
        })

        return {
          snapshots,
          preparations: counters.get('ui-context-membership-prepare')
        }
      }

      try {
        const warm = run(false)

        expect(warm.preparations).toBe(1)
        const cold = run(true)

        expect(cold.preparations).toBe(sequence.length - 1)
        expect(warm.snapshots).toEqual(cold.snapshots)
        // Replacing either published identity invalidates the current preparation.
        counters.clear()
        uiContext.getSubject('flattenedElementIds')?.next(['a', 'x', 'y', 'b'])
        projectSceneChanges([add('z', 'b', 0)])
        expect(counters.get('ui-context-membership-prepare')).toBe(1)
        counters.clear()
        dispose()
        dispose = register()
        projectSceneChanges([add('next', 'b', 1)])
        expect(counters.get('ui-context-membership-prepare')).toBe(1)
        expect(uiContext.get('flattenedElementIds')).toEqual([
          'a',
          'x',
          'y',
          'b',
          'z',
          'next'
        ])
        projectSceneChanges([
          {
            action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
            moves: [
              {
                elementId: 'next',
                before: { parentId: 'b', index: 1 },
                after: { parentId: 'b', index: 1 }
              }
            ]
          }
        ])
        counters.clear()
        projectSceneChanges([add('last', 'b', 2)])
        expect(counters.get('ui-context-membership-prepare') ?? 0).toBe(0)

        // An incomplete derived membership must miss on its next publication,
        // rather than retain absent child identities as live rows.
        publishEvent({
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: {
            id: 'a',
            owner: 'computed',
            key: 'children',
            before: ['x', 'y'],
            after: ['x', 'missing', 'y']
          }
        })
        expect(uiContext.get('flattenedElementIds')).toEqual([
          'a',
          'x',
          'y',
          'b',
          'z',
          'next',
          'last'
        ])
        counters.clear()
        projectSceneChanges([add('final', 'b', 3)])
        expect(counters.get('ui-context-membership-prepare')).toBe(1)
        expect(uiContext.get('flattenedElementIds')).toEqual([
          'a',
          'x',
          'y',
          'b',
          'z',
          'next',
          'last',
          'final'
        ])
      } finally {
        dispose()
        unsubscribe()
        propertyRegistry.unregister('flattenedElementIds')
        propertyRegistry.unregister('elementDataMap')
      }
    }
  )

  it('projects a scalar addition run through one UI membership batch', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const counters = new Map<string, number>()
    const unsubscribe = subscribeToDiagnosticCounters((name, value) => {
      counters.set(name, (counters.get(name) ?? 0) + value)
    })

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', [])
    uiContext.set('elementDataMap', {})
    const uiSet = vi.spyOn(uiContext, 'set')
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )
    const childCount = 128
    const children = Array.from(
      { length: childCount },
      (_unused, index) => `child-${index}`
    )

    try {
      uiSet.mockClear()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: {
            children: [],
            id: 'group-1',
            parentId: 'workspace-1',
            type: EntityTypes.GROUP
          },
          parentId: 'workspace-1',
          index: 0
        },
        ...children.map((elementId, index) => ({
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: {
            id: elementId,
            parentId: 'group-1',
            type: VECTOR_TYPE
          },
          parentId: 'group-1',
          index
        }))
      ])

      expect(counters.get('ui-context-membership-add-batch')).toBe(1)
      expect(counters.get('ui-context-membership-add-batch-entry')).toBe(
        childCount + 1
      )
      expect(counters.get('ui-context-membership-add-scalar') ?? 0).toBe(0)
      expect(
        (uiContext.get<Record<string, { children?: string[] }>>(
          'elementDataMap'
        ) ?? {})['group-1']?.children
      ).toEqual(children)
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'group-1',
        ...children
      ])
      expect(uiSet.mock.calls.map(([property]) => property)).toEqual([
        'flattenedElementIds'
      ])
    } finally {
      dispose()
      unsubscribe()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
      uiSet.mockRestore()
    }
  })

  it('projects additions without enumerating the existing UI element map', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const existingElement = {
      id: 'existing',
      parentId: 'workspace-1',
      type: VECTOR_TYPE
    }
    let enumerationCount = 0
    const existingMap = new Proxy(
      { existing: existingElement },
      {
        ownKeys: (target) => {
          enumerationCount += 1

          return Reflect.ownKeys(target)
        }
      }
    )

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', ['existing'])
    uiContext.set('elementDataMap', existingMap)
    enumerationCount = 0
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )

    try {
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: {
            id: 'added',
            parentId: 'workspace-1',
            type: VECTOR_TYPE
          },
          parentId: 'workspace-1',
          index: 1
        }
      ])

      const projected =
        uiContext.get<Record<string, Record<string, unknown>>>(
          'elementDataMap'
        ) ?? {}

      expect(enumerationCount).toBe(0)
      expect(projected.existing).toBe(existingElement)
      expect(projected.added).toEqual({
        id: 'added',
        parentId: 'workspace-1',
        type: VECTOR_TYPE
      })
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'existing',
        'added'
      ])
    } finally {
      dispose()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('projects one ordered plural Vector addition batch without scanning canonical state', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const dependencies = createDeps()
    const getAllElements = vi.fn(() => {
      throw new Error('plural UI projection must not scan canonical state')
    })

    dependencies.sceneTree.getAllElements = getAllElements
    const counters = new Map<string, number>()
    const unsubscribe = subscribeToDiagnosticCounters((name, value) => {
      counters.set(name, (counters.get(name) ?? 0) + value)
    })
    const groupData = {
      children: [] as string[],
      id: 'group-1',
      parentId: 'workspace-1',
      type: EntityTypes.GROUP
    }
    const vectorCount = 128
    const vectors = Array.from({ length: vectorCount }, (_unused, index) => ({
      componentIds: [`vector-geometry-${index}`, `vector-appearance-${index}`],
      id: `vector-${index}`,
      name: `Vector ${index}`,
      parentId: 'group-1',
      relationshipIds: [`group-1:vector-${index}`],
      type: VECTOR_TYPE,
      visible: index % 2 === 0
    }))
    const vectorIds = vectors.map(({ id }) => id)

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', ['group-1'])
    uiContext.set('elementDataMap', { 'group-1': groupData })
    const uiSet = vi.spyOn(uiContext, 'set')
    const dispose = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { uiContext: true }
    )

    try {
      uiSet.mockClear()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
          eventName: EventTypes.ADD_ELEMENTS,
          undoAction: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
          undoType: EventTypes.REMOVE_ELEMENTS,
          entries: vectors.map((data, index) => ({
            data,
            parentId: 'group-1',
            index
          }))
        }
      ])

      const projectedMap =
        uiContext.get<Record<string, Record<string, unknown>>>(
          'elementDataMap'
        ) ?? {}

      expect(Object.keys(projectedMap)).toEqual(['group-1', ...vectorIds])
      expect(vectors.map(({ id }) => projectedMap[id])).toEqual(vectors)
      expect(projectedMap['group-1']).toEqual({
        ...groupData,
        children: vectorIds
      })
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'group-1',
        ...vectorIds
      ])
      expect(counters.get('ui-context-membership-add-batch')).toBe(1)
      expect(counters.get('ui-context-membership-add-batch-entry')).toBe(
        vectorCount
      )
      expect(counters.get('ui-context-membership-add-scalar') ?? 0).toBe(0)
      expect(uiSet.mock.calls.map(([property]) => property)).toEqual([
        'flattenedElementIds'
      ])
      expect(getAllElements).not.toHaveBeenCalled()
    } finally {
      dispose()
      unsubscribe()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
      uiSet.mockRestore()
    }
  })

  it('ignores a stale Render batch callback after its observer lifetime is disposed', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const addSingle = vi.spyOn(renderSceneTreeStore, 'addElementById')
    const addBatch = vi.spyOn(renderSceneTreeStore, 'addElements')
    const reload = vi
      .spyOn(renderSceneTreeStore, 'reload')
      .mockImplementation(() => undefined)
    const clearProjection = vi
      .spyOn(renderSceneTreeStore, 'clearProjection')
      .mockImplementation(() => undefined)
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { renderScene: true }
    )

    try {
      dispose()
      projectSceneChanges([
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: { id: 'child-a', type: 'vector' },
          parentId: 'group-1',
          index: 0
        },
        {
          action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
          data: { id: 'child-b', type: 'vector' },
          parentId: 'group-1',
          index: 1
        }
      ])

      expect(addBatch).not.toHaveBeenCalled()
      expect(addSingle).not.toHaveBeenCalled()
      expect(clearProjection).toHaveBeenCalledOnce()
    } finally {
      dispose()
      addSingle.mockRestore()
      addBatch.mockRestore()
      reload.mockRestore()
      clearProjection.mockRestore()
    }
  })

  it('keeps UI unchanged inside a batch and publishes the final ordered hierarchy once', () => {
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: vi.fn(),
      unregisterDataChannelObserver: vi.fn()
    } as unknown as PresetCoreAPIs

    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', [])
    uiContext.set('elementDataMap', {})
    const dispose = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )
    const uiSet = vi.spyOn(uiContext, 'set')

    try {
      runTransaction(() => {
        projectSceneChanges([
          {
            action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
            data: {
              id: 'group',
              type: EntityTypes.GROUP,
              children: [],
              parentId: 'workspace'
            },
            parentId: 'workspace',
            index: 0
          }
        ])
        expect(uiContext.get('flattenedElementIds')).toEqual([])
        projectSceneChanges([
          {
            action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
            data: { id: 'child', type: VECTOR_TYPE, parentId: 'group' },
            parentId: 'group',
            index: 0
          }
        ])
        expect(uiContext.get('elementDataMap')).toEqual({})
        expect(uiSet).not.toHaveBeenCalled()
      })
      expect(uiContext.get('flattenedElementIds')).toEqual(['group', 'child'])
      expect(
        uiSet.mock.calls.filter(([key]) => key === 'flattenedElementIds')
      ).toHaveLength(1)
      expect(uiContext.get('elementDataMap')).toMatchObject({
        group: { children: ['child'] },
        child: { parentId: 'group' }
      })
    } finally {
      dispose()
      uiSet.mockRestore()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('keeps UI batch projection isolated per Core observer lifetime', () => {
    const createCore = () => {
      const observers = new Map<string, TestDataChannelObserver>()
      const core = {
        getSelection: () => undefined,

        registerDataChannelObserver: (
          registration: TestDataChannelObserver & { name: string }
        ) => {
          observers.set(registration.name, registration)
        },

        unregisterDataChannelObserver: (name: string) => observers.delete(name)
      } as unknown as PresetCoreAPIs

      return { core, observers }
    }

    const first = createCore()
    const second = createCore()
    const firstDependencies = createDeps(Symbol('first projection'))
    const secondDependencies = createDeps(Symbol('second projection'))
    const firstGetAllElements = vi.fn(() => new Map())
    const secondGetAllElements = vi.fn(() => new Map())

    firstDependencies.sceneTree.getAllElements = firstGetAllElements
    secondDependencies.sceneTree.getAllElements = secondGetAllElements
    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', [])
    uiContext.set('elementDataMap', {})

    // Register the second lifetime first so a shared projection queue would
    // expose state through the wrong observer lifetime.
    const disposeSecond = registerDefaultDataChannelObservers(
      second.core,
      secondDependencies,
      undefined,
      { uiContext: true }
    )
    const disposeFirst = registerDefaultDataChannelObservers(
      first.core,
      firstDependencies,
      undefined,
      { uiContext: true }
    )

    try {
      projectSceneChanges(
        [
          {
            action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
            data: {
              id: 'first-element',
              parentId: 'first-workspace',
              type: 'rectangle'
            },
            parentId: 'first-workspace'
          }
        ],
        firstDependencies.sceneTree.projectionOwner
      )

      expect(firstGetAllElements).not.toHaveBeenCalled()
      expect(secondGetAllElements).not.toHaveBeenCalled()
      expect(uiContext.get('flattenedElementIds')).toEqual(['first-element'])

      disposeSecond()
      projectSceneChanges(
        [
          {
            action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
            data: {
              id: 'first-element-2',
              parentId: 'first-workspace',
              type: 'rectangle'
            },
            parentId: 'first-workspace'
          }
        ],
        firstDependencies.sceneTree.projectionOwner
      )

      expect(firstGetAllElements).not.toHaveBeenCalled()
      expect(secondGetAllElements).not.toHaveBeenCalled()
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'first-element',
        'first-element-2'
      ])
    } finally {
      disposeFirst()
      disposeSecond()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it('projects one affected UI context snapshot per formal canonical batch', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const core = {
      getSelection: () => undefined,

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => {
        observers.set(registration.name, registration)
      },

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const dependencies = createDeps()
    const elements = new Map<
      string,
      {
        get: (key: string) => unknown
        save: () => Record<string, unknown>
      }
    >()
    const workspaceChildren: string[] = []
    const getAllElements = vi.fn(() => elements)

    dependencies.sceneTree.getElementById = (elementId: string) =>
      elements.get(elementId)
    dependencies.sceneTree.getAllElements = getAllElements
    dependencies.sceneTree.currentWorkspace = {
      get: (key: string) =>
        key === 'type' ? EntityTypes.WORKSPACE : undefined,

      save: () => ({
        id: 'workspace-1',
        type: EntityTypes.WORKSPACE,
        children: [...workspaceChildren]
      })
    }
    propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    uiContext.set('flattenedElementIds', [])
    uiContext.set('elementDataMap', {})
    const dispose = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { uiContext: true }
    )

    const addElement = (elementId: string) => {
      const saved = {
        id: elementId,
        type: EntityTypes.RECTANGLE,
        parentId: 'workspace-1'
      }

      elements.set(elementId, {
        get: (key: string) => saved[key as keyof typeof saved],

        save: () => ({ ...saved })
      })
      workspaceChildren.push(elementId)

      return {
        action: SCENE_TREE_ACTIONS.ADD_ELEMENT,
        data: saved,
        options: { sharedDelivery: 'immediate' },
        parentId: 'workspace-1'
      }
    }

    try {
      projectSceneChanges([addElement('rect-1'), addElement('rect-2')])

      expect(getAllElements).not.toHaveBeenCalled()
      expect(uiContext.get('flattenedElementIds')).toEqual(['rect-1', 'rect-2'])
      expect(uiContext.get('elementDataMap')).toEqual({
        'rect-1': {
          id: 'rect-1',
          type: EntityTypes.RECTANGLE,
          parentId: 'workspace-1'
        },
        'rect-2': {
          id: 'rect-2',
          type: EntityTypes.RECTANGLE,
          parentId: 'workspace-1'
        }
      })

      projectSceneChanges([addElement('rect-3')])

      expect(getAllElements).not.toHaveBeenCalled()
      expect(uiContext.get('flattenedElementIds')).toEqual([
        'rect-1',
        'rect-2',
        'rect-3'
      ])
    } finally {
      dispose()
      propertyRegistry.unregister('flattenedElementIds')
      propertyRegistry.unregister('elementDataMap')
    }
  })

  it.each([
    {
      name: 'move',
      change: {
        action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
        eventName: EventTypes.MOVE_ELEMENTS,
        moves: [
          {
            elementId: 'rect-2',
            before: { parentId: 'workspace-1', index: 0 },
            after: { parentId: 'group-1', index: 1 }
          }
        ]
      },
      initialIds: ['rect-2', 'group-1', 'rect-1'],
      initialMap: {
        'rect-2': {
          id: 'rect-2',
          type: EntityTypes.RECTANGLE,
          parentId: 'workspace-1'
        },
        'group-1': {
          id: 'group-1',
          type: EntityTypes.GROUP,
          parentId: 'workspace-1',
          children: ['rect-1']
        },
        'rect-1': {
          id: 'rect-1',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        }
      },
      workspaceChildren: ['group-1'],
      elements: {
        'group-1': {
          id: 'group-1',
          type: EntityTypes.GROUP,
          parentId: 'workspace-1',
          children: ['rect-1', 'rect-2']
        },
        'rect-1': {
          id: 'rect-1',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-2': {
          id: 'rect-2',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        }
      },
      expectedIds: ['group-1', 'rect-1', 'rect-2']
    },
    {
      name: 'same-parent multi-element move',
      change: {
        action: SCENE_TREE_ACTIONS.MOVE_ELEMENTS,
        eventName: EventTypes.MOVE_ELEMENTS,
        moves: [
          {
            elementId: 'rect-b',
            before: { parentId: 'group-1', index: 1 },
            after: { parentId: 'group-1', index: 2 }
          },
          {
            elementId: 'rect-c',
            before: { parentId: 'group-1', index: 2 },
            after: { parentId: 'group-1', index: 3 }
          }
        ]
      },
      initialIds: ['group-1', 'rect-a', 'rect-b', 'rect-c', 'rect-d'],
      initialMap: {
        'group-1': {
          id: 'group-1',
          type: EntityTypes.GROUP,
          parentId: 'workspace-1',
          children: ['rect-a', 'rect-b', 'rect-c', 'rect-d']
        },
        'rect-a': {
          id: 'rect-a',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-b': {
          id: 'rect-b',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-c': {
          id: 'rect-c',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-d': {
          id: 'rect-d',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        }
      },
      workspaceChildren: ['group-1'],
      elements: {
        'group-1': {
          id: 'group-1',
          type: EntityTypes.GROUP,
          parentId: 'workspace-1',
          children: ['rect-a', 'rect-d', 'rect-b', 'rect-c']
        },
        'rect-a': {
          id: 'rect-a',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-b': {
          id: 'rect-b',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-c': {
          id: 'rect-c',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        },
        'rect-d': {
          id: 'rect-d',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        }
      },
      expectedIds: ['group-1', 'rect-a', 'rect-d', 'rect-b', 'rect-c']
    },
    {
      name: 'subtree removal',
      change: {
        action: SCENE_TREE_ACTIONS.REMOVE_SUBTREE,
        undoAction: SCENE_TREE_ACTIONS.RESTORE_SUBTREE,
        eventName: EventTypes.CHANGE_SUBTREE,
        elementId: 'group-1',
        rootParentChildrenAfter: [],
        removed: [
          {
            elementId: 'rect-1',
            parentId: 'group-1',
            index: 0,
            data: { id: 'rect-1', type: EntityTypes.RECTANGLE }
          },
          {
            elementId: 'group-1',
            parentId: 'workspace-1',
            index: 0,
            data: {
              id: 'group-1',
              type: EntityTypes.GROUP,
              children: ['rect-1']
            }
          }
        ]
      },
      initialIds: ['group-1', 'rect-1'],
      initialMap: {
        'group-1': {
          id: 'group-1',
          type: EntityTypes.GROUP,
          parentId: 'workspace-1',
          children: ['rect-1']
        },
        'rect-1': {
          id: 'rect-1',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        }
      },
      workspaceChildren: [],
      elements: {},
      expectedIds: []
    },
    {
      name: 'subtree restoration',
      change: {
        action: SCENE_TREE_ACTIONS.RESTORE_SUBTREE,
        undoAction: SCENE_TREE_ACTIONS.REMOVE_SUBTREE,
        eventName: EventTypes.CHANGE_SUBTREE,
        elementId: 'group-1',
        rootParentChildrenAfter: [],
        removed: [
          {
            elementId: 'rect-1',
            parentId: 'group-1',
            index: 0,
            data: { id: 'rect-1', type: EntityTypes.RECTANGLE }
          },
          {
            elementId: 'group-1',
            parentId: 'workspace-1',
            index: 0,
            data: {
              id: 'group-1',
              type: EntityTypes.GROUP,
              children: ['rect-1']
            }
          }
        ]
      },
      initialIds: [],
      initialMap: {},
      workspaceChildren: ['group-1'],
      elements: {
        'group-1': {
          id: 'group-1',
          type: EntityTypes.GROUP,
          parentId: 'workspace-1',
          children: ['rect-1']
        },
        'rect-1': {
          id: 'rect-1',
          type: EntityTypes.RECTANGLE,
          parentId: 'group-1'
        }
      },
      expectedIds: ['group-1', 'rect-1']
    }
  ])(
    'projects canonical hierarchy after $name',
    ({
      change,
      initialIds,
      initialMap,
      workspaceChildren,
      elements,
      expectedIds
    }) => {
      const observers = new Map<string, TestDataChannelObserver>()
      const core = {
        getSelection: () => undefined,

        registerDataChannelObserver: (
          registration: TestDataChannelObserver & { name: string }
        ) => observers.set(registration.name, registration),

        unregisterDataChannelObserver: (name: string) => observers.delete(name)
      } as unknown as PresetCoreAPIs
      const elementRecords = Object.entries(elements).map(
        ([elementId, data]) => [
          elementId,
          {
            get: (key: string) => data[key as keyof typeof data],

            save: () => ({
              ...data,
              ...('children' in data
                ? { children: [...(data.children ?? [])] }
                : {})
            })
          }
        ]
      )
      const elementMap = new Map(elementRecords)
      const dependencies = {
        ...createDeps(),
        sceneTree: {
          projectionOwner,

          getElementById: (elementId: string) => elementMap.get(elementId),

          getAllElements: () => elementMap,

          currentWorkspace: {
            get: (key: string) =>
              key === 'type' ? EntityTypes.WORKSPACE : undefined,

            save: () => ({
              id: 'workspace-1',
              type: EntityTypes.WORKSPACE,
              children: [...workspaceChildren]
            })
          }
        }
      } as unknown as PresetDependencies

      propertyRegistry.register('flattenedElementIds', { defaultValue: [] })
      propertyRegistry.register('elementDataMap', { defaultValue: {} })
      uiContext.set('flattenedElementIds', [...initialIds])
      uiContext.set('elementDataMap', { ...initialMap })
      const dispose = registerDefaultDataChannelObservers(
        core,
        dependencies,
        undefined,
        { uiContext: true }
      )

      try {
        projectSceneChanges([change])

        expect(uiContext.get('flattenedElementIds')).toEqual(expectedIds)
        expect(uiContext.get('elementDataMap')).toEqual(elements)
      } finally {
        dispose()
        propertyRegistry.unregister('flattenedElementIds')
        propertyRegistry.unregister('elementDataMap')
      }
    }
  )

  it('applies selection channel changes and removes deleted selection ids via observers', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const selections = new Map<string, BaseSelection>()
    const core = {
      defineSelection: (type: string, selection: BaseSelection) => {
        selections.set(type, selection)
      },

      unregisterSelection: (type: string) => selections.delete(type),

      getSelection: (type: string) => selections.get(type),

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => {
        observers.set(registration.name, registration)
      },

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const dependencies = createDeps()

    const disposeSelections = registerSelections(core)
    const disposeObservers = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { selection: true, uiContext: true }
    )

    const selectionRuntimeObserver = observers.get('preset.selection.runtime')

    expect(selectionRuntimeObserver).toBeDefined()
    selectionRuntimeObserver?.onChange({
      selectionType: SelectionChannels.ELEMENT,
      action: SelectionActions.SELECT_ELEMENTS,
      eventName: SelectionEventNames.SELECT_ELEMENTS,
      before: [],
      after: ['rect-1', 'oval-1', 'star-1']
    } satisfies SelectionChange)

    expect(
      Array.from(
        selections.get(SelectionChannels.ELEMENT)?.getSelectedIds() ?? []
      )
    ).toEqual(['rect-1', 'oval-1', 'star-1'])

    selectionRuntimeObserver?.onChange({
      selectionType: SelectionChannels.VECTOR_POINT,
      action: SelectionActions.SELECT_VECTOR_POINTS,
      eventName: SelectionEventNames.SELECT_VECTOR_POINTS,
      before: [],
      after: ['point-1']
    } satisfies SelectionChange)

    expect(
      Array.from(
        selections.get(SelectionChannels.VECTOR_POINT)?.getSelectedIds() ?? []
      )
    ).toEqual(['point-1'])

    selectionRuntimeObserver?.onChange({
      selectionType: SelectionChannels.VECTOR_SEGMENT,
      action: SelectionActions.SELECT_VECTOR_SEGMENTS,
      eventName: SelectionEventNames.SELECT_VECTOR_SEGMENTS,
      before: [],
      after: ['segment-1']
    } satisfies SelectionChange)

    expect(
      Array.from(
        selections.get(SelectionChannels.VECTOR_SEGMENT)?.getSelectedIds() ?? []
      )
    ).toEqual(['segment-1'])
    const elementSelection = selections.get(SelectionChannels.ELEMENT)

    if (!elementSelection) {
      throw new Error('Expected the element selection runtime')
    }

    const selectSpy = vi.spyOn(elementSelection, 'select')
    const cleanChangesSpy = vi.spyOn(elementSelection, 'cleanChanges')
    const renderSelectionSpy = vi.spyOn(renderSelectionStore, 'updateSelection')

    projectSceneChanges([
      {
        action: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
        entries: [
          {
            data: { id: 'oval-1', type: 'oval' },
            parentId: 'workspace-1',
            index: 1
          },
          {
            data: { id: 'not-selected', type: 'vector' },
            parentId: 'workspace-1',
            index: 2
          }
        ]
      },
      {
        action: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
        entries: [
          {
            data: { id: 'star-1', type: 'star' },
            parentId: 'workspace-1',
            index: 3
          }
        ]
      }
    ])

    expect(
      Array.from(
        selections.get(SelectionChannels.ELEMENT)?.getSelectedIds() ?? []
      )
    ).toEqual(['rect-1'])
    expect(selectSpy).toHaveBeenCalledOnce()
    expect(selectSpy).toHaveBeenCalledWith(['rect-1'])
    expect(cleanChangesSpy).toHaveBeenCalledOnce()
    expect(renderSelectionSpy).toHaveBeenCalledOnce()
    expect(renderSelectionSpy).toHaveBeenCalledWith(SelectionChannels.ELEMENT)

    // Undo/redo path publishes direct selection events (not shared-channel updates).
    // Ensure those events still refresh render selection mirrors.
    publishEvent({
      type: EventTypes.SELECT_ELEMENTS,
      payload: {
        selectionType: SelectionChannels.ELEMENT,
        action: SelectionActions.SELECT_ELEMENTS,
        eventName: SelectionEventNames.SELECT_ELEMENTS,
        before: ['rect-1'],
        after: ['rect-1', 'vector-1']
      }
    })

    expect(
      Array.from(
        selections.get(SelectionChannels.ELEMENT)?.getSelectedIds() ?? []
      )
    ).toEqual(['rect-1', 'vector-1'])
    expect(renderSelectionSpy).toHaveBeenCalledTimes(2)
    expect(renderSelectionSpy).toHaveBeenLastCalledWith(
      SelectionChannels.ELEMENT
    )

    disposeObservers()
    disposeSelections()
    selectSpy.mockRestore()
    cleanChangesSpy.mockRestore()
    renderSelectionSpy.mockRestore()
  })

  it('derives selected Group content bounds once without reading complete child data', () => {
    const observers = new Map<string, TestDataChannelObserver>()
    const selections = new Map<string, BaseSelection>()
    const childIds = Array.from(
      { length: 7075 },
      (_, index) => `child-${index + 1}`
    )
    let childCompleteDataReads = 0
    const groupSet = vi.fn()
    const group = {
      get: (key: string) => {
        if (key === 'type') {
          return EntityTypes.GROUP
        }

        if (key === 'children') {
          return childIds
        }

        return undefined
      },

      set: groupSet,

      save: () => ({
        id: 'group-1',
        type: EntityTypes.GROUP,
        children: childIds
      }),

      computed: {
        data: {
          id: 'group-1',
          type: EntityTypes.GROUP,
          x: 100,
          y: 50,
          width: 20,
          height: 20
        },

        get: (key: string) =>
          ({ x: 100, y: 50, width: 20, height: 20 })[
            key as 'x' | 'y' | 'width' | 'height'
          ]
      },

      getAllComputedData: () => ({
        id: 'group-1',
        type: EntityTypes.GROUP,
        x: 100,
        y: 50,
        width: 20,
        height: 20,
        rotation: 0
      })
    }
    const childElements = new Map(
      childIds.map((elementId, index) => [
        elementId,
        {
          get: (key: string) =>
            key === 'type' ? EntityTypes.RECTANGLE : undefined,

          computed: {
            data: { x: index, y: 0, width: 1, height: 1 },

            get: (key: string) =>
              ({ x: index, y: 0, width: 1, height: 1 })[
                key as 'x' | 'y' | 'width' | 'height'
              ]
          },

          getAllComputedData: () => {
            childCompleteDataReads += 1

            return { x: index, y: 0, width: 1, height: 1 }
          }
        }
      ])
    )
    const elements = new Map<string, unknown>([
      ['group-1', group],
      ...childElements
    ])
    const core = {
      defineSelection: (type: string, selection: BaseSelection) => {
        selections.set(type, selection)
      },

      unregisterSelection: (type: string) => selections.delete(type),

      getSelection: (type: string) => selections.get(type),

      registerDataChannelObserver: (
        registration: TestDataChannelObserver & { name: string }
      ) => observers.set(registration.name, registration),

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const dependencies = {
      ...createDeps(),
      sceneTree: {
        ...createDeps().sceneTree,

        getElementById: (elementId: string) => elements.get(elementId)
      }
    } as unknown as PresetDependencies
    const disposeSelections = registerSelections(core)
    const selection = selections.get(SelectionChannels.ELEMENT)

    expect(selection).toBeDefined()
    propertyRegistry.register('elementDataMap', { defaultValue: {} })
    propertyRegistry.register('elementSelection', { defaultValue: new Set() })
    uiContext.set('elementDataMap', { 'group-1': group.save() })
    const disposeObservers = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { uiContext: true }
    )

    selection?.select(['group-1'])
    const recompute = vi.spyOn(uiContext, 'recomputeSelectionProperties')

    try {
      observers.get('preset.uiContext.selection')?.onChange?.({
        selectionType: SelectionChannels.ELEMENT,
        action: SelectionActions.SELECT_ELEMENTS,
        eventName: SelectionEventNames.SELECT_ELEMENTS,
        before: [],
        after: ['group-1']
      } satisfies SelectionChange)

      expect(recompute).toHaveBeenCalledOnce()
      expect(recompute.mock.calls[0]?.[0]).toEqual({
        selectedIds: new Set(['group-1']),
        elements: [
          expect.objectContaining({
            x: 100,
            y: 50,
            width: 7075,
            height: 1
          })
        ]
      })
      expect(childCompleteDataReads).toBe(0)
      expect(groupSet).not.toHaveBeenCalled()
    } finally {
      disposeObservers()
      disposeSelections()
      recompute.mockRestore()
    }
  })

  it('syncs vector-editing selection mirrors without the UI context default', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const selections = new Map<string, BaseSelection>()
    const core = {
      defineSelection: (type: string, selection: BaseSelection) => {
        selections.set(type, selection)
      },

      unregisterSelection: (type: string) => selections.delete(type),

      getSelection: (type: string) => selections.get(type),

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => {
        observers.set(registration.name, registration)
      },

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs

    propertyRegistry.register('vectorPointSelection', {
      defaultValue: new Set<string>()
    })
    propertyRegistry.register('vectorSegmentSelection', {
      defaultValue: new Set<string>()
    })
    const disposeSelections = registerSelections(core, undefined, [
      SelectionChannels.VECTOR_POINT,
      SelectionChannels.VECTOR_SEGMENT
    ])
    const disposeSelectionObservers = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { selection: true }
    )
    const disposeVectorEditingObservers = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { vectorEditing: true }
    )

    try {
      const runtimeObserver = observers.get('preset.selection.runtime')
      const vectorEditingObserver = observers.get(
        'preset.vectorEditing.selection'
      )

      expect(runtimeObserver).toBeDefined()
      expect(vectorEditingObserver).toBeDefined()

      const pointChange = {
        selectionType: SelectionChannels.VECTOR_POINT,
        action: SelectionActions.SELECT_VECTOR_POINTS,
        eventName: SelectionEventNames.SELECT_VECTOR_POINTS,
        before: [],
        after: ['point-1']
      } satisfies SelectionChange

      runtimeObserver?.onChange(pointChange)
      vectorEditingObserver?.onChange(pointChange)

      const segmentChange = {
        selectionType: SelectionChannels.VECTOR_SEGMENT,
        action: SelectionActions.SELECT_VECTOR_SEGMENTS,
        eventName: SelectionEventNames.SELECT_VECTOR_SEGMENTS,
        before: [],
        after: ['segment-1']
      } satisfies SelectionChange

      runtimeObserver?.onChange(segmentChange)
      vectorEditingObserver?.onChange(segmentChange)

      expect(uiContext.get('vectorPointSelection')).toEqual(
        new Set(['point-1'])
      )
      expect(uiContext.get('vectorSegmentSelection')).toEqual(
        new Set(['segment-1'])
      )

      publishEvent({
        type: EventTypes.SELECT_VECTOR_POINTS,
        payload: {
          selectionType: SelectionChannels.VECTOR_POINT,
          action: SelectionActions.SELECT_VECTOR_POINTS,
          eventName: SelectionEventNames.SELECT_VECTOR_POINTS,
          before: ['point-1'],
          after: ['point-2']
        }
      })

      expect(
        Array.from(
          selections.get(SelectionChannels.VECTOR_POINT)?.getSelectedIds() ?? []
        )
      ).toEqual(['point-2'])
      expect(uiContext.get('vectorPointSelection')).toEqual(
        new Set(['point-2'])
      )
    } finally {
      disposeVectorEditingObservers()
      disposeSelectionObservers()
      disposeSelections()
      propertyRegistry.unregister('vectorPointSelection')
      propertyRegistry.unregister('vectorSegmentSelection')
    }
  })

  it('does not let UI context projection write vector-editing properties', () => {
    const observers = new Map<string, { onChange: (change: unknown) => void }>()
    const selections = new Map<string, BaseSelection>()
    const core = {
      defineSelection: (type: string, selection: BaseSelection) => {
        selections.set(type, selection)
      },

      unregisterSelection: (type: string) => selections.delete(type),

      getSelection: (type: string) => selections.get(type),

      registerDataChannelObserver: (registration: {
        name: string
        onChange: (change: unknown) => void
      }) => {
        observers.set(registration.name, registration)
      },

      unregisterDataChannelObserver: (name: string) => observers.delete(name)
    } as unknown as PresetCoreAPIs
    const appPointSelection = new Set(['app-point'])
    const appSegmentSelection = new Set(['app-segment'])

    propertyRegistry.register('vectorPointSelection', {
      defaultValue: appPointSelection
    })
    propertyRegistry.register('vectorSegmentSelection', {
      defaultValue: appSegmentSelection
    })
    const disposeSelections = registerSelections(core, undefined, [
      SelectionChannels.VECTOR_POINT,
      SelectionChannels.VECTOR_SEGMENT
    ])

    selections
      .get(SelectionChannels.VECTOR_POINT)
      ?.select(['preset-owned-point'])
    selections
      .get(SelectionChannels.VECTOR_SEGMENT)
      ?.select(['preset-owned-segment'])
    const disposeObservers = registerDefaultDataChannelObservers(
      core,
      createDeps(),
      undefined,
      { uiContext: true }
    )

    try {
      const uiContextObserver = observers.get('preset.uiContext.selection')

      expect(uiContextObserver).toBeDefined()
      uiContextObserver?.onChange({
        selectionType: SelectionChannels.VECTOR_POINT,
        action: SelectionActions.SELECT_VECTOR_POINTS,
        eventName: SelectionEventNames.SELECT_VECTOR_POINTS,
        before: [],
        after: ['preset-owned-point']
      } satisfies SelectionChange)
      uiContextObserver?.onChange({
        selectionType: SelectionChannels.VECTOR_SEGMENT,
        action: SelectionActions.SELECT_VECTOR_SEGMENTS,
        eventName: SelectionEventNames.SELECT_VECTOR_SEGMENTS,
        before: [],
        after: ['preset-owned-segment']
      } satisfies SelectionChange)

      expect(uiContext.get('vectorPointSelection')).toBe(appPointSelection)
      expect(uiContext.get('vectorSegmentSelection')).toBe(appSegmentSelection)
    } finally {
      disposeObservers()
      disposeSelections()
      propertyRegistry.unregister('vectorPointSelection')
      propertyRegistry.unregister('vectorSegmentSelection')
    }
  })
})

it('loads and retires only the matching injected projection', () => {
  const deps = createDeps()
  const reload = vi.fn()
  const clearProjection = vi.fn()
  const dispose = registerDefaultDataChannelObservers(
    {} as PresetCoreAPIs,
    {
      ...deps,
      renderSceneTreeStore: {
        reload,
        clearProjection
      } as unknown as typeof renderSceneTreeStore
    },
    undefined,
    { renderScene: true }
  )

  reload.mockClear()
  try {
    publishEvent({
      type: EventTypes.FILE_LOAD_COMPLETE,
      projectionOwner: Symbol('foreign')
    })
    expect(reload).not.toHaveBeenCalled()
    publishEvent({
      type: EventTypes.FILE_LOAD_COMPLETE,
      projectionOwner: deps.sceneTree.projectionOwner
    })
    expect(reload).toHaveBeenCalledTimes(1)
  } finally {
    dispose()
  }

  expect(clearProjection).toHaveBeenCalledTimes(1)
})
