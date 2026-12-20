// @vitest-environment node
import { requiredString } from '../../__tests__/assert-result'
import {
  createAiInvoker,
  createAiToolContract,
  createAiToolMiddleware
} from '@asyra/ai-agent-runtime'
import { createDocumentContextAction } from '../../ai/context-action'
import { operationContractIssue } from '@asyra/ai-agent-runtime/schema'
import { designActionOutcome } from '../../ai/tool-contract'
import recordedQuery from '../../../server/__tests__/fixtures/recorded-101/context-query-20261019.json'
import { describe, expect, it, vi } from 'vitest'
vi.mock('../../contexts', () => ({ default: {} }))
import { createRetainedDesignContext } from '../retained-design-context'

const fixture = (maxBytes?: number) => {
  let change!: () => void
  let workspace = 'workspace'
  let ids = ['a', 'b', 'c']
  const source = {
    getCurrentWorkspaceId: () => workspace,

    getSelectedElementIds: () => ids,

    getElementChildren: () => ({
      available: true,
      elementIds: ids,
      total: ids.length,
      nextOffset: null
    }),

    getElementIdsInBounds: vi.fn(() => ids),
    getElementMetadata: vi.fn((id: string) => ({
      name: id,
      type: 'rectangle',
      parentId: 'workspace',
      lock: false
    })),
    getElementComputedData: vi.fn((id: string) => ({
      x: id.charCodeAt(0),
      y: 0
    }))
  }
  const stop = vi.fn()
  const store = createRetainedDesignContext(
    source,
    (listener) => {
      change = listener

      return stop
    },
    { maxBytes }
  )
  const query = {
    scope: 'region' as const,
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    fields: ['x']
  }

  return {
    store,
    source,
    query,
    stop,

    change: () => change(),

    enter: () => {
      ids = [...ids, 'd']
      change()
    },

    replace: () => {
      workspace = 'other'
    }
  }
}

const fillByteBudget = <T>(read: (index: number) => T): T[] => {
  const values: T[] = []

  for (let index = 0; index < 100; index++) {
    try {
      values.push(read(index))
    } catch (error) {
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toMatch(/capacity/)
      expect(values.length).toBeGreaterThan(0)

      return values
    }
  }

  throw new Error('Expected bounded byte pressure')
}

describe('retained current document queries', () => {
  it('selects once and serves stable pages and explicit columns without repeated property reads', () => {
    const { store, source, query } = fixture()
    const first = store.read({ ...query, limit: 1 })
    const second = store.read({ ...query, offset: 1, limit: 1 })

    expect(first).toMatchObject({
      observation: {
        candidateCount: 3,
        matchedCount: 3,
        metadataReadCount: 3,
        computedReadCount: 3
      }
    })
    expect(second).toMatchObject({
      observation: {
        candidateCount: 0,
        matchedCount: 3,
        metadataReadCount: 0,
        computedReadCount: 0
      }
    })
    expect(requiredString(second.snapshotId)).toBe(
      requiredString(first.snapshotId)
    )
    expect(second.elements[0].id).toBe('b')
    expect(source.getElementIdsInBounds).toHaveBeenCalledTimes(1)
    expect(source.getElementComputedData).toHaveBeenCalledTimes(3)
    expect(store.get(requiredString(first.snapshotId)).coordinateSpace).toBe(
      'parent-local'
    )
    store.dispose()
  })
  it.each(['change', 'enter', 'replace'] as const)(
    'rejects consumption after %s, including membership changes outside existing IDs',
    (operation) => {
      const item = fixture()
      const first = item.store.read(item.query)

      item[operation]()
      expect(() => item.store.get(requiredString(first.snapshotId))).toThrow(
        /stale/
      )
      item.store.dispose()
    }
  )
  it('releases references and bounds stored data without silently reselecting', () => {
    const { store, query, source, stop } = fixture()
    const first = store.read(query)

    store.release(requiredString(first.snapshotId))
    expect(() => store.get(requiredString(first.snapshotId))).toThrow(/missing/)
    expect(source.getElementIdsInBounds).toHaveBeenCalledTimes(1)
    store.dispose()
    expect(stop).toHaveBeenCalledTimes(1)
    const tiny = fixture(1)

    expect(() => tiny.store.read(tiny.query)).toThrow(/capacity/)
    tiny.store.dispose()
  })
})

it('reads only the requested retained page rather than revisiting every row', () => {
  const { store, query } = fixture()
  const first = store.read(query)
  let visits = 0

  for (const row of store.get(requiredString(first.snapshotId)).result
    .elements) {
    const id = row.id

    Object.defineProperty(row, 'id', {
      get: () => {
        visits++

        return id
      },

      enumerable: true
    })
  }

  const page = store.read({
    scope: 'snapshot',
    snapshotId: requiredString(first.snapshotId),
    offset: 1,
    limit: 1
  })

  expect(page.elements.map((row) => row.id)).toEqual(['b'])
  expect(visits).toBe(1)
  store.dispose()
})

