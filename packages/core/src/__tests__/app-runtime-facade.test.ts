// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { Core } from '../core.js'
import {
  Group,
  componentRegistry,
  createDynamicComponent
} from '@asyra/scene-tree'
import { subscribeToDiagnosticCounters } from '@asyra/utils'

const createCoreForTest = (viewportPosition = { x: 1, y: 2 }) => {
  const configureGestures = vi.fn()
  const inputRegistry = {
    setGestureBindings: vi.fn(),
    registerKeyCombinations: vi.fn(),
    unregister: vi.fn()
  }
  const subscribeToSharedPublication = vi.fn(
    (_subscriber: (value: unknown) => void) => vi.fn()
  )
  const subscribeToTransactionStatus = vi.fn(
    (_subscriber: (value: unknown) => void) => vi.fn()
  )
  const observeSharedDataChannel = vi.fn(
    (_channel: string, _subscriber: (value: unknown) => void) => vi.fn()
  )
  const runRemoteTransaction = vi.fn((mutate: () => void) => mutate())
  const runRemoteTransactionProgressively = vi.fn(
    async (
      slices: readonly (() => void)[],
      settle: (index: number) => Promise<void>
    ) => {
      for (const [index, slice] of slices.entries()) {
        slice()
        if (index < slices.length - 1) {
          await settle(index)
        }
      }
    }
  )
  const sceneElement = {
    getCanonicalChildCount: vi.fn(() => 3),

    get: (key: string) =>
      (
        ({
          id: 'element-1',
          name: 'Rectangle',
          type: 'group',
          parentId: 'workspace-1',
          visible: true,
          lock: false,
          children: ['a', 'b', 'c']
        }) as Record<string, unknown>
      )[key],

    save: vi.fn(() => ({
      id: 'element-1',
      type: 'rect',
      name: 'Rectangle',
      parentId: 'workspace-1',
      visible: true,
      lock: false,
      props: {}
    })),
    getAllComputedData: vi.fn(() => ({
      x: 10,
      y: 20,
      width: 30,
      height: 40
    })),
    props: {
      getCanonicalRootPropertyIds: vi.fn(() => [
        'property-position',
        'property-dimension'
      ])
    }
  }
  const prepareElementDataMutation = vi.fn(() => ({
    kind: 'prepared-element-data-mutation'
  }))
  const applyPreparedElementMutation = vi.fn(() => ({
    orderedElementIds: ['element-1']
  }))
  const projectLocalComputedDataFromPropertyIds = vi.fn()
  const getAllElements = vi.fn(() => new Map([['element-1', sceneElement]]))
  const measureText = vi.fn(() => ({
    type: 'text-measurement',
    width: 40,
    height: 20,
    lines: ['Text']
  }))
  const measureElementContentBounds = vi.fn((ids: readonly string[]) =>
    ids.map((elementId) => ({
      elementId,
      bounds: { x: 0, y: 0, width: 30, height: 45 }
    }))
  )
  const core = new Core({
    inputSystem: { registry: inputRegistry, configureGestures } as never,
    factory: {
      registerTransactionReplayHandler: vi.fn(() => vi.fn()),
      subscribeToCommitCapture: vi.fn(() => vi.fn()),
      subscribeToTransactionStatus,
      subscribeToSharedPublication,
      observeSharedDataChannel,
      getUndoHistoryDepth: vi.fn(() => 3),
      runRemoteTransaction,
      runRemoteTransactionProgressively
    } as never,
    props: { save: vi.fn(() => ({ property: {} })) } as never,
    render: {
      measureText,
      measureElementContentBounds,
      setEngineProvider: vi.fn(() => vi.fn()),
      requestRender: vi.fn(),
      getViewportPosition: vi.fn(() => viewportPosition),
      getViewportScale: vi.fn(() => 2),
      getMousePosInWorkspace: vi.fn(() => ({ x: 3, y: 4 })),
      workspaceToCanvas: vi.fn(() => ({ x: 9, y: 10 })),
      getElementIdAtClientPos: vi.fn(() => 'element-1'),
      workspaceToElementLocal: vi.fn(() => ({ x: 5, y: 6 })),
      elementLocalToWorkspace: vi.fn(() => ({ x: 7, y: 8 })),
      elementSourceToWorkspace: vi.fn(() => ({ x: 11, y: 12 })),
      workspaceToElementSource: vi.fn(() => ({ x: 13, y: 14 })),
      getProjectedElementCount: vi.fn(() => 1),
      subscribeToFrameComplete: vi.fn(() => vi.fn()),
      getElementById: vi.fn(() => ({ label: 'element-1' }))
    } as never,
    sceneTree: {
      workspace: 'workspace-1',
      workspaceList: ['workspace-1'],
      getElementById: vi.fn((id: string) =>
        id === 'element-1' ? sceneElement : undefined
      ),
      getAllElements,
      save: vi.fn(() => ({
        workspace: 'workspace-1',
        workspaceList: ['workspace-1'],
        elements: {}
      })),
      prepareElementDataMutation,
      applyPreparedElementMutation,
      projectLocalComputedDataFromPropertyIds
    } as never,
    selection: {
      getElementSelectionIds: vi.fn(() => ['element-1'])
    } as never,
    systemContext: {
      getSystemContextSnapshot: vi.fn(() => ({ primaryTool: 'select' }))
    } as never
  })

  core.applyCanonicalChanges = vi.fn()

  return {
    core,
    measureText,
    measureElementContentBounds,
    getAllElements,
    sceneElement,
    inputRegistry,
    configureGestures,
    prepareElementDataMutation,
    applyPreparedElementMutation,
    projectLocalComputedDataFromPropertyIds,
    runRemoteTransaction,
    runRemoteTransactionProgressively,
    subscribeToSharedPublication,
    subscribeToTransactionStatus,
    observeSharedDataChannel
  }
}

