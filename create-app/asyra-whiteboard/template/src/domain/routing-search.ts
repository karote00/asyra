import type { Point, RouteWaypoint } from './model'
import {
  RoutingGraph,
  type RouteObstacle,
  type RoutingWork
} from './routing-graph'
import { RouteHeap } from './routing-heap'
import {
  crossesObstacle,
  EPSILON,
  NO_DIRECTION,
  bendCost,
  cardinalDirection,
  routeTangentAxis
} from './route-geometry'

export interface RouteTerminal {
  point: Point
  endpoint: Point
}

interface SearchEntry {
  key: number
  vertex: number
  phase: number
  direction: number
  pendingAxis: number
  cost: number
  quality: number
  rank: number
  previous?: SearchEntry
  origin: Point
}

const distance = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

const samePoint = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON

const center = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2
})

const capLength = (terminal: RouteTerminal) =>
  Math.hypot(
    terminal.point.x - terminal.endpoint.x,
    terminal.point.y - terminal.endpoint.y
  )

// With opposing ports a clear centered dogleg attains the Manhattan
// lower bound, minimum turns and zero extra margin cost. Keep the same
// center tie-break as the graph. Never shortcut an obstructed corridor.
function directPath(
  a: RouteTerminal,
  b: RouteTerminal,
  obstacles: readonly RouteObstacle[]
) {
  const start = a.point,
    end = b.point
  const dx = end.x - start.x,
    dy = end.y - start.y
  const horizontal =
    start.y === a.endpoint.y &&
    end.y === b.endpoint.y &&
    (start.x - a.endpoint.x) * dx > 0 &&
    (b.endpoint.x - end.x) * dx > 0
  const vertical =
    start.x === a.endpoint.x &&
    end.x === b.endpoint.x &&
    (start.y - a.endpoint.y) * dy > 0 &&
    (b.endpoint.y - end.y) * dy > 0

  if (!horizontal && !vertical) {
    return
  }

  const mid = center(start, end)
  const first = horizontal ? { x: mid.x, y: start.y } : { x: start.x, y: mid.y }
  const last = horizontal ? { x: mid.x, y: end.y } : { x: end.x, y: mid.y }

  for (const { margin } of obstacles) {
    if (
      crossesObstacle(start, first, margin) ||
      crossesObstacle(first, last, margin) ||
      crossesObstacle(last, end, margin)
    ) {
      return
    }
  }

  return [a.endpoint, start, first, last, end, b.endpoint]
}

