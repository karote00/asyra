import { describe, expect, it, vi } from 'vitest'
import { RegionIndex } from '../queries/region-index.js'

const intersects = (
  a: { x: number; y: number; width: number; height: number },
  b: typeof a
) =>
  a.x <= b.x + b.width &&
  a.x + a.width >= b.x &&
  a.y <= b.y + b.height &&
  a.y + a.height >= b.y

describe('multilevel region index', () => {
  it('relocates a live identity without removing it or leaving stale entries', () => {
    const index = new RegionIndex<string>()
    const box = { x: 0, y: 0, width: 8, height: 8 }

    const at = (x: number) => index.query({ x, y: 1, width: 0, height: 0 })

    index.set('neighbor', box)
    index.set('moving', box)
    const remove = vi.spyOn(index, 'delete')

    const current = { ...box, x: 2 }

    index.set('moving', current)
    current.x = 50
    expect(at(1).values).toEqual(['neighbor'])
    expect(at(10).values).toEqual(['moving'])
    index.set('moving', { ...box, x: -55 })
    expect(at(10).values).toEqual([])
    expect(at(-55).values).toEqual(['moving'])
    expect(at(3).values).toEqual(['neighbor'])
    index.set('moving', { ...box, x: 90, width: 1000 })
    expect(at(-55).values).toEqual([])
    expect(at(1090).values).toEqual(['moving'])
    expect(remove).not.toHaveBeenCalled()
    expect(index.has('moving')).toBe(true)
    index.delete('moving')
    expect(at(90).values).toEqual([])
    expect(at(3).values).toEqual(['neighbor'])
    index.delete('neighbor')
    expect(at(3).visitedCells).toBe(0)
  })

  it('matches brute force across negative coordinates, boundary contact and mixed extents', () => {
    const index = new RegionIndex<number>()
    const entries = Array.from({ length: 3000 }, (_, id) => ({
      id,
      bounds: {
        x: (id % 100) * 40 - 2000,
        y: Math.floor(id / 100) * 50 - 750,
        width: id % 23 === 0 ? 10000 : 20,
        height: id % 19 === 0 ? 2000 : 10
      }
    }))

    for (const { id, bounds } of entries) {
      index.set(id, bounds)
    }

    for (let i = 0; i < 100; i++) {
      const region = {
        x: i * 37 - 2100,
        y: i * 13 - 800,
        width: i % 3 ? 70 : 0,
        height: 40
      }

      expect(index.query(region).values.sort((a, b) => a - b)).toEqual(
        entries.filter((e) => intersects(e.bounds, region)).map((e) => e.id)
      )
    }

    index.set(1, { x: 0, y: 0, width: 0, height: 0 })
    index.delete(2)
    expect(index.query({ x: 0, y: 0, width: 0, height: 0 }).values).toContain(1)
    expect(
      index.query({ x: -1e6, y: -1e6, width: 2e6, height: 2e6 }).values
    ).not.toContain(2)
  })
  it('visits local candidates rather than all 20000 entries on repeated queries', () => {
    const index = new RegionIndex<number>()

    for (let i = 0; i < 20000; i++) {
      index.set(i, { x: i * 50, y: 0, width: 10, height: 10 })
    }

    for (let i = 0; i < 10; i++) {
      const result = index.query({ x: 5000, y: 0, width: 10, height: 10 })

      expect(result.values).toEqual([100])
      expect(result.checkedEntries).toBeLessThan(5)
      expect(result.visitedCells).toBeLessThan(17)
    }

    index.set(100, { x: -100, y: 0, width: 10, height: 10 })
    expect(
      index.query({ x: 5000, y: 0, width: 10, height: 10 }).values
    ).toEqual([])
  })
  it('reads one rectangle per operation independent of the number of cells and candidates', () => {
    const index = new RegionIndex<number>()
    const read = vi.fn(
      (target: ReturnType<typeof box>, key: keyof ReturnType<typeof box>) =>
        target[key]
    )

    function box() {
      return { x: -1, y: -2, width: 96, height: 120 }
    }

    const rect = new Proxy(box(), { get: read })

    index.set(0, rect)
    const insertion = read.mock.calls.map(([, key]) => key).sort()

    for (let i = 1; i <= 80; i++) {
      index.set(i, { x: i, y: i, width: i % 4, height: 1 })
    }

    read.mockClear()
    const result = index.query(rect)
    const fields = ['height', 'width', 'x', 'y']

    expect(result.values).toHaveLength(81)
    expect.soft(insertion).toEqual(fields)
    expect.soft(read.mock.calls).toHaveLength(4)
    expect([...new Set(read.mock.calls.map(([, key]) => key))].sort()).toEqual(
      fields
    )
  })

  it('skips row probes for missing columns and retires relocated cells in both traversal orders', () => {
    const index = new RegionIndex<number>()

    const point = (x: number, y: number) => ({ x, y, width: 0, height: 0 })

    const narrow = { x: 0, y: 0, width: 0, height: 20 }
    const wide = { x: -200, y: -100, width: 500, height: 500 }

    for (let i = 0; i < 100; i++) {
      index.set(i, point(i % 2 ? 100 : -100, i))
    }

    expect.soft(index.query(narrow).visitedCells).toBe(0)
    index.set(101, point(0, 20))
    const hits = index.query(narrow)

    expect(hits.values).toEqual([101])
    expect.soft(hits.visitedCells).toBe(23)
    expect(index.query(wide).values).toEqual([
      ...Array.from({ length: 100 }, (_, i) => i),
      101
    ])
    index.set(101, point(-100, 4))
    expect.soft(index.query(narrow).visitedCells).toBe(0)
    index.set(101, point(0, 0))
    expect(index.query(narrow).values).toEqual([101])
    index.delete(101)
    expect.soft(index.query(narrow).visitedCells).toBe(0)

    for (let i = 0; i < 100; i++) {
      index.delete(i)
    }

    expect(index.query(wide).visitedCells).toBe(0)
  })

  it('rejects invalid bounds without losing the previous entry', () => {
    const index = new RegionIndex<string>()

    index.set('a', { x: 0, y: 0, width: 1, height: 1 })
    expect(() => index.set('a', { x: 0, y: 0, width: -1, height: 1 })).toThrow()
    expect(() => index.query({ x: NaN, y: 0, width: 1, height: 1 })).toThrow()
    expect(index.query({ x: 0, y: 0, width: 1, height: 1 }).values).toEqual([
      'a'
    ])
  })
})

it('scans a dense cell without allocating a map entry pair per candidate', () => {
  const index = new RegionIndex<number>()
  const bounds = { x: 0, y: 0, width: 1, height: 1 }
  const ids = Array.from({ length: 256 }, (_, id) => id)

  for (const id of ids) {
    index.set(id, bounds)
  }

  const entries = vi.spyOn(Map.prototype, Symbol.iterator)
  let pairs = 0

  try {
    const result = index.query(bounds)

    for (const map of entries.mock.instances) {
      pairs += map.size
    }

    expect(result.checkedEntries).toBe(ids.length)
    expect(result.values).toEqual(ids)
  } finally {
    entries.mockRestore()
  }

  expect(pairs).toBeLessThan(ids.length)
})
