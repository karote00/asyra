import { runTransaction } from '../app/publish.js'
import { describe, expect, it, vi } from 'vitest'
import {
  subscribeToAppliedEventBatches,
  subscribeToEventBatches,
  subscribeToSynchronousEvent
} from '../event-bus.js'
import * as sceneTreeEvents from '../scene-tree/index.js'
import {
  addElements,
  removeElements,
  subscribeToAddElements,
  subscribeToRemoveElements,
  subscribeToUpdateElementData,
  subscribeToUpdateComputedData,
  subscribeToUpdateComputedDataPatch,
  updateElementData,
  updateComputedData,
  updateComputedDataPatch,
  type SceneTreeChangedEvent,
  type UpdateElementDataEvent,
  type UpdateComputedDataEvent,
  type UpdateComputedDataPatchEvent
} from '../scene-tree/index.js'
import { EventTypes } from '../types.js'
import {
  SCENE_TREE_ACTIONS,
  type SceneTreeChange,
  type AddRemoveElementsChange
} from '@asyra/utils'

type LocalComputedProjectionEvent =
  UpdateComputedDataEvent | UpdateComputedDataPatchEvent

type LocalComputedBatchPublishers = typeof sceneTreeEvents & {
  publishLocalComputedDataEvents(
    events: readonly LocalComputedProjectionEvent[]
  ): void
}

