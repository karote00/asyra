import type { PixelPoint } from './coverage-oracle.js'

/** Conservative work polygon only: source triangle Minkowski sum with a square. */
export function rasterFootprint(
  triangle: readonly PixelPoint[],
  padding: number
): PixelPoint[] {
  if (triangle.length !== 3 || padding < 0 || !Number.isFinite(padding)) {
    throw new Error('A finite triangle footprint is required')
  }

  const points = triangle.map((p) => [p[0], p[1]] as PixelPoint)
  const a = [points[1][0] - points[0][0], points[1][1] - points[0][1]],
    b = [points[2][0] - points[0][0], points[2][1] - points[0][1]]

  if (a[0] * b[1] - a[1] * b[0] < 0) {
    ;[points[1], points[2]] = [points[2], points[1]]
  }

  let start = 0

  for (let i = 1; i < 3; i++) {
    if (
      points[i][1] < points[start][1] ||
      (points[i][1] === points[start][1] && points[i][0] < points[start][0])
    ) {
      start = i
    }
  }

  const edges = points.map((_, i) => {
    const a = points[(start + i) % 3],
      b = points[(start + i + 1) % 3]

    return [b[0] - a[0], b[1] - a[1]] as PixelPoint
  })
  const square: PixelPoint[] = [
    [padding * 2, 0],
    [0, padding * 2],
    [-padding * 2, 0],
    [0, -padding * 2]
  ]
  let current: PixelPoint = [
      points[start][0] - padding,
      points[start][1] - padding
    ],
    i = 0,
    j = 0
  const result: PixelPoint[] = [current]

  const half = (v: PixelPoint) => (v[1] < 0 || (v[1] === 0 && v[0] < 0) ? 1 : 0)

  while (i < 3 || j < 4) {
    const a = edges[i],
      b = square[j]
    const cross = i < 3 && j < 4 ? a[0] * b[1] - a[1] * b[0] : 0
    const aligned = i < 3 && j < 4 && half(a) === half(b) && cross === 0
    const advanceTriangle =
      i < 3 &&
      (j === 4 ||
        half(a) < half(b) ||
        (half(a) === half(b) && cross > 0) ||
        aligned)
    const advanceSquare = j < 4 && (!advanceTriangle || aligned)

    current = [
      current[0] + (advanceTriangle ? a[0] : 0) + (advanceSquare ? b[0] : 0),
      current[1] + (advanceTriangle ? a[1] : 0) + (advanceSquare ? b[1] : 0)
    ]
    if (advanceTriangle) {
      i++
    }

    if (advanceSquare) {
      j++
    }

    if (i < 3 || j < 4) {
      result.push(current)
    }
  }

  return result
}
