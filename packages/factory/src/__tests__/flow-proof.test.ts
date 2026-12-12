import { beforeAll, describe, expect, it } from 'vitest'
import {
  EventTypes,
  type AllEvent,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import {
  SharedDataChannelNames,
  type TransactionStatusPayload
} from '@asyra/utils'
import { Factory } from '../factory.js'
import { LocalSharedDataChannel } from '../shared-data-channel.js'
import type { SharedPublication } from '../shared-delivery.js'

// Both flows exercise the same production owner. Assertions below remain
// unchanged when the runner applies the isolated inverse regression.
const exercise = async (cancel: boolean) => {
  const factory = new Factory()
  const channel = SharedDataChannelNames.SCENE_TREE

  factory.registerSharedDataChannel(channel, new LocalSharedDataChannel())
  const projected: unknown[] = []
  const replayed: unknown[] = []
  const publications: SharedPublication[] = []
  const statuses: TransactionStatusPayload[] = []
  const disposeProjection = factory.observeSharedDataChannel(
    channel,
    (change) => projected.push(change)
  )
  const disposePublication = factory.subscribeToSharedPublication((value) =>
    publications.push(value)
  )
  const disposeStatus = factory.subscribeToTransactionStatus((value) =>
    statuses.push(value)
  )
  const disposeReplay = factory.registerTransactionReplayHandler(
    EventTypes.UPDATE_PROPERTY,
    (event) => {
      replayed.push((event as AllEvent & { payload: unknown }).payload)

      return true
    }
  )
  const payload = {
    id: 'proof-element',
    before: { value: 0 },
    after: { value: 1 }
  }

  try {
    factory.startTransaction()
    const handle = factory.updateTransaction({
      type: EventTypes.UPDATE_TRANSACTION,
      eventName: EventTypes.UPDATE_PROPERTY,
      payload: payload as unknown as UpdateTransactionEvent['payload'],
      options: {
        shared: channel,
        sharedDelivery: cancel ? 'immediate' : 'transaction-end'
      }
    })

    if (cancel) {
      handle?.setDeliverySequence({
        mode: 'atomic',
        batchPublications: false,
        slices: []
      })
    }

    await Promise.resolve()
    const beforeClose = {
      projectionCount: projected.length,
      publicationCount: publications.length
    }

    factory.endTransaction({ outcome: cancel ? 'rollback' : 'commit' })
    await Promise.resolve()

    return {
      payload,
      projected,
      replayed,
      publications,
      statuses,
      beforeClose,
      history: factory.getUndoHistoryDepth()
    }
  } finally {
    disposeProjection()
    disposePublication()
    disposeStatus()
    disposeReplay()
  }
}

describe('Factory flow proof', () => {
  describe('deferred', () => {
    let deferred: Awaited<ReturnType<typeof exercise>>

    beforeAll(async () => {
      deferred = await exercise(false)
    })

    it('snapshot', () => {
      const change = deferred.projected[0] as typeof deferred.payload

      expect(change.before).toBe(deferred.payload.before)
      expect(change.after).toBe(deferred.payload.after)
      expect(change).toMatchObject({
        before: { value: 0 },
        after: { value: 1 }
      })
    })

    it('outcome', () => {
      expect(deferred.history).toBe(1)
      expect(deferred.replayed).toEqual([])
      expect(deferred.statuses[deferred.statuses.length - 1]?.status).toBe(
        'committed'
      )
    })

    it('delivery', () => {
      expect(deferred.beforeClose).toEqual({
        projectionCount: 0,
        publicationCount: 0
      })
      expect(deferred.projected).toHaveLength(1)
      expect(deferred.publications).toHaveLength(1)
      expect(deferred.publications[0]?.origin).toBe('action')
    })
  })
  describe('cancel', () => {
    let cancelled: Awaited<ReturnType<typeof exercise>>

    beforeAll(async () => {
      cancelled = await exercise(true)
    })

    it('snapshot', () => {
      const change = cancelled.projected[0] as typeof cancelled.payload

      expect(change.before).toBe(cancelled.payload.before)
      expect(change.after).toBe(cancelled.payload.after)
      expect(change).toMatchObject({
        before: { value: 0 },
        after: { value: 1 }
      })
    })

    it('outcome', () => {
      expect(cancelled.history).toBe(0)
      const inverse = cancelled.replayed[0] as typeof cancelled.payload

      expect(inverse.before).toBe(cancelled.payload.after)
      expect(inverse.after).toBe(cancelled.payload.before)
      expect(cancelled.replayed).toEqual([
        expect.objectContaining({ before: { value: 1 }, after: { value: 0 } })
      ])
      expect(cancelled.statuses[cancelled.statuses.length - 1]?.status).toBe(
        'rolled-back'
      )
    })

    it('delivery', () => {
      expect(cancelled.beforeClose).toEqual({
        projectionCount: 1,
        publicationCount: 1
      })
      expect(cancelled.projected).toHaveLength(2)
      expect(cancelled.projected[1]).toMatchObject({
        before: { value: 1 },
        after: { value: 0 }
      })
      expect(cancelled.publications.map((value) => value.origin)).toEqual([
        'action',
        'rollback-compensation'
      ])
      expect(cancelled.publications[1]?.compensatesPublicationId).toBe(
        cancelled.publications[0]?.publicationId
      )
    })
  })
})

// History membership is explicit; ordinary user history remains available.
describe('Factory flow proof history group', () => {
  it('member snapshot', () => {
    const factory = new Factory()
    const replayed: unknown[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push((event as AllEvent & { payload: unknown }).payload)

        return true
      }
    )
    const group = factory.startHistoryGroup()
    const payload = { id: 'x', before: 0, after: 1 }

    factory.updateHistoryGroup(group, () =>
      factory.updateTransaction({
        type: EventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload,
        options: {}
      })
    )
    payload.before = 8
    payload.after = 9
    factory.endHistoryGroup(group)
    factory.undo()
    expect(replayed).toEqual([{ id: 'x', before: 1, after: 0 }])
  })

  it('member delivery', () => {
    const factory = new Factory()
    const channel = SharedDataChannelNames.SCENE_TREE

    factory.registerSharedDataChannel(channel, new LocalSharedDataChannel())
    const projected: unknown[] = []
    const commits: TransactionStatusPayload[] = []

    factory.observeSharedDataChannel(channel, (value) => projected.push(value))
    factory.subscribeToCommitCapture((value) => commits.push(value))
    const group = factory.startHistoryGroup()

    for (const after of [1, 2]) {
      factory.updateHistoryGroup(group, () =>
        factory.updateTransaction({
          type: EventTypes.UPDATE_TRANSACTION,
          eventName: EventTypes.UPDATE_PROPERTY,
          payload: { id: 'x', before: after - 1, after },
          options: { shared: channel }
        })
      )
    }

    expect(projected).toHaveLength(2)
    expect(commits).toHaveLength(2)
    expect(factory.getUndoHistoryDepth()).toBe(0)
    factory.endHistoryGroup(group)
    expect(projected).toHaveLength(2)
    expect(commits).toHaveLength(2)
    expect(factory.getUndoHistoryDepth()).toBe(1)
  })

  it('synchronous immediate boundaries', async () => {
    const factory = new Factory()
    const channels = [
      SharedDataChannelNames.PROPS,
      SharedDataChannelNames.SCENE_TREE
    ]

    for (const channel of channels) {
      factory.registerSharedDataChannel(channel, new LocalSharedDataChannel())
    }

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      () => true
    )
    const publications: SharedPublication[] = []

    factory.subscribeToSharedPublication((value) => publications.push(value))
    factory.startTransaction()
    for (const [index, channel] of channels.entries()) {
      const handle = factory.updateTransaction({
        type: EventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: { id: `entry-${index}`, before: 0, after: 1 },
        options: { shared: channel, sharedDelivery: 'immediate' }
      })

      if (index === 0) {
        handle?.setDeliverySequence({
          mode: 'atomic',
          batchPublications: false,
          slices: []
        })
      }
    }

    await Promise.resolve()
    expect(publications).toHaveLength(1)
    expect(
      publications[0]?.slices.map(({ batches }) =>
        batches.map(({ channel }) => channel)
      )
    ).toEqual([channels])
    factory.endTransaction({ outcome: 'rollback' })
    expect(publications).toHaveLength(2)
    expect(publications[1]?.origin).toBe('rollback-compensation')
    expect(
      publications[1]?.slices.map(({ batches }) =>
        batches.map(({ channel }) => channel)
      )
    ).toEqual([[...channels].reverse()])
    expect(factory.getUndoHistoryDepth()).toBe(0)
    factory.transact.reset()
  })

  it('atomic member boundaries', () => {
    const factory = new Factory()
    const props = SharedDataChannelNames.PROPS
    const scene = SharedDataChannelNames.SCENE_TREE

    for (const channel of [props, scene]) {
      factory.registerSharedDataChannel(channel, new LocalSharedDataChannel())
    }

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      () => true
    )
    const publications: SharedPublication[] = []

    factory.subscribeToSharedPublication((value) => publications.push(value))
    const group = factory.startHistoryGroup()

    factory.updateHistoryGroup(group, () => {
      for (const [index, channel] of [props, scene, props].entries()) {
        factory.updateTransaction({
          type: EventTypes.UPDATE_TRANSACTION,
          eventName: EventTypes.UPDATE_PROPERTY,
          payload: { id: `entry-${index}`, before: 0, after: 1 },
          options: { shared: channel }
        })
      }
    })
    factory.endHistoryGroup(group)
    publications.length = 0
    factory.undo()
    expect(
      publications.flatMap(({ slices }) =>
        slices.map(({ batches }) => batches.map(({ channel }) => channel))
      )
    ).toEqual([[props, scene, props]])
    publications.length = 0
    factory.redo()
    expect(
      publications.flatMap(({ slices }) =>
        slices.map(({ batches }) => batches.map(({ channel }) => channel))
      )
    ).toEqual([[props, scene, props]])
  })

  it('pending and ordered replay', () => {
    const factory = new Factory()
    let value = 0

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        value = (event as AllEvent & { payload: { after: number } }).payload
          .after

        return true
      }
    )

    const write = (after: number) => {
      const before = value

      value = after
      factory.updateTransaction({
        type: EventTypes.UPDATE_TRANSACTION,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: { id: 'x', before, after },
        options: {}
      })
    }

    factory.startTransaction()
    write(10)
    factory.endTransaction()
    const group = factory.startHistoryGroup()

    factory.updateHistoryGroup(group, () => write(20))
    expect(factory.getUndoHistoryDepth()).toBe(1)
    factory.undo()
    expect(value).toBe(0)
    factory.redo()
    expect(value).toBe(10)
    factory.updateHistoryGroup(group, () => write(30))
    expect(factory.getHistoryGroupStatus(group)).toMatchObject({
      memberCount: 2,
      changeCount: 2,
      state: 'open'
    })
    factory.endHistoryGroup(group)
    expect(factory.getUndoHistoryDepth()).toBe(2)
    factory.undo()
    expect(value).toBe(10)
    factory.redo()
    expect(value).toBe(30)
  })
})
