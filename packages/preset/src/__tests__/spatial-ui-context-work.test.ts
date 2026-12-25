// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { BaseSelection } from '@asyra/selection'
import { UIContext } from '@asyra/ui-context'
import { EntityTypes, SCENE_TREE_ACTIONS } from '@asyra/utils'
import {
  EventTypes,
  endTransaction,
  publishLocalProjectionEvents,
  runInTransactionReplayMode,
  runWithTransactionOwner,
  startTransaction,
  publishAppliedEventBatch,
  type AllEvent
} from '@asyra/reactive-events'
import {
  SelectionChannels,
  SelectionActions,
  SelectionEventNames
} from '../selection/channels.js'
import { registerDefaultDataChannelObservers } from '../subscriptions/data-channel.js'
import type { PresetCoreAPIs, PresetDependencies } from '../types.js'

it('spatial position UI consumes changed values without reading complete selected records', () => {
  const uiContext = new UIContext()

  uiContext.registerProperty('elementDataMap', { defaultValue: {} })
  uiContext.registerProperty('flattenedElementIds', { defaultValue: [] })
  uiContext.registerProperty('elementSelection', {
    defaultValue: new Set<string>()
  })
  const ids = Array.from({ length: 128 }, (_, i) => `member-${i}`)
  const selection = new BaseSelection({
    selectionType: SelectionChannels.ELEMENT,
    selectAction: SelectionActions.SELECT_ELEMENTS,
    eventName: SelectionEventNames.SELECT_ELEMENTS
  })
  const completeReads = vi.fn()
  const values = ids.map((id) => ({
    id,
    position: [0, 0, 0],
    geometry: { kind: 'box', width: 1 }
  }))
  const elements = new Map(
    ids.map((id, i) => [
      id,
      {
        get: (key: string) => (key === 'type' ? 'spatial-member' : undefined),

        computed: { data: values[i] },

        getAllComputedData() {
          completeReads(id)

          return { ...values[i] }
        }
      }
    ])
  )
  const core = {
    getSelection: () => selection,

    registerDataChannelObserver: () => undefined,

    unregisterDataChannelObserver: () => undefined
  } as unknown as PresetCoreAPIs
  const dependencies = {
    uiContext,
    sceneTree: {
      projectionOwner: Symbol('spatial UI context'),

      getElementById: vi.fn((id: string) => elements.get(id)),

      getAllElements: () => elements,

      currentWorkspace: undefined
    }
  } as unknown as PresetDependencies

  let references: unknown[] = []

  uiContext.registerProperty('spatial-position-x', {
    defaultValue: 0,
    aggregate: true,
    triggers: {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
      key: 'position',
      onSelectionChange: true
    },

    compute: ({ elements }) => {
      references = elements

      return (elements[0] as unknown as { position: number[] }).position[0]
    }
  })
  selection.select(ids)
  const createProjection = vi.spyOn(uiContext, 'createComputedProjection')
  const dispose = registerDefaultDataChannelObservers(
    core,
    dependencies,
    undefined,
    { uiContext: true, profile: '3D' }
  )
  const projection = createProjection.mock.results[0].value
  const applyProjection = vi.spyOn(projection, 'apply')
  const input = references
  const listReads = vi.fn()
  const getUIValue = uiContext.get.bind(uiContext)

  uiContext.get = ((key: string) => {
    if (key === 'elementDataMap' || key === 'flattenedElementIds') {
      listReads(key)
    }

    return getUIValue(key)
  }) as UIContext['get']

  vi.mocked(dependencies.sceneTree.getElementById).mockClear()

  try {
    for (const kind of ['scalar', 'batch', 'patch'] as const) {
      const before = values[0].position
      const after = [before[0] + 3, 0, 0]

      values[0].position = after
      const field = {
        owner: 'computed' as const,
        key: 'position',
        before,
        after
      }
      let payload: object

      if (kind === 'scalar') {
        payload = { id: ids[0], ...field }
      } else if (kind === 'batch') {
        payload = { id: ids[0], changes: [field] }
      } else {
        payload = {
          id: ids[0],
          patch: { values: { position: { before, after } } }
        }
      }

      publishAppliedEventBatch([
        {
          type:
            kind === 'patch'
              ? EventTypes.UPDATE_COMPUTED_DATA_PATCH
              : EventTypes.UPDATE_COMPUTED_DATA,
          payload
        } as AllEvent
      ])
      expect(uiContext.get('spatial-position-x')).toBe(after[0])
    }

    const canonical = {
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA_BATCH,
      eventName: EventTypes.UPDATE_COMPUTED_DATA,
      id: ids[0],
      changes: [
        {
          owner: 'computed' as const,
          key: 'position',
          before: values[0].position,
          after: [12, 0, 0]
        }
      ]
    }

    values[0].position = canonical.changes[0].after
    publishAppliedEventBatch([
      { type: EventTypes.UPDATE_COMPUTED_DATA, payload: canonical }
    ])
    expect(applyProjection.mock.calls.at(-1)?.[0][0]).toBe(canonical)
    expect(uiContext.get('spatial-position-x')).toBe(12)
    expect(
      listReads,
      'Position is not an element-list dependency'
    ).not.toHaveBeenCalled()
    expect(completeReads.mock.calls.length).toBe(0)
    expect(dependencies.sceneTree.getElementById).not.toHaveBeenCalled()
    expect(references).toBe(input)
    references.forEach((element, i) => expect(element).toBe(values[i]))

    uiContext.set('elementDataMap', {
      [ids[0]]: { id: ids[0], name: 'Before' }
    })
    uiContext.set('flattenedElementIds', [ids[0]])
    listReads.mockClear()
    publishAppliedEventBatch([
      {
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          id: ids[0],
          owner: 'computed',
          key: 'name',
          before: 'Before',
          after: 'After'
        }
      }
    ])
    expect(listReads).toHaveBeenCalled()
    expect(
      uiContext.get<Record<string, { name: string }>>('elementDataMap')?.[
        ids[0]
      ].name
    ).toBe('After')
  } finally {
    dispose()
  }
})

