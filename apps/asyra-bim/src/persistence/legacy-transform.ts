import { admitDeformation, determinant } from '../geometry/affine.js'
import {
  admitGeometry,
  admitPosition,
  admitRotation
} from '../domain/member.js'
import { rotatePoint } from '../domain/resize.js'

/** Version-bounded admission only. Ordinary members never contain an affine pose. */
export function migrateLegacyTransform(
  data: Record<string, unknown>
): Record<string, unknown> {
  if (Object.hasOwn(data, 'scale')) {
    throw new Error('Unexpected legacy scale')
  }

  const matrix = admitDeformation(data.deformation)
  const position = admitPosition(data.position)
  const rotation = admitRotation(data.rotation)
  const geometry = admitGeometry(data.geometry)

  if (geometry.kind === 'affine-solid') {
    throw new Error('Unexpected legacy geometry')
  }

  const translation = rotatePoint([matrix[3], matrix[7], matrix[11]], rotation)
  const moved = position.map((value, i) => value + translation[i])
  const linear = [
    matrix[0],
    matrix[1],
    matrix[2],
    matrix[4],
    matrix[5],
    matrix[6],
    matrix[8],
    matrix[9],
    matrix[10]
  ]
  const scale = [
    Math.hypot(matrix[0], matrix[4], matrix[8]),
    Math.hypot(matrix[1], matrix[5], matrix[9]),
    Math.hypot(matrix[2], matrix[6], matrix[10])
  ]

  if (determinant(matrix) < 0) {
    scale[0] *= -1
  }

  const basis = linear.map((n, i) => n / scale[i % 3])
  const q = basisQuaternion(basis)
  const axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1]
  ] as const
  const columns = axes.map((axis) => rotatePoint(axis, q))
  const error = Math.max(
    ...linear.map((value, i) =>
      Math.abs(value - columns[i % 3][Math.floor(i / 3)] * scale[i % 3])
    )
  )
  const representable =
    error <= 16 * Number.EPSILON * Math.max(...linear.map(Math.abs))
  const { deformation: _old, ...rest } = data

  if (!representable || moved.some((value) => Math.abs(value) > 10000)) {
    return {
      ...rest,
      position,
      rotation,
      scale: [1, 1, 1],
      geometry: {
        kind: 'affine-solid',
        source: geometry,
        linear,
        offset: [matrix[3], matrix[7], matrix[11]]
      }
    }
  }

  const [ax, ay, az, aw] = rotation
  const [bx, by, bz, bw] = q

  return {
    ...rest,
    position: moved,
    geometry,
    scale,
    rotation: admitRotation([
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
      aw * bw - ax * bx - ay * by - az * bz
    ])
  }
}

function basisQuaternion(
  m: readonly number[]
): readonly [number, number, number, number] {
  const trace = m[0] + m[4] + m[8]
  let q: number[]

  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1)

    q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4]
  } else {
    let i = 2

    if (m[0] > m[4] && m[0] > m[8]) {
      i = 0
    } else if (m[4] > m[8]) {
      i = 1
    }

    const j = (i + 1) % 3,
      k = (i + 2) % 3
    const s =
      2 * Math.sqrt(Math.max(0, 1 + m[i * 3 + i] - m[j * 3 + j] - m[k * 3 + k]))

    q = [0, 0, 0, (m[k * 3 + j] - m[j * 3 + k]) / s]
    q[i] = s / 4
    q[j] = (m[j * 3 + i] + m[i * 3 + j]) / s
    q[k] = (m[k * 3 + i] + m[i * 3 + k]) / s
  }

  const length = Math.hypot(...q)

  return q.map((n) => n / length) as unknown as readonly [
    number,
    number,
    number,
    number
  ]
}