/** Direction and ordered preference progress are part of one shortest-path state. */
export function searchRoute(
  starts: readonly RouteTerminal[],
  ends: readonly RouteTerminal[],
  preferences: readonly RouteWaypoint[],
  obstacles: readonly RouteObstacle[],
  work: RoutingWork
): Point[] | null {
  if (!starts.length || !ends.length) {
    return null
  }

  const firstStart = starts[0],
    firstEnd = ends[0]

  if (!firstStart || !firstEnd) {
    return null
  }

  if (!preferences.length && starts.length === 1 && ends.length === 1) {
    const path = directPath(firstStart, firstEnd, obstacles)

    if (path) {
      return path
    }
  }

  const stages = [firstStart.point, ...preferences, firstEnd.point]
  const centers = stages
    .slice(1)
    .map((point, i) => center(stages[i] as Point, point))
  const graph = new RoutingGraph(
    [...starts, ...ends].map((t) => t.point).concat(preferences),
    centers,
    obstacles,
    work
  )
  const remaining: number[] = []

  for (let i = preferences.length - 1; i >= 0; i--) {
    const point = preferences[i] as Point
    const next = preferences[i + 1]

    remaining[i] = next
      ? distance(point, next) + (remaining[i + 1] ?? 0)
      : Math.min(
          ...ends.map((end) => distance(point, end.point) + capLength(end))
        )
  }

  const heuristic = (point: Point, phase: number) => {
    const target = preferences[phase]

    return target
      ? distance(point, target) + (remaining[phase] ?? 0)
      : Math.min(
          ...ends.map((end) => distance(point, end.point) + capLength(end))
        )
  }

  const heap = new RouteHeap<SearchEntry>(
    (a, b) => a.rank - b.rank || a.quality - b.quality || a.key - b.key
  )
  const best = new Map<number, SearchEntry>()
  let winner:
    | { entry: SearchEntry; end: Point; cost: number; quality: number }
    | undefined

  function admit(entry: SearchEntry) {
    const point = graph.point(entry.vertex)
    let preference = preferences[entry.phase]

    while (preference && samePoint(point, preference)) {
      if (preference.tangent !== undefined) {
        const axis = routeTangentAxis(preference.tangent)

        if (entry.direction === NO_DIRECTION || entry.direction % 2 !== axis) {
          if (entry.pendingAxis !== 2 && entry.pendingAxis !== axis) {
            return
          }

          entry.pendingAxis = axis
        }
      }

      entry.phase++
      preference = preferences[entry.phase]
    }

    entry.key =
      ((entry.phase * graph.size + entry.vertex) * 5 + entry.direction) * 3 +
      entry.pendingAxis
    entry.rank = entry.cost + heuristic(point, entry.phase)
    const previous = best.get(entry.key)

    if (
      previous &&
      (entry.cost > previous.cost + EPSILON ||
        (Math.abs(entry.cost - previous.cost) <= EPSILON &&
          entry.quality >= previous.quality - EPSILON))
    ) {
      return
    }

    best.set(entry.key, entry)
    heap.push(entry)
  }

  for (const start of starts) {
    admit({
      key: 0,
      vertex: graph.vertex(start.point),
      phase: 0,
      direction: cardinalDirection(start.endpoint, start.point),
      pendingAxis: 2,
      cost: capLength(start),
      quality: 0,
      rank: 0,
      origin: start.endpoint
    })
  }

  while (heap.size) {
    const current = heap.pop()

    if (!current || best.get(current.key) !== current) {
      continue
    }

    if (winner && current.rank > winner.cost + EPSILON) {
      break
    }

    work.settledStates++
    const a = graph.point(current.vertex)

    if (current.phase === preferences.length) {
      for (const end of ends) {
        if (!samePoint(a, end.point)) {
          continue
        }

        const direction = cardinalDirection(end.point, end.endpoint)

        if (
          current.pendingAxis !== 2 &&
          (direction === NO_DIRECTION || direction % 2 !== current.pendingAxis)
        ) {
          continue
        }

        if (
          direction !== NO_DIRECTION &&
          current.direction !== NO_DIRECTION &&
          (direction + 2) % 4 === current.direction
        ) {
          continue
        }

        const turn = bendCost(current.direction, direction)
        const cost = current.cost + capLength(end) + turn
        const quality =
          current.quality + (turn ? distance(a, centers.at(-1) as Point) : 0)

        if (
          !winner ||
          cost < winner.cost - EPSILON ||
          (Math.abs(cost - winner.cost) <= EPSILON &&
            quality < winner.quality - EPSILON)
        ) {
          winner = { entry: current, end: end.endpoint, cost, quality }
        }
      }
    }

    for (let direction = 0; direction < 4; direction++) {
      if (current.pendingAxis !== 2 && direction % 2 !== current.pendingAxis) {
        continue
      }

      const lastPreference = preferences[current.phase - 1]
      const explicitReturn =
        lastPreference &&
        lastPreference.tangent === undefined &&
        samePoint(a, lastPreference)

      if (
        current.direction !== NO_DIRECTION &&
        (direction + 2) % 4 === current.direction &&
        !explicitReturn
      ) {
        continue
      }

      const next = graph.neighbor(current.vertex, direction)

      if (!next) {
        continue
      }

      const turn = bendCost(current.direction, direction)
      const cost = current.cost + next.cost + turn
      const targetCenter = centers[current.phase] ?? (centers.at(-1) as Point)
      const quality = current.quality + (turn ? distance(a, targetCenter) : 0)

      admit({
        key: 0,
        vertex: next.vertex,
        phase: current.phase,
        direction,
        pendingAxis: 2,
        cost,
        quality,
        rank: 0,
        previous: current,
        origin: current.origin
      })
    }
  }

  if (!winner) {
    return null
  }

  const result = [winner.end]
  let entry: SearchEntry | undefined = winner.entry

  while (entry) {
    result.push(graph.point(entry.vertex))
    entry = entry.previous
  }

  result.push(winner.entry.origin)

  return result.reverse()
}
