import type { Rect } from '@asyra/utils'
import type { Anchor, BoardNode, Point } from './model'
import { worldBounds } from './bounds'
import { expandBounds } from './bounds-index'

const CLEARANCE = 16
const EPSILON = 1e-7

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

function inside(p: Point, r: Rect) {
  return (
    p.x > r.x + EPSILON &&
    p.x < r.x + r.width - EPSILON &&
    p.y > r.y + EPSILON &&
    p.y < r.y + r.height - EPSILON
  )
}

export function crossesObstacle(a: Point, b: Point, r: Rect): boolean {
  let lo = 0,
    hi = 1

  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, r.x + EPSILON, r.x + r.width - EPSILON],
    [a.y, b.y - a.y, r.y + EPSILON, r.y + r.height - EPSILON]
  ] as const) {
    if (Math.abs(delta) < EPSILON) {
      if (start <= min || start >= max) {
        return false
      }
    } else {
      const t1 = (min - start) / delta,
        t2 = (max - start) / delta

      lo = Math.max(lo, Math.min(t1, t2))
      hi = Math.min(hi, Math.max(t1, t2))
      if (hi <= lo) {
        return false
      }
    }
  }

  return hi > lo && hi > EPSILON && lo < 1 - EPSILON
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

  const distances = [anchor.u, 1 - anchor.u, anchor.v, 1 - anchor.v]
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

interface SearchEntry {
  key: number
  x: number
  y: number
  direction: number
  cost: number
  rank: number
}

function orthogonalPath(
  start: Point,
  end: Point,
  obstacles: readonly ConnectionObstacle[]
): Point[] | null {
  if (obstacles.some((o) => inside(start, o.bounds) || inside(end, o.bounds))) {
    return null
  }

  const xs = [
    ...new Set([
      start.x,
      end.x,
      ...obstacles.flatMap((o) => [o.bounds.x, o.bounds.x + o.bounds.width])
    ])
  ].sort((a, b) => a - b)
  const ys = [
    ...new Set([
      start.y,
      end.y,
      ...obstacles.flatMap((o) => [o.bounds.y, o.bounds.y + o.bounds.height])
    ])
  ].sort((a, b) => a - b)
  const costs = new Map<number, number>(),
    previous = new Map<number, number>()
  const entries = new Map<number, SearchEntry>()
  const heap: SearchEntry[] = []

  const key = (x: number, y: number, direction: number) =>
    (y * xs.length + x) * 3 + direction

  const push = (entry: SearchEntry) => {
    heap.push(entry)
    let i = heap.length - 1

    while (i > 0) {
      const parent = Math.floor((i - 1) / 2),
        value = heap[parent]

      if (!value || value.rank <= entry.rank) {
        break
      }

      heap[i] = value
      i = parent
    }

    heap[i] = entry
  }

  const pop = () => {
    const first = heap[0],
      last = heap.pop()

    if (heap.length && last) {
      let i = 0

      while (i * 2 + 1 < heap.length) {
        let child = i * 2 + 1
        const right = heap[child + 1],
          left = heap[child]

        if (right && left && right.rank < left.rank) {
          child++
        }

        const next = heap[child]

        if (!next || next.rank >= last.rank) {
          break
        }

        heap[i] = next
        i = child
      }

      heap[i] = last
    }

    return first
  }

  const vertex = (ix: number, iy: number): Point => {
    const x = xs[ix],
      y = ys[iy]

    if (x === undefined || y === undefined) {
      throw new Error('Missing connection vertex')
    }

    return { x, y }
  }

  const initial = {
    x: xs.indexOf(start.x),
    y: ys.indexOf(start.y),
    direction: 2,
    cost: 0,
    rank: 0,
    key: 0
  }

  initial.key = key(initial.x, initial.y, initial.direction)
  costs.set(initial.key, 0)
  entries.set(initial.key, initial)
  push(initial)
  while (heap.length) {
    const current = pop()

    if (!current || current.cost !== costs.get(current.key)) {
      continue
    }

    const a = vertex(current.x, current.y)

    if (a.x === end.x && a.y === end.y) {
      const result = [end]
      let cursor = current.key

      while (previous.has(cursor)) {
        const parent = previous.get(cursor)
        const entry = parent === undefined ? undefined : entries.get(parent)

        if (!entry) {
          throw new Error('Incomplete connection path')
        }

        result.push(vertex(entry.x, entry.y))
        cursor = entry.key
      }

      return result.reverse()
    }

    for (const [dx, dy, direction] of [
      [-1, 0, 0],
      [1, 0, 0],
      [0, -1, 1],
      [0, 1, 1]
    ] as const) {
      const ix = current.x + dx,
        iy = current.y + dy
      const x = xs[ix],
        y = ys[iy]

      if (x === undefined || y === undefined) {
        continue
      }

      const b = { x, y }

      if (obstacles.some((o) => crossesObstacle(a, b, o.bounds))) {
        continue
      }

      const cost =
        current.cost +
        Math.abs(x - a.x) +
        Math.abs(y - a.y) +
        (current.direction !== 2 && direction !== current.direction
          ? CLEARANCE
          : 0)
      const id = key(ix, iy, direction)

      if (cost >= (costs.get(id) ?? Infinity)) {
        continue
      }

      const entry = {
        key: id,
        x: ix,
        y: iy,
        direction,
        cost,
        rank: cost + Math.abs(x - end.x) + Math.abs(y - end.y)
      }

      costs.set(id, cost)
      entries.set(id, entry)
      previous.set(id, current.key)
      push(entry)
    }
  }

  return null
}

function simplify(points: readonly Point[]) {
  const result: Point[] = []

  for (const point of points) {
    const b = result.at(-1),
      a = result.at(-2)

    if (b && Math.hypot(point.x - b.x, point.y - b.y) < EPSILON) {
      continue
    }

    if (
      a &&
      b &&
      Math.abs((b.x - a.x) * (point.y - b.y) - (b.y - a.y) * (point.x - b.x)) <
        EPSILON &&
      (b.x - a.x) * (point.x - b.x) + (b.y - a.y) * (point.y - b.y) >= 0
    ) {
      result.pop()
    }

    result.push(point)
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

export function routeConnection(
  node: Pick<BoardNode, 'start' | 'end' | 'borderWidth'>,
  nodes: ReadonlyMap<string, BoardNode>,
  endpoints: readonly [Point, Point],
  query: (bounds: Rect) => readonly ConnectionObstacle[]
): ConnectionRoute {
  const clearance = CLEARANCE + node.borderWidth / 2
  const start = lead(endpoints[0], node.start, nodes, clearance),
    end = lead(endpoints[1], node.end, nodes, clearance)
  let influence = expandBounds(
    pathBounds([...endpoints, start, end]),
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
    return result(endpoints)
  }

  const obstacles = new Map<string, ConnectionObstacle>()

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
          (o.id !== node.start?.targetId &&
            crossesObstacle(endpoints[0], start, o.bounds)) ||
          (o.id !== node.end?.targetId &&
            crossesObstacle(endpoints[1], end, o.bounds))
      )
    ) {
      return result([], true)
    }

    const path = orthogonalPath(start, end, candidates)

    if (!path) {
      return result([], true)
    }

    const points = simplify([endpoints[0], ...path, endpoints[1]])
    const bounds = pathBounds(points)

    if (!collect(bounds)) {
      return result(points)
    }
  }
}
