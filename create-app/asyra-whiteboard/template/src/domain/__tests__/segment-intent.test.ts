import { expect, it } from 'vitest'
import { MAX_ROUTE_WAYPOINTS } from '../model'
import { admitsSegment, manualRoute, slideSegment } from '../manual-route'

const points = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 200, y: 100 },
  { x: 200, y: 200 },
  { x: 300, y: 200 }
]

it('retains every remote corner when adjacent segments are edited in sequence', () => {
  const original = structuredClone(points)
  const start = { x: 0, y: 0 },
    end = { x: 300, y: 200 }
  const path = manualRoute(
    start,
    end,
    slideSegment(points, 1, { x: 150, y: 0 })
  )

  expect(path).toEqual([
    start,
    { x: 250, y: 0 },
    { x: 250, y: 100 },
    points[3],
    points[4],
    end
  ])
  const next = manualRoute(start, end, slideSegment(path, 2, { x: 0, y: 180 }))

  expect(next).toEqual([
    start,
    { x: 250, y: 0 },
    { x: 250, y: 280 },
    { x: 200, y: 280 },
    points[4],
    end
  ])
  expect(points).toEqual(original)
})

it('admits interior replacements at capacity but rejects extra terminal segments', () => {
  const full = Array.from({ length: MAX_ROUTE_WAYPOINTS }, () => ({
    x: 50,
    y: 0
  }))

  expect(admitsSegment(points, 0, full)).toBe(false)
  expect(admitsSegment(points, 1, full)).toBe(true)
  expect(admitsSegment(points, points.length - 2, full)).toBe(false)
  expect(admitsSegment(points, -1, [])).toBe(false)
})
