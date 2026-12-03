import { expect, it } from 'vitest'
import {
  createValues,
  validatePatch,
  type BoardNode,
  type Point
} from '../model'
import { arrowEndpoints } from '../geometry'
import { crossesObstacle, routeConnection } from '../routing'
import { worldBounds } from '../bounds'

const node = (id: string, x: number): BoardNode => ({
  id,
  parentId: '',
  ...createValues('rectangle', { x, y: 0, width: 100, height: 100 })
})

const source = node('source', 0),
  target = node('target', 500)
const arrow: BoardNode = {
  id: 'arrow',
  parentId: '',
  ...createValues('arrow', {
    start: { targetId: 'source', u: 1, v: 0.5 },
    end: { targetId: 'target', u: 0, v: 0.5 }
  })
}

function passes(points: readonly Point[], p: Point) {
  return points.slice(1).some((b, i) => {
    const a = required(points[i])

    return (
      Math.abs(
        Math.hypot(a.x - p.x, a.y - p.y) +
          Math.hypot(b.x - p.x, b.y - p.y) -
          Math.hypot(b.x - a.x, b.y - a.y)
      ) < 1e-6
    )
  })
}

const guides = [
  { x: 200, y: 180 },
  { x: 400, y: 180 }
]

function resolve(preferences: Point[], bodies = [source, target]) {
  const nodes = new Map(bodies.map((n) => [n.id, n]))

  return routeConnection(
    arrow,
    nodes,
    arrowEndpoints(arrow, nodes),
    () => bodies.map((n) => ({ id: n.id, bounds: worldBounds(n) })),
    preferences
  )
}

it('routes through authored preferences without changing bound border endpoints', () => {
  const route = resolve(guides)

  expect(route.blocked).toBe(false)
  expect(route.points[0]).toEqual({ x: 100, y: 50 })
  expect(route.points.at(-1)).toEqual({ x: 500, y: 50 })
  expect(passes(route.points, required(guides[0]))).toBe(true)
  expect(passes(route.points, required(guides[1]))).toBe(true)
  const moved = resolve(guides, [source, { ...target, y: 220 }])

  expect(moved.points.at(-1)).toEqual({ x: 500, y: 270 })
  expect(passes(moved.points, required(guides[0]))).toBe(true)
})

it('resolves covered preferences outside obstacle clearance and avoids all bodies', () => {
  const blocker = { ...node('blocker', 170), y: 140, width: 100, height: 100 }
  const overlapping = {
    ...node('overlap', 230),
    y: 160,
    width: 100,
    height: 100
  }
  const bodies = [source, target, blocker, overlapping]
  const original = structuredClone(guides)
  const route = resolve(guides, bodies)

  expect(route.blocked).toBe(false)
  expect(route.points.length).toBeGreaterThan(2)
  for (const body of bodies) {
    for (let i = 1; i < route.points.length; i++) {
      expect(
        crossesObstacle(
          required(route.points[i - 1]),
          required(route.points[i]),
          worldBounds(body)
        )
      ).toBe(false)
    }
  }

  expect(guides).toEqual(original)
  expect(Math.max(...route.points.map((p) => p.y))).toBeGreaterThan(100)
})

it('preserves free authored polylines and admits only bounded finite waypoint data', () => {
  const values = createValues('arrow', { waypoints: guides })

  expect(values.waypoints).toEqual(guides)
  const route = routeConnection(
    { ...arrow, start: null, end: null },
    new Map(),
    [
      { x: 0, y: 0 },
      { x: 600, y: 300 }
    ],
    () => [],
    guides
  )

  expect(route.points).toEqual([{ x: 0, y: 0 }, ...guides, { x: 600, y: 300 }])
  for (const invalid of [
    null,
    [{ x: NaN, y: 1 }],
    [{ x: 1e8, y: 1 }],
    Array.from({ length: 257 }, () => ({ x: 0, y: 0 }))
  ]) {
    expect(() => validatePatch({ waypoints: invalid })).toThrow()
  }

  const first = createValues('arrow'),
    second = createValues('arrow')

  first.waypoints.push({ x: 1, y: 2 })
  expect(second.waypoints).toEqual([])
})

it('moves interior and terminal segments perpendicular to their direction', async () => {
  const { moveRouteSegment } = await import('../route-waypoints')
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 200, y: 100 }
  ]

  expect(moveRouteSegment(points, 1, { x: 30, y: 20 })).toEqual([
    { x: 130, y: 0 },
    { x: 130, y: 100 }
  ])
  expect(moveRouteSegment(points, 0, { x: 20, y: -50 })).toEqual([
    { x: 25, y: -50 },
    { x: 100, y: -50 },
    { x: 100, y: 100 }
  ])
  expect(moveRouteSegment(points, 2, { x: 40, y: 50 })).toEqual([
    { x: 100, y: 0 },
    { x: 100, y: 150 },
    { x: 175, y: 150 }
  ])
})

function required<T>(value: T | undefined | null): T {
  if (value == null) {
    throw new Error('Missing test fixture')
  }

  return value
}

it('chooses the nearest exposed union boundary and shares obstacle admission across preferences', async () => {
  const { clearRouteWaypoints } = await import('../route-waypoints')
  let reads = 0
  const obstacles = [
    { x: -100, y: -10, width: 200, height: 20 },
    { x: -10, y: -100, width: 20, height: 200 }
  ].map((bounds, i) => ({
    id: String(i),

    get bounds() {
      reads++

      return bounds
    }
  }))
  const points = Array.from({ length: 20 }, () => ({ x: 0, y: 0 }))
  const resolved = clearRouteWaypoints(points, obstacles)

  for (const point of resolved) {
    expect(Math.hypot(point.x, point.y)).toBeCloseTo(Math.sqrt(200), 6)
  }

  expect(reads).toBe(2)
})
