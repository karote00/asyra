import DataTransact from '../data-transact.js'
import { describe, expect, it, vi } from 'vitest'
import {
  EventTypes,
  TransactionEventTypes,
  type AllEvent,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import { SharedDataChannelNames } from '@asyra/utils'
import { Factory, LocalSharedDataChannel, type SharedPublication } from '..'

const createUpdateEvent = (
  id: string,
  options: UpdateTransactionEvent['options'] = {},
  before = 0,
  after = 1
): UpdateTransactionEvent => ({
  type: TransactionEventTypes.UPDATE_TRANSACTION,
  eventName: EventTypes.UPDATE_PROPERTY,
  payload: { id, before, after },
  options
})

interface ReplaceLatestHistoryOptions {
  history: {
    mode: 'replace-latest'
    key: string
  }
}

interface ReplaceLatestHistoryCandidate {
  key: string
  events: readonly UpdateTransactionEvent[]
  eventKeys?: readonly string[]
}

const createReplaceLatestBatch = (
  key: string,
  values: readonly {
    id: string
    before: number
    after: number
  }[],
  baseOptions: UpdateTransactionEvent['options'] = {}
): readonly UpdateTransactionEvent[] => {
  const options = {
    ...baseOptions,
    history: {
      mode: 'replace-latest',
      key
    }
  } satisfies UpdateTransactionEvent['options'] & ReplaceLatestHistoryOptions
  const candidateEvents = values.map(({ id, before, after }) => ({
    ...createUpdateEvent(id, options, before, after),
    ...(options.shared ? { canonicalEvidence: { orderedIds: [id] } } : {})
  }))
  const historyCandidate: ReplaceLatestHistoryCandidate = {
    key,
    events: candidateEvents,
    eventKeys: values.map(({ id }) => id)
  }

  return candidateEvents.map((event, index) =>
    index === 0
      ? ({
          ...event,
          historyCandidate
        } as UpdateTransactionEvent & {
          historyCandidate: ReplaceLatestHistoryCandidate
        })
      : event
  )
}

const createOwnerIssuedReplaceLatestBatch = (
  key: string,
  payload: Readonly<Record<string, unknown>>
): readonly UpdateTransactionEvent[] => {
  const options = {
    history: {
      mode: 'replace-latest',
      key
    }
  } satisfies UpdateTransactionEvent['options'] & ReplaceLatestHistoryOptions
  const event: UpdateTransactionEvent = {
    type: TransactionEventTypes.UPDATE_TRANSACTION,
    eventName: EventTypes.UPDATE_PROPERTY,
    payload,
    options
  }
  const historyCandidate: ReplaceLatestHistoryCandidate = {
    key,
    events: [event],
    eventKeys: [String(payload.id)]
  }

  return [{ ...event, historyCandidate }]
}

const createOwnerKeyedReplaceLatestBatch = (
  key: string,
  values: readonly {
    eventKey: string
    id: string
    before: number
    after: number
  }[]
): readonly UpdateTransactionEvent[] => {
  const options = {
    history: {
      mode: 'replace-latest',
      key
    }
  } satisfies UpdateTransactionEvent['options'] & ReplaceLatestHistoryOptions
  const candidateEvents = values.map(({ id, before, after }) =>
    createUpdateEvent(id, options, before, after)
  )
  const historyCandidate: ReplaceLatestHistoryCandidate = {
    key,
    events: candidateEvents,
    eventKeys: values.map(({ eventKey }) => eventKey)
  }

  return candidateEvents.map((event, index) =>
    index === 0 ? { ...event, historyCandidate } : event
  )
}

describe('Factory journal-backed action history', () => {
  const verifyNoopHistoryDelivery = async (
    mode: 'synchronous' | 'progressive'
  ) => {
    const factory = new Factory()
    const publications: SharedPublication[] = []

    factory.subscribeToSharedPublication((publication) =>
      publications.push(publication)
    )
    factory.registerSharedDataChannel(
      SharedDataChannelNames.SCENE_TREE,
      new LocalSharedDataChannel()
    )

    const publicationDeliveries = (publication: SharedPublication) =>
      publication.slices.flatMap(({ batches }) =>
        batches.flatMap(({ deliveries }) => deliveries)
      )

    factory.registerSharedDataChannel(
      SharedDataChannelNames.SELECTION,
      new LocalSharedDataChannel()
    )
    const values = new Map([
      ['document', 1],
      ['selection', 0]
    ])

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        const { id, after } = (
          event as AllEvent & {
            payload: { id: string; after: number }
          }
        ).payload

        if (values.get(id) === after) {
          return false
        }

        values.set(id, after)

        return true
      }
    )
    factory.startTransaction()
    factory.updateTransaction(
      createUpdateEvent('document', {
        shared: SharedDataChannelNames.SCENE_TREE,
        sharedDelivery: 'immediate'
      })
    )
    factory.updateTransaction({
      ...createUpdateEvent('selection'),
      options: {
        shared: SharedDataChannelNames.SELECTION,
        sharedDelivery: 'immediate'
      }
    })
    await Promise.resolve()
    factory.endTransaction()
    expect(factory.getUndoHistoryDepth()).toBe(1)
    publications.length = 0

    const replay = async (direction: 'undo' | 'redo') => {
      if (mode === 'synchronous') {
        factory[direction]()
      } else {
        factory.startTransaction()
        const owner = factory.getTransactionOwner()

        if (direction === 'undo') {
          await owner.undoProgressively(async () => undefined)
        } else {
          await owner.redoProgressively(async () => undefined)
        }

        factory.endTransaction()
      }

      await Promise.resolve()
    }

    await replay('undo')
    expect(values.get('document')).toBe(0)
    expect(
      publications.flatMap(publicationDeliveries).map(({ payload }) => payload)
    ).toEqual([
      expect.objectContaining({ id: 'selection', after: 0 }),
      expect.objectContaining({ id: 'document', after: 0 })
    ])
    expect(factory.getUndoHistoryDepth()).toBe(0)
    publications.length = 0
    // A later non-history selection change can make Redo's selection a no-op too.
    values.set('selection', 1)
    await replay('redo')
    expect(values.get('document')).toBe(1)
    expect(
      publications.flatMap(publicationDeliveries).map(({ payload }) => payload)
    ).toEqual([
      expect.objectContaining({ id: 'document', after: 1 }),
      expect.objectContaining({ id: 'selection', after: 1 })
    ])
    expect(factory.getUndoHistoryDepth()).toBe(1)
  }

  it('settles retained publication evidence after a successful no-op owner during synchronous history', () =>
    verifyNoopHistoryDelivery('synchronous'))

  it('settles retained publication evidence after a successful no-op owner during progressive history', () =>
    verifyNoopHistoryDelivery('progressive'))

  it('restores only changed owners after a no-op sibling and failed shared replay, then retries', async () => {
    const factory = new Factory()

    factory.registerSharedDataChannel(
      SharedDataChannelNames.SCENE_TREE,
      new LocalSharedDataChannel()
    )
    const publications: SharedPublication[] = []

    factory.subscribeToSharedPublication((publication) =>
      publications.push(publication)
    )
    const values = new Map([
      ['first', 1],
      ['second', 1],
      ['unchanged', 0]
    ])
    const applied: string[] = []
    let fail = true

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event, mode) => {
        const { id, after } = (
          event as AllEvent & { payload: { id: string; after: number } }
        ).payload

        if (fail && mode === 'undo' && id === 'first') {
          throw new Error('Owner refused replay')
        }

        if (values.get(id) === after) {
          return false
        }

        values.set(id, after)
        applied.push(`${mode}:${id}:${after}`)

        return true
      }
    )
    factory.startTransaction()
    for (const id of ['first', 'second', 'unchanged']) {
      factory.updateTransaction(
        createUpdateEvent(id, {
          shared: SharedDataChannelNames.SCENE_TREE,
          sharedDelivery: 'immediate'
        })
      )
    }

    await Promise.resolve()
    factory.endTransaction()
    publications.length = 0
    expect(() => factory.undo()).toThrow('Transaction rollback failed')
    expect([...values]).toEqual([
      ['first', 1],
      ['second', 1],
      ['unchanged', 0]
    ])
    expect(applied).toEqual(['undo:second:0', 'rollback:second:1'])
    expect(publications).toEqual([])
    expect(factory.getUndoHistoryDepth()).toBe(1)
    fail = false
    factory.undo()
    expect([...values]).toEqual([
      ['first', 0],
      ['second', 0],
      ['unchanged', 0]
    ])
    expect(factory.getUndoHistoryDepth()).toBe(0)
    expect(publications).toHaveLength(1)
    expect(publications[0]?.origin).toBe('undo')
  })

  it('records one owner batch as one Undo action and replays the whole action', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransactionBatch([
      createUpdateEvent('element-a'),
      createUpdateEvent('element-b')
    ])
    factory.endTransaction()

    expect(factory.getUndoHistoryDepth()).toBe(1)

    factory.undo()
    expect(
      replayed.map(
        (event) => (event as AllEvent & { payload: { id: string } }).payload.id
      )
    ).toEqual(['element-b', 'element-a'])
    expect(factory.getUndoHistoryDepth()).toBe(0)

    replayed.length = 0
    factory.redo()
    expect(
      replayed.map(
        (event) => (event as AllEvent & { payload: { id: string } }).payload.id
      )
    ).toEqual(['element-a', 'element-b'])
    expect(factory.getUndoHistoryDepth()).toBe(1)
  })

  it('keeps progressive delivery on a delivery-only handle and one history action', () => {
    const factory = new Factory()

    factory.registerSharedDataChannel(
      SharedDataChannelNames.SCENE_TREE,
      new LocalSharedDataChannel()
    )
    const publications: SharedPublication[] = []

    factory.subscribeToSharedPublication((publication) =>
      publications.push(publication)
    )

    factory.startTransaction()
    const controller = factory.getActiveStagedDeliveryController()
    const handle = factory.updateTransactionBatch([
      {
        ...createUpdateEvent('element-a', {
          shared: SharedDataChannelNames.SCENE_TREE
        }),
        canonicalEvidence: {
          orderedIds: ['element-a']
        }
      }
    ])

    expect(controller).not.toBeNull()
    expect(handle).not.toBeNull()
    expect(handle).not.toHaveProperty('artifact')

    controller?.setDeliverySequence({
      mode: 'progressive',
      slices: [{ sliceId: 'slice-a', orderedIds: ['element-a'] }]
    })
    controller?.stageSlice('slice-a')
    factory.endTransaction()

    expect(publications).toHaveLength(1)
    expect(publications[0]?.slices[0]?.orderedIds).toEqual(['element-a'])
    expect(factory.getUndoHistoryDepth()).toBe(1)
    expect(factory.getActiveStagedDeliveryController()).toBeNull()
  })

  it('creates no history action for an empty or rolled-back transaction', () => {
    const factory = new Factory()

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      () => true
    )

    factory.startTransaction()
    factory.endTransaction()
    expect(factory.getUndoHistoryDepth()).toBe(0)

    factory.startTransaction()
    factory.updateTransaction(createUpdateEvent('rolled-back'))
    factory.endTransaction({ outcome: 'rollback' })
    expect(factory.getUndoHistoryDepth()).toBe(0)
  })

  it('rejects a stale delivery handle after its transaction settles', () => {
    const factory = new Factory()

    factory.startTransaction()
    const handle = factory.updateTransaction(createUpdateEvent('element-a'))

    factory.endTransaction()

    expect(() =>
      handle?.setDeliverySequence({
        mode: 'progressive',
        slices: [{ sliceId: 'slice-a', orderedIds: ['element-a'] }]
      })
    ).toThrow('Factory staged delivery controller is no longer active')
  })

  it('keeps update equivalent to a batch of one', () => {
    const singleFactory = new Factory()
    const batchFactory = new Factory()

    singleFactory.startTransaction()
    singleFactory.updateTransaction(createUpdateEvent('element-a'))
    singleFactory.endTransaction()

    batchFactory.startTransaction()
    batchFactory.updateTransactionBatch([createUpdateEvent('element-a')])
    batchFactory.endTransaction()

    expect(singleFactory.getUndoHistoryDepth()).toBe(1)
    expect(batchFactory.getUndoHistoryDepth()).toBe(1)
  })

  it('replaces one staged gesture History bundle and replays only its first-before/latest-after values', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransactionBatch(
      createReplaceLatestBatch('move-session', [
        { id: 'element-a:x', before: 0, after: 10 },
        { id: 'element-b:x', before: 100, after: 110 }
      ])
    )
    factory.updateTransactionBatch(
      createReplaceLatestBatch('move-session', [
        { id: 'element-a:x', before: 10, after: 25 },
        { id: 'element-b:x', before: 110, after: 125 }
      ])
    )
    factory.endTransaction()

    expect(factory.getUndoHistoryDepth()).toBe(1)

    factory.undo()
    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-b:x', before: 125, after: 100 },
      { id: 'element-a:x', before: 25, after: 0 }
    ])

    replayed.length = 0
    factory.redo()
    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-a:x', before: 0, after: 25 },
      { id: 'element-b:x', before: 100, after: 125 }
    ])
  })

  it('trusts changing owner payload metadata in a replace-latest candidate', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransactionBatch(
      createOwnerIssuedReplaceLatestBatch('owner-session', {
        id: 'element-a:x',
        before: 0,
        after: 10,
        ownerRevision: 1
      })
    )
    factory.updateTransactionBatch(
      createOwnerIssuedReplaceLatestBatch('owner-session', {
        id: 'element-a:x',
        before: 10,
        after: 25,
        ownerRevision: 2
      })
    )
    factory.endTransaction()

    factory.undo()
    expect(replayed[0]).toMatchObject({
      payload: {
        id: 'element-a:x',
        before: 25,
        after: 0,
        ownerRevision: 2
      }
    })
  })

  it('keeps replace-latest options without an owner candidate as ordinary History', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )
    const options = {
      history: {
        mode: 'replace-latest',
        key: 'owner-pass-through'
      }
    } satisfies UpdateTransactionEvent['options'] & ReplaceLatestHistoryOptions

    factory.startTransaction()
    factory.updateTransaction(createUpdateEvent('element-a:x', options, 0, 10))
    factory.updateTransaction(createUpdateEvent('element-a:x', options, 10, 25))
    factory.endTransaction()

    factory.undo()
    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-a:x', before: 25, after: 10 },
      { id: 'element-a:x', before: 10, after: 0 }
    ])
  })

  it('keeps earlier option-only owner events before later candidate staging', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )
    const options = {
      history: {
        mode: 'replace-latest',
        key: 'owner-mixed-session'
      }
    } satisfies UpdateTransactionEvent['options'] & ReplaceLatestHistoryOptions

    factory.startTransaction()
    factory.updateTransaction(createUpdateEvent('element-a:x', options, 0, 10))
    factory.updateTransactionBatch(
      createReplaceLatestBatch('owner-mixed-session', [
        { id: 'element-a:x', before: 10, after: 25 }
      ])
    )
    factory.updateTransactionBatch(
      createReplaceLatestBatch('owner-mixed-session', [
        { id: 'element-a:x', before: 25, after: 40 }
      ])
    )
    factory.endTransaction()

    factory.undo()
    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-a:x', before: 40, after: 10 },
      { id: 'element-a:x', before: 10, after: 0 }
    ])
  })

  it('retains the latest owner event per key when later candidate bundles omit unchanged fields', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransactionBatch(
      createOwnerKeyedReplaceLatestBatch('owner-sparse-session', [
        { eventKey: 'x', id: 'element-a:x', before: 0, after: 10 },
        { eventKey: 'y', id: 'element-a:y', before: 100, after: 110 },
        { eventKey: 'z', id: 'element-a:z', before: 200, after: 210 }
      ])
    )
    factory.updateTransactionBatch(
      createOwnerKeyedReplaceLatestBatch('owner-sparse-session', [
        { eventKey: 'x', id: 'element-a:x', before: 10, after: 25 },
        { eventKey: 'z', id: 'element-a:z', before: 210, after: 240 }
      ])
    )
    factory.endTransaction()

    factory.undo()
    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-a:z', before: 240, after: 200 },
      { id: 'element-a:y', before: 110, after: 100 },
      { id: 'element-a:x', before: 25, after: 0 }
    ])
  })

  it('keeps ordinary History append-only when replace-latest is absent', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransaction(
      createUpdateEvent('element-a:x', undefined, 0, 10)
    )
    factory.updateTransaction(
      createUpdateEvent('element-a:x', undefined, 10, 25)
    )
    factory.endTransaction()
    factory.undo()

    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-a:x', before: 25, after: 10 },
      { id: 'element-a:x', before: 10, after: 0 }
    ])
  })

  it('keeps an ordinary final normalization ordered after one staged gesture bundle', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransactionBatch(
      createReplaceLatestBatch('move-session', [
        { id: 'element-a:x', before: 0, after: 10 },
        { id: 'element-a:y', before: 0, after: 20 }
      ])
    )
    factory.updateTransactionBatch(
      createReplaceLatestBatch('move-session', [
        { id: 'element-a:x', before: 10, after: 25 },
        { id: 'element-a:y', before: 20, after: 35 }
      ])
    )
    factory.updateTransaction(
      createUpdateEvent('group-normalization', undefined, 1, 2)
    )
    factory.endTransaction()
    factory.undo()

    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'group-normalization', before: 2, after: 1 },
      { id: 'element-a:y', before: 35, after: 0 },
      { id: 'element-a:x', before: 25, after: 0 }
    ])
  })

  it('rolls back every applied staged sample without creating History', () => {
    const factory = new Factory()
    const replayed: AllEvent[] = []

    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      (event) => {
        replayed.push(event)

        return true
      }
    )

    factory.startTransaction()
    factory.updateTransactionBatch(
      createReplaceLatestBatch('move-session', [
        { id: 'element-a:x', before: 0, after: 10 }
      ])
    )
    factory.updateTransactionBatch(
      createReplaceLatestBatch('move-session', [
        { id: 'element-a:x', before: 10, after: 25 }
      ])
    )
    factory.endTransaction({ outcome: 'rollback' })

    expect(
      replayed.map(
        (event) =>
          (
            event as AllEvent & {
              payload: { id: string; before: number; after: number }
            }
          ).payload
      )
    ).toEqual([
      { id: 'element-a:x', before: 25, after: 10 },
      { id: 'element-a:x', before: 10, after: 0 }
    ])
    expect(factory.getUndoHistoryDepth()).toBe(0)
  })

  it('keeps staging metadata local and publishes one final-to-initial shared Undo bundle', async () => {
    const factory = new Factory()

    factory.registerSharedDataChannel(
      SharedDataChannelNames.PROPS,
      new LocalSharedDataChannel()
    )
    factory.registerTransactionReplayHandler(
      EventTypes.UPDATE_PROPERTY,
      () => true
    )
    const publications: SharedPublication[] = []

    factory.subscribeToSharedPublication((publication) =>
      publications.push(publication)
    )
    const options = {
      shared: SharedDataChannelNames.PROPS,
      sharedDelivery: 'immediate'
    } as const

    factory.startTransaction()
    factory.updateTransactionBatch(
      createReplaceLatestBatch(
        'move-session',
        [
          { id: 'element-a:x', before: 0, after: 10 },
          { id: 'element-a:y', before: 0, after: 20 }
        ],
        options
      )
    )
    factory.updateTransactionBatch(
      createReplaceLatestBatch(
        'move-session',
        [
          { id: 'element-a:x', before: 10, after: 25 },
          { id: 'element-a:y', before: 20, after: 35 }
        ],
        options
      )
    )
    await Promise.resolve()
    factory.endTransaction()

    expect(JSON.stringify(publications)).not.toContain('replace-latest')
    expect(JSON.stringify(publications)).not.toContain('move-session')
    publications.length = 0

    factory.undo()
    await Promise.resolve()

    expect(publications).toHaveLength(1)
    expect(publications[0]).toMatchObject({ origin: 'undo' })
    expect(
      publications[0]?.slices
        .flatMap(({ batches }) => batches)
        .flatMap(({ deliveries }) => deliveries)
        .map(({ payload }) => payload)
    ).toEqual([
      expect.objectContaining({
        id: 'element-a:y',
        before: 35,
        after: 0
      }),
      expect.objectContaining({
        id: 'element-a:x',
        before: 25,
        after: 0
      })
    ])
  })
})

