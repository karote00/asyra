import type { BoardNode, Point, RouteWaypoint } from './model'
import { inversePoint, transformPoint } from './geometry'
import type { ConnectionObstacle } from './routing'
import { inside, EPSILON } from './route-geometry'

export function transformRouteWaypoint(
  node: Pick<BoardNode, 'x' | 'y' | 'rotation'>,
  point: RouteWaypoint,
  inverse = false
): RouteWaypoint {
  const position = inverse
    ? inversePoint(node, point)
    : transformPoint(node, point)

  if (point.tangent === undefined) {
    return point.manual ? { ...position, manual: point.manual } : position
  }

  const angle = point.tangent + (inverse ? -node.rotation : node.rotation)

  return {
    ...point,
    ...position,
    tangent: Math.atan2(Math.sin(angle), Math.cos(angle))
  }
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
