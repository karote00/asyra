import { dyadicScalar } from './dyadic.js'
import type { ProjectedFace } from './general-coverage-reference.js'

type Fraction = readonly [bigint, bigint]
type Point = readonly [Fraction, Fraction]
type Plane = readonly [Fraction, Fraction, Fraction]
const zero: Fraction = [0n, 1n]
const one: Fraction = [1n, 1n]

function fraction(n: bigint, d = 1n): Fraction {
  if (!d) {
    throw new Error('Undefined exact fraction')
  }

  if (!n) {
    return zero
  }

  if (d < 0n) {
    n = -n
    d = -d
  }

  let a = n < 0n ? -n : n,
    b = d

  while (b) {
    const remainder = a % b

    a = b
    b = remainder
  }

  return [n / a, d / a]
}

const add = (a: Fraction, b: Fraction) =>
  fraction(a[0] * b[1] + b[0] * a[1], a[1] * b[1])

const sub = (a: Fraction, b: Fraction) =>
  fraction(a[0] * b[1] - b[0] * a[1], a[1] * b[1])

const mul = (a: Fraction, b: Fraction) => fraction(a[0] * b[0], a[1] * b[1])

const div = (a: Fraction, b: Fraction) => fraction(a[0] * b[1], a[1] * b[0])

const negate = (a: Fraction): Fraction => [-a[0], a[1]]

function exact(value: number): Fraction {
  const { significand, exponent } = dyadicScalar(value)

  return exponent < 0
    ? fraction(significand, 1n << BigInt(-exponent))
    : fraction(significand << BigInt(exponent))
}

function approximate(value: Fraction) {
  const shiftN = Math.max(
    0,
    (value[0] < 0n ? -value[0] : value[0]).toString(2).length - 53
  )
  const shiftD = Math.max(0, value[1].toString(2).length - 53)

  return (
    (Number(value[0] >> BigInt(shiftN)) / Number(value[1] >> BigInt(shiftD))) *
    2 ** (shiftN - shiftD)
  )
}

const planeValue = (plane: Plane, p: Point) =>
  add(add(mul(plane[0], p[0]), mul(plane[1], p[1])), plane[2])

const same = (a: Point, b: Point) =>
  a[0][0] === b[0][0] &&
  a[0][1] === b[0][1] &&
  a[1][0] === b[1][0] &&
  a[1][1] === b[1][1]

function edge(a: Point, b: Point): Plane {
  const x = sub(a[1], b[1]),
    y = sub(b[0], a[0])

  return [x, y, negate(add(mul(x, a[0]), mul(y, a[1])))]
}

function area(points: readonly Point[]) {
  let sum = zero

  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length]

    sum = add(sum, sub(mul(a[0], b[1]), mul(a[1], b[0])))
  }

  return div(sum[0] < 0n ? negate(sum) : sum, [2n, 1n])
}

function clip(points: readonly Point[], plane: Plane) {
  const result: Point[] = []

  const append = (p: Point) => {
    if (!result.length || !same(result[result.length - 1], p)) {
      result.push(p)
    }
  }

  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length],
      da = planeValue(plane, a),
      db = planeValue(plane, b)

    if (da[0] >= 0n) {
      append(a)
    }

    if ((da[0] > 0n && db[0] < 0n) || (da[0] < 0n && db[0] > 0n)) {
      const t = div(da, sub(da, db))

      append([
        add(a[0], mul(sub(b[0], a[0]), t)),
        add(a[1], mul(sub(b[1], a[1]), t))
      ])
    }
  }

  if (result.length > 1 && same(result[0], result[result.length - 1])) {
    result.pop()
  }

  return result
}

function sourcePlane(face: ProjectedFace): Plane {
  if (!face.vertexDepth) {
    return face.depth.map(exact) as unknown as Plane
  }

  const [a, b, c] = face.polygon.map((p) => p.map(exact) as unknown as Point)
  const [za, zb, zc] = face.vertexDepth.map(exact)
  const ab = [sub(b[0], a[0]), sub(b[1], a[1]), sub(zb, za)]
  const ac = [sub(c[0], a[0]), sub(c[1], a[1]), sub(zc, za)]
  const determinant = sub(mul(ab[0], ac[1]), mul(ab[1], ac[0]))
  const x = div(sub(mul(ab[2], ac[1]), mul(ac[2], ab[1])), determinant)
  const y = div(sub(mul(ab[0], ac[2]), mul(ac[0], ab[2])), determinant)

  return [x, y, sub(sub(za, mul(x, a[0])), mul(y, a[1]))]
}

function subtract(subject: readonly Point[], mask: readonly Point[]) {
  const outside: Point[][] = []
  let remainder = [...subject]

  for (let i = 0; i < mask.length && remainder.length >= 3; i++) {
    const a = mask[i],
      b = mask[(i + 1) % mask.length]

    if (same(a, b)) {
      continue
    }

    const plane = edge(a, b),
      piece = clip(remainder, plane.map(negate) as unknown as Plane)

    if (area(piece)[0] > 0n) {
      outside.push(piece)
    }

    remainder = clip(remainder, plane)
  }

  return outside
}

/** Exact reference only: no source-area cutoff or rounded affine-depth comparison. */
export function exactVisibleFaces(
  faces: readonly ProjectedFace[],
  x: number,
  y: number,
  targetId?: number | ReadonlySet<number>
) {
  const pixel: Plane[] = [
    [one, zero, negate(exact(x))],
    [negate(one), zero, exact(x + 1)],
    [zero, one, negate(exact(y))],
    [zero, negate(one), exact(y + 1)]
  ]
  const clipped = faces
    .map((face) => {
      let polygon = face.polygon.map((p) => p.map(exact) as unknown as Point)

      for (const plane of pixel) {
        polygon = clip(polygon, plane)
      }

      return { face, polygon }
    })
    .filter((entry) => area(entry.polygon)[0] > 0n)
    .map((entry) => ({ ...entry, depth: sourcePlane(entry.face) }))
  const visible: { id: number; area: number }[] = []

  for (const { face, polygon, depth } of clipped) {
    if (
      targetId !== undefined &&
      (typeof targetId === 'number'
        ? face.id !== targetId
        : !targetId.has(face.id))
    ) {
      continue
    }

    let pieces = [polygon]

    for (const cover of clipped) {
      if (cover.face.id === face.id) {
        continue
      }

      const difference = depth.map((v, i) =>
        sub(v, cover.depth[i])
      ) as unknown as Plane
      const coincident = difference.every((v) => v[0] === 0n)

      if (coincident && cover.face.id > face.id) {
        continue
      }

      const mask = coincident ? cover.polygon : clip(cover.polygon, difference)

      if (area(mask)[0] === 0n) {
        continue
      }

      pieces = pieces.flatMap((piece) => subtract(piece, mask))
      if (pieces.length > 256) {
        throw new Error('Exact reference exceeds bounded workspace')
      }

      if (!pieces.length) {
        break
      }
    }

    const total = pieces.reduce((sum, piece) => add(sum, area(piece)), zero)

    if (total[0] > 0n) {
      visible.push({ id: face.id, area: approximate(total) })
    }
  }

  return visible
}
