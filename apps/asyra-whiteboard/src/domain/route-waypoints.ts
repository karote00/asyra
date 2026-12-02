import type { BoardNode, Point, RouteWaypoint } from './model'
import { MAX_ROUTE_WAYPOINTS } from './model'
import { inversePoint, segmentDistance, transformPoint } from './geometry'
import { routePosition } from './arrow-label'
import type { ConnectionObstacle } from './routing'
import { inside, EPSILON, routeTangentAxis } from './route-geometry'

export interface SegmentIntent {
  retained: readonly RouteWaypoint[]
  insertAt: number
  point: Point
  tangent: number
}

/** Prepare authored intent once at pointer admission, without saving auto bends. */
export function prepareSegmentIntent(
  points: readonly Point[],
  index: number,
  authored: readonly RouteWaypoint[],
  effective: readonly RouteWaypoint[]
): SegmentIntent | null {
  const a = points[index],
    b = points[index + 1]

  if (!a || !b) {
    return null
  }

  const tangent = Math.atan2(b.y - a.y, b.x - a.x)
  const axis = routeTangentAxis(tangent)
  const point = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const position = routePosition(points, point)
  const retained: RouteWaypoint[] = []
  let insertAt: number | undefined

  for (let i = 0; i < authored.length; i++) {
    const original = authored[i],
      resolved = effective[i]

    if (!original || !resolved) {
      throw new Error('Missing prepared route preference')
    }

    const represented =
      segmentDistance(resolved, a, b) < EPSILON &&
      (resolved.tangent === undefined ||
        routeTangentAxis(resolved.tangent) === axis)

    if (represented) {
      insertAt ??= retained.length
      continue
    }

    if (insertAt === undefined && routePosition(points, resolved) >= position) {
      insertAt = retained.length
    }

    retained.push(original)
  }

  if (retained.length >= MAX_ROUTE_WAYPOINTS) {
    return null
  }

  return { retained, insertAt: insertAt ?? retained.length, point, tangent }
}

export function moveSegmentIntent(
  intent: SegmentIntent,
  delta: Point
): RouteWaypoint[] {
  return [
    ...intent.retained.slice(0, intent.insertAt),
    {
      x: intent.point.x + delta.x,
      y: intent.point.y + delta.y,
      tangent: intent.tangent
    },
    ...intent.retained.slice(intent.insertAt)
  ]
}

export function transformRouteWaypoint(
  node: Pick<BoardNode, 'x' | 'y' | 'rotation'>,
  point: RouteWaypoint,
  inverse = false
): RouteWaypoint {
  const position = inverse
    ? inversePoint(node, point)
    : transformPoint(node, point)

  if (point.tangent === undefined) {
    return position
  }

  const angle = point.tangent + (inverse ? -node.rotation : node.rotation)

  return { ...position, tangent: Math.atan2(Math.sin(angle), Math.cos(angle)) }
}

/** Resolve authored preferences against exposed edges of the obstacle union. */
export function clearRouteWaypoints(
  points: readonly RouteWaypoint[],
  obstacles: readonly ConnectionObstacle[]
): RouteWaypoint[] {
  if (!points.length) {
    return []
  }

  const boxes = obstacles.map((obstacle) => obstacle.bounds)

  const clear = (point: Point) => !boxes.some((box) => inside(point, box))

  if (points.every(clear)) {
    return [...points]
  }

  // Prepare exposed intervals once for every covered preference in this route.
  const edges: {
    vertical: boolean
    fixed: number
    min: number
    max: number
  }[] = []

  for (const box of boxes) {
    for (const vertical of [true, false]) {
      const axis = vertical ? box.x : box.y
      const extent = vertical ? box.width : box.height
      const min = vertical ? box.y : box.x
      const max = min + (vertical ? box.height : box.width)

      for (const fixed of [axis, axis + extent]) {
        const covered = boxes
          .flatMap((other) => {
            const start = vertical ? other.x : other.y
            const end = start + (vertical ? other.width : other.height)

            if (fixed <= start + EPSILON || fixed >= end - EPSILON) {
              return []
            }

            const low = vertical ? other.y : other.x
            const high = low + (vertical ? other.height : other.width)

            return high < min || low > max ? [] : [[low, high] as const]
          })
          .sort((a, b) => a[0] - b[0])
        let cursor = min

        for (const [low, high] of covered) {
          if (low >= cursor) {
            edges.push({
              vertical,
              fixed,
              min: cursor,
              max: Math.min(low, max)
            })
          }

          cursor = Math.max(cursor, high)
          if (cursor > max) {
            break
          }
        }

        if (cursor <= max) {
          edges.push({ vertical, fixed, min: cursor, max })
        }
      }
    }
  }

  return points.map((point) => {
    if (clear(point)) {
      return point
    }

    let nearest: Point | undefined,
      distance = Infinity

    for (const edge of edges) {
      const projected = Math.max(
        edge.min,
        Math.min(edge.max, edge.vertical ? point.y : point.x)
      )
      const candidate = edge.vertical
        ? { x: edge.fixed, y: projected }
        : { x: projected, y: edge.fixed }
      const d = Math.hypot(candidate.x - point.x, candidate.y - point.y)

      if (
        d < distance - EPSILON ||
        (Math.abs(d - distance) < EPSILON &&
          nearest &&
          (candidate.x < nearest.x ||
            (candidate.x === nearest.x && candidate.y < nearest.y)))
      ) {
        nearest = candidate
        distance = d
      }
    }

    if (!nearest) {
      throw new Error('No clear waypoint boundary')
    }

    return { ...point, ...nearest }
  })
}

/** Offset the selected segment while retaining the two attached endpoints. */
export function moveRouteSegment(
  points: readonly Point[],
  index: number,
  delta: Point
): Point[] {
  const a = points[index],
    b = points[index + 1]

  if (!a || !b) {
    throw new Error('Invalid arrow segment')
  }

  const length = Math.hypot(b.x - a.x, b.y - a.y)

  if (!length) {
    throw new Error('Empty arrow segment')
  }

  const nx = -(b.y - a.y) / length,
    ny = (b.x - a.x) / length
  const distance = delta.x * nx + delta.y * ny

  const shifted = (t: number) => ({
    x: a.x + (b.x - a.x) * t + nx * distance,
    y: a.y + (b.y - a.y) * t + ny * distance
  })

  const result = points.slice(1, -1).map((p, i) => {
    if (i + 1 === index) {
      return shifted(0)
    }

    if (i === index) {
      return shifted(1)
    }

    return { ...p }
  })

  if (index === 0) {
    result.unshift(shifted(0.25))
  }

  if (index + 1 === points.length - 1) {
    result.push(shifted(0.75))
  }

  return result
}
