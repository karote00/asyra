// @vitest-environment node
import {
  SCENE_TREE_ACTIONS,
  MIXED_STRING,
  type ComputedAttrs
} from '@asyra/utils'
import { it, expect, vi } from 'vitest'
import { UIContext } from '../ui-context.js'

it('visits additions once, reopens mixed fields on removal and respects missing values', () => {
  const ui = new UIContext()
  const read = vi.fn((id: string, key: string) =>
    key === 'x'
      ? Number(id)
      : ({ '1': 8, '2': 8, '3': 8 } as Record<string, number>)[id]
  )
  const resolve = vi.fn((id: string) => ({
    get: <K extends keyof ComputedAttrs>(key: K) =>
      read(id, String(key)) as ComputedAttrs[K] | undefined
  }))
  const updates = ui.observeSelection((selectedIds) => ({
    selectedIds,
    elements: [],
    getComputed: resolve
  }))

  for (const key of ['x', 'width']) {
    ui.registerProperty(key, {
      aggregate: true,
      defaultValue: -1,
      triggers: { onSelectionChange: true }
    })
  }

  let previous = new Set(['1', '2'])

  updates.select(previous)

  const change = (added: string[], removed: string[]) => {
    const current = new Set(
      [...previous].filter((id) => !removed.includes(id)).concat(added)
    )

    read.mockClear()
    resolve.mockClear()
    updates.select(current, { previous, current, added, removed })
    previous = current
  }

  expect(ui.get('x')).toBe(MIXED_STRING)
  change(['3'], [])
  expect(resolve).toHaveBeenCalledExactlyOnceWith('3')
  expect(read.mock.calls).toEqual([['3', 'width']])
  change([], ['1', '2'])
  expect(read.mock.calls).toEqual([['3', 'x']])
  expect(ui.get('x')).toBe(3)
  change(['0'], [])
  change([], ['3'])
  expect(ui.get('width')).toBe(-1)
  expect(ui.get('x')).toBe(0)
  change([], ['0'])
  expect(ui.get('x')).toBe(-1)
  updates.dispose()
})

it('invalidates completed aggregates on a field edit and keeps custom collection in document order', () => {
  const ui = new UIContext()
  const positions: Record<string, number> = { a: 1, b: 2, c: 1 }
  const resolve = vi.fn(
    (id: string) => ({ id, x: positions[id] }) as ComputedAttrs
  )
  const updates = ui.observeSelection((selectedIds) => ({
    selectedIds,
    elements: [],
    getComputed: resolve
  }))

  ui.registerProperty('x', {
    aggregate: true,
    defaultValue: 0,
    triggers: { key: 'x', onSelectionChange: true }
  })
  ui.registerProperty('first', {
    aggregate: true,
    defaultValue: '',
    triggers: { onSelectionChange: true },

    collect: () => {
      let value = ''

      return {
        add(_, id) {
          value = id

          return false
        },

        result: () => value
      }
    }
  })
  const previous = new Set(['a', 'b'])
  const current = new Set(['a', 'b', 'c'])

  updates.select(previous)
  expect(ui.get('x')).toBe(MIXED_STRING)
  positions.b = 1
  updates.apply([
    {
      id: 'b',
      eventName: 'updateComputedData',
      action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
      key: 'x',
      owner: 'computed',
      before: 2,
      after: 1
    }
  ])
  expect(ui.get('x')).toBe(1)
  updates.select(current, { previous, current, added: ['c'], removed: [] })
  expect(ui.get('x')).toBe(1)
  expect(ui.get('first')).toBe('a')
  resolve.mockClear()
  const next = new Set(['c', 'a', 'b', 'd'])

  updates.select(next, {
    previous: current,
    current: next,
    added: ['d'],
    removed: []
  })
  expect(ui.get('first')).toBe('c')
  expect(resolve.mock.calls.flat()).toEqual(['c', 'd'])
  updates.dispose()
})
