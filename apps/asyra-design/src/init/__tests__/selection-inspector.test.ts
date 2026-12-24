// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { UIContext } from '@asyra/ui-context'
import { UI_PROPERTIES } from '../../constants/ui-properties'
import { initSelectionInspector } from '../derived-state/selection-inspector'

it('reads new rows only, publishes changed panel fields and invalidates on removal', () => {
  const ui = new UIContext()
  const rows: Record<string, { type: string }> = {
    a: { type: 'vector' },
    b: { type: 'vector' },
    c: { type: 'vector' },
    fixed: { type: 'frame' },
    text: { type: 'text' }
  }
  const read = vi.fn((target: typeof rows, id: string) => target[id])
  const getRows = vi.fn(() => new Proxy(rows, { get: read }))

  initSelectionInspector(ui.registerProperty.bind(ui), getRows)
  const updates = ui.observeSelection((selectedIds) => ({
    selectedIds,
    elements: [],

    getComputed: () => ({ get: () => undefined })
  }))
  const key = UI_PROPERTIES.SELECTION_INSPECTOR
  const changes = vi.fn()

  ui.onChange(key, changes)
  const first = new Set(['a', 'b'])

  updates.select(first)
  expect(ui.get(key)).toMatchObject({
    title: 'Vector path',
    dimensionsUnavailable: false,
    ownerId: null
  })
  changes.mockClear()
  read.mockClear()
  const next = new Set([...first, 'c'])

  updates.select(next, {
    previous: first,
    current: next,
    added: ['c'],
    removed: []
  })
  expect(read.mock.calls.map(([, id]) => id)).toEqual(['c'])
  expect(getRows).toHaveBeenCalledTimes(2)
  expect(changes).not.toHaveBeenCalled()
  const mixed = new Set([...next, 'fixed'])

  updates.select(mixed, {
    previous: next,
    current: mixed,
    added: ['fixed'],
    removed: []
  })
  expect(ui.get(key)).toMatchObject({
    title: 'Selection',
    dimensionsUnavailable: true
  })
  updates.select(first, {
    previous: mixed,
    current: first,
    added: [],
    removed: ['c', 'fixed']
  })
  expect(ui.get(key)).toMatchObject({
    title: 'Vector path',
    dimensionsUnavailable: false
  })
  const one = new Set(['a'])

  updates.select(one, {
    previous: first,
    current: one,
    added: [],
    removed: ['b']
  })
  expect(ui.get(key)).toMatchObject({
    title: 'Vector path',
    ownerId: 'a',
    singleType: 'vector'
  })
  const replacement = new Set(['fixed', 'text'])

  updates.select(replacement, {
    previous: one,
    current: replacement,
    added: ['fixed', 'text'],
    removed: ['a']
  })
  expect(ui.get(key)).toMatchObject({
    title: 'Selection',
    dimensionsUnavailable: true,
    ownerId: null
  })
  const expanded = new Set([...replacement, 'b'])

  read.mockClear()
  updates.select(expanded, {
    previous: replacement,
    current: expanded,
    added: ['b'],
    removed: []
  })
  expect(read).not.toHaveBeenCalled()
  updates.select(new Set(['text']))
  expect(ui.get(key)).toMatchObject({ ownerId: 'text', singleType: 'text' })
  updates.select(new Set())
  expect(ui.get(key)).toBeNull()
})
