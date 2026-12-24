// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import props, {
  createPropertyComponentFromConfig,
  registerPropertyComponent,
  registerPropertySchema
} from '@asyra/props-manager'
import {
  Factory,
  LocalSharedDataChannel,
  type SharedDeliveryBatch,
  type SharedPublication
} from '@asyra/factory'
import {
  EventTypes,
  TransactionEventTypes,
  updateTransactionBatch,
  runWithTransactionOwner,
  runTransaction,
  subscribeToSynchronousEvent,
  subscribeToSynchronousEventBatch,
  applyEventToSynchronousOwners,
  subscribeToEvents,
  subscribeToAppliedEventBatches
} from '@asyra/reactive-events'
import { SharedDataChannelNames } from '@asyra/utils'

const type = 'replay-metric'
const config = {
  type,
  defaults: { value: 0, caption: '' },
  persistKeys: ['value', 'caption'],
  valueKeys: ['value', 'caption']
}
const Metric = createPropertyComponentFromConfig(config)

registerPropertySchema({
  type,
  fields: [
    { key: 'value', kind: 'number', defaultValue: 0 },
    { key: 'caption', kind: 'string', defaultValue: '' }
  ]
})
registerPropertyComponent(type, Metric, undefined, config)
const ids = Array.from({ length: 64 }, (_, i) => 'metric-' + i)

function resetMetrics() {
  props.reset()
  props.registerMany(ids.map((id) => new Metric({ id, type, value: 0 })))
  props.cleanChanges()
}

beforeEach(resetMetrics)

function setup(values: Record<string, number | string> = { value: 1 }) {
  const factory = new Factory()
  const batches: SharedDeliveryBatch[] = []
  const publications: SharedPublication[] = []

  factory.registerSharedDataChannel(
    SharedDataChannelNames.PROPS,
    new LocalSharedDataChannel()
  )
  factory.subscribeToSharedDeliveryBatch((batch) => batches.push(batch))
  factory.subscribeToSharedPublication((p) => publications.push(p))
  runWithTransactionOwner(factory.getTransactionOwner(), () =>
    runTransaction(() => {
      props.applyPreparedPropertyMutationBatch(
        props.preparePropertyMutationBatch({
          operations: ids.map((propertyId) => ({
            kind: 'values',
            propertyId,
            values
          }))
        })
      )
    })
  )

  return { factory, batches, publications }
}

it('settles all fields before ordered replay observers and reuses one applied owner batch', () => {
  const { factory, batches, publications } = setup()
  const seen: string[] = []
  const reads: unknown[] = []
  const projected: string[] = []
  const groups: number[] = []
  const contexts: Set<unknown>[] = []
  const sub = subscribeToEvents((e) => {
    if (e.type === EventTypes.UPDATE_PROPERTY && 'payload' in e) {
      seen.push((e.payload as { id: string }).id)
      reads.push(metric(0).get('value'), metric(ids.length - 1).get('value'))
    }
  })
  const applied = subscribeToAppliedEventBatches((events) => {
    for (const e of events) {
      if (
        'payload' in e &&
        (e.type === EventTypes.UPDATE_PROPERTY ||
          (e.type === EventTypes.UPDATE_TRANSACTION &&
            'eventName' in e &&
            e.eventName === EventTypes.UPDATE_PROPERTY))
      ) {
        projected.push((e.payload as { id: string }).id)
      }
    }

    const writes = events.filter(
      (e) =>
        e.type === EventTypes.UPDATE_TRANSACTION &&
        'eventName' in e &&
        e.eventName === EventTypes.UPDATE_PROPERTY
    )

    if (writes.length) {
      groups.push(writes.length)
      contexts.push(
        new Set(writes.map((e) => ('options' in e ? e.options : undefined)))
      )
    }
  })

  try {
    factory.undo()
    factory.redo()
    expect(seen).toEqual([...ids].reverse().concat(ids))
    expect(new Set(reads.slice(0, 128))).toEqual(new Set([0]))
    expect(new Set(reads.slice(128))).toEqual(new Set([1]))
    expect(projected).toEqual(seen)
    expect(groups).toEqual([64, 64])
    expect(contexts.map((values) => values.size)).toEqual([1, 1])
    const [undo, redo] = contexts.map((values) => [...values][0])

    expect(undo).toEqual({ shared: SharedDataChannelNames.PROPS })
    expect(redo).toEqual(undo)
    expect(redo).not.toBe(undo)
    expect(Object.isFrozen(undo)).toBe(true)
    expect(Object.isFrozen(redo)).toBe(true)
    expect(factory.getUndoHistoryDepth()).toBe(1)
    expect(batches.map((b) => b.origin)).toEqual(['action', 'undo', 'redo'])
    for (const [index, batch] of batches.entries()) {
      const forward = publications[index].slices.flatMap((s) =>
        s.batches.flatMap((b) => b.deliveries)
      )

      expect(forward.map((d) => d.deliveryId)).toEqual(
        batch.deliveries.map((d) => d.deliveryId)
      )
      expect(batch.records).toBe(batch.records)
      expect(batch.records.map((r) => r.orderedIds[0])).toEqual(
        index === 1 ? [...ids].reverse() : ids
      )
      expect(batch.records[0].inverseEvents[0]).toMatchObject({
        payload: { before: index === 1 ? 0 : 1, after: index === 1 ? 1 : 0 }
      })
    }
  } finally {
    sub.unsubscribe()
    applied.unsubscribe()
  }
})

