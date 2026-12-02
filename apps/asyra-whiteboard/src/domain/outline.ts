import type { Point } from './model'

export function dottedPoints(
  points: readonly Point[],
  spacing: number,
  offset = 0
): Point[] {
  if (spacing <= 0) {
    throw new Error('Dot spacing must be positive')
  }

  const result: Point[] = []
  let remaining = (spacing - (offset % spacing)) % spacing

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]

    if (!a || !b) {
      continue
    }

    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let distance = remaining

    while (distance < length) {
      result.push({
        x: a.x + ((b.x - a.x) * distance) / length,
        y: a.y + ((b.y - a.y) * distance) / length
      })
      distance += spacing
    }

    remaining = distance - length
  }

  return result
}
