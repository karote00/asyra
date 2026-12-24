import { expect, it, vi } from 'vitest'
import {
  EventTypes,
  TransactionEventTypes,
  type AllEvent
} from '@asyra/reactive-events'
import { SharedDataChannelNames } from '@asyra/utils'
import { Factory } from '../factory.js'
import type {
  SharedDeliveryBatch,
  SharedPublication
} from '../shared-delivery.js'
import { LocalSharedDataChannel } from '../shared-data-channel.js'

it('publishes ungrouped immediate batches without building an unused window index', async () => {
  const factory = new Factory()
  const publications: SharedPublication[] = []

  factory.registerSharedDataChannel(
    SharedDataChannelNames.PROPS,
    new LocalSharedDataChannel()
  )
  factory.subscribeToSharedPublication((value) => publications.push(value))
  factory.registerTransactionReplayHandler(
    EventTypes.UPDATE_PROPERTY,
    () => true
  )
  const owner = factory.transact as unknown as {
    sharedRecordPublicationWorkItemKeys: (...args: unknown[]) => string[]
  }
  const index = vi.spyOn(owner, 'sharedRecordPublicationWorkItemKeys')
  const events = Array.from({ length: 128 }, (_, i) => ({
    type: TransactionEventTypes.UPDATE_TRANSACTION,
    eventName: EventTypes.UPDATE_PROPERTY,
    payload: {
      id: `position-${i}`,
      key: 'position',
      before: [0, 0, 0],
      after: [i, 1, 2]
    },
    options: {
      shared: SharedDataChannelNames.PROPS,
      sharedDelivery: 'immediate' as const
    },
    canonicalEvidence: { orderedIds: [`position-${i}`] }
  }))

  const values = () =>
    publications
      .splice(0)
      .flatMap(({ slices }) =>
        slices.flatMap(({ batches }) =>
          batches.flatMap(({ deliveries }) =>
            deliveries.map(({ payload }) => payload)
          )
        )
      ) as { before: unknown; after: unknown }[]

  try {
    factory.startTransaction()
    factory.updateTransactionBatch(events)?.setDeliverySequence({
      mode: 'atomic',
      batchPublications: false,
      slices: []
    })
    await Promise.resolve()
    expect(publications).toHaveLength(0)
    expect(factory.getUndoHistoryDepth()).toBe(0)
    factory.endTransaction()
    const forward = values()

    expect(forward).toHaveLength(128)
    forward.forEach((value, i) =>
      expect(value.after).toBe(events[i].payload.after)
    )
    expect(index.mock.calls.length).toBe(0)
    expect(factory.getUndoHistoryDepth()).toBe(1)
    await factory.undo()
    expect(values().map(({ after }) => after)).toEqual(
      events.map(({ payload }) => payload.before).reverse()
    )
    await factory.redo()
    expect(values().map(({ after }) => after)).toEqual(
      events.map(({ payload }) => payload.after)
    )

    factory.startTransaction()
    factory.updateTransactionBatch(events)?.setDeliverySequence({
      mode: 'atomic',
      batchPublications: false,
      slices: []
    })
    await Promise.resolve()
    expect(values()).toEqual([])
    factory.endTransaction({ outcome: 'rollback' })
    expect(values()).toEqual([])
    expect(factory.getUndoHistoryDepth()).toBe(1)
  } finally {
    index.mockRestore()
    factory.transact.reset()
  }
})

it('validates singleton canonical evidence without duplicate-detection Sets', () => {
  const factory = new Factory()
  const owner = factory.transact as unknown as {
    validateEventDeliveryEvidence: (
      evidence: { orderedIds: string[] },
      index: number
    ) => void
  }
  const validate = owner.validateEventDeliveryEvidence.bind(owner)
  let allocations = 0
  const NativeSet = globalThis.Set
  const admission = vi
    .spyOn(owner, 'validateEventDeliveryEvidence')
    .mockImplementation((evidence, index) => {
      const sets = vi
        .spyOn(globalThis, 'Set')
        .mockImplementation(function (values) {
          return new NativeSet(values)
        })

      try {
        validate(evidence, index)
        allocations += sets.mock.calls.length
      } finally {
        sets.mockRestore()
      }
    })

  try {
    factory.startTransaction()
    factory.updateTransactionBatch(
      Array.from({ length: 128 }, (_, i) => ({
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: { id: `position-${i}`, before: 0, after: i },
        canonicalEvidence: { orderedIds: [`position-${i}`] }
      }))
    )
    expect(admission).toHaveBeenCalledTimes(128)
    expect(allocations).toBe(0)
    factory.endTransaction()
    expect(factory.getUndoHistoryDepth()).toBe(1)
  } finally {
    admission.mockRestore()
    factory.transact.reset()
  }
})

