import { cubicValue, type Cubic, type EllipticLoft } from './loft.js'
import { SolidBuilder, type Point, type SolidMesh } from './solids.js'
import { loftResolution } from './loft.js'

export interface ProfileLoft extends EllipticLoft {
  readonly profile: readonly (readonly [number, number])[]
}

const firstBound = (v: Cubic) =>
  3 * Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i])))

const secondBound = (v: Cubic) =>
  6 *
  Math.max(Math.abs(v[2] - 2 * v[1] + v[0]), Math.abs(v[3] - 2 * v[2] + v[1]))

const derivative = (v: Cubic, t: number) =>
  3 *
  ((1 - t) ** 2 * (v[1] - v[0]) +
    2 * (1 - t) * t * (v[2] - v[1]) +
    t ** 2 * (v[3] - v[2]))

/** A radial, counterclockwise section is explicit data; it need not be an ellipse. */
export function profileResolution(input: ProfileLoft): number {
  loftResolution(input)
  const p = input.profile

  if (
    !Array.isArray(p) ||
    p.length < 3 ||
    p.length > 256 ||
    !p.every(
      (v) =>
        Array.isArray(v) &&
        v.length === 2 &&
        v.every((n) => Number.isFinite(n) && Math.abs(n) <= 2)
    )
  ) {
    throw new Error('Invalid bounded loft section')
  }

  let angle = 0,
    mixed = 0

  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length]
    const cross = a[0] * b[1] - a[1] * b[0]

    if (!(cross > 1e-12)) {
      throw new Error('Section must be radial and counterclockwise')
    }

    angle += Math.atan2(cross, a[0] * b[0] + a[1] * b[1])
    mixed = Math.max(
      mixed,
      Math.hypot(
        firstBound(input.radiusX) * (b[0] - a[0]),
        firstBound(input.radiusZ) * (b[1] - a[1])
      )
    )
  }

  if (Math.abs(angle - 2 * Math.PI) > 1e-8) {
    throw new Error('Section winds more than once')
  }

  const bound = Math.hypot(
    secondBound(input.centerX) + 2 * secondBound(input.radiusX),
    secondBound(input.centerZ) + 2 * secondBound(input.radiusZ)
  )
  const rings = Math.max(
    1,
    Math.ceil(Math.sqrt(bound / input.tolerance)),
    Math.ceil((2 * mixed) / input.tolerance)
  )

  if (!Number.isSafeInteger(rings) || (rings + 1) * p.length * 6 > 250000) {
    throw new Error('Requested profile accuracy exceeds geometry budget')
  }

  return rings
}

export function profileLoft(input: ProfileLoft): SolidMesh {
  const rings = profileResolution(input),
    p = input.profile,
    mesh = new SolidBuilder()

  const point = (i: number, t: number): Point => [
    cubicValue(input.centerX, t) + p[i][0] * cubicValue(input.radiusX, t),
    input.height * t,
    cubicValue(input.centerZ, t) + p[i][1] * cubicValue(input.radiusZ, t)
  ]

  const normal = (i: number, t: number): Point => {
    const a = p[(i + p.length - 1) % p.length],
      b = p[(i + 1) % p.length]
    const tx = b[0] - a[0],
      tz = b[1] - a[1]
    const rx = cubicValue(input.radiusX, t),
      rz = cubicValue(input.radiusZ, t)
    const dx =
      derivative(input.centerX, t) + p[i][0] * derivative(input.radiusX, t)
    const dz =
      derivative(input.centerZ, t) + p[i][1] * derivative(input.radiusZ, t)
    const n: Point = [
      input.height * rz * tz,
      dz * rx * tx - dx * rz * tz,
      -input.height * rx * tx
    ]
    const length = Math.hypot(...n)

    return [n[0] / length, n[1] / length, n[2] / length]
  }

  for (let row = 0; row < rings; row++) {
    const t = row / rings,
      u = (row + 1) / rings

    for (let i = 0; i < p.length; i++) {
      const j = (i + 1) % p.length
      const a = point(i, t),
        b = point(j, t),
        c = point(j, u),
        d = point(i, u)

      mesh.triangle(a, d, c, [normal(i, t), normal(i, u), normal(j, u)])
      mesh.triangle(a, c, b, [normal(i, t), normal(j, u), normal(j, t)])
      if (row === 0) {
        mesh.triangle([input.centerX[0], 0, input.centerZ[0]], a, b)
      }

      if (row === rings - 1) {
        mesh.triangle([input.centerX[3], input.height, input.centerZ[3]], c, d)
      }
    }
  }

  return mesh.finish()
}
