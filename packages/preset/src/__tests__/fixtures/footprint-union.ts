import type { ProjectedFace } from './general-coverage-reference.js'
import type { PixelPoint } from './coverage-oracle.js'

type Interval = readonly [number, number]

const cross = (a: PixelPoint, b: PixelPoint) => a[0] * b[1] - a[1] * b[0]

const difference = (a: PixelPoint, b: PixelPoint): PixelPoint => [
  a[0] - b[0],
  a[1] - b[1]
]

/** Exact constant-color projected union. It does not determine inter-owner depth. */
export function footprintUnion(
  faces: readonly ProjectedFace[],
  x: number,
  y: number
) {
  const polygons = faces
    .map((face) => ({
      id: face.id,
      polygon: face.polygon.map((p) => [p[0] - x, p[1] - y] as PixelPoint)
    }))
    .sort((a, b) => a.id - b.id)
  const pixel: PixelPoint[] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1]
  ]
  let area = 0,
    boundaryTests = 0,
    maximumIntervals = 0,
    visibleEdges = 0

  function interval(
    a: PixelPoint,
    b: PixelPoint,
    polygon: readonly PixelPoint[],
    domain: Interval,
    allowBoundary: (alignment: number) => boolean
  ): Interval | null {
    let low = domain[0],
      high = domain[1]
    const direction = difference(b, a)

    for (let edge = 0; edge < polygon.length; edge++) {
      const p = polygon[edge],
        q = polygon[(edge + 1) % polygon.length],
        d = difference(q, p)

      if (d[0] === 0 && d[1] === 0) {
        continue
      }

      const da = cross(d, difference(a, p)),
        db = cross(d, difference(b, p))

      if (da === 0 && db === 0) {
        if (!allowBoundary(d[0] * direction[0] + d[1] * direction[1])) {
          return null
        }

        continue
      }

      if (da < 0 && db < 0) {
        return null
      }

      if (da < 0 !== db < 0) {
        const t = da / (da - db)

        if (da < 0) {
          low = Math.max(low, t)
        } else {
          high = Math.min(high, t)
        }
      }

      if (!(high > low)) {
        return null
      }
    }

    return high > low ? [low, high] : null
  }

  function covered(intervals: Interval[], domain: Interval) {
    maximumIntervals = Math.max(maximumIntervals, intervals.length)
    intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let end = domain[0],
      sum = 0

    for (const [low, high] of intervals) {
      if (high > end) {
        sum += high - Math.max(low, end)
        end = high
      }
    }

    return sum
  }

  for (const face of polygons) {
    for (let edge = 0; edge < face.polygon.length; edge++) {
      const a = face.polygon[edge],
        b = face.polygon[(edge + 1) % face.polygon.length]

      if (a[0] === b[0] && a[1] === b[1]) {
        continue
      }

      // Pixel boundary ownership belongs to the four closing edges below.
      if (
        (a[0] === b[0] && (a[0] === 0 || a[0] === 1)) ||
        (a[1] === b[1] && (a[1] === 0 || a[1] === 1))
      ) {
        continue
      }

      const domain = interval(a, b, pixel, [0, 1], () => true)

      if (!domain) {
        continue
      }

      const intervals: Interval[] = []
      let hidden = false

      for (const other of polygons) {
        if (other.id === face.id) {
          continue
        }

        boundaryTests++
        const span = interval(
          a,
          b,
          other.polygon,
          domain,
          (alignment) => alignment < 0 || other.id < face.id
        )

        if (!span) {
          continue
        }

        if (span[0] === domain[0] && span[1] === domain[1]) {
          hidden = true
          break
        }

        intervals.push(span)
      }

      if (hidden) {
        continue
      }

      const visible = domain[1] - domain[0] - covered(intervals, domain)

      if (visible > 0) {
        visibleEdges++
        area += cross(a, b) * visible * 0.5
      }
    }
  }

  for (let edge = 0; edge < 4; edge++) {
    const a = pixel[edge],
      b = pixel[(edge + 1) % 4]
    const intervals: Interval[] = []

    for (const face of polygons) {
      boundaryTests++
      const span = interval(
        a,
        b,
        face.polygon,
        [0, 1],
        (alignment) => alignment > 0
      )

      if (span) {
        intervals.push(span)
      }
    }

    area += cross(a, b) * covered(intervals, [0, 1]) * 0.5
  }

  return { area, boundaryTests, maximumIntervals, visibleEdges }
}
