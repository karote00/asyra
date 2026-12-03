import type { Point } from './model'
import type { LabelLayout } from './text-layout'

export const ARROW_LABEL_PADDING = { x: 4, y: 2 }

export interface StrokePath {
  points: Point[]
  offset: number
}
export interface ArrowPresentation extends Record<string, unknown> {
  label?: LabelLayout
  paths: StrokePath[]
  head: StrokePath[]
}

export function routePosition(points: readonly Point[], point: Point): number {
  let total = 0,
    nearest = Infinity,
    along = 0

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]

    if (!a || !b) {
      continue
    }

    const dx = b.x - a.x,
      dy = b.y - a.y,
      length = Math.hypot(dx, dy)
    const t = length
      ? Math.max(
          0,
          Math.min(
            1,
            ((point.x - a.x) * dx + (point.y - a.y) * dy) / (length * length)
          )
        )
      : 0
    const distance = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)

    if (distance < nearest) {
      nearest = distance
      along = total + t * length
    }

    total += length
  }

  return total ? along / total : 0.5
}

export function prepareArrowPresentation(
  points: readonly Point[],
  layout: LabelLayout | undefined,
  position: number,
  strokeWidth: number,
  editing = false
): ArrowPresentation {
  if (!points.length) {
    return { paths: [], head: [] }
  }

  const b = points.at(-1)
  let i = points.length - 2
  let a = points[i]

  while (a && b && Math.hypot(a.x - b.x, a.y - b.y) <= 1e-7) {
    a = points[--i]
  }

  const head: Point[] = []

  if (a && b) {
    const angle = Math.atan2(b.y - a.y, b.x - a.x)
    const length = Math.max(12, strokeWidth * 4)

    head.push(
      {
        x: b.x - length * Math.cos(angle - 0.5),
        y: b.y - length * Math.sin(angle - 0.5)
      },
      b,
      {
        x: b.x - length * Math.cos(angle + 0.5),
        y: b.y - length * Math.sin(angle + 0.5)
      }
    )
  }

  if (!layout || (!layout.text && !editing)) {
    return {
      paths: [{ points: [...points], offset: 0 }],
      head: head.length ? [{ points: head, offset: 0 }] : []
    }
  }

  const lengths = segmentLengths(points)
  let remaining = lengths.reduce((a, b) => a + b, 0) * position
  let center = points[0]

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      length = lengths[i - 1]

    if (!a || !b || length === undefined) {
      continue
    }

    if (remaining <= length) {
      const t = length ? remaining / length : 0

      center = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      break
    }

    remaining -= length
    center = b
  }

  if (!center) {
    throw new Error('Missing label center')
  }

  const label = {
    ...layout,
    x: center.x - layout.width / 2,
    y: center.y - layout.height / 2
  }

  return {
    label,
    paths: clipStroke(points, lengths, label, strokeWidth),
    head: clipStroke(head, segmentLengths(head), label, strokeWidth)
  }
}

function segmentLengths(points: readonly Point[]) {
  return points.slice(1).map((b, i) => {
    const a = points[i]

    if (!a) {
      throw new Error('Missing route vertex')
    }

    return Math.hypot(b.x - a.x, b.y - a.y)
  })
}

function clipStroke(
  points: readonly Point[],
  lengths: readonly number[],
  label: LabelLayout,
  strokeWidth: number
): StrokePath[] {
  const px = ARROW_LABEL_PADDING.x + strokeWidth / 2,
    py = ARROW_LABEL_PADDING.y + strokeWidth / 2
  const paths: StrokePath[] = []
  let distance = 0

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      length = lengths[i - 1]

    if (!a || !b || length === undefined) {
      continue
    }

    let lo = 0,
      hi = 1,
      intersects = true

    for (const [start, delta, min, max] of [
      [a.x, b.x - a.x, label.x - px, label.x + label.width + px],
      [a.y, b.y - a.y, label.y - py, label.y + label.height + py]
    ] as const) {
      if (delta === 0) {
        if (start < min || start > max) {
          intersects = false
        }
      } else {
        const x = (min - start) / delta,
          y = (max - start) / delta

        lo = Math.max(lo, Math.min(x, y))
        hi = Math.min(hi, Math.max(x, y))
      }
    }

    const ranges =
      intersects && hi > lo
        ? [
            [0, lo],
            [hi, 1]
          ]
        : [[0, 1]]

    for (const [from, to] of ranges) {
      if (from === undefined || to === undefined || to <= from || !length) {
        continue
      }

      const start = { x: a.x + (b.x - a.x) * from, y: a.y + (b.y - a.y) * from }
      const end = { x: a.x + (b.x - a.x) * to, y: a.y + (b.y - a.y) * to }
      const previous = paths.at(-1),
        last = previous?.points.at(-1)

      if (last && last.x === start.x && last.y === start.y) {
        previous?.points.push(end)
      } else {
        paths.push({ points: [start, end], offset: distance + length * from })
      }
    }

    distance += length
  }

  return paths
}