it('returns an opaque reference without materializing retained rows', () => {
  const { store, query } = fixture()
  const first = store.read(query)

  for (const row of store.get(requiredString(first.snapshotId)).result
    .elements) {
    Object.defineProperty(row, 'id', {
      get: () => {
        throw new Error('Unexpected row transfer')
      },

      enumerable: true
    })
  }

  expect(
    store.read({
      scope: 'snapshot',
      snapshotId: requiredString(first.snapshotId),
      delivery: 'reference'
    })
  ).toMatchObject({
    snapshotId: requiredString(first.snapshotId),
    total: 3,
    elements: [],
    elementIds: []
  })
  store.dispose()
})

it('refuses new retained handoffs under pressure instead of evicting accepted consumers', () => {
  const { store, source } = fixture(4000)
  const controller = new AbortController()
  const receipts = fillByteBudget((index) =>
    store.read(
      {
        scope: 'ids',
        elementIds: [String(index)],
        fields: ['x'],
        delivery: 'reference'
      },
      controller.signal
    )
  )

  expect(() =>
    store.read(
      { scope: 'ids', elementIds: ['ninth'], delivery: 'reference' },
      controller.signal
    )
  ).toThrow(/capacity/)
  for (const receipt of receipts) {
    expect(
      store.get(requiredString(receipt.snapshotId)).orderedIds
    ).toHaveLength(1)
  }

  const firstLease = receipts[0].leaseId

  if (!firstLease) {
    throw new Error('Expected leased receipt')
  }

  store.releaseLease(firstLease)
  expect(() =>
    store.read(
      { scope: 'ids', elementIds: ['ninth'], delivery: 'reference' },
      controller.signal
    )
  ).not.toThrow()
  controller.abort()
  expect(() =>
    store.read({ scope: 'ids', elementIds: ['after'], delivery: 'reference' })
  ).not.toThrow()
  expect(source.getElementComputedData).toHaveBeenCalledTimes(
    receipts.length + 1
  )
  store.dispose()
})

it('releases request leases on settlement but still rejects stale values', () => {
  const { store, change } = fixture()
  const signal = new AbortController().signal
  const receipt = store.read(
    { scope: 'ids', elementIds: ['a'], delivery: 'reference' },
    signal
  )

  change()
  expect(() => store.get(requiredString(receipt.snapshotId))).toThrow(/stale/)
  store.releaseFor(signal)
  expect(() =>
    store.get(requiredString(receipt.snapshotId), receipt.leaseId)
  ).toThrow(/lease/)
  store.dispose()
})

it('can explicitly release a stale lease without returning a newly invalid consumer handle', () => {
  const { store, query, change } = fixture()
  const receipt = store.read({ ...query, delivery: 'reference' })

  change()
  expect(
    store.read({
      scope: 'snapshot',
      snapshotId: requiredString(receipt.snapshotId),
      release: true
    })
  ).toMatchObject({ available: true, released: true })
  expect(() =>
    store.get(requiredString(receipt.snapshotId), receipt.leaseId)
  ).toThrow(/lease/)
  store.dispose()
})

it('rejects another request reading, releasing or consuming a same-workspace snapshot', () => {
  const { store, query } = fixture()
  const first = new AbortController().signal,
    second = new AbortController().signal
  const receipt = store.read({ ...query, delivery: 'reference' }, first)

  expect(() =>
    store.read(
      { scope: 'snapshot', snapshotId: requiredString(receipt.snapshotId) },
      second
    )
  ).toThrow('request')
  expect(() =>
    store.read(
      {
        scope: 'snapshot',
        snapshotId: requiredString(receipt.snapshotId),
        release: true
      },
      second
    )
  ).toThrow('request')
  expect(() =>
    store.get(requiredString(receipt.snapshotId), receipt.leaseId, second)
  ).toThrow('request')
  expect(
    store.get(requiredString(receipt.snapshotId), receipt.leaseId, first)
      .orderedIds
  ).toHaveLength(3)
  const independent = store.read({ ...query, delivery: 'reference' }, second)

  expect(requiredString(independent.snapshotId)).not.toBe(
    requiredString(receipt.snapshotId)
  )
  expect(
    store.read({ ...query, delivery: 'reference' }, first).snapshotId
  ).toBe(requiredString(receipt.snapshotId))
  store.releaseFor(first)
  expect(() => store.get(requiredString(receipt.snapshotId))).toThrow('missing')
  expect(
    store.get(
      requiredString(independent.snapshotId),
      independent.leaseId,
      second
    ).orderedIds
  ).toHaveLength(3)
  store.dispose()
})

