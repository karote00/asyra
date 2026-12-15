import { expect, it } from 'vitest'
import {
  groupSelectionRelations,
  normalizeGroupSelection
} from '../selection/groups.js'

const entries: Record<string, { parentId?: string; groupSize?: number }> = {
  root: { groupSize: 2 },
  outer: { parentId: 'root', groupSize: 2 },
  nested: { parentId: 'outer', groupSize: 2 },
  a: { parentId: 'nested' },
  b: { parentId: 'nested' },
  c: { parentId: 'outer' },
  peer: { parentId: 'root' }
}

const row = (id: string) => (id === 'root' ? undefined : entries[id])

it('reduces complete branches bottom up without selecting a scene root or unrelated siblings', () => {
  expect(normalizeGroupSelection(['a', 'peer', 'b', 'c'], row)).toEqual([
    'outer',
    'peer'
  ])
  expect(normalizeGroupSelection(['peer', 'a', 'a', 'b'], row)).toEqual([
    'peer',
    'nested'
  ])
  expect(normalizeGroupSelection(['outer', 'a', 'peer'], row)).toEqual([
    'a',
    'peer'
  ])
  expect(
    normalizeGroupSelection(['a', 'nested', 'peer'], row, 'nested')
  ).toEqual(['nested', 'peer'])
  expect(normalizeGroupSelection(['a', 'c'], row)).toEqual(['a', 'c'])
  expect(normalizeGroupSelection(['nested'], row)).toEqual(['nested'])
  expect(normalizeGroupSelection([], row)).toEqual([])
})

it('keeps ancestor and descendant presentation separate from selection', () => {
  const selected = new Set(['nested'])
  const relation = groupSelectionRelations(selected, row)

  expect(relation('outer')).toBe('ancestor')
  expect(relation('a')).toBe('descendant')
  expect(relation('b')).toBe('descendant')
  expect(relation('nested')).toBeUndefined()
  expect(relation('c')).toBeUndefined()
  expect(relation('peer')).toBeUndefined()
  expect([...selected]).toEqual(['nested'])
})
