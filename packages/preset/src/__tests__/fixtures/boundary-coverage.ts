import type { ProjectedFace } from './general-coverage-reference.js'
import type { PixelPoint } from './coverage-oracle.js'

type Point = [number, number]
type Segment = [Point, Point]
type Plane = [number, number, number]

const cross = (a: PixelPoint, b: PixelPoint) => a[0] * b[1] - a[1] * b[0]

const subtract = (a: PixelPoint, b: PixelPoint): Point => [
  a[0] - b[0],
  a[1] - b[1]
]

const evaluate = (plane: readonly number[], p: PixelPoint) =>
  plane[0] * p[0] + plane[1] * p[1] + plane[2]

const edge = (a: PixelPoint, b: PixelPoint): Plane => [
  a[1] - b[1],
  b[0] - a[0],
  cross(a, b)
]

const interpolate = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t
]

const roundoff = (plane: readonly number[], p: PixelPoint) =>
  64 *
  Number.EPSILON *
  (Math.abs(plane[0] * p[0]) + Math.abs(plane[1] * p[1]) + Math.abs(plane[2]))

function clipSegment(
  segment: Segment,
  planes: readonly Plane[]
): Segment | null {
  let low = 0,
    high = 1

  for (const plane of planes) {
    const start = evaluate(plane, segment[0]),
      finish = evaluate(plane, segment[1])

    if (start < 0 && finish < 0) {
      return null
    }

    if (start < 0 !== finish < 0) {
      const t = start / (start - finish)

      if (start < 0) {
        low = Math.max(low, t)
      } else {
        high = Math.min(high, t)
      }
    }
  }

  return high > low
    ? [interpolate(...segment, low), interpolate(...segment, high)]
    : null
}

