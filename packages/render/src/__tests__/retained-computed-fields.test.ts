// @vitest-environment node
import { type DataTypes, subscribeToDiagnosticCounters } from '@asyra/utils'
import { resolveFieldRowUpdate } from '../stores/field-row-update.js'
import { RenderStrategyRegistry } from '../registries/render-strategy.js'
import { applyComputedFieldChanges } from '../stores/computed-field-changes.js'
import { afterEach, expect, it, vi } from 'vitest'
import { RenderSceneTree } from '../stores/scene-tree.js'

afterEach(() => vi.restoreAllMocks())

const fixture = (
  strategies: Pick<RenderStrategyRegistry, 'supportsDirectProperty'> = {
    supportsDirectProperty: () => true
  }
) => {
  const position = [0, 0, 0]
  const samples = [{ magnitude: 1 }, { magnitude: 2 }]
  const element = {
    get: (key: string) => (key === 'id' ? 'member' : 'vector'),

    save: vi.fn(() => ({
      id: 'member',
      type: 'vector',
      name: 'Member',
      x: 100
    })),
    getAllComputedData: vi.fn(() => ({ x: 0, y: 0, position, samples }))
  }
  const renderer = {
    strategies,
    addElement: vi.fn(() => ({})),
    getElementById: vi.fn(() => ({})),
    updateElement: vi.fn(),
    requestRender: vi.fn(),
    registerLayer: vi.fn(),
    registerTeardownCleanup: vi.fn(() => () => undefined)
  }
  const scene = { getElementById: vi.fn(() => element) }
  const store = new RenderSceneTree(renderer as never, scene as never)

  store.addElementById('member')
  const mirror = (
    store as unknown as {
      computedDataMirror: {
        get(id: string): {
          rawDataSnapshot: Record<string, unknown>
          computedDataSnapshot: Record<string, DataTypes>
          renderDataSnapshot: Record<string, unknown>
        }
      }
    }
  ).computedDataMirror

  return { store, mirror, renderer, scene, element, position, samples }
}

it('invalidates matching projections once per frame when strategies change', () => {
  const registry = new RenderStrategyRegistry()
  const { store, renderer, scene, element } = fixture(registry)

  store.flushPendingChangesForFrame()
  renderer.requestRender.mockClear()
  scene.getElementById.mockClear()
  element.getAllComputedData.mockClear()
  registry.register('other', vi.fn())
  expect(store.needsFrameFlush()).toBe(false)
  registry.register('vector', vi.fn())
  expect(store.flushPendingChangesForFrame()).toBe(true)
  expect(renderer.updateElement).toHaveBeenCalledOnce()
  expect(renderer.updateElement).toHaveBeenCalledWith(
    'member',
    'computed',
    undefined,
    undefined,
    expect.objectContaining({ type: 'vector', x: 0 })
  )
  registry.unregister('vector')
  registry.register('vector', vi.fn())
  expect(store.flushPendingChangesForFrame()).toBe(true)
  expect(renderer.updateElement).toHaveBeenCalledTimes(2)
  expect(renderer.requestRender).toHaveBeenCalledTimes(2)
  expect(scene.getElementById).not.toHaveBeenCalled()
  expect(element.getAllComputedData).not.toHaveBeenCalled()
})

it('keeps the same retained records through fractional movement and reversal', () => {
  const { store, mirror, element } = fixture()
  const entry = mirror.get('member')
  const fields = [entry.computedDataSnapshot, entry.renderDataSnapshot]

  for (const snapshot of fields) {
    expect(Object.prototype.hasOwnProperty.call(snapshot, 'x')).toBe(true)
  }

  for (const [before, after] of [
    [0, 0.125],
    [0.125, 0]
  ]) {
    expect(
      store.updateElementBatch('member', [
        { owner: 'computed', key: 'x', before, after }
      ])
    ).toMatchObject({ status: 'applied' })
    expect(mirror.get('member')).toBe(entry)
    for (const snapshot of fields) {
      expect(snapshot.x).toBe(after)
    }
  }

  expect(entry.rawDataSnapshot.x).toBe(100)
  expect(element.getAllComputedData).toHaveBeenCalledOnce()
})