function metric(index: number) {
  const component = props.getPropertyById(ids[index])

  if (!component) {
    throw new Error('Missing metric')
  }

  return component as unknown as {
    get(key: 'value'): number
    set(key: 'value', value: number): void
    on(listener: () => void): () => void
  }
}

function values() {
  return ids.map((_, i) => metric(i).get('value'))
}

it('restores only actual writes when a setter fails after changing a field', () => {
  const { factory, batches } = setup()
  const last = metric(63)

  last.set('value', 0)
  props.cleanChanges()
  const middle = metric(21)
  const before = values()
  const release = middle.on(() => {
    if (middle.get('value') === 0) {
      throw new Error('interrupted')
    }
  })

  try {
    expect(() => factory.undo()).toThrow()
    expect(values()).toEqual(before)
    expect(props.changes).toHaveLength(0)
    expect(batches).toHaveLength(1)
    expect(factory.getUndoHistoryDepth()).toBe(1)
  } finally {
    release()
  }

  factory.undo()
  expect(values()).toEqual(ids.map(() => 0))
  factory.redo()
  expect(values()).toEqual(ids.map(() => 1))
})

it('uses actual pre-replay values for nested restoration and does not move the history cursor', () => {
  const { factory } = setup()

  metric(0).set('value', 7)
  props.cleanChanges()
  const before = values()

  runWithTransactionOwner(factory.getTransactionOwner(), () => {
    expect(() =>
      runTransaction(() => {
        factory.undo()
        expect(values()).toEqual(ids.map(() => 0))
        throw new Error('cancel outer')
      })
    ).toThrow('cancel outer')
  })
  expect(values()).toEqual(before)
  expect(factory.getUndoHistoryDepth()).toBe(1)
})

it('keeps every field when an additional synchronous owner needs scalar dispatch', () => {
  const { factory } = setup()
  const seen: unknown[] = []
  const sub = subscribeToSynchronousEvent(EventTypes.UPDATE_PROPERTY, (e) => {
    if ('payload' in e) {
      seen.push((e.payload as { id: string }).id)
    }
  })

  try {
    factory.undo()
    expect(seen).toEqual([...ids].reverse())
    expect(values()).toEqual(ids.map(() => 0))
  } finally {
    sub.unsubscribe()
  }
})

it('preserves the full scalar publication, delivery and event contracts for both directions', () => {
  function collect() {
    const { factory, batches, publications } = setup()
    const events: unknown[] = []
    const listener = subscribeToEvents((event) => {
      if (event.type === EventTypes.UPDATE_PROPERTY) {
        events.push(event)
      }
    })

    try {
      factory.undo()
      factory.redo()

      // Each Factory assigns its own random publication namespace.
      const namespace = publications[0].publicationId.split(':')[0]

      return {
        events,
        publications: publications.map((publication) => ({
          ...publication,
          publicationId: publication.publicationId.replace(namespace, '')
        })),
        batches
      }
    } finally {
      listener.unsubscribe()
    }
  }

  const atomic = collect()

  resetMetrics()
  const owner = subscribeToSynchronousEvent(
    EventTypes.UPDATE_PROPERTY,
    () => false
  )

  try {
    const scalar = collect()

    expect(atomic.events).toStrictEqual(scalar.events)
    expect(atomic.publications).toStrictEqual(scalar.publications)
    expect(atomic.batches).toStrictEqual(scalar.batches)
  } finally {
    owner.unsubscribe()
  }
})