it('checks request identity before releasing an individual lease', () => {
  const { store, query } = fixture()
  const first = new AbortController().signal,
    second = new AbortController().signal
  const receipt = store.read({ ...query, delivery: 'reference' }, first)

  if (!receipt.leaseId) {
    throw new Error('Expected a retained lease')
  }

  expect(() =>
    store.releaseLease(requiredString(receipt.leaseId), second)
  ).toThrow('request')
  expect(
    store.get(requiredString(receipt.snapshotId), receipt.leaseId, first)
      .orderedIds
  ).toHaveLength(3)
  store.releaseLease(requiredString(receipt.leaseId), first)
  expect(() =>
    store.get(requiredString(receipt.snapshotId), receipt.leaseId, first)
  ).toThrow('lease')
  store.dispose()
})

it.each(['page', 'columns'] as const)(
  'keeps delivered %s snapshots pinned instead of evicting future consumers',
  (delivery) => {
    const { store, source } = fixture(4000)
    const signal = new AbortController().signal
    const receipts = fillByteBudget((index) =>
      store.read(
        {
          scope: 'ids',
          elementIds: [String(index)],
          fields: ['x'],
          delivery
        },
        signal
      )
    )

    expect(() =>
      store.read({ scope: 'ids', elementIds: ['new'], delivery }, signal)
    ).toThrow(/capacity/)
    for (const receipt of receipts) {
      expect(receipt.leaseId).toEqual(expect.any(String))
      expect(
        store.get(requiredString(receipt.snapshotId), receipt.leaseId, signal)
          .orderedIds
      ).toHaveLength(1)
    }

    expect(source.getElementComputedData).toHaveBeenCalledTimes(
      receipts.length + 1
    )
    store.read(
      {
        scope: 'snapshot',
        snapshotId: requiredString(receipts[0].snapshotId),
        release: true
      },
      signal
    )
    expect(() =>
      store.read({ scope: 'ids', elementIds: ['new'], delivery }, signal)
    ).not.toThrow()
    store.releaseFor(signal)
    for (const receipt of receipts) {
      expect(() => store.get(requiredString(receipt.snapshotId))).toThrow(
        /missing/
      )
    }

    store.dispose()
  }
)

it('refines 2736 retained candidates to 24 targets without another spatial query or row transfer', () => {
  const { store, source, query, change } = fixture()
  const ids = Array.from({ length: 2736 }, (_, index) => `part-${index}`)

  source.getElementIdsInBounds.mockReturnValue(ids)
  source.getElementMetadata.mockImplementation((id) => ({
    name: `crown-${Number(id.slice(5)) < 24 ? 'roof' : 'window'}-edge`,
    type: 'rectangle',
    parentId: 'workspace',
    lock: false
  }))
  const request = new AbortController()
  const first = store.read({ ...query, delivery: 'reference' }, request.signal)

  source.getElementMetadata.mockClear()
  source.getElementComputedData.mockClear()
  const refine = {
    scope: 'snapshot' as const,
    snapshotId: requiredString(first.snapshotId),
    filter: { name: { prefix: 'crown-roof', suffix: '-edge' } },
    expectedCount: 24,
    delivery: 'reference' as const
  }
  const result = store.read(refine, request.signal)

  expect(result).toMatchObject({
    total: 24,
    elements: [],
    elementIds: [],
    observation: {
      selectionExecutions: 0,
      refinementExecutions: 1,
      candidateCount: 2736
    }
  })
  expect(store.get(requiredString(result.snapshotId)).orderedIds).toEqual(
    ids.slice(0, 24)
  )
  expect(source.getElementIdsInBounds).toHaveBeenCalledTimes(1)
  expect(source.getElementMetadata).toHaveBeenCalledTimes(2736)
  expect(source.getElementComputedData).not.toHaveBeenCalled()
  const again = store.read(refine, request.signal)

  expect(requiredString(again.snapshotId)).toBe(
    requiredString(result.snapshotId)
  )
  expect(again.observation).toMatchObject({
    refinementExecutions: 0,
    metadataReadCount: 0
  })
  expect(source.getElementMetadata).toHaveBeenCalledTimes(2736)
  expect(() =>
    store.read({ ...refine, expectedCount: 25 }, request.signal)
  ).toThrow(/count/i)
  expect(() => store.read(refine, new AbortController().signal)).toThrow(
    /another request/
  )
  const empty = store.read(
    { ...refine, filter: { name: { equals: 'missing' } }, expectedCount: 0 },
    request.signal
  )

  expect(store.get(requiredString(empty.snapshotId)).orderedIds).toEqual([])
  store.release(requiredString(first.snapshotId))
  expect(
    store
      .read(
        {
          scope: 'snapshot',
          snapshotId: requiredString(result.snapshotId),
          delivery: 'page',
          limit: 2
        },
        request.signal
      )
      .elements.map((row) => row.id)
  ).toEqual(ids.slice(0, 2))
  change()
  expect(() => store.get(requiredString(result.snapshotId))).toThrow(/stale/)
  store.dispose()
})

