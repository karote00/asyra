import { MAX_ROUTE_WAYPOINTS } from './model'
import type { Point, RouteWaypoint } from './model'
import { CLEARANCE, EPSILON, routeTangentAxis } from './route-geometry'

// Each interior segment owns one axis. Its neighbours determine its extent.
export function manualRoute(
  start: Point,
  end: Point,
  guides: readonly RouteWaypoint[]
) {
  const points = [start]
  let previous = start

  if (guides[0]?.manual === 'corner') {
    return [start, ...guides.map(({ x, y }) => ({ x, y })), end]
  }

  const first = guides[0]?.tangent

  if (first === undefined) {
    throw new Error('Missing manual segment direction')
  }

  // Quantize once so rotation at exactly 45 degrees cannot collapse adjacent axes.
  let horizontal = routeTangentAxis(first) !== 0

  for (const guide of guides) {
    horizontal = !horizontal
    previous = horizontal
      ? { x: previous.x, y: guide.y }
      : { x: guide.x, y: previous.y }
    points.push(previous)
  }

  points.push(
    horizontal ? { x: end.x, y: previous.y } : { x: previous.x, y: end.y },
    end
  )

  return points
}

function orthogonal(points: readonly Point[]) {
  return points.every((p, i) => {
    const a = points[i - 1]

    return !a || Math.abs(a.x - p.x) < EPSILON || Math.abs(a.y - p.y) < EPSILON
  })
}

export function slideSegment(
  points: readonly Point[],
  index: number,
  delta: Point
): RouteWaypoint[] {
  const a = points[index],
    b = points[index + 1]

  if (!a || !b) {
    throw new Error('Missing segment')
  }

  const dx = b.x - a.x,
    dy = b.y - a.y
  const fraction = Math.min(
    CLEARANCE / Math.hypot(dx, dy),
    points.length === 2 ? 0.25 : 0.5
  )

  const shifted = (p: Point) => ({ x: p.x + delta.x, y: p.y + delta.y })

  const path = points.slice(0, index)

  if (index === 0) {
    const stub = { x: a.x + dx * fraction, y: a.y + dy * fraction }

    path.push(a, stub, shifted(stub))
  } else {
    path.push(shifted(a))
  }

  if (index === points.length - 2) {
    const stub = { x: b.x - dx * fraction, y: b.y - dy * fraction }

    path.push(shifted(stub), stub, b)
  } else {
    path.push(shifted(b), ...points.slice(index + 2))
  }

  if (!orthogonal(path)) {
    return path.slice(1, -1).map(({ x, y }) => ({ x, y, manual: 'corner' }))
  }

  const guides: RouteWaypoint[] = []

  // A zero-length neighbour still has an axis while the pointer crosses it.
  const movedIndex = index + (index === 0 ? 2 : 0)
  const horizontal = Math.abs(dy) < EPSILON

  for (let i = 1; i < path.length - 2; i++) {
    const p = path[i],
      q = path[i + 1]

    if (p && q) {
      guides.push({
        x: (p.x + q.x) / 2,
        y: (p.y + q.y) / 2,
        tangent: ((i - movedIndex) % 2 === 0) === horizontal ? 0 : Math.PI / 2,
        manual: true
      })
    }
  }

  return guides
}

export function admitsSegment(
  points: readonly Point[],
  index: number,
  authored: readonly RouteWaypoint[]
) {
  if (!points[index] || !points[index + 1]) {
    return false
  }

  const extra = (index === 0 ? 2 : 0) + (index === points.length - 2 ? 2 : 0)
  const count = points.length - 2 + extra - (orthogonal(points) ? 1 : 0)

  return (
    count <= MAX_ROUTE_WAYPOINTS &&
    !(extra && authored.length === MAX_ROUTE_WAYPOINTS)
  )
}