it('keeps the same yield and evidence for a single source slice under cooperative replay', async () => {
  async function collect() {
    const { factory, batches, publications } = setup({
      value: 1,
      caption: 'title'
    })
    const owner = factory.getTransactionOwner()
    const events: unknown[] = []
    const slices: number[] = []
    const groups: number[] = []
    const listener = subscribeToEvents((event) => {
      if (event.type === EventTypes.UPDATE_PROPERTY) {
        events.push(event)
      }
    })
    const applied = subscribeToAppliedEventBatches((batch) => {
      const writes = batch.filter(
        (e) =>
          e.type === EventTypes.UPDATE_TRANSACTION &&
          'eventName' in e &&
          e.eventName === EventTypes.UPDATE_PROPERTY
      )

      if (writes.length) {
        groups.push(writes.length)
      }
    })

    const yieldSlice = async () => {
      slices.push(events.length)
    }

    try {
      for (const action of [
        'undoProgressively',
        'redoProgressively'
      ] as const) {
        factory.startTransaction()
        await owner[action](yieldSlice, { maxItemsPerSlice: 1 })
        factory.endTransaction()
        expect(values()).toEqual(
          ids.map(() => (action === 'undoProgressively' ? 0 : 1))
        )
      }

      const namespace = publications[0].publicationId.split(':')[0]

      return {
        groups,
        contract: {
          events,
          slices,
          batches,
          publications: publications.map((p) => ({
            ...p,
            publicationId: p.publicationId.replace(namespace, '')
          }))
        }
      }
    } finally {
      listener.unsubscribe()
      applied.unsubscribe()
    }
  }

  const replay = await collect()

  resetMetrics()
  const scalarOwner = subscribeToSynchronousEvent(
    EventTypes.UPDATE_PROPERTY,
    () => false
  )

  try {
    const scalar = await collect()

    expect(replay.contract).toStrictEqual(scalar.contract)
    expect(replay.groups).toEqual([ids.length * 2, ids.length * 2])
    expect(scalar.groups).toHaveLength(ids.length * 4)
  } finally {
    scalarOwner.unsubscribe()
  }
})

it('preserves the existing batch owner and its original replay windows', () => {
  const { factory } = setup()
  const windows: number[] = []
  const owner = subscribeToSynchronousEventBatch(
    EventTypes.UPDATE_PROPERTY,
    (events) => {
      windows.push(events.length)
      for (const event of events) {
        applyEventToSynchronousOwners(event)
      }
    }
  )

  try {
    factory.undo()
    expect(windows).toEqual([32, 32])
    expect(values()).toEqual(ids.map(() => 0))
  } finally {
    owner.unsubscribe()
  }
})

it('retains repeated field occurrences and actual restoration order when the boundary aborts', () => {
  const { factory, batches } = setup()
  const options = { shared: SharedDataChannelNames.PROPS }
  const owner = factory.getTransactionOwner()

  runWithTransactionOwner(owner, () =>
    runTransaction(() => {
      metric(0).set('value', 4)
      props.cleanChanges()
      updateTransactionBatch(
        [1, 2, 3].map((before) => ({
          type: TransactionEventTypes.UPDATE_TRANSACTION,
          eventName: EventTypes.UPDATE_PROPERTY,
          options,
          canonicalEvidence: { orderedIds: [ids[0]] },
          payload: { id: ids[0], key: 'value', before, after: before + 1 }
        }))
      )
    })
  )

  runWithTransactionOwner(owner, () => {
    expect(() =>
      runTransaction(() => {
        factory.undo()
        expect(metric(0).get('value')).toBe(1)
        throw new Error('cancel repeated changes')
      })
    ).toThrow('cancel repeated changes')
  })
  expect(metric(0).get('value')).toBe(4)
  expect(factory.getUndoHistoryDepth()).toBe(2)
  factory.undo()
  expect(batches[batches.length - 1].changes).toMatchObject([
    { before: 4, after: 3 },
    { before: 3, after: 2 },
    { before: 2, after: 1 }
  ])
  factory.redo()
  expect(metric(0).get('value')).toBe(4)
  expect(batches[batches.length - 1].changes).toMatchObject([
    { before: 1, after: 2 },
    { before: 2, after: 3 },
    { before: 3, after: 4 }
  ])
})