it('serves transient region IDs without reserving capacity or changing borrowed pins', () => {
  const { store, source } = fixture(4000)
  const signal = new AbortController().signal
  const query = {
    scope: 'region' as const,
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    result: 'ids' as const,
    allMatches: true
  }
  const retained = fillByteBudget((x) =>
    store.read(
      { ...query, bounds: { ...query.bounds, x }, delivery: 'reference' },
      signal
    )
  )
  const reads = source.getElementIdsInBounds.mock.calls.length
  const borrowed = store.read({ ...query, delivery: 'transient' }, signal)

  expect(borrowed.elementIds).toEqual(['a', 'b', 'c'])
  expect(borrowed).not.toHaveProperty('snapshotId')
  expect(borrowed).not.toHaveProperty('leaseId')
  expect(source.getElementIdsInBounds).toHaveBeenCalledTimes(reads)
  for (let x = 100; x < 116; x++) {
    const result = store.read(
      { ...query, bounds: { ...query.bounds, x }, delivery: 'transient' },
      signal
    )

    expect(result.elementIds).toEqual(['a', 'b', 'c'])
    expect(result).not.toHaveProperty('snapshotId')
  }

  expect(source.getElementIdsInBounds).toHaveBeenCalledTimes(reads + 16)
  for (const snapshot of retained) {
    expect(
      store.get(requiredString(snapshot.snapshotId), snapshot.leaseId, signal)
        .orderedIds
    ).toEqual(['a', 'b', 'c'])
  }

  expect(() =>
    store.read({ ...query, bounds: { ...query.bounds, x: 99 } }, signal)
  ).toThrow(/capacity/)
  store.dispose()
})

it.each([
  { scope: 'selection' },
  {
    scope: 'region',
    bounds: { x: 0, y: 0, width: 1, height: 1 },
    result: 'elements',
    allMatches: true
  },
  {
    scope: 'region',
    bounds: { x: 0, y: 0, width: 1, height: 1 },
    result: 'ids'
  },
  { scope: 'snapshot', snapshotId: 'missing' }
])('rejects unsupported transient delivery before selection: %j', (query) => {
  const { store, source } = fixture()

  expect(() =>
    store.read({ ...query, delivery: 'transient' } as never)
  ).toThrow(/Transient/)
  expect(source.getElementIdsInBounds).not.toHaveBeenCalled()
  store.dispose()
})

it('does not publish transient values when cancellation occurs during the canonical read', () => {
  const { store, source } = fixture(4000)
  const controller = new AbortController()

  source.getElementIdsInBounds = vi.fn(() => {
    controller.abort()

    return ['a']
  })
  expect(() =>
    store.read(
      {
        scope: 'region',
        bounds: { x: 0, y: 0, width: 1, height: 1 },
        result: 'ids',
        allMatches: true,
        delivery: 'transient'
      },
      controller.signal
    )
  ).toThrow()
  store.dispose()
})

it('keeps receipt bytes bounded and query pins protected independently of receipt count', () => {
  const { store } = fixture(4000)
  const signal = new AbortController().signal
  const retained: string[] = []

  expect(() => {
    for (let i = 0; i < 50; i++) {
      retained.push(
        store.retainReceipt(['a'], { payload: 'x'.repeat(100) }, signal)
          .snapshotId
      )
    }
  }).toThrow(/capacity/)
  expect(retained.length).toBeGreaterThan(0)
  for (const snapshotId of retained) {
    expect(
      store.read({ scope: 'snapshot', snapshotId, delivery: 'receipt' }, signal)
    ).toMatchObject({
      current: true,
      receipt: { payload: 'x'.repeat(100) }
    })
  }

  store.releaseFor(signal)
  expect(() =>
    store.read(
      { scope: 'ids', elementIds: ['a'], delivery: 'reference' },
      signal
    )
  ).not.toThrow()
  store.dispose()
})