describe('Core app runtime facade', () => {
  it('reads replay admission from the composed Factory without retaining state', () => {
    const { core } = createCoreForTest()
    const replaying = vi.fn(() => false)

    core.deps.factory.isInUndoRedo = replaying
    expect(core.isInUndoRedo()).toBe(false)
    replaying.mockReturnValue(true)
    expect(core.isInUndoRedo()).toBe(true)
    replaying.mockReturnValue(false)
    expect(core.isInUndoRedo()).toBe(false)
    expect(replaying).toHaveBeenCalledTimes(3)
  })

  it('keeps an opaque lifetime token only for the same live element instance', () => {
    const { core, sceneElement, getAllElements } = createCoreForTest()
    const lookup = vi.mocked(core.deps.sceneTree.getElementById)
    const other = createCoreForTest().core
    const token = core.getElementLifetimeToken('element-1')

    expect(token).toBeDefined()
    expect(token).not.toBe(sceneElement)
    expect(Object.isFrozen(token)).toBe(true)
    expect(token).toStrictEqual({})
    expect(core.getElementLifetimeToken('element-1')).toBe(token)
    expect(core.getElementLifetimeToken('missing')).toBeUndefined()

    // A replacement can use the same ID and identical metadata.
    const replacement = other.deps.sceneTree.getElementById('element-1')

    lookup.mockReturnValueOnce(replacement)
    const next = core.getElementLifetimeToken('element-1')

    expect(next).toBeDefined()
    expect(next).not.toBe(token)
    expect(next).not.toBe(other.getElementLifetimeToken('element-1'))
    expect(core.getElementLifetimeToken('element-1')).toBe(token)
    expect(lookup).toHaveBeenCalledTimes(5)
    expect(sceneElement.save).not.toHaveBeenCalled()
    expect(getAllElements).not.toHaveBeenCalled()
  })

  it('reads metadata and a child page without saving property data or copying the full child list', () => {
    const { core, sceneElement } = createCoreForTest()

    expect(core.getElementMetadata('element-1')).toMatchObject({
      name: 'Rectangle',
      childCount: 3
    })
    expect(core.getElementChildren('element-1', 1, 1)).toEqual({
      available: true,
      elementIds: ['b'],
      total: 3,
      nextOffset: 2
    })
    expect(sceneElement.save).not.toHaveBeenCalled()
    const page = core.getElementChildren('element-1', 0, 1)

    page.elementIds.push('changed')
    expect(core.getElementChildren('element-1', 0, 1).elementIds).toEqual(['a'])
    expect(() => core.getElementChildren('element-1', -1, 1)).toThrow()
  })

  it('forwards detached text layout without scanning or mutating the document', () => {
    const { core, measureText, getAllElements } = createCoreForTest()
    const layout = {
      text: 'Text',
      fontFamily: 'sans-serif',
      fontSize: 16,
      fontWeight: 'normal',
      fontStyle: 'normal',
      lineHeight: 20,
      letterSpacing: 0
    } as const

    expect(core.measureText(layout)).toMatchObject({ width: 40, height: 20 })
    expect(measureText).toHaveBeenCalledExactlyOnceWith(layout)
    expect(getAllElements).not.toHaveBeenCalled()
  })

  it('forwards bounded content measurement to the render owner without document scans', () => {
    const { core, measureElementContentBounds, getAllElements } =
      createCoreForTest()

    expect(core.measureElementContentBounds(['element-1'])).toEqual([
      { elementId: 'element-1', bounds: { x: 0, y: 0, width: 30, height: 45 } }
    ])
    expect(measureElementContentBounds).toHaveBeenCalledExactlyOnceWith([
      'element-1'
    ])
    expect(getAllElements).not.toHaveBeenCalled()
  })

  it('configures only the owning input instance without changing registrations', () => {
    const first = createCoreForTest()
    const second = createCoreForTest()

    first.core.configureInputGestures({ swipeContacts: 3 })
    first.core.configureInputGestures()
    expect(first.configureGestures.mock.calls).toEqual([
      [{ swipeContacts: 3 }],
      [undefined]
    ])
    expect(second.configureGestures).not.toHaveBeenCalled()
    expect(first.inputRegistry.registerKeyCombinations).not.toHaveBeenCalled()
    expect(first.inputRegistry.setGestureBindings).not.toHaveBeenCalled()
  })

  it('owns app key-combination registration and exact cleanup', () => {
    const { core, inputRegistry } = createCoreForTest()
    const combinations = {
      'input.shortcut.save': [{ key: 's', ctrl: true }]
    } as never

    const dispose = core.registerInputKeyCombinations(combinations)

    expect(inputRegistry.registerKeyCombinations).toHaveBeenCalledWith(
      combinations
    )
    core.setInputGestureBindings('input.shortcut.save', [])
    core.setInputGestureBindings('input.shortcut.save')
    expect(inputRegistry.setGestureBindings.mock.calls).toEqual([
      ['input.shortcut.save', []],
      ['input.shortcut.save', undefined]
    ])
    dispose()
    dispose()
    expect(inputRegistry.unregister).toHaveBeenCalledOnce()
    expect(inputRegistry.unregister).toHaveBeenCalledWith('input.shortcut.save')
  })

  it('exposes detached state queries and owner-backed element data updates', () => {
    const { core, prepareElementDataMutation, applyPreparedElementMutation } =
      createCoreForTest()

    expect(core.getElementData('element-1')).toMatchObject({
      id: 'element-1',
      type: 'rect'
    })
    expect(core.getElementComputedData('element-1')).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40
    })
    expect(core.getSelectedElementIds()).toEqual(['element-1'])
    expect(core.getSystemContextSnapshot()).toEqual({
      primaryTool: 'select'
    })
    expect(core.workspaceToCanvas({ x: 5, y: 6 })).toEqual({ x: 9, y: 10 })
    expect(core.elementSourceToWorkspace('element-1', { x: 1, y: 2 })).toEqual({
      x: 11,
      y: 12
    })
    expect(core.workspaceToElementSource('element-1', { x: 3, y: 4 })).toEqual({
      x: 13,
      y: 14
    })
    expect(core.getCanonicalOwnerSnapshot()).toEqual({
      props: { property: {} },
      sceneTree: {
        workspace: 'workspace-1',
        workspaceList: ['workspace-1'],
        elements: {}
      }
    })

    expect(
      core.updateElementData('element-1', { lock: true }, { undoable: true })
    ).toBe(true)
    expect(prepareElementDataMutation).toHaveBeenCalledWith([
      { elementId: 'element-1', values: { lock: true } }
    ])
    expect(applyPreparedElementMutation).toHaveBeenCalledWith(
      { kind: 'prepared-element-data-mutation' },
      { undoable: true }
    )
  })

  it('reports the exact canonical element count without serializing element data', () => {
    const { core, getAllElements, sceneElement } = createCoreForTest()
    const readCanonicalElementCount = Reflect.get(
      core,
      'getCanonicalElementCount'
    ) as (() => number) | undefined

    expect(readCanonicalElementCount).toBeTypeOf('function')
    getAllElements.mockReturnValue(
      new Map([
        ['workspace-1', sceneElement],
        ['element-1', sceneElement],
        ['element-2', sceneElement]
      ])
    )
    sceneElement.save.mockClear()

    expect(readCanonicalElementCount?.call(core)).toBe(2)
    expect(sceneElement.save).not.toHaveBeenCalled()
  })

  it('projects local computed data through element-owned canonical properties', () => {
    const { core, projectLocalComputedDataFromPropertyIds } =
      createCoreForTest()

    core.projectLocalComputedDataForElements(['element-1'])

    expect(projectLocalComputedDataFromPropertyIds).toHaveBeenCalledWith([
      'property-position',
      'property-dimension'
    ])
    const options = { undoable: false, source: 'restore' }

    core.projectLocalComputedDataForElements(['element-1'], options)
    expect(projectLocalComputedDataFromPropertyIds).toHaveBeenLastCalledWith(
      ['property-position', 'property-dimension'],
      options
    )
  })

  it('keeps Factory publication, status, delivery, and history access behind Core', () => {
    const {
      core,
      subscribeToSharedPublication,
      subscribeToTransactionStatus,
      observeSharedDataChannel
    } = createCoreForTest()
    const publicationSubscriber = vi.fn()
    const statusSubscriber = vi.fn()
    const channelSubscriber = vi.fn()

    core.subscribeToSharedPublication(publicationSubscriber)
    const documentSubscriber = vi.fn()

    core.subscribeToSharedPublication(documentSubscriber, {
      scope: 'transaction'
    })
    core.subscribeToTransactionStatus(statusSubscriber)
    core.observeSharedDataChannel('document', channelSubscriber)

    expect(subscribeToSharedPublication.mock.calls).toEqual([
      [expect.any(Function), undefined],
      [expect.any(Function), { scope: 'transaction' }]
    ])
    expect(subscribeToTransactionStatus).toHaveBeenCalledWith(
      expect.any(Function)
    )
    expect(observeSharedDataChannel).toHaveBeenCalledWith(
      'document',
      expect.any(Function)
    )
    const publication = Object.freeze({ id: 'publication' }),
      status = Object.freeze({ id: 'status' }),
      change = Object.freeze({ id: 'change' })

    subscribeToSharedPublication.mock.calls[0][0](publication)
    subscribeToSharedPublication.mock.calls[1][0](publication)
    expect(documentSubscriber).toHaveBeenCalledExactlyOnceWith(publication)
    subscribeToTransactionStatus.mock.calls[0][0](status)
    observeSharedDataChannel.mock.calls[0][1](change)
    expect(publicationSubscriber).toHaveBeenCalledExactlyOnceWith(publication)
    expect(statusSubscriber).toHaveBeenCalledExactlyOnceWith(status)
    expect(channelSubscriber).toHaveBeenCalledExactlyOnceWith(change)
    expect(publicationSubscriber.mock.calls[0][0]).toBe(publication)
    expect(statusSubscriber.mock.calls[0][0]).toBe(status)
    expect(channelSubscriber.mock.calls[0][0]).toBe(change)
    expect(core.getUndoHistoryDepth()).toBe(3)
  })

  it('applies ordered remote canonical slices through the injected Factory', async () => {
    const { core, runRemoteTransaction, runRemoteTransactionProgressively } =
      createCoreForTest()
    const first = [{ kind: 'element-data', changes: [] }] as never
    const second = [{ kind: 'hierarchy-moves', moves: [] }] as never

    await core.applyRemoteCanonicalChangeSlices({
      origin: 'action',
      slices: [first, second]
    })

    expect(runRemoteTransaction).not.toHaveBeenCalled()
    expect(runRemoteTransactionProgressively).toHaveBeenCalledOnce()
    expect(core.applyCanonicalChanges).toHaveBeenNthCalledWith(1, first)
    expect(core.applyCanonicalChanges).toHaveBeenNthCalledWith(2, second)
  })
})