it('assigns a supplied field into retained storage without rereads or complete record replacement', () => {
  const { store, mirror, scene, element, position } = fixture()
  const entry = mirror.get('member')
  const raw = entry.rawDataSnapshot,
    computed = entry.computedDataSnapshot,
    rendered = entry.renderDataSnapshot
  const after = [2, 3, 4]

  scene.getElementById.mockClear()
  element.save.mockClear()
  element.getAllComputedData.mockClear()
  expect(
    store.updateElementBatch('member', [
      { owner: 'computed', key: 'position', before: position, after }
    ])
  ).toMatchObject({ status: 'applied' })
  const current = mirror.get('member')

  expect(current.rawDataSnapshot).toBe(raw)
  expect(current.computedDataSnapshot).toBe(computed)
  expect(current.renderDataSnapshot).toBe(rendered)
  expect(computed.position).toBe(after)
  expect(rendered.position).toBe(after)
  expect(scene.getElementById).not.toHaveBeenCalled()
  expect(element.save).not.toHaveBeenCalled()
  expect(element.getAllComputedData).not.toHaveBeenCalled()
})

it('delivers both ordered 2D changes when the second returns to the original value', () => {
  const { store, mirror, renderer } = fixture()

  expect(
    store.updateElementBatch('member', [
      { owner: 'computed', key: 'x', before: 0, after: 5 },
      { owner: 'computed', key: 'x', before: 5, after: 0 }
    ])
  ).toMatchObject({ status: 'applied' })
  expect(renderer.updateElement.mock.calls).toEqual([
    ['member', 'x', 0, 5],
    ['member', 'x', 5, 0]
  ])
  expect(mirror.get('member').computedDataSnapshot.x).toBe(0)
})

it.each(['number', 'tuple', 'record array'] as const)(
  'allocates no cyclic comparison state for a changed %s field',
  (kind) => {
    const { store, position, samples } = fixture()
    const original = globalThis.WeakMap
    let allocations = 0

    globalThis.WeakMap = new Proxy(original, {
      construct(target, args, constructor) {
        allocations++

        return Reflect.construct(target, args, constructor)
      }
    })
    try {
      const fields = {
        number: { key: 'x', before: 0, after: 5 },
        tuple: { key: 'position', before: position, after: [5, 0, 0] },
        'record array': {
          key: 'samples',
          before: samples,
          after: [{ magnitude: 3 }, { magnitude: 2 }]
        }
      }

      store.updateElementBatch('member', [
        { owner: 'computed', ...fields[kind] }
      ])
    } finally {
      globalThis.WeakMap = original
    }

    expect(allocations).toBe(0)
  }
)

it('updates existing retained fields without redefining their property descriptors', () => {
  const { store, mirror, position } = fixture()
  const entry = mirror.get('member')
  const retained = new Set<unknown>([
    entry.rawDataSnapshot,
    entry.computedDataSnapshot,
    entry.renderDataSnapshot
  ])
  const define = vi.spyOn(Object, 'defineProperty')
  const create = vi.spyOn(Object, 'create')
  const after = [3, 4, 5]

  store.updateElementBatch('member', [
    { owner: 'computed', key: 'position', before: position, after }
  ])
  store.updateElementBatch('member', [
    { owner: 'computed', key: 'position', before: after, after: position }
  ])
  const stagingRecords = create.mock.calls.length

  expect(stagingRecords).toBe(0)
  expect(define.mock.calls.filter(([target]) => retained.has(target))).toEqual(
    []
  )
  expect(mirror.get('member')).toBe(entry)
  expect(entry.computedDataSnapshot.position).toBe(position)
  expect(entry.renderDataSnapshot.position).toBe(position)
})

it('hands distinct keys to an opted-in strategy once and preserves ordered repeated fields', () => {
  const { store, renderer } = fixture()
  const update = vi.fn()
  const batch = vi.fn(() => true)
  const strategy = {
    directPropertyKeys: ['x', 'y'],
    directPropertyBatch: { keys: ['x', 'y'], update }
  }

  const registry = new RenderStrategyRegistry()

  registry.register('vector', Object.assign(vi.fn(), strategy))
  Object.assign(renderer, { strategies: registry })
  Object.assign(renderer, { updateElementFields: batch })
  const changes = [
    { owner: 'computed' as const, key: 'y', before: 0, after: 1 },
    { owner: 'computed' as const, key: 'x', before: 0, after: 2 }
  ]

  store.updateElementBatch('member', changes)
  expect(batch).toHaveBeenCalledTimes(1)
  expect(batch).toHaveBeenCalledWith(
    'member',
    changes.map(({ key, before, after }) =>
      expect.objectContaining({ key, before, after })
    ),
    update
  )
  expect(renderer.updateElement).not.toHaveBeenCalled()
  store.updateElementBatch('member', [
    { owner: 'computed', key: 'x', before: 2, after: 8 },
    { owner: 'computed', key: 'x', before: 8, after: 2 }
  ])
  expect(batch).toHaveBeenCalledTimes(1)
  expect(renderer.updateElement.mock.calls).toEqual([
    ['member', 'x', 2, 8],
    ['member', 'x', 8, 2]
  ])
})