it('counts filtered structural targets as queries without copying mutation receipts', () => {
  const { store, source } = fixture(4000)
  const signal = new AbortController().signal
  const parent = store.retainReceipt(
    ['a', 'b', 'c'],
    { operation: 'group' },
    signal
  )

  const refine = (index: number) =>
    store.read(
      {
        scope: 'snapshot',
        snapshotId: requiredString(parent.snapshotId),
        filter: { name: { equals: `missing-${index}` } },
        delivery: 'reference'
      },
      signal
    )

  try {
    const results = fillByteBudget(refine)

    expect(() => refine(results.length)).toThrow(/capacity/)
    for (const result of results) {
      expect(store.get(requiredString(result.snapshotId)).orderedIds).toEqual(
        []
      )
      expect(() =>
        store.read(
          {
            scope: 'snapshot',
            snapshotId: requiredString(result.snapshotId),
            delivery: 'receipt'
          },
          signal
        )
      ).toThrow(/receipt unavailable/)
    }

    source.getElementMetadata.mockClear()
    expect(refine(0).snapshotId).toBe(requiredString(results[0].snapshotId))
    expect(source.getElementMetadata).not.toHaveBeenCalled()
    store.release(requiredString(results[0].snapshotId))
    expect(() => refine(results.length)).not.toThrow()
    expect(
      store.read(
        {
          scope: 'snapshot',
          snapshotId: requiredString(parent.snapshotId),
          delivery: 'receipt'
        },
        signal
      )
    ).toMatchObject({ receipt: { operation: 'group' } })
    expect(source.getElementIdsInBounds).not.toHaveBeenCalled()
    expect(source.getElementComputedData).not.toHaveBeenCalled()
  } finally {
    store.dispose()
  }
})

it('retains many small query handoffs within the byte budget without an entry quota', () => {
  const { store, source } = fixture()
  const signal = new AbortController().signal

  try {
    const results = Array.from({ length: 64 }, (_, index) =>
      store.read(
        {
          scope: 'ids',
          elementIds: [`small-${index}`],
          delivery: 'reference'
        },
        signal
      )
    )

    for (const [index, result] of results.entries()) {
      expect(
        store.get(requiredString(result.snapshotId), result.leaseId, signal)
          .orderedIds
      ).toEqual([`small-${index}`])
    }

    const reads = source.getElementMetadata.mock.calls.length

    expect(
      store.read(
        { scope: 'ids', elementIds: ['small-0'], delivery: 'reference' },
        signal
      ).snapshotId
    ).toBe(requiredString(results[0].snapshotId))
    expect(source.getElementMetadata).toHaveBeenCalledTimes(reads)
  } finally {
    store.dispose()
  }
})

it('recovers mixed-request byte pressure without releasing sibling pins or refreshing stale targets', () => {
  const { store, change } = fixture(4000)
  const first = new AbortController()
  const second = new AbortController()

  const read = (id: string, signal: AbortSignal) =>
    store.read(
      { scope: 'ids', elementIds: [id], delivery: 'reference' },
      signal
    )

  try {
    const sibling = read('sibling', second.signal)
    const historical = store.retainReceipt(
      ['a'],
      { operation: 'group' },
      second.signal
    )
    const crowded = fillByteBudget((index) =>
      read(`request-${index}`, first.signal)
    )

    expect(() => read('retry', second.signal)).toThrow(/capacity/)
    first.abort()
    const retry = read('retry', second.signal)

    expect(
      store.get(
        requiredString(sibling.snapshotId),
        sibling.leaseId,
        second.signal
      ).orderedIds
    ).toEqual(['sibling'])
    for (const item of crowded) {
      expect(() =>
        store.get(requiredString(item.snapshotId), item.leaseId)
      ).toThrow(/lease/)
    }

    store.releaseFor(first.signal)
    change()
    expect(() =>
      store.get(requiredString(retry.snapshotId), retry.leaseId, second.signal)
    ).toThrow(/stale/)
    expect(
      store.read(
        {
          scope: 'snapshot',
          snapshotId: requiredString(historical.snapshotId),
          delivery: 'receipt'
        },
        second.signal
      )
    ).toMatchObject({
      current: false,
      receipt: { operation: 'group' }
    })
    store.releaseFor(second.signal)
    const third = new AbortController()
    const current = read('retry', third.signal)

    expect(requiredString(current.snapshotId)).not.toBe(
      requiredString(retry.snapshotId)
    )
    expect(
      store.get(
        requiredString(current.snapshotId),
        current.leaseId,
        third.signal
      ).orderedIds
    ).toEqual(['retry'])
  } finally {
    store.dispose()
  }
})

