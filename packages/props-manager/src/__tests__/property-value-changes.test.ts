import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  subscribeToAppliedEventBatches,
  runWithTransactionOwner,
  runInTransactionReplayMode,
  isTransactionReplayApplied,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import { PropsManager } from '../manager/props-manager.js'
import { createPropertyComponentFromConfig } from '../registries/declarative-property-type.js'
import {
  propertyComponentRegistry,
  getPropertyComponent,
  registerPropertyComponent
} from '../registries/property-component.js'
import {
  propertySchemaRegistry,
  registerPropertySchema
} from '../registries/property-schema.js'

const { deepCompare } = vi.hoisted(() => ({ deepCompare: vi.fn() }))

vi.mock('lodash', async (importOriginal) => {
  const module = await importOriginal<typeof import('lodash')>()
  const original = (module as { default?: typeof module }).default ?? module

  const compare: typeof original.isEqual = (left, right) => {
    deepCompare(left, right)

    return original.isEqual(left, right)
  }

  return {
    ...module,
    default: { ...original, isEqual: compare },
    isEqual: compare
  }
})

const type = 'position-handoff-test'
let manager: PropsManager

beforeEach(() => {
  propertyComponentRegistry.clear()
  propertySchemaRegistry.clear()
  const config = {
    type,
    defaults: { position: [0, 0, 0] },
    persistKeys: ['position'],
    valueKeys: ['position']
  }
  const Component = createPropertyComponentFromConfig(config)

  registerPropertyComponent(type, Component, undefined, config)
  registerPropertySchema({
    type,
    fields: [
      {
        key: 'position',
        kind: 'array',
        defaultValue: [0, 0, 0],

        validate: (value) =>
          Array.isArray(value) &&
          value.length === 3 &&
          value.every(Number.isFinite)
      }
    ]
  })
  manager = new PropsManager()
  manager.registerMany(
    ['a', 'b'].map((id) => new Component({ id, type, position: [0, 0, 0] }))
  )
})

afterEach(() => vi.restoreAllMocks())

const field = (id: string, x: number) => ({
  payload: { id, key: 'position', after: [x, 0, 0] },
  options: { shared: 'test' }
})

it('keeps only the last successful lookup in the current field batch', () => {
  const a = manager.getPropertyById('a')

  if (!a) {
    throw new Error('Missing property')
  }

  const first = vi.spyOn(a, 'set')
  const lookup = vi.spyOn(manager, 'getPropertyById')
  const events = [field('a', 1), field('a', 2), field('b', 3), field('a', 4)]

  manager.updatePropertyFields(events)
  manager.updatePropertyFields([field('a', 5)])
  expect(lookup.mock.calls).toEqual([['a'], ['b'], ['a'], ['a']])
  expect(first.mock.calls.map((call) => call[1])).toEqual([
    [1, 0, 0],
    [2, 0, 0],
    [4, 0, 0],
    [5, 0, 0]
  ])
  expect(first.mock.calls[1][2]).toBe(events[1].options)
})

it('reacquires an owner replaced during a setter and isolates nested batches', () => {
  const previous = manager.getPropertyById('a')
  const Component = getPropertyComponent(type)

  if (!previous || !Component) {
    throw new Error('Missing test property')
  }

  const replacement = new Component({ id: 'a', type, position: [0, 0, 0] })
  const set = previous.set.bind(previous)

  previous.set = vi.fn((...args: Parameters<typeof set>) => {
    const result = set(...args)

    manager.updatePropertyFields([field('b', 7)])
    manager._components.set('a', replacement)

    return result
  }) as typeof set
  manager.updatePropertyFields([field('a', 1), field('a', 2)])
  expect(previous.save()).toMatchObject({ position: [1, 0, 0] })
  expect(replacement.save()).toMatchObject({ position: [2, 0, 0] })
  expect(manager.getPropertyById('b')?.save()).toMatchObject({
    position: [7, 0, 0]
  })
})

it('does not reuse staged or missing owners and rejects malformed field events', () => {
  vi.spyOn(manager, 'activeMembershipRevision', 'get').mockReturnValue(
    undefined
  )
  const read = vi.spyOn(manager, 'getPropertyById')

  manager.updatePropertyFields([
    field('a', 1),
    field('a', 2),
    field('missing', 3),
    field('missing', 4)
  ])
  expect(read.mock.calls).toEqual([['a'], ['a'], ['missing'], ['missing']])
  expect(() => manager.updatePropertyFields([{ payload: null }])).toThrow(
    'Expected a field'
  )
})