it('keeps ordinary strategies on the original per-property route', () => {
  const { store, renderer } = fixture()
  const changes = [
    { owner: 'computed' as const, key: 'y', before: 0, after: 1 },
    { owner: 'computed' as const, key: 'x', before: 0, after: 2 }
  ]

  store.updateElementBatch('member', changes)
  expect(renderer.updateElement.mock.calls).toEqual([
    ['member', 'y', 0, 1],
    ['member', 'x', 0, 2]
  ])
})

it('admits distinct computed fields in place without per-member pending records or replacement evidence', () => {
  const { mirror } = fixture()
  const entry = mirror.get('member')
  const changes = [
    { owner: 'computed' as const, key: 'x', before: 0, after: 7 },
    { owner: 'computed' as const, key: 'y', before: 0, after: 8 }
  ]
  const create = vi.spyOn(Object, 'create')
  let result, allocations

  try {
    result = applyComputedFieldChanges('member', entry, changes, Object.is)
    allocations = create.mock.calls.length
  } finally {
    create.mockRestore()
  }

  expect(allocations).toBe(0)
  expect(result?.effectiveChanges).toBe(changes)
  expect(entry.computedDataSnapshot).toMatchObject({ x: 7, y: 8 })
  expect(entry.renderDataSnapshot).toMatchObject({ x: 7, y: 8 })
  expect(entry.rawDataSnapshot.x).toBe(100)
})

it('rejects an invalid final field before changing any retained state', () => {
  const { mirror } = fixture()
  const entry = mirror.get('member')

  expect(
    applyComputedFieldChanges(
      'member',
      entry,
      [
        { owner: 'computed', key: 'x', before: 0, after: 3 },
        { owner: 'computed', key: 'y', before: 9, after: 4 }
      ],
      Object.is
    )
  ).toBeNull()
  expect(entry.computedDataSnapshot).toMatchObject({ x: 0, y: 0 })
  expect(entry.renderDataSnapshot).toMatchObject({ x: 0, y: 0 })
})

it('resolves direct field eligibility at registration and invalidates it on replacement', () => {
  const { store, renderer } = fixture()
  const registry = new RenderStrategyRegistry()
  const batch = vi.fn(() => true)

  Object.assign(renderer, { strategies: registry, updateElementFields: batch })
  const direct = ['x', 'y', 'other']
  const eligible = ['x', 'y']
  const update = vi.fn()

  registry.register(
    'vector',
    Object.assign(vi.fn(), {
      directPropertyKeys: direct,
      directPropertyBatch: { keys: eligible, update }
    })
  )
  const declarationReads = vi.spyOn(direct, 'includes')
  const keySearch = vi.spyOn(eligible, 'indexOf')

  const move = (before: number) =>
    store.updateElementBatch(
      'member',
      ['x', 'y'].map((key) => ({
        owner: 'computed' as const,
        key,
        before,
        after: before + 1
      }))
    )

  for (let i = 0; i < 128; i++) {
    move(i)
  }

  expect(batch).toHaveBeenCalledTimes(128)
  expect(declarationReads).not.toHaveBeenCalled()
  expect(keySearch).not.toHaveBeenCalled()
  registry.unregister('vector')
  registry.register(
    'vector',
    Object.assign(vi.fn(), { directPropertyKeys: direct })
  )
  move(128)
  expect(batch).toHaveBeenCalledTimes(128)
  expect(renderer.updateElement.mock.calls).toEqual([
    ['member', 'x', 128, 129],
    ['member', 'y', 128, 129]
  ])
})