it.each(['3D', '2D'] as const)(
  'applies selected %s fields immediately without reading unrelated data',
  (profile) => {
    const uiContext = new UIContext()
    const selection = new BaseSelection({
      selectionType: SelectionChannels.ELEMENT,
      selectAction: SelectionActions.SELECT_ELEMENTS,
      eventName: SelectionEventNames.SELECT_ELEMENTS
    })

    uiContext.registerProperty('elementSelection', {
      defaultValue: new Set<string>()
    })
    uiContext.registerProperty('elementDataMap', { defaultValue: {} })
    const value = { position: [0, 0, 0] }
    const resolve = vi.fn(() => ({
      get: () => 'spatial-member',

      computed: { data: value },
      getAllComputedData: vi.fn(() => {
        throw new Error('Unexpected full read')
      })
    }))
    const core = {
      getSelection: () => selection,

      registerDataChannelObserver: () => undefined,

      unregisterDataChannelObserver: () => undefined
    } as unknown as PresetCoreAPIs
    const dependencies = {
      uiContext,
      sceneTree: {
        getElementById: resolve
      }
    } as unknown as PresetDependencies

    uiContext.registerProperty('x', {
      defaultValue: 0,
      aggregate: true,
      triggers: {
        action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
        key: 'position',
        onSelectionChange: true
      },

      compute: ({ elements }) =>
        (elements[0] as unknown as typeof value).position[0]
    })
    selection.select(['member'])
    const dispose = registerDefaultDataChannelObservers(
      core,
      dependencies,
      undefined,
      { uiContext: true, profile }
    )

    resolve.mockClear()
    try {
      for (const x of [3, 7, 0]) {
        const before = value.position

        value.position = [x, 0, 0]
        publishAppliedEventBatch([
          {
            type: EventTypes.UPDATE_COMPUTED_DATA,
            payload: {
              id: 'member',
              owner: 'computed',
              key: 'position',
              before,
              after: value.position
            }
          }
        ])
        expect(uiContext.get('x')).toBe(x)
      }

      expect(resolve).not.toHaveBeenCalled()
      dispose()
      value.position = [9, 0, 0]
      publishAppliedEventBatch([
        {
          type: EventTypes.UPDATE_COMPUTED_DATA,
          payload: {
            id: 'member',
            owner: 'computed',
            key: 'position',
            before: [0, 0, 0],
            after: value.position
          }
        }
      ])
      expect(uiContext.get('x')).toBe(0)
    } finally {
      dispose()
    }
  }
)

