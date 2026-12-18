import { expect, it } from 'vitest'
import { BoundsIndex } from '../bounds-index'

it('checks each obstacle once and refreshes changed bounds within and across cells', () => {
  const index = new BoundsIndex()
  const region = { x: 0, y: 0, width: 1024, height: 1024 }
  const corner = { x: 0, y: 0, width: 5, height: 5 }
  const moved = { ...region, x: 10 }

  index.set('body', region)
  expect(index.query(region)).toEqual(['body'])
  expect(index.checks).toBe(1)
  index.set('body', moved)
  expect(index.query(corner)).toEqual([])
  expect(index.queryEntries(region)).toEqual([{ id: 'body', bounds: moved }])
  const arrows = new Set<string>()

  index.collectIds(region, arrows)
  expect([...arrows]).toEqual(['body'])
  expect(index.checks).toBe(4)
  index.set('body', { ...moved, x: 2000 })
  expect(index.query(region)).toEqual([])
  expect(index.checks).toBe(4)
  index.set('body', { ...region, width: 100000, height: 100000 })
  expect(index.query(corner)).toEqual(['body'])
  index.delete('body')
  expect(index.query(region)).toEqual([])
})

it('translates the index without changing cell membership, including new, replaced and oversized objects', () => {
  const index = new BoundsIndex()
  const bounds = { x: 10, y: 10, width: 20, height: 15 }

  index.set('original', bounds)
  index.set('large', { ...bounds, width: 100000, height: 100000 })
  index.translate(1000, -2000)
  const moved = { ...bounds, x: 1010, y: -1990 }

  expect(index.get('original')).toEqual(moved)
  expect(index.queryEntries(moved)).toContainEqual({
    id: 'original',
    bounds: moved
  })
  expect(index.query(moved).sort()).toEqual(['large', 'original'])
  expect(index.query(bounds)).toEqual([])
  index.set('new', bounds)
  index.set('original', bounds)
  expect(index.query(bounds).sort()).toEqual(['new', 'original'])
  index.translate(-1000, 2000)
  expect(index.get('new')).toMatchObject({ x: -990, y: 2010 })
  expect(index.query(bounds)).toEqual(['large'])
  index.clear()
  index.set('reset', bounds)
  expect(index.get('reset')).toEqual(bounds)
})
