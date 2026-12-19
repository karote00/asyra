import type { Rect } from '@asyra/utils'
import type { Anchor, BoardNode, Point } from './model'
import { inversePoint } from './geometry'
import { worldBounds } from './bounds'
import { expandBounds } from './bounds-index'
import { CLEARANCE, EPSILON, inside, crossesObstacle } from './route-geometry'
import type { RouteObstacle } from './routing-graph'
import type { RouteTerminal } from './routing-search'

function lead(
  point: Point,
  anchor: Anchor | null,
  nodes: Pick<ReadonlyMap<string, BoardNode>, 'get'>,
  clearance: number
): Point {
  const target = anchor && nodes.get(anchor.targetId)

  if (!anchor || !target) {
    return point
  }

  const { x, y, rotation, width, height } = target
  const pose = { x, y, rotation, width, height }
  const local = inversePoint(pose, point)
  const u = width ? local.x / width : 0.5,
    v = height ? local.y / height : 0.5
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

  const c = Math.cos(rotation),
    s = Math.sin(rotation)
  const dx = normal.x * c - normal.y * s,
    dy = normal.x * s + normal.y * c
  const box = expandBounds(
    worldBounds(pose),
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

function escapeLeads(
  point: Point,
  obstacles: readonly RouteObstacle[]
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

/** First entry into an open hard rectangle along an already established lead. */
function entryDistance(a: Point, b: Point, box: Rect): number {
  if (!crossesObstacle(a, b, box)) {
    return Infinity
  }

  let lo = 0,
    hi = 1

  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, box.x, box.x + box.width],
    [a.y, b.y - a.y, box.y, box.y + box.height]
  ]) {
    if (
      start === undefined ||
      delta === undefined ||
      min === undefined ||
      max === undefined
    ) {
      throw new Error('Invalid lead axis')
    }

    if (Math.abs(delta) < EPSILON) {
      continue
    }

    const t1 = (min - start) / delta,
      t2 = (max - start) / delta

    lo = Math.max(lo, Math.min(t1, t2))
    hi = Math.min(hi, Math.max(t1, t2))
  }

  return hi >= lo
    ? Math.max(0, lo) * Math.hypot(b.x - a.x, b.y - a.y)
    : Infinity
}

export function routeTerminals(
  point: Point,
  anchor: Anchor | null,
  nodes: Pick<ReadonlyMap<string, BoardNode>, 'get'>,
  obstacles: readonly RouteObstacle[],
  radius: number
): RouteTerminal[] {
  if (!anchor) {
    return escapeLeads(point, obstacles).map((p) => ({
      endpoint: point,
      point: p
    }))
  }

  const preferred = lead(point, anchor, nodes, radius + CLEARANCE)
  let available = Infinity

  for (const obstacle of obstacles) {
    if (obstacle.id !== anchor.targetId) {
      available = Math.min(
        available,
        entryDistance(point, preferred, obstacle.bounds)
      )
    }
  }

  // No obstacle reaches the preferred lead. Only a constrained exit needs
  // a second boundary intersection to find its minimum length.
  if (available === Infinity) {
    return [{ endpoint: point, point: preferred }]
  }

  const hard = lead(point, anchor, nodes, radius)
  const length = Math.hypot(preferred.x - point.x, preferred.y - point.y)
  const minimum = Math.hypot(hard.x - point.x, hard.y - point.y)

  if (available <= minimum + EPSILON) {
    return []
  }

  const distance = available < length ? (minimum + available) / 2 : length
  const result =
    length > EPSILON
      ? {
          x: point.x + ((preferred.x - point.x) * distance) / length,
          y: point.y + ((preferred.y - point.y) * distance) / length
        }
      : point

  return [{ endpoint: point, point: result }]
}
