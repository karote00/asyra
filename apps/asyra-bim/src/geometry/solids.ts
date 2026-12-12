/** App-owned analytic solids. All lengths are meters in local Y-up coordinates. */
export type Point = readonly [number, number, number]
export interface SolidMesh {
  readonly kind: 'triangles'
  readonly positions: readonly number[]
  readonly normals: readonly number[]
  readonly indices: readonly number[]
}
export interface Opening {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}
const LIMIT = 10000
const MINIMUM = 0.001
const MAX_SEGMENTS = 4096

export function assertDimension(value: number): void {
  if (!Number.isFinite(value) || value < MINIMUM || value > LIMIT) {
    throw new Error(
      'Dimension must be finite and between 0.001 and 10000 meters'
    )
  }
}

export class SolidBuilder {
  private readonly positions: number[] = []

  private readonly normals: number[] = []

  private readonly indices: number[] = []

  triangle(a: Point, b: Point, c: Point, normals?: readonly Point[]): void {
    const u = b.map((v, i) => v - a[i])
    const v = c.map((n, i) => n - a[i])
    const cross = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0]
    ]
    const magnitude = Math.hypot(...cross)

    if (!Number.isFinite(magnitude) || magnitude <= 0) {
      throw new Error('Degenerate solid triangle')
    }

    const normal = cross.map((n) => n / magnitude)
    const offset = this.positions.length / 3

    for (const [index, point] of [a, b, c].entries()) {
      this.positions.push(...point)
      this.normals.push(...(normals?.[index] ?? normal))
    }

    this.indices.push(offset, offset + 1, offset + 2)
  }

  quad(a: Point, b: Point, c: Point, d: Point): void {
    this.triangle(a, b, c)
    this.triangle(a, c, d)
  }

  finish(): SolidMesh {
    return Object.freeze({
      kind: 'triangles' as const,
      positions: Object.freeze(this.positions),
      normals: Object.freeze(this.normals),
      indices: Object.freeze(this.indices)
    })
  }
}

/** Flat faces preserve real architectural edges rather than smoothing corners. */
export function taperedPrism(
  width: number,
  depth: number,
  height: number,
  topWidth = width,
  topDepth = depth,
  offsetX = 0,
  offsetZ = 0,
  sectionInset = 0
): SolidMesh {
  ;[width, depth, height, topWidth, topDepth].forEach(assertDimension)
  if (
    ![offsetX, offsetZ].every((v) => Number.isFinite(v) && Math.abs(v) <= LIMIT)
  ) {
    throw new Error('Invalid section offset')
  }

  if (
    !Number.isFinite(sectionInset) ||
    sectionInset < 0 ||
    2 * sectionInset >= Math.min(depth, topDepth)
  ) {
    throw new Error('Invalid section inset')
  }

  const mesh = new SolidBuilder()
  const a: Point = [-width / 2, 0, -depth / 2]
  const b: Point = [width / 2, 0, -depth / 2 + sectionInset]
  const c: Point = [width / 2, 0, depth / 2 - sectionInset]
  const d: Point = [-width / 2, 0, depth / 2]
  const e: Point = [-topWidth / 2 + offsetX, height, -topDepth / 2 + offsetZ]
  const f: Point = [
    topWidth / 2 + offsetX,
    height,
    -topDepth / 2 + offsetZ + sectionInset
  ]
  const g: Point = [
    topWidth / 2 + offsetX,
    height,
    topDepth / 2 + offsetZ - sectionInset
  ]
  const h: Point = [-topWidth / 2 + offsetX, height, topDepth / 2 + offsetZ]

  mesh.quad(a, b, c, d)
  mesh.quad(e, h, g, f)
  mesh.quad(a, e, f, b)
  mesh.quad(b, f, g, c)
  mesh.quad(c, g, h, d)
  mesh.quad(d, h, e, a)

  return mesh.finish()
}

export function circularSegments(radius: number, tolerance: number): number {
  assertDimension(radius)
  if (!Number.isFinite(tolerance) || tolerance <= 0 || tolerance >= radius) {
    throw new Error('Chord tolerance must be positive and smaller than radius')
  }

  // asin remains stable when tolerance/radius is too small for 1 - ratio.
  const angle = 2 * Math.asin(Math.sqrt(tolerance / (2 * radius)))
  const count = Math.max(12, Math.ceil(Math.PI / angle))

  if (!Number.isSafeInteger(count) || count > MAX_SEGMENTS) {
    throw new Error('Requested chord tolerance exceeds the geometry budget')
  }

  return count
}