it('pages immutable receipt text without repeated serialization or live query reads', () => {
  const { store, source, change } = fixture()
  const signal = new AbortController().signal
  const ids = Array.from({ length: 3584 }, (_, index) => `recorded-${index}`)
  let pageCount = 0
  const receipt = {
    status: 'complete',
    elementIds: ids,
    note: '漢字'.repeat(40000)
  }
  const serialize = vi.fn(() => ({ ...receipt }))
  const handle = store.retainReceipt(ids, { toJSON: serialize }, signal)

  expect(serialize).toHaveBeenCalledTimes(1)
  const chunks: string[] = []
  let offset: number | null = 0

  change()
  do {
    const page = store.read(
      {
        scope: 'snapshot',
        snapshotId: requiredString(handle.snapshotId),
        delivery: 'receipt',
        offset
      },
      signal
    ) as {
      current: boolean
      receiptPage: { text: string; nextOffset: number | null }
    }

    pageCount++
    expect(page.current).toBe(false)
    expect(
      new TextEncoder().encode(JSON.stringify(page)).byteLength
    ).toBeLessThan(66000)
    chunks.push(page.receiptPage.text)
    offset = page.receiptPage.nextOffset
  } while (offset !== null)

  expect(pageCount).toBeGreaterThan(1)
  expect(JSON.parse(chunks.join(''))).toEqual(receipt)
  expect(serialize).toHaveBeenCalledTimes(1)
  expect(source.getElementMetadata).not.toHaveBeenCalled()
  expect(() =>
    store.read(
      {
        scope: 'snapshot',
        snapshotId: requiredString(handle.snapshotId),
        delivery: 'receipt'
      },
      new AbortController().signal
    )
  ).toThrow(/request/)
  store.releaseFor(signal)
  expect(() =>
    store.read(
      {
        scope: 'snapshot',
        snapshotId: requiredString(handle.snapshotId),
        delivery: 'receipt'
      },
      signal
    )
  ).toThrow()
  store.dispose()
})

it.each(['reference', 'page', 'columns'] as const)(
  'separates consuming %s reads from later request and sibling leases',
  (delivery) => {
    const { store, source, query, change } = fixture()
    const controller = new AbortController()

    try {
      const first = store.read(
        { ...query, delivery },
        controller.signal,
        'consumer'
      )
      const request = store.read({ ...query, delivery }, controller.signal)
      const sibling = store.read(
        { ...query, delivery },
        controller.signal,
        'consumer'
      )

      expect(
        new Set([first.leaseId, request.leaseId, sibling.leaseId]).size
      ).toBe(3)
      expect(
        new Set([
          requiredString(first.snapshotId),
          requiredString(request.snapshotId),
          requiredString(sibling.snapshotId)
        ]).size
      ).toBe(1)
      expect(source.getElementComputedData).toHaveBeenCalledTimes(3)
      if (!first.leaseId) {
        throw new Error('Expected consuming lease')
      }

      store.releaseLease(requiredString(first.leaseId), controller.signal)
      expect(
        store.get(
          requiredString(request.snapshotId),
          request.leaseId,
          controller.signal
        ).orderedIds
      ).toEqual(['a', 'b', 'c'])
      expect(
        store.get(
          requiredString(sibling.snapshotId),
          sibling.leaseId,
          controller.signal
        ).orderedIds
      ).toEqual(['a', 'b', 'c'])
      expect(
        store.read({ ...query, delivery }, controller.signal).leaseId
      ).toBe(request.leaseId)
      change()
      expect(() =>
        store.get(
          requiredString(request.snapshotId),
          request.leaseId,
          controller.signal
        )
      ).toThrow(/stale/)
      expect(() =>
        store.get(
          requiredString(sibling.snapshotId),
          sibling.leaseId,
          controller.signal
        )
      ).toThrow(/stale/)
      const fresh = store.read({ ...query, delivery }, controller.signal)

      expect(requiredString(fresh.snapshotId)).not.toBe(
        requiredString(request.snapshotId)
      )
      expect(source.getElementComputedData).toHaveBeenCalledTimes(6)
      controller.abort()
      expect(() =>
        store.get(requiredString(fresh.snapshotId), fresh.leaseId)
      ).toThrow(/lease/)
    } finally {
      store.dispose()
    }
  }
)