describe('scene-tree publishers', () => {
  it('updates applied projections immediately but not committed UI inside a transaction', () => {
    const applied = vi.fn()
    const committed = vi.fn()
    const a = subscribeToAppliedEventBatches((events) => {
      if (
        events.some((event) => event.type === EventTypes.UPDATE_COMPUTED_DATA)
      ) {
        applied(events)
      }
    })
    const b = subscribeToEventBatches((events) => {
      if (
        events.some((event) => event.type === EventTypes.UPDATE_COMPUTED_DATA)
      ) {
        committed(events)
      }
    })

    try {
      runTransaction(() => {
        sceneTreeEvents.publishLocalComputedDataEvents([
          {
            type: EventTypes.UPDATE_COMPUTED_DATA,
            payload: { id: 'vector', key: 'x', before: 0, after: 48 }
          } as UpdateComputedDataEvent
        ])
        expect(applied).toHaveBeenCalledTimes(1)
        expect(committed).not.toHaveBeenCalled()
      })
      expect(applied).toHaveBeenCalledTimes(1)
      expect(committed).toHaveBeenCalledTimes(1)
    } finally {
      a.unsubscribe()
      b.unsubscribe()
    }
  })

  it('flushes an explicit preview with prior same-owner changes once while other projections wait', () => {
    const first = Symbol('first')
    const second = Symbol('second')
    const applied: SceneTreeChangedEvent[] = []
    const observed: SceneTreeChangedEvent[][] = []
    const a = subscribeToAppliedEventBatches((events) =>
      applied.push(
        ...(events.filter(
          (e) => e.type === EventTypes.SCENE_TREE_CHANGED
        ) as SceneTreeChangedEvent[])
      )
    )
    const b = subscribeToEventBatches((events) => {
      const changes = events.filter(
        (e) => e.type === EventTypes.SCENE_TREE_CHANGED
      ) as SceneTreeChangedEvent[]

      if (changes.length) {
        observed.push(changes)
      }
    })

    const publish = (id: string, owner: symbol, immediate = false) =>
      sceneTreeEvents.publishLocalSceneTreeChanges(
        [
          {
            action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA,
            eventName: EventTypes.UPDATE_ELEMENT_DATA,
            id,
            changes: [{ key: 'name', before: 'Before', after: 'After' }],
            options: {
              sharedDelivery: immediate ? 'immediate' : 'transaction-end'
            }
          } as SceneTreeChange
        ],
        owner,
        immediate
      )

    const ids = () =>
      observed.map((events) =>
        events.flatMap((e) =>
          e.payload.changes.map((c) => ('id' in c ? c.id : ''))
        )
      )

    try {
      runTransaction(() => {
        publish('deferred-first', first)
        publish('deferred-second', second)
        expect(observed).toEqual([])
        publish('preview-first', first, true)
        expect(ids()).toEqual([['deferred-first', 'preview-first']])
        publish('next-preview', first, true)
        expect(ids()).toEqual([
          ['deferred-first', 'preview-first'],
          ['next-preview']
        ])
      })
      expect(ids()).toEqual([
        ['deferred-first', 'preview-first'],
        ['next-preview'],
        ['deferred-second']
      ])
      expect(applied).toHaveLength(4)
      expect(() =>
        runTransaction(() => {
          publish('discarded', first)
          throw new Error('stop')
        })
      ).toThrow('stop')
      runTransaction(() => publish('fresh-preview', first, true))
      expect(ids().slice(-1)[0]).toEqual(['fresh-preview'])
      expect(ids().flat()).not.toContain('discarded')
    } finally {
      a.unsubscribe()
      b.unsubscribe()
    }
  })

  it('does not expose shared computed command event types', () => {
    expect(
      Object.keys(EventTypes).filter((eventName) =>
        eventName.startsWith('CHANGE_COMPUTED_DATA')
      )
    ).toEqual([])
  })

  it('publishes one ordered canonical element batch', () => {
    const observed: AddRemoveElementsChange[] = []
    const subscription = subscribeToAddElements(({ payload }) => {
      observed.push(payload)
    })
    const change = {
      action: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
      eventName: EventTypes.ADD_ELEMENTS,
      undoType: EventTypes.REMOVE_ELEMENTS,
      undoAction: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
      entries: [
        {
          data: {
            id: 'element-1',
            type: 'vector',
            name: 'Vector 1',
            parentId: 'group-1',
            visible: true,
            lock: false,
            props: {
              position: 'position-1',
              dimension: 'dimension-1'
            }
          },
          parentId: 'group-1',
          index: 0
        }
      ]
    } satisfies AddRemoveElementsChange

    addElements(change)

    expect(observed).toEqual([change])
    subscription.unsubscribe()
  })

  it('publishes one ordered canonical element removal batch', () => {
    const observed: AddRemoveElementsChange[] = []
    const subscription = subscribeToRemoveElements(({ payload }) => {
      observed.push(payload)
    })
    const change = {
      action: SCENE_TREE_ACTIONS.REMOVE_ELEMENTS,
      eventName: EventTypes.REMOVE_ELEMENTS,
      undoType: EventTypes.ADD_ELEMENTS,
      undoAction: SCENE_TREE_ACTIONS.ADD_ELEMENTS,
      entries: [
        {
          data: {
            id: 'element-2',
            type: 'vector',
            name: 'Vector 2',
            parentId: 'group-1',
            visible: true,
            lock: false,
            props: {
              position: 'position-2',
              dimension: 'dimension-2'
            }
          },
          parentId: 'group-1',
          index: 1
        },
        {
          data: {
            id: 'element-1',
            type: 'vector',
            name: 'Vector 1',
            parentId: 'group-1',
            visible: true,
            lock: false,
            props: {
              position: 'position-1',
              dimension: 'dimension-1'
            }
          },
          parentId: 'group-1',
          index: 0
        }
      ]
    } satisfies AddRemoveElementsChange

    removeElements(change)

    expect(observed).toEqual([change])
    subscription.unsubscribe()
  })

  it('publishes canonical raw element batches on UPDATE_ELEMENT_DATA', () => {
    const observed: UpdateElementDataEvent[] = []
    const subscription = subscribeToUpdateElementData((event) => {
      observed.push(event)
    })

    observed.length = 0

    updateElementData('element-1', [
      {
        key: 'visible',
        before: true,
        after: false
      }
    ])

    expect(observed).toEqual([
      {
        type: EventTypes.UPDATE_ELEMENT_DATA,
        payload: {
          id: 'element-1',
          changes: [
            {
              key: 'visible',
              before: true,
              after: false
            }
          ]
        }
      }
    ])

    subscription.unsubscribe()
  })

  it('publishes one typed ordered local computed observer batch', () => {
    const batchObserver = vi.fn()
    const scalarObserver = vi.fn()
    const patchObserver = vi.fn()
    const batchSubscription = subscribeToEventBatches(batchObserver)
    const scalarSubscription = subscribeToUpdateComputedData(scalarObserver)
    const patchSubscription = subscribeToUpdateComputedDataPatch(patchObserver)

    batchObserver.mockClear()
    scalarObserver.mockClear()
    patchObserver.mockClear()
    const events = Object.freeze([
      Object.freeze({
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: Object.freeze({
          id: 'element-1',
          key: 'x',
          before: 0,
          after: 120,
          owner: 'computed' as const
        })
      }),
      Object.freeze({
        type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
        payload: Object.freeze({
          id: 'element-2',
          patch: Object.freeze({
            values: Object.freeze({
              width: Object.freeze({
                before: 100,
                after: 240
              })
            })
          })
        })
      })
    ]) satisfies readonly LocalComputedProjectionEvent[]

    ;(
      sceneTreeEvents as LocalComputedBatchPublishers
    ).publishLocalComputedDataEvents(events)

    expect(batchObserver).toHaveBeenCalledOnce()
    expect(batchObserver).toHaveBeenCalledWith(events)
    expect(batchObserver.mock.calls[0]?.[0]).toBe(events)
    expect(scalarObserver).toHaveBeenCalledOnce()
    expect(scalarObserver).toHaveBeenCalledWith(events[0])
    expect(patchObserver).toHaveBeenCalledOnce()
    expect(patchObserver).toHaveBeenCalledWith(events[1])

    batchSubscription.unsubscribe()
    scalarSubscription.unsubscribe()
    patchSubscription.unsubscribe()
  })

  it('keeps scalar and patch computed projection as ordinary output', () => {
    const scalarObserved: UpdateComputedDataEvent[] = []
    const patchObserved: UpdateComputedDataPatchEvent[] = []
    const scalarSubscription = subscribeToUpdateComputedData((event) => {
      scalarObserved.push(event)
    })
    const patchSubscription = subscribeToUpdateComputedDataPatch((event) => {
      patchObserved.push(event)
    })
    const synchronousOwner = vi.fn()
    const scalarOwnerSubscription = subscribeToSynchronousEvent(
      EventTypes.UPDATE_COMPUTED_DATA,
      synchronousOwner
    )
    const patchOwnerSubscription = subscribeToSynchronousEvent(
      EventTypes.UPDATE_COMPUTED_DATA_PATCH,
      synchronousOwner
    )

    scalarObserved.length = 0
    patchObserved.length = 0

    const options = { source: 'local', undoable: false }

    updateComputedData('element-1', 'visible', true, false, options)
    updateComputedDataPatch(
      'element-1',
      {
        values: {
          width: {
            before: 100,
            after: 240
          }
        }
      },
      options
    )

    expect(scalarObserved).toEqual([
      {
        options,
        type: EventTypes.UPDATE_COMPUTED_DATA,
        payload: {
          id: 'element-1',
          key: 'visible',
          before: true,
          after: false,
          owner: 'computed'
        }
      }
    ])
    expect(patchObserved).toEqual([
      {
        options,
        type: EventTypes.UPDATE_COMPUTED_DATA_PATCH,
        payload: {
          id: 'element-1',
          patch: {
            values: {
              width: {
                before: 100,
                after: 240
              }
            }
          }
        }
      }
    ])
    expect(synchronousOwner).not.toHaveBeenCalled()

    scalarSubscription.unsubscribe()
    patchSubscription.unsubscribe()
    scalarOwnerSubscription.unsubscribe()
    patchOwnerSubscription.unsubscribe()
  })
})
