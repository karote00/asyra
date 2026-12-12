import { admitPosition, type Member } from './member.js'
import { admitScale, renderScale, scalePoint } from '../geometry/scale.js'
import type { Point, SolidMesh } from '../geometry/solids.js'

export type ResizeFrame = readonly [Point, Point, Point]
type ResizeInput = Pick<Member, 'position' | 'rotation' | 'scale' | 'geometry'>

export const dot = (a: Point, b: Point): number =>
  a.reduce((s, v, i) => s + v * b[i], 0)

export function rotatePoint(p: Point, q: Member['rotation']): Point {
  const [x, y, z] = p
  const tx = 2 * (q[1] * z - q[2] * y),
    ty = 2 * (q[2] * x - q[0] * z),
    tz = 2 * (q[0] * y - q[1] * x)

  return [
    x + q[3] * tx + q[1] * tz - q[2] * ty,
    y + q[3] * ty + q[2] * tx - q[0] * tz,
    z + q[3] * tz + q[0] * ty - q[1] * tx
  ]
}

/** Frozen source and frame: pointer updates never resize the preceding result. */
export function createResize<T extends ResizeInput>(
  member: T,
  shape: SolidMesh,
  anchor: Point,
  frame: ResizeFrame
) {
  const objectFrame = objectResizeFrame(member)

  if (
    frame.some((axis, i) =>
      axis.some((v, j) => Math.abs(v - objectFrame[i][j]) > 1e-10)
    )
  ) {
    throw new Error('Resize requires the member object frame')
  }

  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]

  for (let i = 0; i < shape.positions.length; i += 3) {
    const p = rotatePoint(
      scalePoint(
        shape.positions.slice(i, i + 3) as unknown as Point,
        renderScale(member.scale)
      ),
      member.rotation
    )

    frame.forEach((axis, j) => {
      const value = dot(axis, p)

      min[j] = Math.min(min[j], value)
      max[j] = Math.max(max[j], value)
    })
  }

  if (member.geometry.kind === 'round') {
    const geometry = member.geometry
    const origin = rotatePoint([0, 0, 0], member.rotation)
    const basis = (
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1]
      ] as const
    ).map(
      (p) =>
        rotatePoint(scalePoint(p, member.scale), member.rotation).map(
          (v, i) => v - origin[i]
        ) as unknown as Point
    )

    frame.forEach((axis, i) => {
      const radial = Math.hypot(dot(axis, basis[0]), dot(axis, basis[2]))
      const offset = dot(axis, origin),
        top = dot(axis, basis[1]) * geometry.height

      min[i] =
        offset +
        Math.min(-radial * geometry.radius, top - radial * geometry.topRadius)
      max[i] =
        offset +
        Math.max(radial * geometry.radius, top + radial * geometry.topRadius)
    })
  }

  return { member, anchor, frame, min, size: max.map((v, i) => v - min[i]) }
}

export type ResizeSource<T extends ResizeInput = Member> = ReturnType<
  typeof createResize<T>
>

/** Independent signed extents in the caller-owned frozen resize frame. */
export function resizeMember(source: ResizeSource, extents: Point): Member {
  return Object.freeze({ ...source.member, ...resizeValues(source, extents) })
}

/** A resize intent changes only canonical position and scale. */
export function resizeValues(
  source: ResizeSource<ResizeInput>,
  extents: Point
): Pick<Member, 'position' | 'scale'> {
  const { member, anchor, frame, min, size } = source
  const scale = extents.map((v, i) => v / size[i])

  if (extents.some((v) => !Number.isFinite(v) || Math.abs(v) < 0.001)) {
    throw new Error('Resize extent must be at least 0.001 metres')
  }

  const position = anchor.map(
    (value, axis) =>
      value -
      frame.reduce(
        (offset, direction, i) => offset + direction[axis] * min[i] * scale[i],
        0
      )
  )

  return {
    position: admitPosition(position),
    scale: admitScale(member.scale.map((value, i) => value * scale[i]))
  }
}

export function defaultResizeMember(source: ResizeSource): Member {
  const offset = [0, 1, 2].map((i) =>
    source.frame.reduce((s, axis, j) => s + axis[i] * source.min[j], 0)
  )

  return Object.freeze({
    ...source.member,
    position: admitPosition(source.anchor.map((v, i) => v - offset[i]))
  })
}

/** Geometry axes are independent of the plane used to resolve pointer input. */
export function objectResizeFrame(
  member: Pick<Member, 'rotation'>
): ResizeFrame {
  return [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ].map((axis) =>
    rotatePoint(axis as unknown as Point, member.rotation)
  ) as unknown as ResizeFrame
}

export function creationResizePolicy(source: ResizeSource, normal: Point) {
  const fixed = source.frame.map((axis, index) => {
    const alignment = dot(axis, normal)

    // Unobservable depth extends away from the camera without shifting the pointer plane.
    // A projected axis shorter than 1e-4 has no numerically useful pointer handle.
    return 1 - alignment * alignment < 1e-8
      ? Math.sign(alignment) * source.size[index]
      : null
  })

  return { fixed }
}

export function pointerResizeExtents(
  source: ResizeSource,
  end: Point,
  previousSigns: Point,
  fixed: readonly (number | null)[]
) {
  const delta = end.map(
    (value, index) => value - source.anchor[index]
  ) as unknown as Point
  const values = source.frame.map(
    (axis, index) => fixed[index] ?? dot(axis, delta)
  )
  const signs = values.map((value, index) =>
    value === 0 ? previousSigns[index] : Math.sign(value)
  ) as unknown as Point
  const extents = values.map(
    (value, index) => signs[index] * Math.max(0.001, Math.abs(value))
  ) as unknown as Point

  return { extents, signs }
}