/** Closed round member with smooth analytic side normals and hard cap boundaries. */
export function roundMember(
  radius: number,
  height: number,
  tolerance: number,
  topRadius = radius
): SolidMesh {
  ;[radius, height, topRadius].forEach(assertDimension)
  const count = circularSegments(Math.max(radius, topRadius), tolerance)
  const mesh = new SolidBuilder()
  const slope = (radius - topRadius) / height
  const length = Math.hypot(1, slope)

  const normal = (angle: number): Point => [
    Math.cos(angle) / length,
    slope / length,
    Math.sin(angle) / length
  ]

  const point = (r: number, y: number, angle: number): Point => [
    r * Math.cos(angle),
    y,
    r * Math.sin(angle)
  ]

  for (let i = 0; i < count; i++) {
    const angle = (i * Math.PI * 2) / count
    const next = (((i + 1) % count) * Math.PI * 2) / count
    const a = point(radius, 0, angle)
    const b = point(radius, 0, next)
    const c = point(topRadius, height, next)
    const d = point(topRadius, height, angle)
    const n = normal(angle)
    const m = normal(next)

    mesh.triangle(a, d, c, [n, n, m])
    mesh.triangle(a, c, b, [n, m, m])
    mesh.triangle([0, 0, 0], a, b)
    mesh.triangle([0, height, 0], c, d)
  }

  return mesh.finish()
}

export function admitWallOpenings(
  width: number,
  height: number,
  thickness: number,
  openings: readonly Opening[]
): readonly Opening[] {
  ;[width, height, thickness].forEach(assertDimension)
  if (!Array.isArray(openings) || openings.length > 64) {
    throw new Error('At most 64 openings are supported per wall')
  }

  const accepted = Array.from(openings, (opening) => {
    if (
      !opening ||
      Object.keys(opening).length !== 4 ||
      !['x', 'y', 'width', 'height'].every((key) => Object.hasOwn(opening, key))
    ) {
      throw new Error('Opening requires exactly x, y, width and height')
    }

    const value = { ...opening }

    ;[value.width, value.height].forEach(assertDimension)
    if (
      ![value.x, value.y].every(Number.isFinite) ||
      value.x <= 0 ||
      value.y <= 0 ||
      value.x + value.width >= width ||
      value.y + value.height >= height
    ) {
      throw new Error('Opening must be strictly inside its host')
    }

    return value
  })

  accepted.forEach((a, i) => {
    for (const b of accepted.slice(i + 1)) {
      if (
        a.x <= b.x + b.width &&
        b.x <= a.x + a.width &&
        a.y <= b.y + b.height &&
        b.y <= a.y + a.height
      ) {
        throw new Error('Openings must not overlap or touch')
      }
    }
  })

  return Object.freeze(accepted.map((value) => Object.freeze(value)))
}

/** Exact union boundary of a rectangular wall minus disjoint rectangular openings. */
export function wallWithOpenings(
  width: number,
  height: number,
  thickness: number,
  openings: readonly Opening[]
): { mesh: SolidMesh; volume: number } {
  const accepted = admitWallOpenings(width, height, thickness, openings)
  const xs = [
    ...new Set([0, width, ...accepted.flatMap((o) => [o.x, o.x + o.width])])
  ].sort((a, b) => a - b)
  const ys = [
    ...new Set([0, height, ...accepted.flatMap((o) => [o.y, o.y + o.height])])
  ].sort((a, b) => a - b)
  const cells = ys.slice(1).map((_, row) =>
    xs.slice(1).map((__, col) => {
      const x = (xs[col] + xs[col + 1]) / 2
      const y = (ys[row] + ys[row + 1]) / 2

      return !accepted.some(
        (o) => x > o.x && x < o.x + o.width && y > o.y && y < o.y + o.height
      )
    })
  )
  const mesh = new SolidBuilder()

  const solid = (row: number, col: number): boolean =>
    cells[row]?.[col] ?? false

  cells.forEach((row, j) =>
    row.forEach((occupied, i) => {
      if (!occupied) {
        return
      }

      const a: Point = [xs[i], ys[j], 0]
      const b: Point = [xs[i + 1], ys[j], 0]
      const c: Point = [xs[i + 1], ys[j + 1], 0]
      const d: Point = [xs[i], ys[j + 1], 0]
      const e: Point = [xs[i], ys[j], thickness]
      const f: Point = [xs[i + 1], ys[j], thickness]
      const g: Point = [xs[i + 1], ys[j + 1], thickness]
      const h: Point = [xs[i], ys[j + 1], thickness]

      mesh.quad(a, d, c, b)
      mesh.quad(e, f, g, h)
      if (!solid(j - 1, i)) {
        mesh.quad(a, b, f, e)
      }

      if (!solid(j + 1, i)) {
        mesh.quad(d, h, g, c)
      }

      if (!solid(j, i - 1)) {
        mesh.quad(a, e, h, d)
      }

      if (!solid(j, i + 1)) {
        mesh.quad(b, c, g, f)
      }
    })
  )

  return {
    mesh: mesh.finish(),
    volume:
      (width * height -
        accepted.reduce((sum, o) => sum + o.width * o.height, 0)) *
      thickness
  }
}