it('shares frozen replay evidence within adjacent fields of one owner only', () => {
  manager.cleanChanges()
  for (const [i, id] of ['a', 'a', 'b', 'a'].entries()) {
    manager.updatePropertyById(id, 'position', [i + 1, 0, 0])
  }

  const events = manager.prepareTransactionEvents()
  const evidence = events.map((event) => event.canonicalEvidence)

  expect(evidence.map((item) => item?.orderedIds)).toEqual([
    ['a'],
    ['a'],
    ['b'],
    ['a']
  ])
  expect(evidence[1]).toBe(evidence[0])
  expect(evidence[2]).not.toBe(evidence[1])
  expect(evidence[3]).not.toBe(evidence[0])
  expect(Object.isFrozen(evidence[0])).toBe(true)
  expect(Object.isFrozen(evidence[0]?.orderedIds)).toBe(true)
  expect(manager.prepareTransactionEvents()[0].canonicalEvidence).not.toBe(
    evidence[0]
  )
})

it('resolves one field contract per type for the complete prepared batch', () => {
  const Component = getPropertyComponent(type)
  const schema = propertySchemaRegistry.get(type)

  if (!Component || !schema) {
    throw new Error('Missing property contract')
  }

  const ids = Array.from({ length: 128 }, (_, index) => `member-${index}`)

  manager.registerMany(
    ids.map((id) => new Component({ id, type, position: [0, 0, 0] }))
  )
  const fields = schema.fields
  const validate = vi.spyOn(fields[0], 'validate')
  const reads = vi.fn(() => fields)

  Object.defineProperty(schema, 'fields', { configurable: true, get: reads })
  const operations = ids.map((propertyId, index) => ({
    kind: 'values' as const,
    propertyId,
    values: { position: [index + 1, 2, 3] }
  }))
  const lookup = vi.spyOn(manager, 'getPropertyById')
  const prepared = manager.preparePropertyMutationBatch({ operations })

  expect(lookup).toHaveBeenCalledTimes(ids.length)
  lookup.mockClear()
  expect(reads).toHaveBeenCalledTimes(1)
  const result = manager.applyPreparedPropertyMutationBatch(prepared)

  // A stable membership revision covers every previously resolved component.
  expect(lookup).not.toHaveBeenCalled()
  expect(result.evidence).toHaveLength(128)
  expect(reads).toHaveBeenCalledTimes(1)
  expect(validate).toHaveBeenCalledTimes(128)
  expect(
    result.evidence.map((change) => (change as { after: unknown }).after)
  ).toEqual(operations.map((operation) => operation.values.position))
})

it.each(['schema', 'constructor'] as const)(
  'rejects a prepared batch after %s redefinition before any value changes',
  (owner) => {
    const prepared = manager.preparePropertyMutationBatch({
      operations: ['a', 'b'].map((propertyId) => ({
        kind: 'values',
        propertyId,
        values: { position: [1, 2, 3] }
      }))
    })

    if (owner === 'schema') {
      const schema = propertySchemaRegistry.get(type)

      if (!schema) {
        throw new Error('Missing schema')
      }

      propertySchemaRegistry.unregister(type)
      registerPropertySchema(schema)
    } else {
      const Component = getPropertyComponent(type)

      if (!Component) {
        throw new Error('Missing constructor')
      }

      propertyComponentRegistry.unregister(type)
      registerPropertyComponent(type, Component)
    }

    expect(() => manager.applyPreparedPropertyMutationBatch(prepared)).toThrow()
    for (const id of ['a', 'b']) {
      expect(
        (
          manager.getPropertyById(id) as unknown as {
            data: { position: number[] }
          }
        ).data.position
      ).toEqual([0, 0, 0])
    }
  }
)

