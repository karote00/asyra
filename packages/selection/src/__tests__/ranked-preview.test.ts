import { assert, expect, it } from 'vitest'
import BaseSelection from '../selections/base-selection.js'

const createSelection = () =>
  new BaseSelection({
    selectionType: 'element',
    selectAction: 'selectElements',
    eventName: 'selectElements'
  })

const resolve = (id: string) => id

it('does not insert retained members into a new set when a small range changes', () => {
  const selection = createSelection()
  const apply = selection.beginRankedPreview()
  const ids = Array.from({ length: 2048 }, (_, rank) => 'row-' + rank)
  const first = apply(
    {
      reset: true,
      added: ids.map((id, rank) => ({ id, rank })),
      removed: []
    },
    resolve
  )

  assert.isDefined(first)

  const insert = Set.prototype.add
  let retainedWrites = 0

  const next = () =>
    apply(
      {
        reset: false,
        removed: [2047],
        added: [{ id: 'replacement', rank: 2047 }]
      },
      resolve
    )

  let second: ReturnType<typeof next>

  try {
    Set.prototype.add = function (value) {
      if (
        typeof value === 'string' &&
        value.startsWith('row-') &&
        value !== 'row-2047'
      ) {
        retainedWrites++
      }

      return insert.call(this, value)
    }

    second = next()
    second?.current.has('row-0')
    second?.current.values().next()
  } finally {
    Set.prototype.add = insert
  }

  assert.isDefined(second)
  expect(second.previous).toBe(first.current)
  expect(second.current.size).toBe(ids.length)
  expect(second.added).toEqual(['replacement'])
  expect(second.removed).toEqual(['row-2047'])
  expect(retainedWrites).toBe(0)
  expect([...second.current]).toEqual([...ids.slice(0, -1), 'replacement'])
  expect([...first.current]).toEqual(ids)
})

it('keeps native public sets and held ranked reads independent across pages and resets', () => {
  const selection = createSelection()
  const apply = selection.beginRankedPreview()

  const add = (rank: number, id: string) => ({ rank, id })

  const first = apply(
    {
      reset: true,
      removed: [],
      added: [add(4, 'b'), add(2, 'a'), add(300, 'c'), add(256, 'b')]
    },
    resolve
  )

  assert.isDefined(first)
  const retained = selection.getSelectedIds()

  expect(retained).toBeInstanceOf(Set)
  expect(structuredClone(retained)).toEqual(new Set(['a', 'b', 'c']))
  const iterator = first.current.values()
  const second = apply(
    { reset: false, removed: [4, 2], added: [add(1, 'd')] },
    resolve
  )

  assert.isDefined(second)
  expect(selection.getPrevSelectedIds()).toBe(retained)
  expect([...iterator]).toEqual(['a', 'b', 'c'])
  expect([...second.current]).toEqual(['d', 'b', 'c'])
  const third = apply(
    { reset: false, removed: [256], added: [add(257, 'e')] },
    resolve
  )

  assert.isDefined(third)
  expect([...retained]).toEqual(['a', 'b', 'c'])
  expect(second.current.has('b')).toBe(true)
  expect(third.current.has('b')).toBe(false)
  expect([...third.current]).toEqual(['d', 'e', 'c'])
  const reset = apply(
    { reset: true, removed: [], added: [add(42, 'f')] },
    resolve
  )

  assert.isDefined(reset)
  expect(reset.removed).toEqual(['d', 'e', 'c'])
  expect([...reset.current]).toEqual(['f'])
  expect([...third.current]).toEqual(['d', 'e', 'c'])
})

it('matches ordered membership through mixed additions, removals, remaps and toggles', () => {
  const selection = createSelection()
  const initial = Array.from({ length: 380 }, (_, i) => 'item-' + i)

  selection.select(initial)
  const apply = selection.beginRankedPreview()
  const hits = new Map<number, string>()
  const held: [ReadonlySet<string>, string[]][] = []
  let previous = initial

  for (let step = 0; step < 96; step++) {
    const reset = step % 31 === 0

    if (reset) {
      hits.clear()
    }

    const added = []
    const removed = []

    for (let j = 0; j < 27; j++) {
      const rank = (step * 103 + j * 127) % 1019

      if (hits.delete(rank)) {
        removed.push(rank)
      }

      if ((step + j) % 5) {
        const id = 'item-' + ((rank + step * 137) % 630)

        hits.set(rank, id)
        added.push({ rank, id })
      }
    }

    const delta = apply({ reset, added, removed }, resolve, initial)
    const ordered = new Set(
      [...hits].sort(([a], [b]) => a - b).map(([, id]) => id)
    )
    const prefix = new Set(initial)
    const ids = [
      ...initial.filter((id) => !ordered.has(id)),
      ...[...ordered].filter((id) => !prefix.has(id))
    ]
    const before = new Set(previous)
    const after = new Set(ids)
    const additions = ids.filter((id) => !before.has(id))
    const removals = previous.filter((id) => !after.has(id))

    if (!additions.length && !removals.length) {
      expect(delta).toBeUndefined()
      continue
    }

    assert.isDefined(delta)
    expect(delta.added).toEqual(additions)
    expect(new Set(delta.removed)).toEqual(new Set(removals))
    expect(delta.current.size).toBe(ids.length)
    expect([...delta.current]).toEqual(ids)
    if (!(step % 7)) {
      held.push([delta.current, ids])
    }

    previous = ids
  }

  for (const [snapshot, ids] of held) {
    expect([...snapshot]).toEqual(ids)
    expect(snapshot.has(ids[0])).toBe(true)
  }
})

it('supports standard set operations on a retained preview without changing the next view', () => {
  const selection = createSelection()
  const apply = selection.beginRankedPreview()
  const delta = apply(
    {
      reset: true,
      removed: [],
      added: [
        { id: 'first', rank: 0 },
        { id: 'second', rank: 1 }
      ]
    },
    resolve
  )

  assert.isDefined(delta)

  const held = delta.current
  const keys = held.keys()
  const next = apply(
    {
      reset: false,
      removed: [0],
      added: [{ id: 'third', rank: 2 }]
    },
    resolve
  )

  assert.isDefined(next)
  expect(held.difference(new Set(['first']))).toEqual(new Set(['second']))
  expect([...keys]).toEqual(['first', 'second'])
  expect([...held.entries()]).toEqual([
    ['first', 'first'],
    ['second', 'second']
  ])
  expect([...next.current]).toEqual(['second', 'third'])
  const native = selection.getSelectedIds()

  expect(selection.getSelectedIds()).toBe(native)
  selection.clear()
  expect(selection.getSelectedIds().size).toBe(0)
  expect(native.size).toBe(0)
  expect([...held]).toEqual(['first', 'second'])
})

it('keeps the previous membership stable for a resolver that checks existing selection', () => {
  const selection = createSelection()
  const apply = selection.beginRankedPreview()
  const first = apply(
    { reset: true, added: [{ rank: 0, id: 'parent' }], removed: [] },
    resolve
  )

  assert.isDefined(first)
  const before = first.current
  const next = apply(
    {
      reset: false,
      removed: [0],
      added: [
        { rank: 1, id: 'first' },
        { rank: 2, id: 'second' }
      ]
    },
    (id) => (before.has('parent') && !before.has('first') ? id : null)
  )

  expect([...(next?.current ?? [])]).toEqual(['first', 'second'])
  expect([...before]).toEqual(['parent'])
})
