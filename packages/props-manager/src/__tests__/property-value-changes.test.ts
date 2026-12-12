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
  const prepared = manager.preparePropertyMutationBatch({ operations })

  expect(reads).toHaveBeenCalledTimes(1)
  const result = manager.applyPreparedPropertyMutationBatch(prepared)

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