it('uses one retained entry for validated dispatch and keeps replacement strategies live', () => {
  const { store, mirror, renderer } = fixture()
  const registry = new RenderStrategyRegistry()
  const batch = vi.fn(() => true)

  Object.assign(renderer, { strategies: registry, updateElementFields: batch })

  const register = (update: () => void) =>
    registry.register(
      'vector',
      Object.assign(vi.fn(), {
        directPropertyKeys: ['x', 'y'],
        directPropertyBatch: { keys: ['x', 'y'], update }
      })
    )

  const first = vi.fn(),
    next = vi.fn()

  register(first)
  const read = vi.spyOn(mirror, 'get')

  for (let i = 0; i < 128; i++) {
    if (i === 64) {
      registry.unregister('vector')
      register(next)
    }

    const changes = ['x', 'y'].map((key) => ({
      owner: 'computed' as const,
      key,
      before: i,
      after: i + 1
    }))

    store.updateElementBatch('member', changes)
    expect(batch).toHaveBeenLastCalledWith(
      'member',
      changes,
      i < 64 ? first : next
    )
  }

  expect(read).toHaveBeenCalledTimes(128)
  expect(mirror.get('member').renderDataSnapshot).toMatchObject({
    x: 128,
    y: 128
  })
})

it('dispatches one ordered group across independent elements and retains mismatches for scalar recovery', () => {
  const { store, mirror, renderer, scene, element } = fixture()
  const registry = new RenderStrategyRegistry()
  const group = vi.fn(() => true)
  const updateMany = vi.fn(() => true)

  Object.assign(renderer, {
    strategies: registry,
    updateElementFieldRows: group
  })
  registry.register(
    'vector',
    Object.assign(vi.fn(), {
      directPropertyKeys: ['x', 'y'],
      directPropertyBatch: { keys: ['x', 'y'], update: vi.fn(), updateMany }
    })
  )
  scene.getElementById.mockReturnValue({
    ...element,
    save: vi.fn(() => ({ ...element.save(), id: 'other' })),

    get: (key: string) => (key === 'id' ? 'other' : 'vector')
  } as typeof element)
  store.addElementById('other')
  const rows = ['member', 'other'].map((id, i) => ({
    id,
    changes: ['x', 'y'].map((key) => ({
      owner: 'computed' as const,
      key,
      before: 0,
      after: i + 2
    }))
  }))

  rows[1].changes[0].before = 9
  expect(store.tryUpdateFieldRows(rows)).toBe(false)
  expect(mirror.get('member').computedDataSnapshot.x).toBe(0)
  expect(group).not.toHaveBeenCalled()
  rows[1].changes[0].before = 0
  expect(store.tryUpdateFieldRows([rows[0], rows[0]])).toBe(false)
  const hits: number[] = []
  const dirty: number[] = []
  const elementCounts: number[] = []
  const release = subscribeToDiagnosticCounters((key, count) => {
    if (key === 'computed-mirror-hit') {
      hits.push(count)
    }

    if (key === 'dirty-change-count') {
      dirty.push(count)
    }

    if (key === 'dirty-element-count') {
      elementCounts.push(count)
    }
  })

  try {
    const admission = vi.spyOn(Set.prototype, 'add')
    let visits = 0

    try {
      expect(store.tryUpdateFieldRows(rows)).toBe(true)
      visits = admission.mock.calls.filter(
        ([id]) => id === 'member' || id === 'other'
      ).length
    } finally {
      admission.mockRestore()
    }

    expect(visits).toBe(0)
  } finally {
    release()
  }

  expect(hits).toEqual([2])
  expect(dirty).toEqual([4])
  expect(elementCounts).toEqual([2])
  expect(group).toHaveBeenCalledExactlyOnceWith(rows, updateMany)
  expect(mirror.get('member').computedDataSnapshot.x).toBe(2)
  expect(mirror.get('other').renderDataSnapshot.y).toBe(3)
  expect(mirror.get('other').rawDataSnapshot.x).toBe(100)
  const repeated = rows.map(({ id, changes }) => ({
    id,
    changes: changes.map((change) => ({
      ...change,
      before: change.after,
      after: change.after + 1
    }))
  }))
  const read = vi.spyOn(mirror, 'get')

  expect(store.tryUpdateFieldRows(repeated)).toBe(true)
  expect(read).not.toHaveBeenCalled()
  const reversed = [...repeated].reverse().map(({ id, changes }) => ({
    id,
    changes: changes.map((c) => ({ ...c, before: c.after, after: c.before }))
  }))

  expect(store.tryUpdateFieldRows(reversed)).toBe(true)
  expect(store.tryUpdateFieldRows(repeated)).toBe(true)
  expect(read).not.toHaveBeenCalled()
  expect(store.tryUpdateFieldRows(repeated)).toBe(false)
  expect(store.tryUpdateFieldRows([repeated[0], repeated[0]])).toBe(false)
  store.addElementById('other')
  const next = repeated.map(({ id, changes }) => ({
    id,
    changes: changes.map((change) => ({
      ...change,
      before: change.after,
      after: change.after + 1
    }))
  }))

  expect(store.tryUpdateFieldRows(next)).toBe(false)
  expect(mirror.get('other').computedDataSnapshot.x).toBe(0)
  expect(mirror.get('member').computedDataSnapshot.x).toBe(3)
})