it('projects engine-backed viewport positions to fresh detached coordinate data', () => {
  const position = { x: 12, y: 24, onChange: vi.fn() }
  const { core } = createCoreForTest(position)
  const first = core.getViewportPosition()

  expect(first).toEqual({ x: 12, y: 24 })
  expect(Object.keys(first)).toEqual(['x', 'y'])
  first.x = 99
  expect(position.x).toBe(12)
  position.y = 48
  expect(core.getViewportPosition()).toEqual({ x: 12, y: 48 })
  expect(first.y).toBe(24)
  expect(position.onChange).not.toHaveBeenCalled()
})

it('reads current canonical metadata without materializing lazy child snapshots', () => {
  const type = 'metadata-container'
  const Component = createDynamicComponent(
    type,
    type,
    'Container',
    [],
    {},
    true
  )

  componentRegistry.register({
    type,
    idPrefix: type,
    namePrefix: 'Container',
    constructor: Component,
    properties: [],
    defaults: {},
    isContainer: true
  })
  const group = new Component({
    id: 'count-owner',
    name: 'Container',
    parentId: 'workspace-1'
  }) as Group
  const { core } = createCoreForTest()

  core.deps.sceneTree.getElementById = vi.fn((id) =>
    id === group.get('id') ? group : undefined
  )
  let copies = 0
  const stop = subscribeToDiagnosticCounters((name, count) => {
    if (name === 'scene-tree:membership:snapshot-items') {
      copies += count
    }
  })

  try {
    const read = (count: number) => {
      const before = copies

      expect(core.getElementMetadata('count-owner')).toEqual({
        id: 'count-owner',
        name: 'Container',
        type,
        parentId: 'workspace-1',
        visible: true,
        lock: false,
        childCount: count
      })
      expect(copies - before).toBe(0)
    }

    expect(core.getElementMetadata('missing')).toBeUndefined()
    read(0)
    group.insertChildrenFromCanonicalBatch(0, ['a', 'b', 'c'])
    read(3)
    const snapshot = group.get('children')

    expect(copies).toBe(3)
    expect(core.getElementChildren('count-owner', 1, 1)).toMatchObject({
      elementIds: ['b'],
      total: 3
    })
    group.insertChildrenFromCanonicalBatch(1, ['d'])
    read(4)
    expect(snapshot).toEqual(['a', 'b', 'c'])
    expect(core.getElementChildren('count-owner', 0, 10).elementIds).toEqual([
      'a',
      'd',
      'b',
      'c'
    ])
    group.removeChildrenFromCanonicalBatch(['b', 'd'])
    read(2)
    group.replaceChildrenFromCanonicalBatch(['c', 'a'])
    read(2)
    const page = core.getElementChildren('count-owner', 0, 10)

    page.elementIds.reverse()
    expect(core.getElementChildren('count-owner', 0, 10).elementIds).toEqual([
      'c',
      'a'
    ])
    group.load({ children: [] })
    read(0)
    expect(snapshot).toEqual(['a', 'b', 'c'])
  } finally {
    stop()
    componentRegistry.unregister(type)
  }
})