it('uses complete replacement-stage coverage without revisiting every historical index', () => {
  const transact = new DataTransact()

  transact.start()
  for (let i = 0; i < 4; i++) {
    transact.updateBatch(
      createReplaceLatestBatch('move', [{ id: 'x', before: i, after: i + 1 }])
    )
  }

  const { journal, replaceLatestHistoryStages } = transact as unknown as {
    journal: { historyStaged: boolean }[]
    replaceLatestHistoryStages: Map<string, { entryCount: number }>
  }

  expect(replaceLatestHistoryStages.get('move')?.entryCount).toBe(4)
  const lookups = vi.fn(() => true)

  for (const entry of journal) {
    expect(entry.historyStaged).toBe(true)
    Object.defineProperty(entry, 'historyStaged', { get: lookups })
  }

  transact.end()
  expect(lookups).not.toHaveBeenCalled()
})

it('retains every immediate field but indexes replace-latest history only by distinct keys', () => {
  const publish = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact({ pushBatchToSharedChannel: publish })
  const owner = transaction as unknown as {
    journal: { options: object; inverseEvents: AllEvent[] }[]
    replaceLatestHistoryStages: Map<
      string,
      {
        entryCount: number
        firstEventsByKey: Map<string, unknown>
        latestEventsByKey: Map<string, unknown>
      }
    >
  }

  transaction.start()
  const ids = ['member:x', 'member:y', 'member:z']

  for (let step = 0; step < 32; step++) {
    const batch = createReplaceLatestBatch(
      'move',
      ids.map((id) => ({ id, before: step, after: step + 1 })),
      {
        shared: SharedDataChannelNames.PROPS,
        sharedDelivery: 'immediate'
      }
    )

    transaction.updateBatch(batch)
    expect(
      publish.mock.calls[step][1].map(({ id }: { id: string }) => id)
    ).toEqual(ids)
  }

  const stage = owner.replaceLatestHistoryStages.get('move')

  if (!stage) {
    throw new Error('Missing replacement history stage')
  }

  expect(owner.journal).toHaveLength(96)
  expect(stage.entryCount).toBe(96)
  expect(stage.firstEventsByKey.size).toBe(3)
  expect(stage.latestEventsByKey.size).toBe(3)
  expect(
    Object.values(stage).some((value) => value instanceof Set && value.size > 3)
  ).toBe(false)
  expect(new Set(owner.journal.map((entry) => entry.options)).size).toBe(32)
  for (const [index, entry] of owner.journal.entries()) {
    const step = Math.floor(index / 3)

    expect(entry.inverseEvents).toMatchObject([
      { payload: { id: ids[index % 3], before: step + 1, after: step } }
    ])
  }

  transaction.end()
  expect(publish).toHaveBeenCalledTimes(32)
})