it('retains one planar group input across translation and invalidates descendant content only for geometry', () => {
  const uiContext = new UIContext()
  const selection = new BaseSelection({
    selectionType: SelectionChannels.ELEMENT,
    selectAction: SelectionActions.SELECT_ELEMENTS,
    eventName: SelectionEventNames.SELECT_ELEMENTS
  })
  const group = {
    id: 'g',
    type: EntityTypes.GROUP,
    x: 10,
    y: 5,
    children: ['child', 'fixed']
  }
  let childX = 3
  const width = vi.fn(() => 12)
  const child = {
    id: 'child',
    type: 'vector',

    get x() {
      return childX
    },

    y: 0,

    get width() {
      return width()
    },

    height: 4
  }
  const fixed = {
    id: 'fixed',
    type: 'vector',
    x: 25,
    y: 0,
    width: 5,
    height: 5
  }
  const tree: Record<string, Record<string, unknown>> = {
    g: group,
    child,
    fixed
  }
  const resolve = vi.fn((id: string) => ({
    get: (key: string) => tree[id][key],

    computed: {
      data: tree[id],

      get: (key: string) => tree[id][key]
    }
  }))

  uiContext.registerProperty('elementDataMap', { defaultValue: tree })
  uiContext.registerProperty('elementSelection', {
    defaultValue: new Set<string>()
  })
  const rows: unknown[] = []

  for (const key of ['x', 'width'] as const) {
    uiContext.registerProperty(key, {
      defaultValue: 0,
      aggregate: true,
      triggers: {
        action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
        key,
        onSelectionChange: true
      },

      compute: ({ elements }) => {
        expect(elements).toHaveLength(1)
        rows.push(elements[0])

        return elements[0][key]
      }
    })
  }

  selection.select(['g'])
  const stop = registerDefaultDataChannelObservers(
    {
      getSelection: () => selection,

      registerDataChannelObserver: () => undefined,

      unregisterDataChannelObserver: () => undefined
    } as unknown as PresetCoreAPIs,
    {
      uiContext,
      sceneTree: { getElementById: resolve }
    } as unknown as PresetDependencies,
    undefined,
    { uiContext: true, profile: '2D' }
  )

  const emit = (id: string, key: string, before: number, after: number) =>
    publishAppliedEventBatch([
      {
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: { id, owner: 'computed', key, before, after }
      } as AllEvent
    ])

  try {
    expect(uiContext.get('x')).toBe(13)
    expect(uiContext.get('width')).toBe(27)
    resolve.mockClear()
    width.mockClear()
    group.x = 45
    emit('g', 'x', 10, 45)
    expect(uiContext.get('x')).toBe(48)
    emit('child', 'opacity', 1, 0.5)
    expect(width).not.toHaveBeenCalled()
    childX = 7
    emit('child', 'x', 3, 7)
    expect(uiContext.get('x')).toBe(52)
    expect(uiContext.get('width')).toBe(23)
    expect(new Set(rows).size).toBe(1)
    expect(resolve).not.toHaveBeenCalled()
    expect(width).toHaveBeenCalledTimes(1)

    // Replay can project each child property in its own applied batch.
    // The selected group must consume the committed union once.
    // A different editor may keep its own transaction open during our replay.
    const independent = {
      startTransaction: vi.fn(),
      endTransaction: vi.fn(),
      updateTransactionBatch: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn()
    }

    runWithTransactionOwner(independent, startTransaction)
    try {
      for (const mode of ['undo', 'redo'] as const) {
        width.mockClear()
        const initialX = childX
        const targetX = mode === 'undo' ? 3 : 7

        startTransaction()
        try {
          for (const next of [4, 5, targetX]) {
            const before = childX

            childX = next
            runInTransactionReplayMode(mode, () =>
              publishLocalProjectionEvents([
                {
                  type: EventTypes.UPDATE_COMPUTED_DATA,
                  payload: {
                    id: 'child',
                    owner: 'computed',
                    key: 'x',
                    before,
                    after: next
                  }
                } as AllEvent
              ])
            )
          }

          expect(uiContext.get('x')).toBe(group.x + initialX)
          expect(width).not.toHaveBeenCalled()
        } finally {
          endTransaction()
        }

        expect(uiContext.get('x')).toBe(group.x + targetX)
        expect(uiContext.get('width')).toBe(30 - targetX)
        expect(width).toHaveBeenCalledTimes(1)
      }
    } finally {
      runWithTransactionOwner(independent, () => endTransaction())
    }

    expect(resolve).not.toHaveBeenCalled()
  } finally {
    stop()
  }
})