it('reuses accepted field events for history candidates and prepares stable history identities once', () => {
  const batches: (readonly UpdateTransactionEvent[])[] = []
  const initial = [0, 0, 0]
  const changed = [1, 2, 3]
  const serialize = vi.spyOn(JSON, 'stringify')
  let cold = 0

  runWithTransactionOwner(
    {
      startTransaction: vi.fn(),

      updateTransactionBatch: (events) => {
        batches.push(events)
      },

      endTransaction: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn()
    },
    () => {
      for (const position of [changed, initial]) {
        manager.updateProperties({
          operations: ['a', 'b'].map((propertyId) => ({
            kind: 'values',
            propertyId,
            values: { position }
          })),
          options: { history: { mode: 'replace-latest', key: 'move' } }
        })
        if (position === changed) {
          cold = serialize.mock.calls.length
          serialize.mockClear()
        }
      }
    }
  )
  const repeated = serialize.mock.calls.length

  serialize.mockRestore()
  expect(cold).toBe(2)
  expect(repeated).toBe(0)
  expect(batches).toHaveLength(2)
  for (const events of batches) {
    expect(events).toHaveLength(2)
    expect(events[0].historyCandidate?.events[1]).toBe(events[1])
    expect(events[0].historyCandidate?.events[0].payload).toBe(
      events[0].payload
    )
    expect(events[0].historyCandidate?.eventKeys).toEqual([
      JSON.stringify([events[0].eventName, 'a', null, 'position']),
      JSON.stringify([events[0].eventName, 'b', null, 'position'])
    ])
  }

  expect((batches[0][0].payload as { after: unknown }).after).toBe(changed)
  expect((batches[1][0].payload as { before: unknown }).before).toBe(changed)
  expect((batches[1][0].payload as { after: unknown }).after).toBe(initial)
})

it('applies only changed values and retains the same before/after through publication without save, load, clone or freeze', () => {
  const a = manager.getPropertyById('a')
  const b = manager.getPropertyById('b')

  if (!a || !b) {
    throw new Error('Missing test properties')
  }

  const before = (a as unknown as { data: { position: unknown } }).data.position
  const after = [1, 2, 3]
  const save = vi.spyOn(a, 'save')
  const load = vi.spyOn(a, 'load')
  const clone = vi.spyOn(globalThis, 'structuredClone')
  const freeze = vi.spyOn(Object, 'freeze')
  const events: unknown[] = []
  const unsubscribe = subscribeToAppliedEventBatches((batch) =>
    events.push(...batch)
  )
  let result

  try {
    result = manager.updateProperties({
      operations: [
        { kind: 'values', propertyId: 'a', values: { position: after } }
      ],
      options: { history: { mode: 'replace-latest', key: 'move' } }
    })
  } finally {
    unsubscribe.unsubscribe()
  }

  const work = {
    save: save.mock.calls.length,
    load: load.mock.calls.length,
    clone: clone.mock.calls.length,
    freeze: freeze.mock.calls.length
  }

  vi.restoreAllMocks()
  expect(work).toEqual({ save: 0, load: 0, clone: 0, freeze: 0 })
  expect((a as unknown as { data: { position: unknown } }).data.position).toBe(
    after
  )
  expect(
    (b as unknown as { data: { position: unknown } }).data.position
  ).toEqual([0, 0, 0])
  expect(result.evidence[0]).toMatchObject({
    id: 'a',
    key: 'position',
    before,
    after
  })
  expect((result.evidence[0] as { after: unknown }).after).toBe(after)
  expect(events).toHaveLength(1)
})

it('rejects a later invalid value before applying any field', () => {
  expect(() =>
    manager.updateProperties({
      operations: [
        { kind: 'values', propertyId: 'a', values: { position: [1, 2, 3] } },
        {
          kind: 'values',
          propertyId: 'b',
          values: { position: [Infinity, 0, 0] }
        }
      ]
    })
  ).toThrow()
  expect(
    (manager.getPropertyById('a') as unknown as { data: { position: unknown } })
      .data.position
  ).toEqual([0, 0, 0])
})

it('uses prepared changes once and rejects an intervening write to the same field', () => {
  const prepared = manager.preparePropertyMutationBatch({
    operations: [
      { kind: 'values', propertyId: 'a', values: { position: [1, 2, 3] } }
    ]
  })

  manager.updateProperties({
    operations: [
      { kind: 'values', propertyId: 'a', values: { position: [4, 5, 6] } }
    ]
  })
  expect(() => manager.applyPreparedPropertyMutationBatch(prepared)).toThrow()
  expect(
    (manager.getPropertyById('a') as unknown as { data: { position: unknown } })
      .data.position
  ).toEqual([4, 5, 6])
})