it('isolates consuming refinement and receipt leases without rebuilding their sources', () => {
  const { store, source, query } = fixture()
  const signal = new AbortController().signal

  try {
    const original = store.read(query, signal)
    const refined = {
      scope: 'snapshot' as const,
      snapshotId: requiredString(original.snapshotId),
      filter: { name: { equals: 'a' } },
      delivery: 'reference' as const
    }
    const held = store.read(refined, signal)
    const consumed = store.read(refined, signal, 'consumer')

    expect(requiredString(consumed.snapshotId)).toBe(
      requiredString(held.snapshotId)
    )
    expect(consumed.observation).toMatchObject({
      refinementExecutions: 0,
      computedReadCount: 0
    })
    if (!consumed.leaseId) {
      throw new Error('Expected consuming lease')
    }

    store.releaseLease(requiredString(consumed.leaseId), signal)
    expect(
      store.get(requiredString(held.snapshotId), held.leaseId, signal)
        .orderedIds
    ).toEqual(['a'])
    const saved = store.retainReceipt(['a'], { status: 'complete' }, signal)
    const receiptInput = {
      scope: 'snapshot' as const,
      snapshotId: requiredString(saved.snapshotId),
      delivery: 'receipt' as const
    }
    const internal = store.read(receiptInput, signal, 'consumer')

    if (!internal.leaseId) {
      throw new Error('Expected consuming receipt lease')
    }

    store.releaseLease(requiredString(internal.leaseId), signal)
    const delivered = store.read(receiptInput, signal)

    expect(delivered.leaseId).toBe(saved.leaseId)
    expect(delivered).toMatchObject({ receipt: { status: 'complete' } })
    expect(source.getElementComputedData).toHaveBeenCalledTimes(3)
    store.releaseFor(signal)
    expect(() =>
      store.get(requiredString(held.snapshotId), held.leaseId)
    ).toThrow(/lease/)
    expect(() =>
      store.get(requiredString(saved.snapshotId), saved.leaseId)
    ).toThrow(/lease/)
  } finally {
    store.dispose()
  }
})

it('protects internal-only pins under pressure and frees capacity after consumption', () => {
  const { store, source } = fixture(4000)
  const owner = new AbortController()
  const other = new AbortController()
  const query = {
    scope: 'ids' as const,
    elementIds: ['a'],
    fields: ['x'],
    delivery: 'reference' as const
  }

  try {
    const caller = store.read(query, owner.signal)
    const consumer = store.read(query, owner.signal, 'consumer')

    if (!caller.leaseId || !consumer.leaseId) {
      throw new Error('Expected leases')
    }

    store.releaseLease(requiredString(caller.leaseId), owner.signal)
    const others = fillByteBudget((index) =>
      store.read({ ...query, elementIds: [`other-${index}`] }, other.signal)
    )

    expect(
      store.get(
        requiredString(consumer.snapshotId),
        consumer.leaseId,
        owner.signal
      ).orderedIds
    ).toEqual(['a'])
    expect(() =>
      store.releaseLease(requiredString(consumer.leaseId), other.signal)
    ).toThrow(/request/)
    const reads = source.getElementComputedData.mock.calls.length
    const again = store.read(query, owner.signal, 'consumer')

    expect(requiredString(again.snapshotId)).toBe(
      requiredString(consumer.snapshotId)
    )
    expect(source.getElementComputedData).toHaveBeenCalledTimes(reads)
    expect(again.leaseId).not.toBe(consumer.leaseId)
    if (!again.leaseId) {
      throw new Error('Expected second consuming lease')
    }

    store.releaseLease(requiredString(again.leaseId), owner.signal)
    expect(() =>
      store.read({ ...query, elementIds: ['replacement'] }, other.signal)
    ).toThrow(/capacity/)
    store.releaseLease(requiredString(consumer.leaseId), owner.signal)
    const replacement = store.read(
      { ...query, elementIds: ['replacement'] },
      other.signal
    )

    expect(
      store.get(
        requiredString(replacement.snapshotId),
        replacement.leaseId,
        other.signal
      ).orderedIds
    ).toEqual(['replacement'])
    expect(() => store.get(requiredString(consumer.snapshotId))).toThrow(
      /missing|evicted/
    )
    owner.abort()
    for (const receipt of others) {
      expect(
        store.get(
          requiredString(receipt.snapshotId),
          receipt.leaseId,
          other.signal
        ).orderedIds
      ).toHaveLength(1)
    }

    store.dispose()
    expect(() => store.read(query, other.signal, 'consumer')).toThrow(
      /disposed/
    )
    expect(() =>
      store.get(requiredString(replacement.snapshotId), replacement.leaseId)
    ).toThrow(/lease|disposed/)
  } finally {
    store.dispose()
  }
})