it('resolves a direct field once against the admitted mirror entry', () => {
  const { store, renderer, position, mirror } = fixture()
  const supports = vi.spyOn(renderer.strategies, 'supportsDirectProperty')
  const get = vi.spyOn(mirror, 'get')

  store.updateElementBatch('member', [
    { owner: 'computed', key: 'position', before: position, after: [3, 0, 0] }
  ])
  expect(renderer.updateElement).toHaveBeenCalledExactlyOnceWith(
    'member',
    'position',
    position,
    [3, 0, 0]
  )
  expect(supports).toHaveBeenCalledOnce()
  expect(get).toHaveBeenCalledOnce()
})

it('admits independent direct single fields together without bypassing per-graphic callbacks', () => {
  const { store, mirror, renderer, scene, element, samples } = fixture()
  const registry = new RenderStrategyRegistry()
  const updateProperty = vi.fn()
  const graphics = [{}, {}]
  const submit = vi.fn((rows, update) => update(graphics, rows))

  Object.assign(renderer, {
    strategies: registry,
    updateElementFieldRows: submit
  })
  registry.register(
    'vector',
    Object.assign(vi.fn(), {
      directPropertyKeys: ['samples'],
      updateProperty
    })
  )
  scene.getElementById.mockReturnValue({
    ...element,
    save: vi.fn(() => ({ ...element.save(), id: 'other' })),

    get: (key: string) => (key === 'id' ? 'other' : 'vector')
  } as typeof element)
  store.addElementById('other')
  const rows = ['member', 'other'].map((id, i) => ({
    id,
    changes: [
      {
        owner: 'computed' as const,
        key: 'samples',
        before: samples,
        after: [{ magnitude: i }, { magnitude: 9 }]
      }
    ]
  }))

  expect(store.tryUpdateFieldRows([rows[0], rows[0]])).toBe(false)
  const tail = rows[1].changes[0]

  tail.before = [{ magnitude: 999 }]
  expect(store.tryUpdateFieldRows(rows)).toBe(false)
  expect(submit).not.toHaveBeenCalled()
  tail.before = samples
  submit.mockReturnValueOnce(false)
  expect(store.tryUpdateFieldRows(rows)).toBe(false)
  expect(mirror.get('member').computedDataSnapshot.samples).toBe(samples)
  expect(updateProperty).not.toHaveBeenCalled()
  expect(store.tryUpdateFieldRows(rows)).toBe(true)
  expect(submit).toHaveBeenCalledTimes(2)
  expect(updateProperty.mock.calls).toEqual(
    rows.map((row, i) => [
      graphics[i],
      'samples',
      samples,
      row.changes[0].after
    ])
  )
  expect(mirror.get('other').renderDataSnapshot.samples).toBe(tail.after)
  expect(store.tryUpdateFieldRows(rows)).toBe(false)
  expect(renderer.updateElement).not.toHaveBeenCalled()
})

it('seeds writable own fields once without inheriting property data or dropping symbols', () => {
  const { store, scene, element, mirror } = fixture()
  const marker = Symbol('marker')
  const read = vi.fn(() => 17)
  const metadata = { nested: true }
  const computed = Object.create({ inherited: true })

  Object.defineProperties(computed, {
    x: { enumerable: true, get: read },
    ['__proto__']: { enumerable: true, value: metadata },
    hidden: { value: true },
    [marker]: { enumerable: true, value: metadata }
  })
  scene.getElementById.mockReturnValue({
    ...element,

    getAllComputedData: vi.fn(() => computed)
  })
  store.addElementById('member')
  const entry = mirror.get('member')

  expect(read).toHaveBeenCalledTimes(1)
  for (const snapshot of [
    entry.computedDataSnapshot,
    entry.renderDataSnapshot
  ]) {
    expect(Object.getPrototypeOf(snapshot)).toBe(Object.prototype)
    expect(Object.getOwnPropertyDescriptor(snapshot, '__proto__')?.value).toBe(
      metadata
    )
    expect(Reflect.get(snapshot, marker)).toBe(metadata)
    expect(snapshot).not.toHaveProperty('hidden')
    expect(snapshot).not.toHaveProperty('inherited')
    expect(Object.getOwnPropertyDescriptor(snapshot, 'x')).toMatchObject({
      value: 17,
      writable: true,
      enumerable: true
    })
  }

  expect(entry.rawDataSnapshot.x).toBe(100)
  expect(entry.computedDataSnapshot).not.toBe(entry.renderDataSnapshot)
})

