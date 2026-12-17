import type { Rect } from '@asyra/utils'
import type { Point } from './model'

export const CLEARANCE = 16
export const EPSILON = 1e-7

export function inside(p: Point, r: Rect) {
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

export function pathBounds(points: readonly Point[]): Rect {
  if (!points.length) {
    throw new Error('Connection bounds require points')
  }

  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity

  for (const point of points) {
    x = Math.min(x, point.x)
    y = Math.min(y, point.y)
    right = Math.max(right, point.x)
    bottom = Math.max(bottom, point.y)
  }

  return { x, y, width: right - x, height: bottom - y }
}

export function simplifyRoute(points: readonly Point[]) {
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

export function routeMidpoint(
  points: readonly Point[],
  fallback: Point
): Point {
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

export const BEND_COST = 16
export const MARGIN_COST = 4
export const NO_DIRECTION = 4

export function routeTangentAxis(angle: number): number {
  return Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle)) ? 0 : 1
}

export const DIRECTIONS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 }
] as const

export function cardinalDirection(a: Point, b: Point): number {
  const dx = b.x - a.x,
    dy = b.y - a.y

  if (Math.abs(dy) < EPSILON && Math.abs(dx) > EPSILON) {
    return dx > 0 ? 0 : 2
  }

  if (Math.abs(dx) < EPSILON && Math.abs(dy) > EPSILON) {
    return dy > 0 ? 1 : 3
  }

  return NO_DIRECTION
}

export function bendCost(from: number, to: number): number {
  if (from === NO_DIRECTION || to === NO_DIRECTION) {
    return 0
  }

  const difference = Math.abs(from - to)

  return Math.min(difference, 4 - difference) * BEND_COST
}