it.each([false, true])(
  'preserves the journal acceptance boundary on value handoff failure: accepted=%s',
  (accepted) => {
    const before = (
      manager.getPropertyById('a') as unknown as { data: { position: unknown } }
    ).data.position
    const after = [5, 6, 7]
    const error = Object.assign(new Error('Value handoff failed'), {
      batchAccepted: accepted
    })
    let acknowledged = false

    runInTransactionReplayMode('undo', () => {
      expect(() =>
        runWithTransactionOwner(
          {
            startTransaction: vi.fn(),

            updateTransactionBatch: () => {
              throw error
            },

            endTransaction: vi.fn(),
            undo: vi.fn(),
            redo: vi.fn()
          },
          () =>
            manager.updateProperties({
              operations: [
                { kind: 'values', propertyId: 'a', values: { position: after } }
              ]
            })
        )
      ).toThrow(error)
      acknowledged = isTransactionReplayApplied()
    })
    expect(
      (
        manager.getPropertyById('a') as unknown as {
          data: { position: unknown }
        }
      ).data.position
    ).toBe(accepted ? after : before)
    expect(acknowledged).toBe(accepted)
  }
)

it('compares admitted numeric field values without generic object traversal while preserving both accepted writes', () => {
  const received: (readonly UpdateTransactionEvent[])[] = []
  const middle = [3, 4, 5]
  const original = [0, 0, 0]

  runWithTransactionOwner(
    {
      startTransaction: vi.fn(),

      updateTransactionBatch: (events) => {
        received.push(events)
      },

      endTransaction: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn()
    },
    () => {
      deepCompare.mockClear()
      for (const position of [middle, original]) {
        manager.updateProperties({
          operations: ['a', 'b'].map((propertyId) => ({
            kind: 'values',
            propertyId,
            values: { position }
          }))
        })
      }
    }
  )
  const genericComparisons = deepCompare.mock.calls.length

  expect(genericComparisons).toBe(0)
  expect(received).toHaveLength(2)
  expect(received[0]).toHaveLength(2)
  expect(received[1]).toHaveLength(2)
  for (let index = 0; index < 2; index++) {
    expect((received[0][index].payload as { after: unknown }).after).toBe(
      middle
    )
    expect((received[1][index].payload as { before: unknown }).before).toBe(
      middle
    )
    expect((received[1][index].payload as { after: unknown }).after).toBe(
      original
    )
  }
})

it('retains the admitted component across application while membership is stable', () => {
  const lookup = vi.spyOn(manager, 'getPropertyById')
  const prepared = manager.prepareOwnerPropertyMutations(
    ['a', 'b'].map((propertyId) => ({
      target: {
        root: {
          ownerElementId: 'member-' + propertyId,
          ownerElementType: 'member',
          ownerPropertyName: 'pose',
          componentId: propertyId
        },
        sharedRoot: false,
        path: []
      },
      mutation: { kind: 'values', propertyId, values: { position: [1, 2, 3] } }
    }))
  )

  expect(lookup.mock.calls).toEqual([['a'], ['b']])
  lookup.mockClear()
  manager.applyPreparedPropertyMutationBatch(prepared.properties)
  expect(lookup).not.toHaveBeenCalled()
})

it('rechecks values without a second membership lookup before applying a multi-field batch', () => {
  const name = 'field-admission'
  const config = {
    type: name,
    defaults: { x: 0, y: 0, z: 0 },
    persistKeys: ['x', 'y', 'z'],
    valueKeys: ['x', 'y', 'z']
  }
  const Component = createPropertyComponentFromConfig(config)

  registerPropertyComponent(name, Component, undefined, config)
  const first = new Component({ id: 'one', type: name, ...config.defaults })
  const last = new Component({ id: 'two', type: name, ...config.defaults })

  manager.registerMany([first, last])

  const prepare = () =>
    manager.preparePropertyMutationBatch({
      operations: ['one', 'two'].map((propertyId) => ({
        kind: 'values',
        propertyId,
        values: { x: 1, y: 2, z: 3 }
      }))
    })

  const prepared = prepare()
  const changed = (last as unknown as { data: { z: number } }).data

  changed.z = 7
  expect(() => manager.applyPreparedPropertyMutationBatch(prepared)).toThrow(
    'no longer matches'
  )
  expect(first.getValue()).toMatchObject(config.defaults)
  expect(last.getValue()).toMatchObject({ x: 0, y: 0, z: 7 })
  const retry = prepare()
  const read = vi.spyOn(manager, 'getPropertyById')

  manager.applyPreparedPropertyMutationBatch(retry)
  expect(read).not.toHaveBeenCalled()
  expect(first.getValue()).toMatchObject({ x: 1, y: 2, z: 3 })
  expect(last.getValue()).toMatchObject({ x: 1, y: 2, z: 3 })
})

