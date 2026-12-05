import { SolidBuilder, type Point, type SolidMesh } from './solids.js'

export type Cubic = readonly [number, number, number, number]
export interface EllipticLoft {
  readonly height: number
  readonly centerX: Cubic
  readonly centerZ: Cubic
  readonly radiusX: Cubic
  readonly radiusZ: Cubic
  readonly tolerance: number
}

export function cubicValue(values: Cubic, t: number): number {
  const u = 1 - t

  return (
    u * u * u * values[0] +
    3 * u * u * t * values[1] +
    3 * u * t * t * values[2] +
    t * t * t * values[3]
  )
}

const derivative = (v: Cubic, t: number): number =>
  3 *
  ((1 - t) ** 2 * (v[1] - v[0]) +
    2 * (1 - t) * t * (v[2] - v[1]) +
    t * t * (v[3] - v[2]))

const secondBound = (v: Cubic): number =>
  6 *
  Math.max(Math.abs(v[2] - 2 * v[1] + v[0]), Math.abs(v[3] - 2 * v[2] + v[1]))

const firstBound = (v: Cubic): number =>
  3 *
  Math.max(Math.abs(v[1] - v[0]), Math.abs(v[2] - v[1]), Math.abs(v[3] - v[2]))

/** Conservative interpolation bound includes mixed derivatives across each triangle. */
export function loftResolution(input: EllipticLoft): {
  rings: number
  sides: number
  errorBound: number
} {
  if (
    !Number.isFinite(input.height) ||
    input.height < 0.001 ||
    input.height > 10000 ||
    !Number.isFinite(input.tolerance) ||
    input.tolerance <= 0
  ) {
    throw new Error('Invalid loft height or tolerance')
  }

  for (const curve of [
    input.centerX,
    input.centerZ,
    input.radiusX,
    input.radiusZ
  ]) {
    if (
      !Array.isArray(curve) ||
      curve.length !== 4 ||
      !curve.every((v) => Number.isFinite(v) && Math.abs(v) <= 10000)
    ) {
      throw new Error('Loft requires four bounded finite cubic controls')
    }
  }

  if ([...input.radiusX, ...input.radiusZ].some((v) => v < 0.001)) {
    throw new Error('Loft radii must remain positive')
  }

  const angular = Math.max(...input.radiusX, ...input.radiusZ)
  const longitudinal = Math.hypot(
    secondBound(input.centerX) + secondBound(input.radiusX),
    secondBound(input.centerZ) + secondBound(input.radiusZ)
  )
  const mixed = Math.hypot(firstBound(input.radiusX), firstBound(input.radiusZ))
  let rings = Math.max(
    1,
    Math.ceil(Math.sqrt((3 * longitudinal) / (2 * input.tolerance)))
  )
  const sides = Math.max(
    16,
    Math.ceil(2 * Math.PI * Math.sqrt((3 * angular) / (2 * input.tolerance)))
  )

  rings = Math.max(
    rings,
    Math.ceil((3 * mixed * ((2 * Math.PI) / sides)) / input.tolerance)
  )
  if (
    !Number.isSafeInteger(rings) ||
    !Number.isSafeInteger(sides) ||
    rings * sides * 6 + sides * 6 > 250000
  ) {
    throw new Error('Requested loft accuracy exceeds the geometry budget')
  }

  const dt = 1 / rings
  const angle = (2 * Math.PI) / sides
  const errorBound =
    0.5 * longitudinal * dt * dt +
    mixed * dt * angle +
    0.5 * angular * angle * angle

  return { rings, sides, errorBound }
}

export function loftPoint(
  input: EllipticLoft,
  t: number,
  angle: number
): Point {
  return [
    cubicValue(input.centerX, t) +
      cubicValue(input.radiusX, t) * Math.cos(angle),
    input.height * t,
    cubicValue(input.centerZ, t) +
      cubicValue(input.radiusZ, t) * Math.sin(angle)
  ]
}

function normal(input: EllipticLoft, t: number, angle: number): Point {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const rx = cubicValue(input.radiusX, t)
  const rz = cubicValue(input.radiusZ, t)
  const dx = derivative(input.centerX, t) + derivative(input.radiusX, t) * cos
  const dz = derivative(input.centerZ, t) + derivative(input.radiusZ, t) * sin
  const v: Point = [
    input.height * rz * cos,
    -dz * rx * sin - dx * rz * cos,
    input.height * rx * sin
  ]
  const length = Math.hypot(...v)

  return [v[0] / length, v[1] / length, v[2] / length]
}

/** A closed, smooth, monotone-Y elliptical solid; no arbitrary freeform BRep claim. */
export function ellipticLoft(input: EllipticLoft): SolidMesh {
  const { rings, sides } = loftResolution(input)
  const mesh = new SolidBuilder()

  for (let row = 0; row < rings; row++) {
    const t = row / rings
    const nextT = (row + 1) / rings

    for (let col = 0; col < sides; col++) {
      const angle = (col * Math.PI * 2) / sides
      const next = (((col + 1) % sides) * Math.PI * 2) / sides
      const a = loftPoint(input, t, angle)
      const b = loftPoint(input, t, next)
      const c = loftPoint(input, nextT, next)
      const d = loftPoint(input, nextT, angle)
      const na = normal(input, t, angle)
      const nb = normal(input, t, next)
      const nc = normal(input, nextT, next)
      const nd = normal(input, nextT, angle)

      mesh.triangle(a, d, c, [na, nd, nc])
      mesh.triangle(a, c, b, [na, nc, nb])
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