it('retains ordered delivery even when no field needs a write', () => {
  const { factory, batches } = setup()

  for (const [index] of ids.entries()) {
    metric(index).set('value', 0)
  }

  props.cleanChanges()
  factory.undo()
  expect(batches[1].changes).toHaveLength(ids.length)
  expect(values()).toEqual(ids.map(() => 0))
  expect(factory.getUndoHistoryDepth()).toBe(0)
  factory.redo()
  expect(values()).toEqual(ids.map(() => 1))
})

it('looks up adjacent fields once per owner for each replay delivery', () => {
  const { factory } = setup({ value: 10, caption: 'ready' })
  const read = vi.spyOn(props, 'getPropertyById')

  try {
    factory.undo()
    expect(read.mock.calls.map(([id]) => id)).toEqual([...ids].reverse())
    read.mockClear()
    factory.redo()
    expect(read.mock.calls.map(([id]) => id)).toEqual(ids)
  } finally {
    read.mockRestore()
  }
})

it('settles heterogeneous field types together before publishing a single replay', () => {
  const { factory, batches } = setup({ value: 10, caption: 'ready' })
  const observations: unknown[] = []
  const subscription = subscribeToEvents((event) => {
    if (event.type === EventTypes.UPDATE_PROPERTY) {
      observations.push([
        metric(0).get('value'),
        metric(ids.length - 1).get('value')
      ])
    }
  })

  try {
    factory.undo()
    expect(observations).toHaveLength(ids.length * 2)
    expect(observations.every((pair) => JSON.stringify(pair) === '[0,0]')).toBe(
      true
    )
    observations.length = 0
    factory.redo()
    expect(
      observations.every((pair) => JSON.stringify(pair) === '[10,10]')
    ).toBe(true)
    expect(batches.map((b) => b.changes.length)).toEqual([128, 128, 128])
  } finally {
    subscription.unsubscribe()
  }
})

it('restores actual values and history when a cooperative replay is cancelled by its owner', async () => {
  const { factory, publications } = setup()
  const owner = factory.getTransactionOwner()

  for (const action of ['undoProgressively', 'redoProgressively'] as const) {
    const depth = factory.getUndoHistoryDepth()
    const count = publications.length
    const before = values()

    factory.startTransaction()
    await owner[action](async () => undefined, { maxItemsPerSlice: 1 })
    expect(values()).toEqual(
      ids.map(() => (action === 'undoProgressively' ? 0 : 1))
    )
    factory.endTransaction({
      outcome: 'rollback',
      failure: { kind: 'handler-error', message: 'cancel outer' }
    })
    expect(values()).toEqual(before)
    expect(factory.getUndoHistoryDepth()).toBe(depth)
    expect(publications).toHaveLength(count)
    if (action === 'undoProgressively') {
      factory.undo()
    }
  }
})

it('uses the confirmed replay restoration once without rebuilding each inverse', () => {
  const { factory } = setup({ value: 1, caption: 'title' })
  const sources = vi.spyOn(
    factory.transact as unknown as {
      historyChanges: (history: unknown) => unknown
    },
    'historyChanges'
  )
  const inverses = vi.spyOn(
    factory.transact as unknown as {
      createFactoryOwnedBuiltInInverse: (event: unknown) => unknown
    },
    'createFactoryOwnedBuiltInInverse'
  )

  try {
    factory.undo()
    expect(values()).toEqual(ids.map(() => 0))
    factory.redo()
    expect(values()).toEqual(ids.map(() => 1))
    expect(sources).not.toHaveBeenCalled()
    expect(inverses).not.toHaveBeenCalled()
  } finally {
    sources.mockRestore()
    inverses.mockRestore()
  }
})
