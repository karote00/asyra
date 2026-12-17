import { MAX_ZOOM } from '../config/navigation'
import type { BoardValues, Point } from './model'

export type ShapeSegment =
  | { type: 'line'; from: Point; to: Point }
  | { type: 'curve'; from: Point; control1: Point; control2: Point; to: Point }
export type ShapePath = ShapeSegment[]

// Bound the deviation of each chord from the analytic arc at every zoom.
// Scaling a unit circle by (rx, ry) amplifies the error by at most max(rx, ry).
const CHORD_ERROR = 0.35 / MAX_ZOOM

/** Native curves and sampled hit/pattern geometry share one revision owner. */
export function prepareShape(
  data: Pick<BoardValues, 'kind' | 'width' | 'height' | 'radius'>,
  polygon?: readonly (readonly [number, number])[]
) {
  const { width, height } = data
  const path: ShapeSegment[] = []
  const shapeOutline: Point[] = []
  let previous: Point | undefined

  const line = (to: Point) => {
    if (previous && (previous.x !== to.x || previous.y !== to.y)) {
      path.push({ type: 'line', from: previous, to })
    }

    if (!previous || previous.x !== to.x || previous.y !== to.y) {
      shapeOutline.push(to)
    }

    previous = to
  }

  const arc = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    start: number,
    end: number
  ) => {
    const cardinal = (value: number) => (Math.abs(value) < 1e-12 ? 0 : value)

    const pointAt = (angle: number) => ({
      x: cx + rx * cardinal(Math.cos(angle)),
      y: cy + ry * cardinal(Math.sin(angle))
    })

    const radius = Math.max(rx, ry)
    const angleStep = 2 * Math.acos(1 - Math.min(1, CHORD_ERROR / radius))
    const count = Math.ceil((end - start) / angleStep)

    line(pointAt(start))
    for (let i = 1; i <= count; i++) {
      const angle = start + ((end - start) * i) / count

      shapeOutline.push(pointAt(angle))
    }

    // Two tangent-continuous cubics per quarter keep analytic circle error small.
    for (let i = 0; i < 2; i++) {
      const a = start + ((end - start) * i) / 2
      const b = start + ((end - start) * (i + 1)) / 2
      const k = (4 / 3) * Math.tan((b - a) / 4)
      const from = pointAt(a)
      const to = pointAt(b)

      path.push({
        type: 'curve',
        from,
        to,
        control1: {
          x: from.x - k * rx * Math.sin(a),
          y: from.y + k * ry * Math.cos(a)
        },
        control2: {
          x: to.x + k * rx * Math.sin(b),
          y: to.y - k * ry * Math.cos(b)
        }
      })
      previous = to
    }
  }

  if (polygon) {
    for (const [u, v] of polygon) {
      line({ x: u * width, y: v * height })
    }
  } else if (data.kind === 'ellipse') {
    for (let i = 0; i < 4; i++) {
      arc(
        width / 2,
        height / 2,
        width / 2,
        height / 2,
        (i * Math.PI) / 2,
        ((i + 1) * Math.PI) / 2
      )
    }
  } else {
    const r = Math.min(data.radius, width / 2, height / 2)

    if (r > 0) {
      arc(width - r, r, r, r, -Math.PI / 2, 0)
      arc(width - r, height - r, r, r, 0, Math.PI / 2)
      arc(r, height - r, r, r, Math.PI / 2, Math.PI)
      arc(r, r, r, r, Math.PI, Math.PI * 1.5)
    } else {
      for (const point of [
        { x: 0, y: 0 },
        { x: width, y: 0 },
        { x: width, y: height },
        { x: 0, y: height }
      ]) {
        line(point)
      }
    }
  }

  if (path[0]) {
    line(path[0].from)
  }

  return { shapePath: path, shapeOutline }
}