it('dispatches arbitrary subsets of declared keys once, including a single field and fields beyond 32', () => {
  const registry = new RenderStrategyRegistry()
  const keys = Array.from({ length: 45 }, (_, i) => 'custom' + i)
  const updateMany = vi.fn(() => true)

  registry.register(
    'marker',
    Object.assign(vi.fn(), {
      directPropertyKeys: keys,
      updateProperty: vi.fn(),
      directPropertyBatch: { keys, update: vi.fn(), updateMany }
    })
  )
  const changes = keys.map((key) => ({ key, before: 'old', after: 'new' }))

  for (const sample of [changes, changes.slice(-1), changes.slice(6, 9)]) {
    expect(resolveFieldRowUpdate(registry, 'marker', sample)).toBe(updateMany)
  }

  expect(
    resolveFieldRowUpdate(registry, 'marker', [changes[0], changes[0]])
  ).toBeUndefined()
})

it('applies admitted samples without rereading fields and detects lost or intervening writes', () => {
  const { store, mirror, renderer, scene } = fixture()
  const registry = new RenderStrategyRegistry()
  const submit = vi.fn(() => true)

  Object.assign(renderer, {
    strategies: registry,
    updateElementFieldRows: submit
  })
  registry.register(
    'vector',
    Object.assign(vi.fn(), {
      directPropertyKeys: ['x', 'y'],
      directPropertyBatch: {
        keys: ['x', 'y'],
        update: vi.fn(),
        updateMany: vi.fn()
      }
    })
  )
  const element = scene.getElementById()

  scene.getElementById.mockReturnValue({
    ...element,

    save: () => ({ ...element.save(), id: 'other' }),

    get: (key) => (key === 'id' ? 'other' : 'vector')
  } as typeof element)
  store.addElementById('other')
  const order = {},
    inverseOrder = {}
  let previous: object | undefined
  const read = vi.fn((n: number) => n)
  const entry = mirror.get('member')
  let current = 0

  Object.defineProperty(entry.computedDataSnapshot, 'x', {
    get: () => read(current),

    set: (value: number) => {
      current = value
    },

    configurable: true,
    enumerable: true
  })

  const resolve = vi.fn()

  const send = (before: number, after: number) => {
    const changes = ['x', 'y'].map((key) => ({
      owner: 'computed' as const,
      key,
      before,
      after
    }))
    const rows = [
      { id: 'member', changes },
      { id: 'other', changes }
    ]
    const sample = {}
    const numeric = {
      order,
      inverseOrder,
      sample,
      prior: [previous, previous],
      keys: ['x', 'y'],
      before: changes.map((c) => Float64Array.of(c.before, c.before)),
      after: changes.map((c) => Float64Array.of(c.after, c.after))
    }

    Object.assign(scene, {
      getAppliedFieldBatch: (source: unknown) => {
        resolve()

        return source === rows ? numeric : undefined
      }
    })
    previous = sample

    return store.tryUpdateFieldRows(rows)
  }

  const records = [entry.computedDataSnapshot, entry.renderDataSnapshot]
  const lookups = vi.fn()

  for (const [index, key] of [
    'computedDataSnapshot',
    'renderDataSnapshot'
  ].entries()) {
    Object.defineProperty(entry, key, {
      configurable: true,

      get() {
        lookups()

        return records[index]
      }
    })
  }

  expect(send(0, 1)).toBe(true)
  lookups.mockClear()
  expect(send(1, 2)).toBe(true)
  // Only the head's render type is inspected for live strategy dispatch.
  expect.soft(lookups).toHaveBeenCalledTimes(1)
  expect.soft(resolve).toHaveBeenCalledTimes(2)
  expect(read).not.toHaveBeenCalled()
  submit.mockReturnValueOnce(false)
  expect(send(2, 3)).toBe(false)
  expect(send(3, 4)).toBe(false)
  expect(current).toBe(2)
  expect(send(2, 5)).toBe(true)
  store.updateElementBatch('member', [
    { owner: 'computed', key: 'x', before: 5, after: 6 }
  ])
  expect(send(5, 7)).toBe(false)
  expect(current).toBe(6)
  expect(entry.renderDataSnapshot.y).toBe(5)
  expect(submit).toHaveBeenCalledTimes(4)
})