/** Independent boundary integration candidate; not used by the polygon oracle. */
export function resolveBoundary(
  faces: readonly ProjectedFace[],
  x: number,
  y: number,
  background: readonly number[]
) {
  const pixel: Point[] = [
    [x, y],
    [x + 1, y],
    [x + 1, y + 1],
    [x, y + 1]
  ]
  const pixelPlanes = pixel.map((p, i) => edge(p, pixel[(i + 1) % 4]))
  const planes = faces.map((face) =>
    face.polygon.map((p, i) =>
      edge(p, face.polygon[(i + 1) % face.polygon.length])
    )
  )
  const segments: Segment[] = pixel.map((p, i) => [p, pixel[(i + 1) % 4]])

  for (const face of faces) {
    face.polygon.forEach((p, i) => {
      const clipped = clipSegment(
        [[...p], [...face.polygon[(i + 1) % face.polygon.length]]],
        pixelPlanes
      )

      if (clipped) {
        segments.push(clipped)
      }
    })
  }

  for (let i = 0; i < faces.length; i++) {
    for (let j = 0; j < i; j++) {
      const separates = (a: ProjectedFace, b: ProjectedFace) =>
        a.polygon.some((p, edgeIndex) => {
          const q = a.polygon[(edgeIndex + 1) % a.polygon.length]

          return b.polygon.every(
            (v) => cross(subtract(q, p), subtract(v, p)) <= 0
          )
        })

      if (separates(faces[i], faces[j]) || separates(faces[j], faces[i])) {
        continue
      }

      const difference = faces[i].depth.map((v, k) => v - faces[j].depth[k])

      if (difference[0] === 0 && difference[1] === 0) {
        continue
      }

      const horizontal = Math.abs(difference[0]) < Math.abs(difference[1])
      const a: Point = horizontal
        ? [x, -(difference[0] * x + difference[2]) / difference[1]]
        : [-(difference[1] * y + difference[2]) / difference[0], y]
      const b: Point = horizontal
        ? [x + 1, -(difference[0] * (x + 1) + difference[2]) / difference[1]]
        : [-(difference[1] * (y + 1) + difference[2]) / difference[0], y + 1]
      const clipped = clipSegment(
        [a, b],
        [...pixelPlanes, ...planes[i], ...planes[j]]
      )

      if (clipped) {
        segments.push(clipped)
      }
    }
  }

  const sideColor = (point: Point, normal: Point, sign: number) => {
    const inside = (boundaries: readonly Plane[]) =>
      boundaries.every((plane) => {
        const value = evaluate(plane, point)

        return Math.abs(value) > roundoff(plane, point)
          ? value > 0
          : sign * (plane[0] * normal[0] + plane[1] * normal[1]) >= 0
      })

    if (!inside(pixelPlanes)) {
      return background
    }

    let winner = -1

    for (let i = 0; i < faces.length; i++) {
      if (!inside(planes[i])) {
        continue
      }

      if (winner < 0) {
        winner = i
        continue
      }

      const difference = faces[i].depth.map(
        (v, k) => v - faces[winner].depth[k]
      )
      const z = evaluate(difference, point)
      const derivative =
        sign * (difference[0] * normal[0] + difference[1] * normal[1])

      if (
        z < -roundoff(difference, point) ||
        (Math.abs(z) <= roundoff(difference, point) &&
          (derivative < 0 ||
            (derivative === 0 && faces[i].id < faces[winner].id)))
      ) {
        winner = i
      }
    }

    return winner < 0 ? background : faces[winner].color
  }

  const result = [...background]
  const contributions: {
    index: number
    point: Point
    left: readonly number[]
    right: readonly number[]
    integral: number
  }[] = []
  let pieces = 0

  for (let index = 0; index < segments.length; index++) {
    const [a, b] = segments[index],
      direction = subtract(b, a)
    const normal: Point = [-direction[1], direction[0]]
    const boundary = edge(a, b),
      lengthSquared = direction[0] ** 2 + direction[1] ** 2

    if (lengthSquared === 0) {
      continue
    }

    const parameters = [0, 1]

    for (const [c, d] of segments) {
      const other = subtract(d, c),
        offset = subtract(c, a),
        denominator = cross(direction, other)

      if (denominator !== 0) {
        const t = cross(offset, other) / denominator,
          numerator = cross(offset, direction)
        // Compare cross products before division: a tiny clipped boundary can
        // amplify endpoint roundoff far beyond a fixed epsilon in u-space.
        const error =
          64 *
          Number.EPSILON *
          (Math.abs(offset[0] * direction[1]) +
            Math.abs(offset[1] * direction[0]) +
            Math.abs(direction[0] * other[1]) +
            Math.abs(direction[1] * other[0]))

        if (
          t > 0 &&
          t < 1 &&
          numerator >= Math.min(0, denominator) - error &&
          numerator <= Math.max(0, denominator) + error
        ) {
          parameters.push(t)
        }
      } else if (Math.abs(evaluate(boundary, c)) <= roundoff(boundary, c)) {
        for (const point of [c, d]) {
          const t =
            ((point[0] - a[0]) * direction[0] +
              (point[1] - a[1]) * direction[1]) /
            lengthSquared

          if (t > 0 && t < 1) {
            parameters.push(t)
          }
        }
      }
    }

    parameters.sort((a, b) => a - b)
    for (let i = 1; i < parameters.length; i++) {
      const low = parameters[i - 1],
        high = parameters[i]

      if (high === low) {
        continue
      }

      const point = interpolate(a, b, (low + high) / 2)
      const duplicate = segments.slice(0, index).some(([c, d]) => {
        const line = edge(c, d),
          delta = subtract(d, c)
        const denominator = delta[0] ** 2 + delta[1] ** 2
        const t =
          ((point[0] - c[0]) * delta[0] + (point[1] - c[1]) * delta[1]) /
          denominator

        return (
          Math.abs(cross(delta, direction)) <=
            64 * Number.EPSILON * Math.sqrt(denominator * lengthSquared) &&
          Math.abs(evaluate(line, point)) <= roundoff(line, point) &&
          t >= 0 &&
          t <= 1
        )
      })

      if (duplicate) {
        continue
      }

      const left = sideColor(point, normal, 1),
        right = sideColor(point, normal, -1)

      for (const t of [low * 0.75 + high * 0.25, low * 0.25 + high * 0.75]) {
        const q = interpolate(a, b, t)

        if (
          JSON.stringify([
            sideColor(q, normal, 1),
            sideColor(q, normal, -1)
          ]) !== JSON.stringify([left, right])
        ) {
          throw new Error(
            'Unsplit visibility event: ' +
              JSON.stringify({
                index,
                a,
                b,
                low,
                high,
                point,
                q,
                left,
                right,
                atQuarter: [sideColor(q, normal, 1), sideColor(q, normal, -1)]
              })
          )
        }
      }

      const integral =
        cross(interpolate(a, b, low), interpolate(a, b, high)) / 2

      for (let channel = 0; channel < 3; channel++) {
        result[channel] += integral * (left[channel] - right[channel])
      }

      contributions.push({ index, point, left, right, integral })
      pieces++
    }
  }

  return {
    color: result,
    boundaries: segments.length,
    pieces,
    contributions,
    segments
  }
}