it('shares the ordered target evidence across fields but never across owners, keeping every event', () => {
  const name = 'field-evidence'
  const config = {
    type: name,
    defaults: { a: 0, b: 0, c: 0 },
    persistKeys: ['a', 'b', 'c'],
    valueKeys: ['a', 'b', 'c']
  }
  const Component = createPropertyComponentFromConfig(config)

  registerPropertyComponent(name, Component, undefined, config)
  manager.registerMany(
    ['one', 'two'].map(
      (id) => new Component({ id, type: name, ...config.defaults })
    )
  )
  const batches: (readonly UpdateTransactionEvent[])[] = []

  const result = runWithTransactionOwner(
    {
      startTransaction: vi.fn(),

      updateTransactionBatch: (events) => {
        batches.push(events)
      },

      endTransaction: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn()
    },
    () =>
      manager.updateProperties({
        operations: ['one', 'two'].map((propertyId) => ({
          kind: 'values',
          propertyId,
          values: { a: 1, b: 2, c: 3 }
        })),
        options: { history: { mode: 'replace-latest', key: 'motion' } }
      })
  )
  const events = batches[0]

  expect(events).toHaveLength(6)
  expect(events[0].canonicalEvidence?.orderedIds).toBe(
    result.owners[0].rootPropertyIds
  )
  expect(events[3].canonicalEvidence?.orderedIds).toBe(
    result.owners[1].rootPropertyIds
  )
  expect(events.map((event) => event.canonicalEvidence?.orderedIds[0])).toEqual(
    ['one', 'one', 'one', 'two', 'two', 'two']
  )
  expect(new Set(events.map((event) => event.canonicalEvidence)).size).toBe(2)
  expect(events[0].historyCandidate?.events.map((e) => e.payload)).toEqual(
    events.map((e) => e.payload)
  )
})

it('reuses only owner reads from the same preparation and rejects replacement during resolution', () => {
  const lookup = vi.spyOn(manager, 'getPropertyById')
  const update = {
    target: {
      root: {
        ownerElementId: 'a-node',
        ownerElementType: 'sample',
        ownerPropertyName: 'pose',
        componentId: 'a'
      },
      sharedRoot: false,
      path: []
    },
    mutation: {
      kind: 'values' as const,
      propertyId: 'a',
      values: { position: [6, 7, 8] }
    }
  }
  const change = manager.prepareOwnerPropertyMutations((read) => {
    read('a')

    return [update]
  })

  manager.applyPreparedPropertyMutationBatch(change.properties)
  expect(lookup.mock.calls).toEqual([['a']])
  const Component = getPropertyComponent(type)

  if (!Component) {
    throw new Error('Missing test component')
  }

  const replacement = new Component({ id: 'a', type, position: [0, 0, 0] })

  expect(() =>
    manager.prepareOwnerPropertyMutations((read) => {
      read('a')
      manager._components.set('a', replacement)

      return [update]
    })
  ).toThrow('changed during resolution')
  expect(replacement.getValue()).toMatchObject({ position: [0, 0, 0] })
})

it('rejects a replaced component even when its id and values have not changed', () => {
  const prepared = manager.preparePropertyMutationBatch({
    operations: [
      { kind: 'values', propertyId: 'a', values: { position: [1, 2, 3] } },
      { kind: 'values', propertyId: 'b', values: { position: [2, 3, 4] } }
    ]
  })
  const Component = getPropertyComponent(type)

  if (!Component) {
    throw new Error('Missing test component')
  }

  const replacement = new Component({ id: 'b', type, position: [0, 0, 0] })

  manager._components.set('b', replacement)
  expect(() => manager.applyPreparedPropertyMutationBatch(prepared)).toThrow(
    'no longer matches'
  )
  expect(replacement.getValue()).toMatchObject({ position: [0, 0, 0] })
})
