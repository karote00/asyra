import type { Point, SolidMesh } from './solids.js'

/** Row-major 3x4 local affine map; translation occupies indices 3, 7, 11. */
export type Affine = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number
]
export const IdentityDeformation: Affine = Object.freeze([
  1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0
])

export function determinant(m: Affine): number {
  return (
    m[0] * (m[5] * m[10] - m[6] * m[9]) -
    m[1] * (m[4] * m[10] - m[6] * m[8]) +
    m[2] * (m[4] * m[9] - m[5] * m[8])
  )
}

export function admitDeformation(value: unknown): Affine {
  if (
    !Array.isArray(value) ||
    value.length !== 12 ||
    !Array.from(value).every(
      (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e8
    )
  ) {
    throw new Error('Invalid affine deformation')
  }

  const m = value as unknown as Affine
  const scale =
    Math.hypot(m[0], m[1], m[2]) *
    Math.hypot(m[4], m[5], m[6]) *
    Math.hypot(m[8], m[9], m[10])

  if (!(scale > 0) || Math.abs(determinant(m)) / scale < 1e-12) {
    throw new Error('Singular affine deformation')
  }

  return Object.freeze([...m]) as unknown as Affine
}

export const isIdentityDeformation = (m: Affine) =>
  m.every((n, i) => n === IdentityDeformation[i])

export function affinePoint(m: Affine, p: Point): Point {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]
  ]
}

/** Frobenius bound on amplification; identity retains its exact original mesh. */
export function deformationAmplification(m: Affine): number {
  return isIdentityDeformation(m)
    ? 1
    : Math.max(
        1,
        Math.hypot(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10])
      )
}

export function deformSolid(source: SolidMesh, m: Affine): SolidMesh {
  if (isIdentityDeformation(m)) {
    return source
  }

  const positions: number[] = []
  const normals: number[] = []
  const det = determinant(m)
  // Cofactors are the inverse transpose multiplied by the determinant.
  const cof = [
    m[5] * m[10] - m[6] * m[9],
    m[6] * m[8] - m[4] * m[10],
    m[4] * m[9] - m[5] * m[8],
    m[2] * m[9] - m[1] * m[10],
    m[0] * m[10] - m[2] * m[8],
    m[1] * m[8] - m[0] * m[9],
    m[1] * m[6] - m[2] * m[5],
    m[2] * m[4] - m[0] * m[6],
    m[0] * m[5] - m[1] * m[4]
  ]

  for (let i = 0; i < source.positions.length; i += 3) {
    positions.push(
      ...affinePoint(m, source.positions.slice(i, i + 3) as unknown as Point)
    )
    const n = source.normals.slice(i, i + 3)
    const transformed = [0, 1, 2].map(
      (row) =>
        (cof[row * 3] * n[0] +
          cof[row * 3 + 1] * n[1] +
          cof[row * 3 + 2] * n[2]) /
        det
    )
    const length = Math.hypot(...transformed)

    normals.push(...transformed.map((value) => value / length))
  }

  const indices = [...source.indices]

  if (det < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      ;[indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]]
    }
  }

  if (
    !positions.every(Number.isFinite) ||
    positions.some((value) => Math.abs(value) > 10000) ||
    !normals.every(Number.isFinite)
  ) {
    throw new Error('Deformation exceeds solid bounds')
  }

  return Object.freeze({
    kind: 'triangles',
    positions: Object.freeze(positions),
    normals: Object.freeze(normals),
    indices: Object.freeze(indices)
  })
}

/** Fixed rest geometry transform; this is not an editable member pose. */
export function linearAffine(value: unknown, offset: unknown): Affine {
  if (
    !Array.isArray(value) ||
    value.length !== 9 ||
    !Array.from(value).every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    throw new Error('Invalid affine solid linear transform')
  }

  if (
    !Array.isArray(offset) ||
    offset.length !== 3 ||
    !Array.from(offset).every(
      (n) => typeof n === 'number' && Number.isFinite(n)
    )
  ) {
    throw new Error('Invalid affine solid offset')
  }

  return [
    value[0],
    value[1],
    value[2],
    offset[0],
    value[3],
    value[4],
    value[5],
    offset[1],
    value[6],
    value[7],
    value[8],
    offset[2]
  ]
}
