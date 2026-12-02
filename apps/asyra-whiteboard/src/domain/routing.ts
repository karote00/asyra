import { inversePoint } from './geometry'
import { clearRouteWaypoints } from './route-waypoints'
import type { Rect } from '@asyra/utils'
import type { Anchor, BoardNode, Point } from './model'
import { worldBounds } from './bounds'
import { expandBounds } from './bounds-index'

import {
  CLEARANCE,
  EPSILON,
  inside,
  crossesObstacle,
  orthogonalPath
} from './routing-search'
export { crossesObstacle } from './routing-search'

export interface ConnectionObstacle {
  id: string
  bounds: Rect
}
export interface ConnectionRoute {
  points: readonly Point[]
  influence: Rect
  blocked: boolean
  midpoint: Point
}

export function pathBounds(points: readonly Point[]): Rect {
  if (!points.length) {
    throw new Error('Connection bounds require points')
  }

  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  const x = Math.min(...xs),
    y = Math.min(...ys)

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

function lead(
  point: Point,
  anchor: Anchor | null,
  nodes: ReadonlyMap<string, BoardNode>,
  clearance: number
): Point {
  const target = anchor && nodes.get(anchor.targetId)

  if (!anchor || !target) {
    return point
  }

  const local = inversePoint(target, point)
  const u = local.x / target.width,
    v = local.y / target.height
  const distances = [u, 1 - u, v, 1 - v]
  const side = distances.indexOf(Math.min(...distances))
  const normal = [
    { x: -1, y: 0 },
    { x: 1, y: 0 },
    { x: 0, y: -1 },
    { x: 0, y: 1 }
  ][side]

  if (!normal) {
    throw new Error('Missing connection direction')
  }

  const c = Math.cos(target.rotation),
    s = Math.sin(target.rotation)
  const dx = normal.x * c - normal.y * s,
    dy = normal.x * s + normal.y * c
  const box = expandBounds(
    worldBounds(target),
    clearance + target.borderWidth / 2
  )
  const tx =
    Math.abs(dx) < EPSILON
      ? Infinity
      : (dx > 0 ? box.x + box.width - point.x : box.x - point.x) / dx
  const ty =
    Math.abs(dy) < EPSILON
      ? Infinity
      : (dy > 0 ? box.y + box.height - point.y : box.y - point.y) / dy
  const distance = Math.max(0, Math.min(tx, ty))

  return { x: point.x + dx * distance, y: point.y + dy * distance }
}

function simplify(points: readonly Point[]) {
  const result: Point[] = []

  for (const point of points) {
    let append = true

    while (result.length) {
      const b = result.at(-1),
        a = result.at(-2)

      if (!b) {
        break
      }

      if (Math.hypot(point.x - b.x, point.y - b.y) < EPSILON) {
        append = false
        break
      }

      if (
        !a ||
        Math.abs(
          (b.x - a.x) * (point.y - b.y) - (b.y - a.y) * (point.x - b.x)
        ) >= EPSILON
      ) {
        break
      }

      // Joined route legs can retrace a preference. Shorten only collinear
      // traversed geometry, then reconsider the newly adjacent vertices.
      result.pop()
    }

    if (append) {
      result.push(point)
    }
  }

  return result
}

function midpoint(points: readonly Point[], fallback: Point): Point {
  const lengths = points
    .slice(1)
    .map((p, i) =>
      Math.hypot(p.x - (points[i]?.x ?? p.x), p.y - (points[i]?.y ?? p.y))
    )
  let remaining = lengths.reduce((a, b) => a + b, 0) / 2

  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i],
      a = points[i],
      b = points[i + 1]

    if (!length || !a || !b) {
      continue
    }

    if (remaining <= length) {
      return {
        x: a.x + ((b.x - a.x) * remaining) / length,
        y: a.y + ((b.y - a.y) * remaining) / length
      }
    }

    remaining -= length
  }

  return fallback
}

interface RoutingObstacle extends ConnectionObstacle {
  body: Rect
}

function escapeLeads(
  point: Point,
  obstacles: readonly RoutingObstacle[]
): Point[] {
  if (!obstacles.some((o) => inside(point, o.bounds))) {
    return [point]
  }

  // A detached endpoint can start in padding. Cardinal escape segments may
  // cross padding, but never an actual body. Connected padding intervals are
  // merged so nearby objects do not trap an endpoint in overlapping margins.
  const leads: Point[] = []

  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ] as const) {
    const intervals: [number, number][] = []

    for (const { bounds } of obstacles) {
      const cross = dx ? point.y : point.x
      const min = dx ? bounds.y : bounds.x
      const extent = dx ? bounds.height : bounds.width

      if (cross <= min + EPSILON || cross >= min + extent - EPSILON) {
        continue
      }

      const axis = dx ? point.x : point.y
      const edge = dx ? bounds.x : bounds.y
      const size = dx ? bounds.width : bounds.height
      const direction = dx || dy
      const a = (edge - axis) * direction,
        b = (edge + size - axis) * direction

      intervals.push([Math.min(a, b), Math.max(a, b)])
    }

    intervals.sort((a, b) => a[0] - b[0])
    let distance = 0

    for (const [min, max] of intervals) {
      if (min > distance + EPSILON) {
        break
      }

      distance = Math.max(distance, max)
    }

    const lead = { x: point.x + dx * distance, y: point.y + dy * distance }

    if (
      distance > 0 &&
      !obstacles.some((o) => crossesObstacle(point, lead, o.body))
    ) {
      leads.push(lead)
    }
  }

  return leads
}

