import { beforeEach, describe, expect, it, vi } from 'vitest'

const { cloneAndDeepFreezeValueSpy } = vi.hoisted(() => ({
  cloneAndDeepFreezeValueSpy: vi.fn()
}))

vi.mock('../value-clone', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../value-clone.js')>()

  cloneAndDeepFreezeValueSpy.mockImplementation(actual.cloneAndDeepFreezeValue)

  return {
    ...actual,
    cloneAndDeepFreezeValue: cloneAndDeepFreezeValueSpy
  }
})

import {
  EventTypes,
  TransactionEventTypes,
  runWithTransactionOwner
} from '@asyra/reactive-events'
import DataTransact from '../data-transact.js'
import { Factory } from '../factory.js'
import {
  LocalSharedDataChannel,
  SharedDataChannelRegistry
} from '../shared-data-channel.js'

describe('Factory shared payload capture budget', () => {
  beforeEach(() => {
    cloneAndDeepFreezeValueSpy.mockClear()
  })

  it('passes canonical and explicit shared values without cloning or freezing', () => {
    const registry = new SharedDataChannelRegistry()

    const channel = new LocalSharedDataChannel()
    const delivered: unknown[] = []

    channel.observe((change) => delivered.push(change))
    registry.register('sceneTree', channel)
    const transact = new DataTransact(registry)

    transact.start()
    const sharedGraph = { value: 1 }

    transact.updateBatch([
      {
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: {
          id: 'canonical-element',
          before: { value: 0 },
          after: sharedGraph
        },
        options: { shared: 'sceneTree' },
        canonicalEvidence: {
          orderedIds: ['canonical-element'],
          sharedRecords: [
            {
              orderedIds: ['canonical-element'],
              payload: {
                id: 'canonical-element',
                before: { value: 0 },
                after: sharedGraph
              }
            }
          ]
        }
      }
    ])
    transact.end()

    expect(cloneAndDeepFreezeValueSpy).not.toHaveBeenCalled()
    expect(delivered).toHaveLength(1)
    expect((delivered[0] as { after: unknown }).after).toBe(sharedGraph)
    expect(Object.isFrozen(sharedGraph)).toBe(false)
  })
})

it('owns nested values for Undo and Redo after the application reuses the original input', () => {
  const replayed: {
    before: { nested: number[] }
    after: { nested: number[] }
  }[] = []
  const transact = new DataTransact(undefined, {
    onReplayEvent: (event) => {
      replayed.push((event as { payload: (typeof replayed)[number] }).payload)

      return true
    }
  })
  const before = { nested: [1] }
  const after = { nested: [2] }

  runWithTransactionOwner(
    {
      startTransaction: () => transact.start(),

      updateTransactionBatch: (events) => transact.updateBatch(events),

      endTransaction: (options) => transact.end(options),

      undo: () => transact.undo(),

      redo: () => transact.redo()
    },
    () => {
      transact.start()
      transact.update({
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: { id: 'paint', before, after }
      })
      transact.end()
      before.nested[0] = 7
      after.nested[0] = 8
      transact.undo()
      replayed[0].after.nested[0] = 10
      transact.redo()
      replayed[1].after.nested[0] = 11
      transact.undo()
      transact.redo()
    }
  )
  expect(replayed.slice(2)).toMatchObject([
    { before: { nested: [2] }, after: { nested: [1] } },
    { before: { nested: [1] }, after: { nested: [2] } }
  ])
})

it('detaches both values of each field without expanding staged batch evidence', () => {
  const received: unknown[] = []
  const transact = new DataTransact(
    { pushBatchToSharedChannel: () => true },
    {
      onReplayEvent: (event) => {
        received.push((event as { payload: unknown }).payload)

        return true
      }
    }
  )
  const options = { shared: 'props' }
  const values = [1, 2, 3].map((value) => ({ data: [value] }))

  runWithTransactionOwner(
    {
      startTransaction: () => transact.start(),

      updateTransactionBatch: (events) => transact.updateBatch(events),

      endTransaction: (options) => transact.end(options),

      undo: () => transact.undo(),

      redo: () => transact.redo()
    },
    () => {
      transact.start()
      transact.updateBatch(
        ['first', 'second'].map((id, index) => ({
          type: TransactionEventTypes.UPDATE_TRANSACTION,
          eventName: EventTypes.UPDATE_PROPERTY,
          payload: {
            id,
            key: 'points',
            before: values[index],
            after: values[index + 1]
          },
          canonicalEvidence: { orderedIds: [id] },
          options
        }))
      )
      transact.end()
      values.forEach((item) => (item.data[0] = 0))
      transact.undo()
      transact.redo()
    }
  )
  expect(received).toMatchObject([
    { id: 'second', after: { data: [2] } },
    { id: 'first', after: { data: [1] } },
    { id: 'first', after: { data: [2] } },
    { id: 'second', after: { data: [3] } }
  ])
})

it('retains each grouped member independently when an application edits the same object between actions', () => {
  const factory = new Factory()
  const replayed: number[] = []

  factory.registerTransactionReplayHandler(
    EventTypes.UPDATE_PROPERTY,
    (event) => {
      const payload = (event as { payload: { after: { values: number[] } } })
        .payload

      replayed.push(payload.after.values[0])

      return true
    }
  )
  const group = factory.startHistoryGroup()
  const value = { values: [1] }

  for (const index of [1, 2]) {
    value.values[0] = index
    factory.updateHistoryGroup(group, () => {
      factory.updateTransaction({
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: { id: 'point', before: { values: [index - 1] }, after: value }
      })
    })
  }

  factory.endHistoryGroup(group)
  value.values[0] = 3
  expect(factory.getUndoHistoryDepth()).toBe(1)
  factory.undo()
  factory.redo()
  expect(replayed).toEqual([1, 0, 1, 2])
})
