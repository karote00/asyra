import type { BoardValues, Point } from './model'
const TOLERANCE = 0.25

export function shapeOutline(
  data: Pick<BoardValues, 'kind' | 'width' | 'height' | 'radius'>
): Point[] {
  const { width, height } = data
  const points: Point[] = []

  function arc(
    x: number,
    y: number,
    rx: number,
    ry: number,
    start: number,
    end: number
  ) {
    const radius = Math.max(rx, ry)
    const step =
      radius > TOLERANCE ? 2 * Math.acos(1 - TOLERANCE / radius) : Math.PI / 2
    const segments = Math.max(1, Math.ceil((end - start) / step))

    for (let i = 0; i <= segments; i++) {
      const angle = start + ((end - start) * i) / segments

      points.push({ x: x + Math.cos(angle) * rx, y: y + Math.sin(angle) * ry })
    }
  }

  if (data.kind === 'ellipse') {
    arc(width / 2, height / 2, width / 2, height / 2, 0, Math.PI * 2)
  } else {
    const r = Math.min(data.radius, width / 2, height / 2)

    if (r === 0) {
      return [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height },
        { x: 0, y: 0 }
      ]
    }

    arc(width - r, r, r, r, -Math.PI / 2, 0)
    arc(width - r, height - r, r, r, 0, Math.PI / 2)
    arc(r, height - r, r, r, Math.PI / 2, Math.PI)
    arc(r, r, r, r, Math.PI, Math.PI * 1.5)
    if (points[0]) {
      points.push(points[0])
    }
  }

  return points
}

export function dottedPoints(
  points: readonly Point[],
  spacing: number
): Point[] {
  if (spacing <= 0) {
    throw new Error('Dot spacing must be positive')
  }

  const result: Point[] = []
  let remaining = 0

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
