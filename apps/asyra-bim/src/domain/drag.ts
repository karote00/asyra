import type { SpatialBounds } from '@asyra/preset/spatial'
import { placementPoint } from './tools.js'
import type { Point } from '../geometry/solids.js'

/** All three axis intervals must overlap on the forward half of the ray. */
export function rayIntersectsBounds(
  ray: Parameters<typeof placementPoint>[0],
  bounds: SpatialBounds
): boolean {
  if (!ray) {
    return false
  }

  let entry = 0
  let exit = Infinity

  for (let axis = 0; axis < 3; axis++) {
    const origin = ray.origin[axis]
    const direction = ray.direction[axis]
    const min = bounds.min[axis]
    const max = bounds.max[axis]

    if (direction === 0) {
      if (origin < min || origin > max) {
        return false
      }

      continue
    }

    const a = (min - origin) / direction
    const b = (max - origin) / direction

    entry = Math.max(entry, Math.min(a, b))
    exit = Math.min(exit, Math.max(a, b))
    if (entry > exit) {
      return false
    }
  }

  return Number.isFinite(exit)
}

/** Intersect a public Core ray with a gesture-owned, fixed world plane. */
export function dragPlanePoint(
  ray: Parameters<typeof placementPoint>[0],
  normal: Point,
  offset: number
): Point | null {
  if (!ray) {
    return null
  }

  const denominator = normal.reduce(
    (sum, value, i) => sum + value * ray.direction[i],
    0
  )

  if (Math.abs(denominator) < 1e-8) {
    return null
  }

  const distance =
    (offset -
      normal.reduce((sum, value, i) => sum + value * ray.origin[i], 0)) /
    denominator

  if (!Number.isFinite(distance) || distance < 0) {
    return null
  }

  const point = ray.origin.map(
    (value, i) => value + distance * ray.direction[i]
  )

  return point.every(Number.isFinite) ? (point as unknown as Point) : null
}

export function dragPoint(
  ray: Parameters<typeof placementPoint>[0],
  axis: number,
  offset: number
): Point | null {
  const normal: [number, number, number] = [0, 0, 0]

  normal[axis] = 1

  return dragPlanePoint(ray, normal, offset)
}