it('promotes only earlier deferred entries when the same policy occurs on either side of the frontier', () => {
  const publish = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact({ pushBatchToSharedChannel: publish })
  const deferred = { shared: SharedDataChannelNames.PROPS }
  const immediate = { ...deferred, sharedDelivery: 'immediate' as const }

  transaction.start()
  transaction.updateBatch([
    createUpdateEvent('a', deferred),
    createUpdateEvent('b', immediate),
    createUpdateEvent('c', deferred)
  ])
  expect(
    publish.mock.calls.flatMap((call) => call[1]).map(({ id }) => id)
  ).toEqual(['a', 'b'])
  transaction.end()
  expect(
    publish.mock.calls.flatMap((call) => call[1]).map(({ id }) => id)
  ).toEqual(['a', 'b', 'c'])
})

it('reuses ordered history keys between consecutive deliveries and admits reordered fields', () => {
  const transmit = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact({ pushBatchToSharedChannel: transmit })
  const owner = transaction as unknown as {
    replaceLatestHistoryStages: Map<
      string,
      { firstEventsByKey: Map<string, unknown> }
    >
  }

  const move = (ids: string[], step: number) =>
    transaction.updateBatch(
      createReplaceLatestBatch(
        'placement',
        ids.map((id) => ({ id, before: step, after: step + 1 })),
        { shared: SharedDataChannelNames.PROPS, sharedDelivery: 'immediate' }
      )
    )

  transaction.start()
  move(['a', 'b', 'c'], 0)
  const stage = owner.replaceLatestHistoryStages.get('placement')

  if (!stage) {
    throw new Error('Missing staged history')
  }

  const search = vi.spyOn(stage.firstEventsByKey, 'has')
  const origin = vi.spyOn(
    transaction as unknown as { transactionOrigin(): string },
    'transactionOrigin'
  )

  move(['a', 'b', 'c'], 1)
  const smallCount = origin.mock.calls.length
  const repeats = search.mock.calls.length

  origin.mockClear()
  move(
    Array.from({ length: 128 }, (_, i) => 'b' + i),
    1
  )
  const largeCount = origin.mock.calls.length

  move(['b', 'a', 'c'], 2)
  expect(transmit).toHaveBeenCalledTimes(4)
  expect(stage.firstEventsByKey.size).toBe(131)
  transaction.end()
  expect(largeCount).toBe(smallCount)
  expect(repeats).toBe(0)
})