export function routeConnection(
  node: Pick<BoardNode, 'start' | 'end' | 'borderWidth'>,
  nodes: ReadonlyMap<string, BoardNode>,
  endpoints: readonly [Point, Point],
  query: (bounds: Rect) => readonly ConnectionObstacle[],
  waypoints: readonly Point[] = []
): ConnectionRoute {
  const clearance = CLEARANCE + node.borderWidth / 2
  const start = lead(endpoints[0], node.start, nodes, clearance),
    end = lead(endpoints[1], node.end, nodes, clearance)
  let influence = expandBounds(
    pathBounds([...endpoints, start, end, ...waypoints]),
    clearance
  )

  const result = (
    points: readonly Point[],
    blocked = false
  ): ConnectionRoute => ({
    points,
    blocked,
    influence: expandBounds(influence, clearance),
    midpoint: midpoint(points, endpoints[0])
  })

  if (!node.start && !node.end) {
    return result([endpoints[0], ...waypoints, endpoints[1]])
  }

  const obstacles = new Map<string, RoutingObstacle>()

  const collect = (bounds: Rect) => {
    let changed = false

    for (const obstacle of query(expandBounds(bounds, clearance))) {
      if (obstacles.has(obstacle.id)) {
        continue
      }

      if (
        (!node.start && inside(endpoints[0], obstacle.bounds)) ||
        (!node.end && inside(endpoints[1], obstacle.bounds))
      ) {
        continue
      }

      obstacles.set(obstacle.id, {
        id: obstacle.id,
        body: obstacle.bounds,
        bounds: expandBounds(obstacle.bounds, clearance)
      })
      changed = true
    }

    return changed
  }

  collect(influence)
  while (true) {
    const candidates = [...obstacles.values()]

    influence = pathBounds([
      ...candidates.flatMap((o) => [
        { x: o.bounds.x, y: o.bounds.y },
        { x: o.bounds.x + o.bounds.width, y: o.bounds.y + o.bounds.height }
      ]),
      { x: influence.x, y: influence.y },
      { x: influence.x + influence.width, y: influence.y + influence.height }
    ])
    if (
      candidates.some(
        (o) =>
          (node.start &&
            o.id !== node.start.targetId &&
            crossesObstacle(endpoints[0], start, o.bounds)) ||
          (node.end &&
            o.id !== node.end.targetId &&
            crossesObstacle(endpoints[1], end, o.bounds))
      )
    ) {
      return result([], true)
    }

    const starts = node.start ? [start] : escapeLeads(start, candidates)
    const ends = node.end ? [end] : escapeLeads(end, candidates)
    const preferences = clearRouteWaypoints(waypoints, candidates)
    const middle: Point[] = []

    for (let i = 1; i < preferences.length; i++) {
      const a = preferences[i - 1],
        b = preferences[i]

      if (!a || !b) {
        throw new Error('Missing route waypoint')
      }

      const path = orthogonalPath(a, b, candidates)

      if (!path) {
        return result([], true)
      }

      middle.push(...path)
    }

    let points: Point[] | undefined
    let best = Infinity

    for (const a of starts) {
      for (const b of ends) {
        const first = preferences[0],
          last = preferences.at(-1)
        const entrance = orthogonalPath(a, first ?? b, candidates)
        const exit = last ? orthogonalPath(last, b, candidates) : []
        const path = entrance && exit ? [...entrance, ...middle, ...exit] : null

        if (!path) {
          continue
        }

        const candidate = simplify([endpoints[0], ...path, endpoints[1]])
        const cost = candidate.slice(1).reduce((sum, p, i) => {
          const previous = candidate[i]

          if (!previous) {
            throw new Error('Missing route vertex')
          }

          return (
            sum +
            Math.hypot(p.x - previous.x, p.y - previous.y) +
            (i ? CLEARANCE : 0)
          )
        }, 0)

        if (cost < best) {
          best = cost
          points = candidate
        }
      }
    }

    if (!points) {
      return result([], true)
    }

    const bounds = pathBounds(points)

    if (!collect(bounds)) {
      return result(points)
    }
  }
}