it('shares live detail values without freezing and detaches Undo and Redo from caller edits', async () => {
  const factory = new Factory()

  factory.registerSharedDataChannel(
    SharedDataChannelNames.PROPS,
    new LocalSharedDataChannel()
  )
  const before = [0, 0, 0]
  const after = [1, 2, 3]
  const delivered: { before: unknown; after: unknown }[] = []

  factory.observeSharedDataChannel(SharedDataChannelNames.PROPS, (change) =>
    delivered.push(change as { before: unknown; after: unknown })
  )
  let current: unknown = after

  factory.registerTransactionReplayHandler(
    EventTypes.UPDATE_PROPERTY,
    (event: AllEvent) => {
      current = (event as AllEvent & { payload: { after: unknown } }).payload
        .after

      return true
    }
  )
  const freezeSources = new Set<string>()
  const originalFreeze = Object.freeze
  const freeze = vi.spyOn(Object, 'freeze').mockImplementation((value) => {
    freezeSources.add(
      new Error().stack
        ?.split('\n')
        .filter(
          (line) =>
            line.includes('/src/') && !line.includes('detail-change-handoff')
        )
        .slice(0, 2)
        .join('\n') ?? ''
    )

    return originalFreeze(value)
  })

  try {
    factory.startTransaction()
    factory.updateTransactionBatch([
      {
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: { id: 'position-a', key: 'position', before, after },
        options: {
          shared: SharedDataChannelNames.PROPS,
          sharedDelivery: 'immediate'
        }
      }
    ])
    factory.endTransaction()
    expect(delivered[0].before).toBe(before)
    expect(delivered[0].after).toBe(after)

    before[0] = 9
    after[1] = 8
    await factory.undo()
    expect(current).not.toBe(before)
    expect(current).toEqual([0, 0, 0])
    await factory.redo()
    expect(current).not.toBe(after)
    expect(current).toEqual([1, 2, 3])
    expect(freeze, [...freezeSources].join('\n')).not.toHaveBeenCalled()
  } finally {
    freeze.mockRestore()
  }
})

it('reuses admitted shared options within one batch and its inverse evidence without retaining caller options', () => {
  const factory = new Factory()
  const batches: SharedDeliveryBatch[] = []

  factory.registerSharedDataChannel(
    SharedDataChannelNames.PROPS,
    new LocalSharedDataChannel()
  )
  factory.subscribeToSharedDeliveryBatch((batch) => batches.push(batch))
  const options = {
    shared: SharedDataChannelNames.PROPS,
    sharedDelivery: 'immediate' as 'immediate' | 'transaction-end'
  }
  const events = Array.from({ length: 128 }, (_, index) => ({
    type: TransactionEventTypes.UPDATE_TRANSACTION,
    eventName: EventTypes.UPDATE_PROPERTY,
    payload: {
      id: `position-${index}`,
      key: 'position',
      before: [0, 0, 0],
      after: [index, 1, 0]
    },
    options
  }))

  factory.startTransaction()
  factory.updateTransactionBatch(events)
  expect(batches).toHaveLength(1)
  const records = batches[0].records
  const payloads = records.map(
    (record) =>
      record.payload as {
        before: unknown
        after: unknown
        options: unknown
      }
  )

  expect(new Set(payloads.map((payload) => payload.options)).size).toBe(1)
  expect(payloads[0].options).not.toBe(options)
  records.forEach((record, index) => {
    const inverse = record.inverseEvents[0] as AllEvent & {
      payload: { options: unknown; before: unknown; after: unknown }
    }

    expect(payloads[index].before).toBe(events[index].payload.before)
    expect(payloads[index].after).toBe(events[index].payload.after)
    expect(inverse.payload.options).toBe(payloads[index].options)
    expect(inverse.payload.before).toBe(events[index].payload.after)
    expect(inverse.payload.after).toBe(events[index].payload.before)
  })

  options.sharedDelivery = 'transaction-end'
  factory.updateTransactionBatch([events[0]])
  expect(batches).toHaveLength(1)
  factory.endTransaction()
  expect(batches).toHaveLength(2)
  expect(payloads[0].options).toEqual({ sharedDelivery: 'immediate' })
  expect(batches[1].changes[0]).toMatchObject({
    options: { sharedDelivery: 'transaction-end' }
  })
})
