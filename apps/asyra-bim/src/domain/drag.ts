import { placementPoint } from './tools.js'
import type { Point } from '../geometry/solids.js'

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
