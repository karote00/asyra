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

it('does not enumerate dense selections for mounted leaves or a selected row', () => {
  const selected = new Set(Array.from({ length: 1000 }, (_, i) => 'id-' + i))
  const reads: string[] = []
  const relation = groupSelectionRelations(
    selected,
    (id) => {
      reads.push(id)

      return row(id)
    },
    () => undefined
  )

  expect(relation('id-5')).toBeUndefined()
  expect(relation('peer')).toBeUndefined()
  expect(reads).toEqual(['peer', 'root'])
})

it('shares one search budget including misses across mounted containers', () => {
  const reads: string[] = []
  const visited: string[] = []
  const branches = { first: ['one', 'two'], second: ['three', 'four'] }
  const relation = groupSelectionRelations(
    new Set(['a', 'b']),
    (id) => {
      reads.push(id)

      return row(id)
    },
    (id) => {
      visited.push(id)

      return branches[id as keyof typeof branches]
    }
  )

  expect(relation('first')).toBeUndefined()
  expect(relation('second')).toBeUndefined()
  expect(relation('nested')).toBe('ancestor')
  expect(relation('outer')).toBe('ancestor')
  expect(visited).toEqual(['first', 'one', 'two', 'second'])
  expect(reads.filter((id) => id === 'a')).toHaveLength(1)
  expect(reads.filter((id) => id === 'b')).toHaveLength(1)
})

it('handles a deeply nested collapsed branch without recursing', () => {
  const depth = 12000
  const ids = new Set(
    Array.from({ length: depth }, (_, i) => String(i + depth))
  )
  const relation = groupSelectionRelations(
    ids,
    () => undefined,
    (id) => [String(Number(id) + 1)]
  )

  expect(relation('0')).toBe('ancestor')
})

it('reuses an exhausted child branch when a visible parent is queried next', () => {
  const children = { upper: ['lower'], lower: ['a', 'b'] }

  const readChildren = (id: string) => children[id as keyof typeof children]

  const visited: string[] = []
  const relation = groupSelectionRelations(
    new Set(['1', '2', '3', '4']),
    row,
    (id) => {
      visited.push(id)

      return readChildren(id)
    }
  )

  expect(relation('lower')).toBeUndefined()
  expect(relation('upper')).toBeUndefined()
  expect(visited).toEqual(['lower', 'a', 'b', 'upper'])
})

it('short-circuits at hidden descendants and keeps relation precedence', () => {
  const selected = new Set(['outer', 'a', 'peer'])
  const calls: string[] = []
  const relation = groupSelectionRelations(selected, row, (id) => {
    calls.push(id)

    return id === 'nested' ? ['a', 'b'] : undefined
  })

  expect(relation('nested')).toBe('ancestor')
  expect(relation('nested')).toBe('ancestor')
  expect(relation('b')).toBe('descendant')
  expect(relation('a')).toBeUndefined()
  expect(calls).toEqual(['nested', 'b'])
})
