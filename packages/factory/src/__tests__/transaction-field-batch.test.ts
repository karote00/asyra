import { expect, it, vi } from 'vitest'
import {
  EventTypes,
  TransactionEventTypes,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import { SharedDataChannelNames } from '@asyra/utils'
import {
  Factory,
  LocalSharedDataChannel,
  type SharedDeliveryBatch,
  type SharedPublication
} from '..'
import DataTransact from '../data-transact.js'
import type { TransactionJournalEntry } from '../transaction-journal.js'

function fields(
  count = 3,
  options: UpdateTransactionEvent['options'] = {
    shared: SharedDataChannelNames.PROPS
  }
): UpdateTransactionEvent[] {
  return Array.from({ length: count }, (_, i) => ({
    type: TransactionEventTypes.UPDATE_TRANSACTION,
    eventName: EventTypes.UPDATE_PROPERTY,
    options,
    canonicalEvidence: { orderedIds: ['same-owner'] },
    payload: { id: 'same-owner', key: 'value', before: i, after: i + 1 }
  }))
}

it('shares the effective replay policy only while the admitted options agree', () => {
  const transaction = new DataTransact()
  const owner = transaction as unknown as {
    journal: TransactionJournalEntry[]
    applyingFieldBatch: boolean
    applyingReplayEvent: boolean
    retainingHistoryReplaySharedEvidence: boolean
  }

  transaction.start()
  owner.applyingFieldBatch = true
  owner.applyingReplayEvent = true
  owner.retainingHistoryReplaySharedEvidence = true
  const events = fields(4)

  events[2] = {
    ...events[2],
    options: { ...events[2].options, rollbackable: false }
  }
  transaction.updateBatch(events)
  const [first, second, third, last] = owner.journal

  expect(first.options.shared).toBeUndefined()
  expect(second.options).toBe(first.options)
  expect(third.options).not.toBe(first.options)
  expect(third.options.rollbackable).toBe(false)
  expect(last.options).toEqual(first.options)
  owner.applyingFieldBatch = false
  owner.applyingReplayEvent = false
  owner.retainingHistoryReplaySharedEvidence = false
  transaction.end()
})

it('resolves a transaction-end field policy once and publishes without expanding inverse or delivery evidence', () => {
  const batches: SharedDeliveryBatch[] = []
  const publications: SharedPublication[] = []
  const channel = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact(
    { pushBatchToSharedChannel: channel },
    {
      onSharedDeliveryBatch: (batch) => batches.push(batch),

      onSharedPublication: (publication) => {
        publications.push(publication)

        return true
      }
    }
  )
  const owner = transaction as unknown as {
    journal: TransactionJournalEntry[]
    inverters: Map<string, unknown>
  }
  const events = fields(128)

  transaction.start()
  const policy = vi.spyOn(owner.inverters, 'has')

  transaction.updateBatch(events)
  const entries = [...owner.journal]

  expect(channel).not.toHaveBeenCalled()
  transaction.end()
  expect(channel).toHaveBeenCalledTimes(1)
  expect(policy.mock.calls.length).toBeLessThanOrEqual(2)
  expect(entries).toHaveLength(events.length)
  expect(
    entries.filter(
      (e) => e.shared?.records[0].evidence || e.shared?.records[0].delivery
    )
  ).toHaveLength(0)
  expect(batches).toHaveLength(1)
  const batch = batches[0]

  expect(batch.sharedDelivery).toBe('transaction-end')
  const forward = publications[0].slices.flatMap((slice) =>
    slice.batches.flatMap((group) => group.deliveries)
  )

  expect(forward.map((d) => d.payload)).toEqual(
    events.map((event) => event.payload)
  )
  expect(batch.deliveries.map((d) => d.deliveryId)).toEqual(
    forward.map((d) => d.deliveryId)
  )
  expect(batch.deliveries).toBe(batch.deliveries)
  expect(batch.records).toBe(batch.records)
  for (const [i, record] of batch.records.entries()) {
    expect(batch.deliveries[i].record).toBe(record)
    expect(record.inverseEvents).toBe(entries[i].inverseEvents)
    expect(record.inverseEvents).toMatchObject([
      { payload: { before: i + 1, after: i } }
    ])
  }
})

function harness() {
  const factory = new Factory()
  const batches: SharedDeliveryBatch[] = []
  const replay = vi.fn().mockReturnValue(true)

  factory.registerSharedDataChannel(
    SharedDataChannelNames.PROPS,
    new LocalSharedDataChannel()
  )
  factory.registerTransactionReplayHandler(EventTypes.UPDATE_PROPERTY, replay)
  factory.subscribeToSharedDeliveryBatch((batch) => batches.push(batch))
  factory.startTransaction()

  return { factory, batches, replay }
}

it('replays all occurrences in order even when no consumer reads delivery evidence before undo', () => {
  const { factory, batches } = harness()

  factory.updateTransactionBatch(fields())
  factory.endTransaction()
  expect(factory.getUndoHistoryDepth()).toBe(1)
  factory.undo()
  factory.redo()
  expect(batches.map((b) => b.origin)).toEqual(['action', 'undo', 'redo'])
  expect(
    batches.map((b) => b.changes.map((c) => (c as { after: number }).after))
  ).toEqual([
    [1, 2, 3],
    [2, 1, 0],
    [1, 2, 3]
  ])
  expect(batches[0].records.map((r) => r.orderedIds)).toEqual(
    Array(3).fill(['same-owner'])
  )
  expect(factory.getUndoHistoryDepth()).toBe(1)
})

it('reuses replay projections within a source batch without freezing or sharing across directions', () => {
  const { factory, batches } = harness()

  factory.updateTransactionBatch(fields())
  factory.endTransaction()
  factory.undo()
  factory.redo()
  const policies = batches
    .slice(1)
    .map((batch) =>
      batch.changes.map((payload) => (payload as { options?: unknown }).options)
    )

  expect(policies).toHaveLength(2)
  for (const values of policies) {
    expect(values).toHaveLength(3)
    expect(new Set(values).size).toBe(1)
    expect(values[0]).toEqual({
      undoable: false,
      rollbackable: true,
      sharedDelivery: 'transaction-end'
    })
    expect(Object.isFrozen(values[0])).toBe(false)
  }

  expect(policies[0][0]).not.toBe(policies[1][0])
})

it('rolls back unobserved fields in reverse without sending a forward change', () => {
  const { factory, batches, replay } = harness()

  factory.updateTransactionBatch(fields())
  factory.endTransaction({ outcome: 'rollback' })
  expect(replay.mock.calls.map(([event]) => event.payload.after)).toEqual([
    2, 1, 0
  ])
  expect(batches).toHaveLength(0)
  expect(factory.getUndoHistoryDepth()).toBe(0)
})

it('rechecks the inverter for each admission and rejects invalid output before delivery', () => {
  const transaction = new DataTransact()

  transaction.start()
  transaction.updateBatch(fields())
  const inverter = vi.fn().mockReturnValue([])

  transaction.registerInverter(EventTypes.UPDATE_PROPERTY, inverter)
  expect(() => transaction.updateBatch(fields())).toThrow()
  expect(inverter).toHaveBeenCalledTimes(1)
})

it('does not publish or retain a prefix when a late owner field has invalid evidence', () => {
  const channel = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact({ pushBatchToSharedChannel: channel })
  const events = fields()

  events[2] = { ...events[2], canonicalEvidence: { orderedIds: [''] } }
  transaction.start()
  expect(() => transaction.updateBatch(events)).toThrow(
    /empty canonical ordered id/
  )
  expect(channel).not.toHaveBeenCalled()
  expect(
    (transaction as unknown as { journal: unknown[] }).journal
  ).toHaveLength(0)
})

it('indexes atomic records once across delivery and publication, with one shared slice lookup', () => {
  const transaction = new DataTransact({ pushBatchToSharedChannel: () => true })
  const owner = transaction as unknown as {
    sharedRecordRefs(): unknown[]
    deliverySliceIdForRecord(): string | undefined
  }
  const refs = vi.spyOn(owner, 'sharedRecordRefs')
  const slice = vi.spyOn(owner, 'deliverySliceIdForRecord')

  transaction.start()
  transaction.updateBatch(fields(64))
  transaction.updateBatch(fields(64))
  transaction.end()
  expect(refs).toHaveBeenCalledTimes(1)
  expect(slice.mock.calls.length).toBeLessThanOrEqual(1)
})

it('keeps projected options and distinct delivery boundaries when an immediate write promotes earlier fields', () => {
  const { factory, batches } = harness()
  const options = { shared: SharedDataChannelNames.PROPS, undoable: true }

  factory.updateTransactionBatch(fields(2, options))
  factory.updateTransactionBatch(
    fields(1, { ...options, sharedDelivery: 'immediate' })
  )
  expect(batches.map((b) => b.sharedDelivery)).toEqual(['immediate'])
  factory.updateTransactionBatch(fields(2, options))
  factory.endTransaction()
  expect(batches.map((b) => b.sharedDelivery)).toEqual([
    'immediate',
    'transaction-end'
  ])
  expect(batches.map((b) => b.records.length)).toEqual([3, 2])
  expect(batches[1].records[0].inverseEvents).toMatchObject([
    { payload: { before: 1, after: 0, options: { undoable: true } } }
  ])
  factory.undo()
  expect(
    batches.filter((b) => b.origin === 'undo').flatMap((b) => b.changes)
  ).toHaveLength(5)
})

it('compensates only delivered occurrences if a later channel rejects the transaction', () => {
  const failure = new Error('rejected append')
  const batches: SharedDeliveryBatch[] = []
  const replay = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact(
    {
      pushBatchToSharedChannel(channel) {
        if (channel === SharedDataChannelNames.SCENE_TREE) {
          throw failure
        }

        return true
      }
    },
    {
      onSharedDeliveryBatch: (batch) => batches.push(batch),

      onReplayEvent: replay
    }
  )

  transaction.start()
  transaction.updateBatch(fields(2))
  transaction.updateBatch(
    fields(2, { shared: SharedDataChannelNames.SCENE_TREE })
  )
  expect(() => transaction.end()).toThrow(failure)
  expect(replay.mock.calls.map(([event]) => event.payload.after)).toEqual([
    1, 0, 1, 0
  ])
  expect(batches.map((b) => b.kind)).toEqual(['forward', 'compensation'])
  const [forward, compensation] = batches

  expect(compensation.deliveries.map((d) => d.compensatesDeliveryId)).toEqual(
    forward.deliveries.map((d) => d.deliveryId).reverse()
  )
  expect(compensation.changes).toMatchObject([
    { before: 2, after: 1 },
    { before: 1, after: 0 }
  ])
})
