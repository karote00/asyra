export type PixelPoint = readonly [number, number]

export function intersectConvex(
  subject: readonly PixelPoint[],
  clip: readonly PixelPoint[]
) {
  let points = [...subject]

  for (let edge = 0; edge < clip.length; edge++) {
    const a = clip[edge],
      b = clip[(edge + 1) % clip.length]

    const distance = (p: PixelPoint) =>
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])

    const output: PixelPoint[] = []

    for (let i = 0; i < points.length; i++) {
      const p = points[i],
        q = points[(i + 1) % points.length]
      const dp = distance(p),
        dq = distance(q)

      if (dp >= 0) {
        output.push(p)
      }

      if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) {
        const t = dp / (dp - dq)

        // Axis-aligned clip coordinates are exact constraints, not interpolants.
        output.push([
          a[0] === b[0] ? a[0] : p[0] + t * (q[0] - p[0]),
          a[1] === b[1] ? a[1] : p[1] + t * (q[1] - p[1])
        ])
      }
    }

    points = output
  }

  return points
}

/** Exact convex polygon intersection with a unit pixel, independent of raster samples. */
export function pixelCoverage(
  polygon: readonly PixelPoint[],
  x: number,
  y: number
) {
  let points = [...polygon]

  for (const [axis, edge, direction] of [
    [0, x, 1],
    [0, x + 1, -1],
    [1, y, 1],
    [1, y + 1, -1]
  ]) {
    const output: PixelPoint[] = []

    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length]
      const da = (a[axis] - edge) * direction,
        db = (b[axis] - edge) * direction

      if (da >= 0) {
        output.push(a)
      }

      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const t = da / (da - db)

        output.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
      }
    }

    points = output
  }

  let twiceArea = 0

  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length]

    twiceArea += a[0] * b[1] - a[1] * b[0]
  }

  return Math.min(1, Math.abs(twiceArea) / 2)
}

export function convexHull(input: readonly PixelPoint[]): PixelPoint[] {
  const points = [...input].sort((a, b) => a[0] - b[0] || a[1] - b[1])

  const cross = (a: PixelPoint, b: PixelPoint, c: PixelPoint) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

  const half = (source: PixelPoint[]) => {
    const result: PixelPoint[] = []

    for (const p of source) {
      while (
        result.length > 1 &&
        cross(result[result.length - 2], result[result.length - 1], p) <= 0
      ) {
        result.pop()
      }

      result.push(p)
    }

    return result.slice(0, -1)
  }

  return [...half(points), ...half([...points].reverse())]
}

export function coverageImage(
  polygon: readonly PixelPoint[],
  width: number,
  height: number
) {
  const output = new Float64Array(width * height)

  if (polygon.length < 3) {
    return output
  }

  const minX = Math.max(0, Math.floor(Math.min(...polygon.map((p) => p[0]))))
  const maxX = Math.min(width, Math.ceil(Math.max(...polygon.map((p) => p[0]))))
  const minY = Math.max(0, Math.floor(Math.min(...polygon.map((p) => p[1]))))
  const maxY = Math.min(
    height,
    Math.ceil(Math.max(...polygon.map((p) => p[1])))
  )

  for (let y = minY; y < maxY; y++) {
    for (let x = minX; x < maxX; x++) {
      output[y * width + x] = pixelCoverage(polygon, x, y)
    }
  }

  return output
}

export function coverageErrors(
  actual: ArrayLike<number>,
  reference: ArrayLike<number>
) {
  let actualInk = 0,
    referenceInk = 0,
    absoluteError = 0,
    outsideInk = 0,
    interiorError = 0

  for (let i = 0; i < reference.length; i++) {
    const a = actual[i],
      r = reference[i]

    actualInk += a
    referenceInk += r
    absoluteError += Math.abs(a - r)
    if (r < 1e-8) {
      outsideInk += a
    }

    if (r > 1 - 1e-8) {
      interiorError = Math.max(interiorError, Math.abs(a - r))
    }
  }

  return { actualInk, referenceInk, absoluteError, outsideInk, interiorError }
}
