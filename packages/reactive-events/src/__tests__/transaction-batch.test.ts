import { describe, expect, it, vi } from 'vitest'
import {
  EventTypes,
  isDetachedTransactionValue,
  issueDetachedTransactionOwnerBatch,
  runTransaction,
  subscribeToEventBatches,
  subscribeToAppliedEventBatches,
  publishEventsToObservers,
  subscribeToEvents,
  updateTransaction,
  updateTransactionBatch,
  type UpdateTransactionEvent
} from '..'
import { registerTransactionOwner } from '../transaction-owner.js'

const createTransactionEvent = (
  eventName: string,
  payload: unknown
): UpdateTransactionEvent => ({
  type: EventTypes.UPDATE_TRANSACTION,
  eventName,
  payload
})

const createOwner = (
  accept: (events: readonly UpdateTransactionEvent[]) => void = vi.fn(),
  onCommit?: () => void
) => {
  const journal: UpdateTransactionEvent[] = []

  return {
    startTransaction: vi.fn(),
    updateTransactionBatch: vi.fn(
      (events: readonly UpdateTransactionEvent[]) => {
        accept(events)
        journal.push(...events)
      }
    ),
    endTransaction: vi.fn(() => {
      onCommit?.()

      return journal.splice(0)
    }),
    undo: vi.fn(),
    redo: vi.fn()
  }
}

