// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import {
  EventTypes,
  isDetachedTransactionValue,
  subscribeToAppliedEventBatches,
  subscribeToUpdateTransaction
} from '@asyra/reactive-events'
import { SharedDataChannelNames } from '@asyra/utils'
import { BaseSelection } from '@asyra/selection'
import { Factory, TransactionValidationError } from '@asyra/factory'
import { createElementSelectionAPIs } from '../apis/element-selection.js'

describe('createElementSelectionAPIs.selectElements', () => {
  const channels = {
    element: 'element',
    vectorPoint: 'vectorPoint',
    vectorSegment: 'vectorSegment'
  } as const

  const createSelectionDeps = () => {
    const selections = new Map<string, BaseSelection>([
      [
        channels.element,
        new BaseSelection({
          selectionType: channels.element,
          selectAction: 'selectElements',
          eventName: 'selectElements'
        })
      ],
      [
        channels.vectorPoint,
        new BaseSelection({
          selectionType: channels.vectorPoint,
          selectAction: 'selectVectorPoints',
          eventName: 'selectVectorPoints'
        })
      ],
      [
        channels.vectorSegment,
        new BaseSelection({
          selectionType: channels.vectorSegment,
          selectAction: 'selectVectorSegments',
          eventName: 'selectVectorSegments'
        })
      ]
    ])

    return {
      get: (type: string) => selections.get(type),

      getChannelByAction: (action: string) => {
        if (action === 'selectElements') {
          return channels.element
        }

        if (action === 'selectVectorPoints') {
          return channels.vectorPoint
        }

        if (action === 'selectVectorSegments') {
          return channels.vectorSegment
        }

        return
      }
    }
  }

  it('checks membership without rebuilding the selection and snapshots only a changed command', () => {
    const deps = createSelectionDeps()
    const apis = createElementSelectionAPIs(deps)

    apis.selectElements(['b', 'a'])
    const current = deps.get(channels.element)?.getSelectedIds()

    if (!current) {
      throw new Error('Expected the element channel')
    }

    const reads = vi.spyOn(current, Symbol.iterator)
    const subscriber = vi.fn()
    const subscription = subscribeToUpdateTransaction(subscriber)

    try {
      subscriber.mockClear()
      apis.selectElements(['a', 'b'])
      expect(reads).not.toHaveBeenCalled()
      expect(subscriber).not.toHaveBeenCalled()

      apis.selectElements(['a', 'c'])
      expect(subscriber).toHaveBeenCalledOnce()
      const { before, after } = subscriber.mock.calls[0][0].payload

      expect(before).toEqual(['b', 'a'])
      expect(after).toEqual(['a', 'c'])
      apis.selectElements(['d'])
      expect(before).toEqual(['b', 'a'])
      expect(after).toEqual(['a', 'c'])
    } finally {
      reads.mockRestore()
      subscription.unsubscribe()
    }
  })

  it('propagates options to selection events', () => {
    const apis = createElementSelectionAPIs(createSelectionDeps())
    const subscriber = vi.fn()
    const subscription = subscribeToUpdateTransaction(subscriber)

    subscriber.mockClear()
    apis.selectElements(['element-1'], { undoable: false })

    expect(subscriber).toHaveBeenCalledTimes(1)
    expect(subscriber).toHaveBeenCalledWith({
      type: EventTypes.UPDATE_TRANSACTION,
      eventName: 'selectElements',
      payload: expect.objectContaining({
        selectionType: channels.element,
        action: 'selectElements',
        eventName: 'selectElements',
        after: ['element-1']
      }),
      options: {
        undoable: false,
        shared: SharedDataChannelNames.SELECTION
      }
    })

    subscription.unsubscribe()
  })

  it('applies canonical selection before the transaction boundary closes', () => {
    const deps = createSelectionDeps()
    const apis = createElementSelectionAPIs(deps)

    apis.selectElements(['element-1'])

    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual([
      'element-1'
    ])
  })

  it('exposes canonical selection to commit validators and rolls it back on failure', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    factory.registerTransactionValidator('selection-references', () => {
      const selectedIds = [
        ...(deps.get(channels.element)?.getSelectedIds() ?? [])
      ]

      return selectedIds.every((id) => id === 'element-1')
        ? undefined
        : {
            valid: false,
            code: 'dangling-selection',
            message: 'Selection references an unavailable element'
          }
    })

    expect(() => apis.selectElements(['missing-element'])).toThrow(
      TransactionValidationError
    )
    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual(
      []
    )
  })

  it('keeps selection rollback isolated between consumer-owned factories', () => {
    const firstDeps = createSelectionDeps()
    const secondDeps = createSelectionDeps()
    const firstFactory = new Factory()
    const secondFactory = new Factory()
    const firstApis = createElementSelectionAPIs(firstDeps, firstFactory)
    const secondApis = createElementSelectionAPIs(secondDeps, secondFactory)

    firstFactory.registerTransactionValidator('reject-first-selection', () => ({
      valid: false,
      code: 'invalid-selection',
      message: 'Reject first runtime selection'
    }))

    secondApis.selectElements(['element-1'])
    expect(() => firstApis.selectElements(['missing-element'])).toThrow(
      TransactionValidationError
    )

    expect([
      ...(firstDeps.get(channels.element)?.getSelectedIds() ?? [])
    ]).toEqual([])
    expect([
      ...(secondDeps.get(channels.element)?.getSelectedIds() ?? [])
    ]).toEqual(['element-1'])
  })

  it('undoes and redoes selection through the owning factory without preset wiring', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    apis.selectElements(['element-1'])
    factory.undo()
    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual(
      []
    )

    factory.redo()
    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual([
      'element-1'
    ])
  })

  it('applies ranked preview changes once and preserves prior membership and order', () => {
    const deps = createSelectionDeps()
    const apis = createElementSelectionAPIs(deps, new Factory())
    const state = deps.get(channels.element)

    if (!state) {
      throw new Error('Missing element selection')
    }

    const preview = apis.beginSelectionPreview(channels.element)
    const resolve = vi.fn((id: string) =>
      id.startsWith('child') ? 'parent' : id
    )

    const read = () => [...state.getSelectedIds()]

    preview.updateRanked(
      {
        reset: true,
        added: [
          { rank: 9, id: 'child2' },
          { rank: 12, id: 'last' }
        ],
        removed: []
      },
      resolve
    )
    const before = state.getSelectedIds()
    const full = vi.spyOn(state, 'preview')

    preview.updateRanked(
      {
        reset: false,
        added: [
          { rank: 1, id: 'first' },
          { rank: 4, id: 'child1' }
        ],
        removed: []
      },
      resolve
    )
    expect(read()).toEqual(['first', 'parent', 'last'])
    const second = state.getSelectedIds()

    preview.updateRanked({ reset: false, added: [], removed: [4] }, resolve)
    expect(state.getSelectedIds()).toBe(second)
    preview.updateRanked({ reset: false, added: [], removed: [9] }, resolve)
    expect(read()).toEqual(['first', 'last'])
    expect(full).not.toHaveBeenCalled()
    expect(resolve).toHaveBeenCalledTimes(4)
    expect([...before]).toEqual(['parent', 'last'])
    preview.cancel()
    expect(read()).toEqual([])
  })

  it('delivers live membership locally and commits just the start and final memberships', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    const read = () => [...(deps.get(channels.element)?.getSelectedIds() ?? [])]

    const selection = deps.get(channels.element)

    if (!selection) {
      throw new Error('Expected a registered element channel')
    }

    const recorded = vi.fn(selection.addChange.bind(selection))

    selection.addChange = recorded
    const live: string[][] = []
    const channel = factory.createLocalSharedDataChannel()

    factory.registerSharedDataChannel(SharedDataChannelNames.SELECTION, channel)
    const delivered = vi.fn()

    channel.observe((change) => delivered(change))
    apis.selectElements(['start'], { undoable: false })
    delivered.mockClear()
    const status = vi.fn()
    const stop = factory.subscribeToTransactionStatus(status)
    const subscription = subscribeToAppliedEventBatches(
      (events) => {
        if (events[0]?.type === EventTypes.LOCAL_SELECTION_CHANGED) {
          live.push(read())
        }
      },
      { synchronous: true }
    )

    factory.startTransaction()
    recorded.mockClear()
    const preview = apis.beginSelectionPreview(channels.element)

    preview.update(['a'])
    preview.update(['a'])
    preview.update(['a', 'b'])
    const final = ['b']

    preview.update(final)
    expect(read()).toEqual(['b'])
    expect(recorded).not.toHaveBeenCalled()
    expect(live).toEqual([['a'], ['a', 'b'], ['b']])
    expect(delivered).not.toHaveBeenCalled()
    preview.commit()
    factory.endTransaction()
    expect(delivered).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ before: ['start'], after: ['b'] })
    )
    expect(status).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'committed',
        changeCount: 1,
        undoableChangeCount: 1,
        rollbackableChangeCount: 1
      })
    )
    stop()
    expect(factory.getUndoHistoryDepth()).toBe(1)
    final[0] = 'mutated'
    factory.undo()
    expect(read()).toEqual(['start'])
    factory.redo()
    expect(read()).toEqual(['b'])
    subscription.unsubscribe()
  })

  it('restores both membership and local feedback when the outer validator rejects a live preview', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    const read = () => [...(deps.get(channels.element)?.getSelectedIds() ?? [])]

    apis.selectElements(['before'], { undoable: false })
    const live: string[][] = []
    const listener = subscribeToAppliedEventBatches(
      (events) => {
        if (events[0]?.type === EventTypes.LOCAL_SELECTION_CHANGED) {
          live.push(read())
        }
      },
      { synchronous: true }
    )

    factory.registerTransactionValidator('locked', () => ({
      valid: false,
      code: 'locked',
      message: 'Selection locked'
    }))
    try {
      factory.startTransaction()
      const preview = apis.beginSelectionPreview(channels.element)

      preview.update(['after'])
      preview.commit()
      expect(() => factory.endTransaction()).toThrow(TransactionValidationError)
      expect(read()).toEqual(['before'])
      expect(live).toEqual([['after'], ['before']])
      expect(factory.getUndoHistoryDepth()).toBe(0)
    } finally {
      listener.unsubscribe()
    }
  })

  it('scopes local feedback to the owning editor for overlapping gestures', () => {
    const first = createSelectionDeps()
    const second = createSelectionDeps()
    const owner = Symbol('first')
    const other = Symbol('second')
    const one = createElementSelectionAPIs(first, new Factory(), owner)
    const two = createElementSelectionAPIs(second, new Factory(), other)
    const seen: symbol[] = []
    const listener = subscribeToAppliedEventBatches(
      (events) => {
        const event = events[0]

        if (
          event?.type === EventTypes.LOCAL_SELECTION_CHANGED &&
          'projectionOwner' in event &&
          event.projectionOwner
        ) {
          seen.push(event.projectionOwner)
        }
      },
      { synchronous: true }
    )

    try {
      const firstPreview = one.beginSelectionPreview(channels.element)
      const otherPreview = two.beginSelectionPreview(channels.element)

      firstPreview.update(['a'])
      expect(second.get(channels.element)?.getSelectedIds().size).toBe(0)
      otherPreview.update(['b'])
      firstPreview.cancel()
      otherPreview.commit()
      expect(seen).toEqual([owner, other, owner])
      expect([
        ...(second.get(channels.element)?.getSelectedIds() ?? [])
      ]).toEqual(['b'])
    } finally {
      listener.unsubscribe()
    }
  })

  it('hands off a detached selection snapshot without freezing caller data or copying it again in Factory', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)
    const admission = vi.spyOn(factory, 'updateTransactionBatch')
    const ids = ['a', 'b']
    const preview = apis.beginSelectionPreview(channels.element)
    const options = { sharedDelivery: 'immediate' as const }

    preview.update(ids)
    preview.commit(options)
    expect(admission).toHaveBeenCalledOnce()
    const batch = admission.mock.calls[0][0]

    expect(isDetachedTransactionValue(batch)).toBe(true)
    expect(Object.isFrozen(ids)).toBe(false)
    expect(Object.isFrozen(options)).toBe(false)
    const payload = batch[0].payload as { before: string[]; after: string[] }

    expect(Object.isFrozen(payload.before)).toBe(true)
    expect(Object.isFrozen(payload.after)).toBe(true)
    expect(payload.after).not.toBe(ids)
    ids[0] = 'c'
    expect(payload.after).toEqual(['a', 'b'])
  })

  it('discards local feedback and ignores a drag returning to the start', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    const read = () => [...(deps.get(channels.element)?.getSelectedIds() ?? [])]

    apis.selectElements(['a'], { undoable: false })
    const preview = apis.beginSelectionPreview(channels.element)

    preview.update(['b'])
    preview.cancel()
    expect(read()).toEqual(['a'])
    const next = apis.beginSelectionPreview(channels.element)

    next.update(['c'])
    next.update(['a'])
    next.commit()
    expect(read()).toEqual(['a'])
    expect(factory.getUndoHistoryDepth()).toBe(0)
  })

  it('retains a selection independently of the array passed to a normal command', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)
    const ids = ['a']

    apis.selectElements(ids, { sharedDelivery: 'immediate' })
    ids[0] = 'reused'
    factory.undo()
    factory.redo()
    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual([
      'a'
    ])
  })

  it('does not over-restore a no-op nested selection undo', () => {
    const deps = createSelectionDeps()
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    apis.selectElements(['element-1'])
    apis.selectElements([], { undoable: false, rollbackable: false })

    factory.startTransaction()
    factory.undo()
    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual(
      []
    )
    factory.endTransaction({ outcome: 'rollback' })

    expect([...(deps.get(channels.element)?.getSelectedIds() ?? [])]).toEqual(
      []
    )
  })

  it('supports rollback, undo, and redo for a custom selection event name', () => {
    const customChannel = 'custom'
    const customSelection = new BaseSelection({
      selectionType: customChannel,
      selectAction: 'selectCustom',
      eventName: 'customSelect'
    })
    const deps = {
      get: (type: string) =>
        type === customChannel ? customSelection : undefined,

      getChannelByAction: (action: string) =>
        action === 'selectCustom' ? customChannel : undefined
    }
    const factory = new Factory()
    const apis = createElementSelectionAPIs(deps, factory)

    apis.selectByChannel(customChannel, ['custom-1'])
    expect([...customSelection.getSelectedIds()]).toEqual(['custom-1'])

    factory.undo()
    expect([...customSelection.getSelectedIds()]).toEqual([])

    factory.redo()
    expect([...customSelection.getSelectedIds()]).toEqual(['custom-1'])

    factory.registerTransactionValidator('reject-custom-selection', () => ({
      valid: false,
      code: 'invalid-custom-selection',
      message: 'Reject custom selection'
    }))
    expect(() =>
      apis.selectByChannel(customChannel, ['missing-custom'])
    ).toThrow(TransactionValidationError)
    expect([...customSelection.getSelectedIds()]).toEqual(['custom-1'])
  })

  it('publishes vector-point selection events with options', () => {
    const apis = createElementSelectionAPIs(createSelectionDeps())
    const subscriber = vi.fn()
    const subscription = subscribeToUpdateTransaction(subscriber)

    subscriber.mockClear()
    apis.selectVectorPoints(['vector-1:point-1:anchor'], { undoable: false })

    expect(subscriber).toHaveBeenCalledTimes(1)
    expect(subscriber).toHaveBeenCalledWith({
      type: EventTypes.UPDATE_TRANSACTION,
      eventName: 'selectVectorPoints',
      payload: expect.objectContaining({
        selectionType: channels.vectorPoint,
        action: 'selectVectorPoints',
        eventName: 'selectVectorPoints',
        after: ['vector-1:point-1:anchor']
      }),
      options: {
        undoable: false,
        shared: SharedDataChannelNames.SELECTION
      }
    })

    subscription.unsubscribe()
  })

  it('publishes vector-segment selection events with options', () => {
    const apis = createElementSelectionAPIs(createSelectionDeps())
    const subscriber = vi.fn()
    const subscription = subscribeToUpdateTransaction(subscriber)

    subscriber.mockClear()
    apis.selectVectorSegments(['vector-1:segment-1'], { undoable: false })

    expect(subscriber).toHaveBeenCalledTimes(1)
    expect(subscriber).toHaveBeenCalledWith({
      type: EventTypes.UPDATE_TRANSACTION,
      eventName: 'selectVectorSegments',
      payload: expect.objectContaining({
        selectionType: channels.vectorSegment,
        action: 'selectVectorSegments',
        eventName: 'selectVectorSegments',
        after: ['vector-1:segment-1']
      }),
      options: {
        undoable: false,
        shared: SharedDataChannelNames.SELECTION
      }
    })

    subscription.unsubscribe()
  })

  it('does not publish a transaction when selection ids are unchanged', () => {
    const deps = createSelectionDeps()
    const apis = createElementSelectionAPIs(deps)
    const subscriber = vi.fn()
    const subscription = subscribeToUpdateTransaction(subscriber)

    deps.get(channels.vectorPoint)?.select(['vector-1:point-1:anchor'])
    subscriber.mockClear()

    apis.selectVectorPoints(['vector-1:point-1:anchor'])

    expect(subscriber).not.toHaveBeenCalled()

    subscription.unsubscribe()
  })

  it('throws when wrapper action channel is not registered', () => {
    const apis = createElementSelectionAPIs({
      get: () => undefined,

      getChannelByAction: () => undefined
    })

    expect(() => apis.selectElements(['element-1'])).toThrow(
      'Selection channel is not registered for action "selectElements"'
    )
  })
})
