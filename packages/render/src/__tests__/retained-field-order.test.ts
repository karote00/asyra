// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { RenderStrategyRegistry } from '../registries/render-strategy.js'
import { RenderSceneTree } from '../stores/scene-tree.js'

it('binds custom writes to one mirror order and retires them on replacement', () => {
  const strategies = new RenderStrategyRegistry()
  const keys = ['temperature', 'load', 'weight']

  strategies.register(
    'marker',
    Object.assign(vi.fn(), {
      directPropertyKeys: keys,
      directPropertyBatch: { keys, update: vi.fn(), updateMany: vi.fn() }
    })
  )
  const submit = vi.fn(() => true)
  const renderer = {
    strategies,
    updateElementFieldRows: submit,
    addElement: vi.fn(() => ({})),
    getElementById: vi.fn(() => ({})),
    requestRender: vi.fn(),
    registerLayer: vi.fn(),
    registerTeardownCleanup: vi.fn(() => () => undefined)
  }
  const ids = ['north', 'east', 'west']
  const order = {},
    inverseOrder = {}
  let active: object | undefined
  let batch: object | undefined
  const scene = {
    getElementById: (id: string) => ({
      get: (key: string) => (key === 'id' ? id : 'marker'),

      save: () => ({ id, type: 'marker', temperature: -1 }),

      getAllComputedData: () => ({ temperature: 0, load: 0, weight: 0 })
    }),

    getAppliedFieldBatch: (rows: object) =>
      rows === active ? batch : undefined
  }
  const store = new RenderSceneTree(renderer as never, scene as never)
  const mirror = (
    store as unknown as {
      computedDataMirror: {
        get: (id: string) => {
          computedDataSnapshot: Record<string, number>
          renderDataSnapshot: Record<string, number>
          rawDataSnapshot: Record<string, number>
        }
      }
    }
  ).computedDataMirror

  for (const id of ids) {
    store.addElementById(id)
  }

  const delivered = new Map<string, object>()

  function send(fields: string[], reverse: boolean, value: number) {
    const members = reverse ? [...ids].reverse() : ids
    const sample = {}
    const rows = members.map((id, i) => ({
      id,
      changes: fields.map((key, j) => ({
        owner: 'computed' as const,
        key,
        before: mirror.get(id).computedDataSnapshot[key],
        after: value + i + j * 10
      }))
    }))

    active = rows
    batch = {
      order: reverse ? inverseOrder : order,
      inverseOrder: reverse ? order : inverseOrder,
      keys: fields,
      sample,
      prior: fields.map((k) => delivered.get(k)),
      before: fields.map((_, j) =>
        Float64Array.from(rows, (r) => r.changes[j].before)
      ),
      after: fields.map((_, j) =>
        Float64Array.from(rows, (r) => r.changes[j].after)
      )
    }
    expect(store.tryUpdateFieldRows(rows)).toBe(true)
    for (const key of fields) {
      delivered.set(key, sample)
    }

    for (const { id, changes } of rows) {
      const entry = mirror.get(id)

      for (const { key, after } of changes) {
        expect(entry.computedDataSnapshot[key]).toBe(after)
        expect(entry.renderDataSnapshot[key]).toBe(after)
      }

      expect(entry.rawDataSnapshot.temperature).toBe(-1)
    }
  }

  send(keys, false, 1)
  send(['load', 'temperature'], true, 31)
  send(['weight'], false, 61)
  const old = mirror.get('east')

  store.addElementById('east')
  expect(mirror.get('east')).not.toBe(old)
  delivered.clear()
  send(keys, true, 91)
  send(keys, false, 121)
  expect(old.computedDataSnapshot.weight).toBe(62)
  expect(old.renderDataSnapshot.weight).toBe(62)
  expect(submit).toHaveBeenCalledTimes(5)
})
