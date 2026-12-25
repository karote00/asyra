import { describe, it, expect, beforeEach, vi, assert } from 'vitest'
import BaseSelection from '../selections/base-selection.js'

describe('Selection', () => {
  let selection: BaseSelection

  beforeEach(() => {
    selection = new BaseSelection({
      selectionType: 'element',
      selectAction: 'selectElements',
      eventName: 'selectElements'
    })
  })

  it('uses only changed ranks for resolution and membership checks across pages', () => {
    const apply = selection.beginRankedPreview()
    const resolve = vi.fn((id: string) => (id === 'ignored' ? null : id))
    const initial = ['held', 'toggle']

    selection.select(initial)
    const first = apply(
      {
        reset: true,
        removed: [],
        added: [
          { rank: 1000000, id: 'end' },
          { rank: 128, id: 'middle' },
          { rank: 1, id: 'toggle' },
          { rank: 0, id: 'ignored' }
        ]
      },
      resolve,
      initial
    )

    assert.isDefined(first)
    const previous = first.current

    expect([...previous]).toEqual(['held', 'middle', 'end'])
    expect(first.removed).toEqual(['toggle'])
    const has = vi.spyOn(previous, 'has')

    resolve.mockClear()
    const next = apply(
      { reset: false, removed: [0], added: [{ rank: 127, id: 'start' }] },
      resolve
    )

    assert.isDefined(next)
    expect(resolve).toHaveBeenCalledExactlyOnceWith('start')
    expect(has.mock.calls.flat()).toEqual(['start'])
    expect([...next.current]).toEqual(['held', 'start', 'middle', 'end'])
    expect([...previous]).toEqual(['held', 'middle', 'end'])
    const last = apply(
      { reset: false, removed: [1, 128, 1000000], added: [] },
      resolve
    )

    assert.isDefined(last)
    expect([...last.current]).toEqual(['held', 'toggle', 'start'])
    expect(last.added).toEqual(['toggle'])
    expect(last.removed).toEqual(['middle', 'end'])
    expect(
      apply({ reset: false, removed: [], added: [] }, resolve)
    ).toBeUndefined()
    expect(
      apply({ reset: true, removed: [], added: [] }, resolve)?.current.size
    ).toBe(0)
  })

  it('reports each changed member once without recording transient snapshots', () => {
    selection.select(['a', 'b'])
    const previous = selection.getSelectedIds()
    const changes = selection.changes.slice()

    expect(selection.preview(['b', 'a', 'a'])).toBeUndefined()
    expect(selection.getSelectedIds()).toBe(previous)
    const delta = selection.preview(['b', 'c', 'b'])

    expect(delta).toEqual({
      previous,
      current: new Set(['b', 'c']),
      added: ['c'],
      removed: ['a']
    })
    expect(selection.getPrevSelectedIds()).toBe(previous)
    expect(selection.getSelectedIds()).toBe(delta?.current)
    expect(selection.changes).toEqual(changes)
    selection.preview([])
    expect([...previous]).toEqual(['a', 'b'])
  })

  it('should initialize with no selected ids', () => {
    expect(selection.getSelectedIds()).toEqual(new Set([]))
    expect(selection.getPrevSelectedIds()).toEqual(new Set([]))
  })

  it('should select ids correctly', () => {
    selection.select(['id1', 'id2'])

    expect(selection.getSelectedIds()).toEqual(new Set(['id1', 'id2']))
  })

  it('should deselect id correctly', () => {
    selection.select(['id1', 'id2'])
    selection.deselect(['id1'])

    expect(selection.getSelectedIds()).toEqual(new Set(['id2']))
  })

  it('should clear selection correctly', () => {
    selection.select(['id1', 'id2'])
    selection.clear()

    expect(selection.getSelectedIds()).toEqual(new Set([]))
  })

  it('should store previous selected ids when selecting', () => {
    expect(selection.getPrevSelectedIds()).toEqual(new Set([]))

    selection.select(['id1', 'id2'])
    expect(selection.getPrevSelectedIds()).toEqual(new Set([]))

    selection.select(['id3'])
    expect(selection.getPrevSelectedIds()).toEqual(new Set(['id1', 'id2']))
  })

  it('should store previous selected ids when deselecting', () => {
    selection.select(['id1', 'id2'])
    selection.deselect(['id1'])

    expect(selection.getPrevSelectedIds()).toEqual(new Set(['id1', 'id2']))
  })

  it('should store previous selected ids when clearing', () => {
    selection.select(['id1', 'id2'])
    selection.clear()

    expect(selection.getPrevSelectedIds()).toEqual(new Set(['id1', 'id2']))
  })

  it('should not add change for no-op select([]) when already empty', () => {
    selection.select([])

    expect(selection.changes).toEqual([])
  })

  it('should not add change for no-op clear() when already empty', () => {
    selection.clear()

    expect(selection.changes).toEqual([])
  })

  it('should not add change for no-op deselect on missing id', () => {
    selection.select(['id1'])
    selection.cleanChanges()

    selection.deselect(['missing-id'])

    expect(selection.changes).toEqual([])
    expect(selection.getSelectedIds()).toEqual(new Set(['id1']))
  })
})