const policy = {
  shared: SharedDataChannelNames.PROPS,
  sharedDelivery: 'immediate'
} as const

it('resolves one built-in field policy for an immediate owner batch and keeps each inverse and occurrence', () => {
  const publish = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact({ pushBatchToSharedChannel: publish })
  const owner = transaction as unknown as {
    inverters: Map<string, unknown>
    journal: { inverseEvents: AllEvent[] }[]
  }
  const has = vi.spyOn(owner.inverters, 'has')
  const changes = Array.from({ length: 128 }, (_, i) => ({
    id: 'id-' + i,
    before: i,
    after: i + 3
  }))
  const events = createReplaceLatestBatch('placement', changes, policy)

  transaction.start()
  has.mockClear()
  transaction.updateBatch(events)
  const resolved = has.mock.calls.length

  expect(publish).toHaveBeenCalledTimes(1)
  expect(publish.mock.calls[0][1]).toMatchObject(changes)
  expect(owner.journal).toHaveLength(changes.length)
  for (const [index, entry] of owner.journal.entries()) {
    expect(entry.inverseEvents).toMatchObject([
      { payload: { before: index + 3, after: index } }
    ])
  }

  transaction.end()
  expect(resolved).toBeLessThanOrEqual(2)
})

it('does not publish a valid prefix when the last immediate field has invalid canonical evidence', () => {
  const publish = vi.fn().mockReturnValue(true)
  const transaction = new DataTransact({ pushBatchToSharedChannel: publish })
  const events = createReplaceLatestBatch(
    'placement',
    [
      { id: 'a', before: 0, after: 1 },
      { id: 'b', before: 0, after: 1 }
    ],
    policy
  )

  transaction.start()
  expect(() =>
    transaction.updateBatch([
      events[0],
      { ...events[1], canonicalEvidence: { orderedIds: [''] } }
    ])
  ).toThrow(/empty canonical ordered id/)
  expect(publish).not.toHaveBeenCalled()
  expect(
    (transaction as unknown as { journal: unknown[] }).journal
  ).toHaveLength(0)
})