describe('transaction batch publishing', () => {
  it('issues one frozen owner container without traversing nested geometry', () => {
    let nestedReadCount = 0
    const geometry = Object.freeze(
      Object.defineProperty({}, 'points', {
        enumerable: true,

        get: () => {
          nestedReadCount += 1

          return Object.freeze([1, 2, 3])
        }
      })
    )
    const payload = Object.freeze({ geometry })
    const event = Object.freeze(
      createTransactionEvent('property.owner-issued', payload)
    )
    const ownerBatch = Object.freeze([event])

    const issued = issueDetachedTransactionOwnerBatch(ownerBatch)

    expect(issued).toBe(ownerBatch)
    expect(isDetachedTransactionValue(issued)).toBe(true)
    expect(nestedReadCount).toBe(0)
  })

  it('rejects a shallow-frozen owner declaration with a mutable payload', () => {
    const event = Object.freeze(
      createTransactionEvent('property.mutable-payload', {
        nested: { value: 1 }
      })
    )

    expect(() =>
      issueDetachedTransactionOwnerBatch(Object.freeze([event]))
    ).toThrow(/frozen event 0 payload/i)
    expect(isDetachedTransactionValue(Object.freeze([event]))).toBe(false)
  })

  it('hands the same ordered change batch and nested evidence to the owner once', () => {
    const ownerUpdate = vi.fn()
    const disposeOwner = registerTransactionOwner(createOwner(ownerUpdate))
    const before = { x: 1 },
      after = { x: 2 }
    const source = [
      {
        ...createTransactionEvent('property.first', { before, after }),
        canonicalEvidence: {
          orderedIds: ['element-a'],
          sharedRecords: [
            { orderedIds: ['element-a'], payload: { id: 'element-a', after } }
          ]
        }
      },
      createTransactionEvent('property.second', { values: [1, 2] })
    ]
    const freeze = vi.spyOn(Object, 'freeze')

    try {
      updateTransactionBatch(source)
      expect(ownerUpdate).toHaveBeenCalledOnce()
      const delivered = ownerUpdate.mock.calls[0][0]

      expect(delivered).toBe(source)
      expect(delivered[0].payload.before).toBe(before)
      expect(delivered[0].payload.after).toBe(after)
      expect(delivered[0].canonicalEvidence).toBe(source[0].canonicalEvidence)
      expect(
        delivered.map(({ eventName }: UpdateTransactionEvent) => eventName)
      ).toEqual(['property.first', 'property.second'])
      expect(freeze).not.toHaveBeenCalled()
    } finally {
      freeze.mockRestore()
      disposeOwner()
    }
  })

  it('does not copy or add freezing when a caller supplies a readonly outer batch', () => {
    const ownerUpdate = vi.fn()
    const disposeOwner = registerTransactionOwner(createOwner(ownerUpdate))
    const event = createTransactionEvent('property.external', {
      nested: { value: 1 }
    })
    const source = Object.freeze([event])

    try {
      updateTransactionBatch(source)
      updateTransactionBatch(source)
      expect(ownerUpdate.mock.calls[0][0]).toBe(source)
      expect(ownerUpdate.mock.calls[1][0]).toBe(source)
      expect(Object.isFrozen(event)).toBe(false)
      expect(Object.isFrozen(event.payload)).toBe(false)
    } finally {
      disposeOwner()
    }
  })

  it('delegates the same complete event through one batch-of-one owner call', () => {
    const ownerUpdate = vi.fn()
    const disposeOwner = registerTransactionOwner(createOwner(ownerUpdate))
    const event = {
      ...createTransactionEvent('property.scalar', {
        before: { x: 1 },
        after: { x: 2 }
      }),
      canonicalEvidence: { orderedIds: ['element-scalar'] }
    }

    try {
      updateTransaction(event)
      expect(ownerUpdate).toHaveBeenCalledOnce()
      expect(ownerUpdate.mock.calls[0][0]).toHaveLength(1)
      expect(ownerUpdate.mock.calls[0][0][0]).toBe(event)
      expect(Object.isFrozen(event)).toBe(false)
      expect(Object.isFrozen(event.canonicalEvidence)).toBe(false)
    } finally {
      disposeOwner()
    }
  })

  it('publishes the same events in order without an owner', () => {
    const observer = vi.fn(),
      batchObserver = vi.fn()
    const subscription = subscribeToEvents(observer)
    const batchSubscription = subscribeToEventBatches(batchObserver)

    observer.mockClear()
    batchObserver.mockClear()
    const source = [
      createTransactionEvent('property.first', { value: 1 }),
      createTransactionEvent('property.second', { value: 2 })
    ]

    try {
      updateTransactionBatch(source)
      expect(observer.mock.calls.map(([event]) => event.eventName)).toEqual([
        'property.first',
        'property.second'
      ])
      expect(observer.mock.calls[0][0]).toBe(source[0])
      expect(observer.mock.calls[1][0]).toBe(source[1])
      expect(batchObserver).toHaveBeenCalledOnce()
      expect(batchObserver.mock.calls[0][0]).toBe(source)
      expect(Object.isFrozen(source[0])).toBe(false)
    } finally {
      subscription.unsubscribe()
      batchSubscription.unsubscribe()
    }
  })

  it('lets multiple observers consume the same nested owner values', () => {
    const firstObserver = vi.fn(),
      laterObserver = vi.fn()
    const first = subscribeToEvents(firstObserver),
      later = subscribeToEvents(laterObserver)

    firstObserver.mockClear()
    laterObserver.mockClear()
    const value = { nested: { value: 1 } }

    try {
      updateTransactionBatch([
        createTransactionEvent('property.shared-value', value)
      ])
      expect(firstObserver).toHaveBeenCalledOnce()
      expect(laterObserver).toHaveBeenCalledOnce()
      expect(firstObserver.mock.calls[0][0].payload).toBe(value)
      expect(laterObserver.mock.calls[0][0].payload).toBe(value)
      expect(Object.isFrozen(value)).toBe(false)
    } finally {
      first.unsubscribe()
      later.unsubscribe()
    }
  })

  it('publishes no observer prefix when the owner rejects the batch', () => {
    const rejection = new Error('canonical owner rejected batch')
    const ownerUpdate = vi.fn(() => {
      throw rejection
    })
    const disposeOwner = registerTransactionOwner(createOwner(ownerUpdate))
    const observer = vi.fn()
    const batchObserver = vi.fn()
    const subscription = subscribeToEvents(observer)
    const batchSubscription = subscribeToEventBatches(batchObserver)

    observer.mockClear()
    batchObserver.mockClear()

    try {
      expect(() =>
        updateTransactionBatch([
          createTransactionEvent('property.first', { value: 1 }),
          createTransactionEvent('property.second', { value: 2 })
        ])
      ).toThrow(rejection)

      expect(ownerUpdate).toHaveBeenCalledOnce()
      expect(
        observer.mock.calls
          .map(([event]) => event)
          .filter(
            ({ type }: { type: string }) =>
              type === EventTypes.UPDATE_TRANSACTION
          )
      ).toEqual([])
      expect(
        batchObserver.mock.calls
          .map(([events]) => events)
          .filter((events) =>
            events.some(
              ({ type }: { type: string }) =>
                type === EventTypes.UPDATE_TRANSACTION
            )
          )
      ).toEqual([])
    } finally {
      subscription.unsubscribe()
      batchSubscription.unsubscribe()
      disposeOwner()
    }
  })

  it('publishes no observer prefix when later owner work rolls back the outer transaction', () => {
    const owner = createOwner()
    const disposeOwner = registerTransactionOwner(owner)
    const observer = vi.fn()
    const batchObserver = vi.fn()
    const subscription = subscribeToEvents(observer)
    const batchSubscription = subscribeToEventBatches(batchObserver)

    observer.mockClear()
    batchObserver.mockClear()
    const failure = new Error('later canonical owner failed')

    try {
      expect(() =>
        runTransaction(() => {
          updateTransactionBatch([
            createTransactionEvent('property.accepted', { value: 1 })
          ])
          updateTransactionBatch([
            createTransactionEvent('scene.rejected', { value: 2 })
          ])
          throw failure
        })
      ).toThrow(failure)

      expect(owner.updateTransactionBatch).toHaveBeenCalledTimes(2)
      expect(owner.endTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'rollback' })
      )
      expect(
        observer.mock.calls
          .map(([event]) => event)
          .filter(
            ({ type }: { type: string }) =>
              type === EventTypes.UPDATE_TRANSACTION
          )
      ).toEqual([])
      expect(
        batchObserver.mock.calls
          .map(([events]) => events)
          .filter((events) =>
            events.some(
              ({ type }: { type: string }) =>
                type === EventTypes.UPDATE_TRANSACTION
            )
          )
      ).toEqual([])
    } finally {
      subscription.unsubscribe()
      batchSubscription.unsubscribe()
      disposeOwner()
    }
  })

  it('projects accepted batches before subsequent reads, once each, while committed observers wait', () => {
    const owner = createOwner()
    const disposeOwner = registerTransactionOwner(owner)
    const applied = vi.fn()
    const committed = vi.fn()
    const projection = subscribeToAppliedEventBatches((events) => {
      if (
        events.some((event) => event.type === EventTypes.UPDATE_TRANSACTION)
      ) {
        applied(events)
      }
    })
    const observer = subscribeToEventBatches((events) => {
      if (
        events.some((event) => event.type === EventTypes.UPDATE_TRANSACTION)
      ) {
        committed(events)
      }
    })
    const first = createTransactionEvent('property.first', { value: 1 })
    const second = createTransactionEvent('property.second', { value: 2 })

    try {
      runTransaction(() => {
        updateTransactionBatch([first])
        expect(applied).toHaveBeenCalledTimes(1)
        runTransaction(() => updateTransactionBatch([second]))
        expect(applied).toHaveBeenCalledTimes(2)
        expect(committed).not.toHaveBeenCalled()
      })
      expect(applied).toHaveBeenCalledTimes(2)
      expect(committed).toHaveBeenCalledExactlyOnceWith([first, second])
      // Replay/rollback has already applied its canonical inverse before publishing.
      publishEventsToObservers([first])
      expect(applied).toHaveBeenCalledTimes(3)
      vi.spyOn(owner, 'updateTransactionBatch').mockImplementation(() => {
        throw new Error('rejected')
      })
      expect(() =>
        runTransaction(() => updateTransactionBatch([second]))
      ).toThrow('rejected')
      expect(applied).toHaveBeenCalledTimes(3)
    } finally {
      projection.unsubscribe()
      observer.unsubscribe()
      disposeOwner()
    }
  })

  it('publishes one ordered observer batch only after the owner commits', () => {
    const order: string[] = []
    const owner = createOwner(undefined, () => order.push('owner-commit'))
    const disposeOwner = registerTransactionOwner(owner)
    const observedCanonicalBatches: string[][] = []
    const batchSubscription = subscribeToEventBatches((events) => {
      const eventNames = events
        .filter(
          (event): event is UpdateTransactionEvent =>
            event.type === EventTypes.UPDATE_TRANSACTION
        )
        .map(({ eventName }) => eventName)

      if (eventNames.length === 0) {
        return
      }

      order.push('observer-batch')
      observedCanonicalBatches.push(eventNames)
    })

    try {
      runTransaction(() => {
        updateTransactionBatch([
          createTransactionEvent('property.first', { value: 1 })
        ])
        updateTransactionBatch([
          createTransactionEvent('scene.second', { value: 2 })
        ])
      })

      expect(owner.updateTransactionBatch).toHaveBeenCalledTimes(2)
      expect(observedCanonicalBatches).toEqual([
        ['property.first', 'scene.second']
      ])
      expect(order).toEqual(['owner-commit', 'observer-batch'])
    } finally {
      batchSubscription.unsubscribe()
      disposeOwner()
    }
  })

  it('discards pending observer evidence when owner finalization fails', () => {
    const finalizationFailure = new Error('owner finalization failed')
    const owner = createOwner()

    owner.endTransaction.mockImplementation(() => {
      throw finalizationFailure
    })
    const disposeOwner = registerTransactionOwner(owner)
    const observedCanonicalBatches: (readonly UpdateTransactionEvent[])[] = []
    const batchSubscription = subscribeToEventBatches((events) => {
      const canonicalEvents = events.filter(
        (event): event is UpdateTransactionEvent =>
          event.type === EventTypes.UPDATE_TRANSACTION
      )

      if (canonicalEvents.length > 0) {
        observedCanonicalBatches.push(canonicalEvents)
      }
    })

    try {
      expect(() =>
        runTransaction(() => {
          updateTransactionBatch([
            createTransactionEvent('property.pending', { value: 1 })
          ])
        })
      ).toThrow(finalizationFailure)

      expect(observedCanonicalBatches).toEqual([])
    } finally {
      batchSubscription.unsubscribe()
      disposeOwner()
    }
  })
})
