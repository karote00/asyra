import type { Rect } from '@asyra/utils'
import type { BoardNode, Point, RouteWaypoint } from './model'
import { manualRoute } from './manual-route'
import { clearRouteWaypoints } from './route-waypoints'
import { expandBounds } from './bounds-index'
import {
  CLEARANCE,
  inside,
  pathBounds,
  routeMidpoint,
  simplifyRoute
} from './route-geometry'
import { routeTerminals } from './routing-ports'
import { searchRoute } from './routing-search'
import {
  createRoutingWork,
  type RouteObstacle,
  type RoutingWork
} from './routing-graph'
export { crossesObstacle } from './route-geometry'

export interface ConnectionObstacle {
  id: string
  bounds: Rect
}
export interface ConnectionRoute {
  points: readonly Point[]
  preferences: readonly RouteWaypoint[]
  influence: Rect
  blocked: boolean
  midpoint: Point
}

export function routeConnection(
  node: Pick<BoardNode, 'start' | 'end' | 'borderWidth'>,
  nodes: Pick<ReadonlyMap<string, BoardNode>, 'get'>,
  endpoints: readonly [Point, Point],
  query: (bounds: Rect) => readonly ConnectionObstacle[],
  waypoints: readonly RouteWaypoint[] = [],
  work: RoutingWork = createRoutingWork()
): ConnectionRoute {
  const radius = node.borderWidth / 2
  let preferences = [...waypoints]
  let influence = expandBounds(
    pathBounds([...endpoints, ...waypoints]),
    CLEARANCE + radius
  )

  const result = (
    points: readonly Point[],
    blocked = false
  ): ConnectionRoute => ({
    points,
    preferences,
    blocked,
    influence: expandBounds(influence, CLEARANCE + radius),
    midpoint: routeMidpoint(points, endpoints[0])
  })

  if (!node.start && !node.end) {
    return result([endpoints[0], ...waypoints, endpoints[1]])
  }

  if (waypoints[0]?.manual) {
    const points = manualRoute(endpoints[0], endpoints[1], waypoints)

    return result(points, points.length < 2)
  }

  const obstacles = new Map<string, RouteObstacle>()
  const ignored = new Set<string>()

  const collect = (bounds: Rect) => {
    let changed = false

    for (const obstacle of query(expandBounds(bounds, CLEARANCE + radius))) {
      if (obstacles.has(obstacle.id) || ignored.has(obstacle.id)) {
        continue
      }

      const body = obstacle.bounds

      work.obstacleReads++
      if (
        (!node.start && inside(endpoints[0], body)) ||
        (!node.end && inside(endpoints[1], body))
      ) {
        ignored.add(obstacle.id)
        continue
      }

      const hard = expandBounds(body, radius)

      obstacles.set(obstacle.id, {
        id: obstacle.id,
        body,
        bounds: hard,
        margin: expandBounds(hard, CLEARANCE)
      })
      changed = true
    }

    return changed
  }

  collect(influence)
  while (true) {
    const candidates = [...obstacles.values()].sort(
      (a, b) =>
        a.bounds.x - b.bounds.x ||
        a.bounds.y - b.bounds.y ||
        a.bounds.width - b.bounds.width ||
        a.bounds.height - b.bounds.height ||
        a.id.localeCompare(b.id)
    )
    const starts = routeTerminals(
      endpoints[0],
      node.start,
      nodes,
      candidates,
      radius
    )
    const ends = routeTerminals(
      endpoints[1],
      node.end,
      nodes,
      candidates,
      radius
    )

    preferences = clearRouteWaypoints(waypoints, candidates)
    const path = searchRoute(starts, ends, preferences, candidates, work)

    if (!path) {
      return result([], true)
    }

    const points = simplifyRoute(path)

    if (points.length < 2) {
      return result([], true)
    }

    const bounds = pathBounds(points)

    // collect() has already examined this entire region, with clearance.
    if (
      bounds.x >= influence.x &&
      bounds.y >= influence.y &&
      bounds.x + bounds.width <= influence.x + influence.width &&
      bounds.y + bounds.height <= influence.y + influence.height
    ) {
      return result(points)
    }

    influence = pathBounds([
      { x: influence.x, y: influence.y },
      { x: influence.x + influence.width, y: influence.y + influence.height },
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y + bounds.height }
    ])
    if (!collect(bounds)) {
      return result(points)
    }
  }
}
