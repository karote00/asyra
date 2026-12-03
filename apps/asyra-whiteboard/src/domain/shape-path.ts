import { sampleOverlayBezierPoints } from '@asyra/core'
import { MAX_ZOOM } from '../config/navigation'
import type { BoardValues, Point } from './model'

export type ShapeSegment =
  | { type: 'line'; from: Point; to: Point }
  | { type: 'curve'; from: Point; control1: Point; control2: Point; to: Point }
export type ShapePath = ShapeSegment[]

/** Native curves and sampled hit/pattern geometry share one revision owner. */
export function prepareShape(
  data: Pick<BoardValues, 'kind' | 'width' | 'height' | 'radius'>,
  polygon?: readonly (readonly [number, number])[]
) {
  const { width, height } = data
  const path: ShapeSegment[] = []
  let previous: Point | undefined

  const line = (to: Point) => {
    if (previous && (previous.x !== to.x || previous.y !== to.y)) {
      path.push({ type: 'line', from: previous, to })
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
    // Two tangent-continuous cubics per quarter keep analytic circle error small.
    for (let i = 0; i < 2; i++) {
      const a = start + ((end - start) * i) / 2
      const b = start + ((end - start) * (i + 1)) / 2
      const k = (4 / 3) * Math.tan((b - a) / 4)
      const from = { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }
      const to = { x: cx + rx * Math.cos(b), y: cy + ry * Math.sin(b) }

      line(from)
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

  const shapeOutline: Point[] = path[0] ? [path[0].from] : []

  const scaled = (point: Point) => ({
    x: point.x * MAX_ZOOM,
    y: point.y * MAX_ZOOM
  })

  for (const segment of path) {
    if (segment.type === 'line') {
      shapeOutline.push(segment.to)
    } else {
      shapeOutline.push(
        ...sampleOverlayBezierPoints(
          scaled(segment.from),
          scaled(segment.control1),
          scaled(segment.control2),
          scaled(segment.to)
        )
          .slice(1)
          .map((p) => ({ x: p.x / MAX_ZOOM, y: p.y / MAX_ZOOM }))
      )
    }
  }

  return { shapePath: path, shapeOutline }
}
