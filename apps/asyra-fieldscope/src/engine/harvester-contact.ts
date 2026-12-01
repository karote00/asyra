import { Box3, Matrix4, Triangle, Vector3 } from 'three'
import type { Point } from '../domain/harvester-session'

const joints = new Set([
  'Shoulder',
  'Elbow',
  'Forearm',
  'Wrist_roll',
  'Detachable_shears',
  'Blade_pivot',
  'Gripper'
])

export function isHarvestJoint(name: string) {
  return joints.has(name) || name.startsWith('Finger-')
}

/** Station-frame intersection of the attempted moving envelope with an authored source triangle. */
export interface HarvestContact {
  part: string
  source: string
  layer: string
  component?: string
  instance?: Point
  triangleIndex: number
  triangle: Point[]
  point: Point
  min: Point
  max: Point
  transform: number[]
}

export function intersectingSurface(
  box: Box3,
  triangle: Triangle,
  transform: Matrix4
) {
  let polygon = [triangle.a, triangle.b, triangle.c]

  for (const axis of ['x', 'y', 'z'] as const) {
    for (const sign of [1, -1]) {
      const limit = sign === 1 ? box.min[axis] : box.max[axis]
      const clipped: Vector3[] = []

      for (const [index, a] of polygon.entries()) {
        const b = polygon[(index + 1) % polygon.length]
        const inside = sign * (a[axis] - limit) >= 0

        if (inside) {
          clipped.push(a)
        }

        if (inside !== sign * (b[axis] - limit) >= 0) {
          clipped.push(
            a.clone().lerp(b, (limit - a[axis]) / (b[axis] - a[axis]))
          )
        }
      }

      polygon = clipped
    }
  }

  if (!polygon.length) {
    return
  }

  return polygon
    .reduce((sum, p) => sum.add(p), new Vector3())
    .divideScalar(polygon.length)
    .applyMatrix4(transform)
    .toArray()
}