it('rejects the recorded scope mismatch before reading or reserving resources, then refines explicitly', () => {
  const { store, source } = fixture()
  const children = vi.spyOn(source, 'getElementChildren')
  const workspace = vi.spyOn(source, 'getCurrentWorkspaceId')
  const signal = new AbortController().signal

  expect(() => store.read(recordedQuery as never, signal)).toThrow(/filter/)
  expect(children).not.toHaveBeenCalled()
  expect(workspace).not.toHaveBeenCalled()
  expect(source.getElementMetadata).not.toHaveBeenCalled()
  expect(source.getElementComputedData).not.toHaveBeenCalled()
  const parent = store.read(
    { scope: 'children', delivery: 'reference' },
    signal
  )
  const subset = store.read(
    {
      scope: 'snapshot',
      snapshotId: requiredString(parent.snapshotId),
      filter: { name: { equals: 'b' } },
      delivery: 'page'
    },
    signal
  )

  expect(subset.elements.map((row) => row.id)).toEqual(['b'])
  expect(children).toHaveBeenCalledTimes(1)
  expect(
    store.get(requiredString(parent.snapshotId), undefined, signal).orderedIds
  ).toEqual(['a', 'b', 'c'])
  expect(() => store.read(recordedQuery as never, signal)).toThrow(/filter/)
  expect(
    store.get(requiredString(subset.snapshotId), undefined, signal).orderedIds
  ).toEqual(['b'])
  store.dispose()
})

it.each([{ offset: -1 }, { offset: null }, { expectedCount: -1 }])(
  'rejects malformed snapshot refinement before reading or retaining: %j',
  (patch) => {
    const { store, source } = fixture()
    const parent = store.read({ scope: 'children' })

    source.getElementMetadata.mockClear()
    expect(() =>
      store.read({
        scope: 'snapshot',
        snapshotId: requiredString(parent.snapshotId),
        filter: { type: 'rectangle' },
        ...patch
      } as never)
    ).toThrow()
    expect(source.getElementMetadata).not.toHaveBeenCalled()
    expect(store.get(requiredString(parent.snapshotId)).orderedIds).toEqual([
      'a',
      'b',
      'c'
    ])
    store.dispose()
  }
)

it.each(['elements', 'ids'] as const)(
  'delivers registered %s refinements before serialization without a new source query',
  async (mode) => {
    const h = fixture()
    const signal = new AbortController().signal
    const action = createDocumentContextAction(h.store.read)
    const contract = createAiToolContract(action)
    const invoke = createAiInvoker({
      execute: (call) => action.execute(call.input as never, { signal }),

      middleware: [
        createAiToolMiddleware({
          resolve: () => contract,

          validate: operationContractIssue,
          classify: designActionOutcome
        })
      ]
    })

    const read = (input: unknown) =>
      invoke.invoke({ name: action.name, input, signal }) as Promise<
        ReturnType<typeof h.store.read>
      >

    try {
      const parent = await read({
        scope: 'children',
        fields: mode === 'ids' ? [] : ['x', 'y'],
        result: mode,
        delivery: 'page',
        limit: 2
      })

      if (!requiredString(parent.snapshotId)) {
        throw new Error('Expected retained parent identity')
      }

      const computedReads = h.source.getElementComputedData.mock.calls.length

      for (const delivery of ['page', 'columns'] as const) {
        const selected = await read({
          scope: 'snapshot',
          snapshotId: requiredString(parent.snapshotId),
          filter: { type: 'rectangle' },
          delivery,
          limit: 2
        })

        expect(selected.total).toBe(3)
        expect(selected.nextOffset).toBe(2)
        if (mode === 'ids') {
          expect(selected.elementIds).toEqual(['a', 'b'])
        } else {
          expect(Object.hasOwn(selected, 'elementIds')).toBe(false)
        }

        const tail = await read({
          scope: 'snapshot',
          snapshotId: requiredString(selected.snapshotId),
          delivery,
          offset: 2,
          limit: 2
        })

        expect(tail.nextOffset).toBeNull()
        if (mode === 'ids') {
          expect(tail.elementIds).toEqual(['c'])
        } else if (delivery === 'page') {
          expect(tail.elements.map((row) => row.id)).toEqual(['c'])
        } else {
          expect(tail).toMatchObject({ columns: [{ id: 'c', x: 99, y: 0 }] })
        }

        const empty = await read({
          scope: 'snapshot',
          snapshotId: requiredString(parent.snapshotId),
          filter: { type: 'missing-type' },
          delivery
        })

        expect(empty).toMatchObject({
          total: 0,
          elements: [],
          nextOffset: null
        })
        if (mode === 'ids') {
          expect(empty.elementIds).toEqual([])
        } else {
          expect(Object.hasOwn(empty, 'elementIds')).toBe(false)
        }
      }

      expect(h.source.getElementComputedData).toHaveBeenCalledTimes(
        computedReads
      )
      expect(h.source.getElementIdsInBounds).not.toHaveBeenCalled()
      expect(
        h.store.get(requiredString(parent.snapshotId), undefined, signal)
          .orderedIds
      ).toEqual(['a', 'b', 'c'])
    } finally {
      h.store.dispose()
    }
  }
)
