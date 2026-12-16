import {
  intervalAlgebra,
  poseOperations,
  type AlgebraPose
} from '../../../domain/kinematic-algebra'
import {
  idiv,
  imid,
  interval,
  isub,
  type Interval
} from '../../../domain/interval'
import { type Vec3 } from '../../../domain/math'
import * as mesh from '../mesh-index'
import { projectBounds } from '../bounds-projection'

export const ops = poseOperations(intervalAlgebra)

export function directions(
  a: AlgebraPose<Interval>,
  b: AlgebraPose<Interval>,
  tick: () => void
): Vec3[] {
  const axes = [a, b].map((pose) =>
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ].map((axis) => {
      tick()

      return ops
        .rotate(pose.rotation, ops.vector(axis as unknown as Vec3))
        .map(imid) as unknown as Vec3
    })
  )

  return axes[0].flatMap((left) =>
    axes[1].map((right) => {
      tick()

      return ops
        .cross(ops.vector(left), ops.vector(right))
        .map(imid) as unknown as Vec3
    })
  )
}

export function crossGap(
  a: mesh.Bounds,
  ap: AlgebraPose<Interval>,
  b: mesh.Bounds,
  bp: AlgebraPose<Interval>,
  axes: readonly Vec3[],
  tick: () => void
): number {
  let lower = 0

  for (const axis of axes) {
    tick()
    const norm = ops.norm(ops.vector(axis))

    if (norm[0] <= 0) {
      continue
    }

    const pa = projectBounds(a, ap, axis),
      pb = projectBounds(b, bp, axis)

    lower = Math.max(
      lower,
      idiv(isub(interval(pb[0]), interval(pa[1])), norm)[0],
      idiv(isub(interval(pa[0]), interval(pb[1])), norm)[0]
    )
  }

  return lower
}
