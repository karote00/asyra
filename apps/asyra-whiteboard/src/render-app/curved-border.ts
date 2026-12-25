import {
  createMeshProjection,
  type MeshProjection,
  type RenderGraphics
} from '@asyra/render'
import type { BoardRenderValues } from '../domain/content-bounds'
import type { Point } from '../domain/model'

// Dense stroke joins can force an otherwise batchable shape into its own draw.
// Keep the same closed centerline and let Core batch its centered stroke mesh.
const INLINE_VERTEX_LIMIT = 64

function at<T>(points: readonly T[], index: number) {
  const point = points[(index + points.length) % points.length]

  if (!point) {
    throw new Error('Missing closed border vertex')
  }

  return point
}

function normal(a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const length = Math.hypot(dx, dy)

  return { x: dy / length, y: -dx / length }
}

export function borderQuads(outline: readonly Point[], width: number) {
  const points = outline.slice(0, -1)
  const ring = points.map((point, i) => {
    const a = normal(at(points, i - 1), point)
    const b = normal(point, at(points, i + 1))
    // Offset the adjacent edge lines by half the stroke, then intersect
    // them on the bisector. Both neighboring quads share this exact edge.
    const scale = width / 2 / (1 + a.x * b.x + a.y * b.y)
    const dx = (a.x + b.x) * scale,
      dy = (a.y + b.y) * scale

    return {
      outer: { x: point.x + dx, y: point.y + dy },
      inner: { x: point.x - dx, y: point.y - dy }
    }
  })

  return ring.map(({ inner, outer }, i) => {
    const next = at(ring, i + 1)

    return [inner, outer, next.outer, next.inner]
  })
}

const borders = new WeakMap<
  RenderGraphics,
  { outline: readonly Point[]; width: number; mesh: MeshProjection }
>()

export function renderBorder(
  g: RenderGraphics,
  data: BoardRenderValues,
  useMesh = true
) {
  const { shapeOutline: outline, borderWidth: width, border, kind } = data
  const solid = data.borderStyle === 'solid' && border !== 'none' && width > 0
  const minor = Math.min(data.width, data.height) / 2
  const curvature =
    kind === 'ellipse'
      ? (minor * minor) / (Math.max(data.width, data.height) / 2)
      : Math.min(data.radius, minor)
  // Wide strokes can fold the inner offset. Keep the native round joins for
  // those and for sharp or externally defined corners.
  const smooth = !data.nodeType && curvature > width / 2
  const entry = borders.get(g)

  if (
    !solid ||
    !outline ||
    !smooth ||
    !useMesh ||
    outline.length <= INLINE_VERTEX_LIMIT
  ) {
    if (entry) {
      entry.mesh.dispose()
      borders.delete(g)
    }

    if (solid && outline) {
      g.poly(outline, true)
      g.stroke({ color: border, width, join: smooth ? 'miter' : 'round' })
    }

    return solid
  }

  const paint = {
    kind: 'solid' as const,
    color: Number.parseInt(border.slice(1), 16),
    alpha: 1
  }

  if (entry?.outline === outline && entry.width === width) {
    entry.mesh.updatePaint(paint)

    return true
  }

  const options = { model: { polygons: borderQuads(outline, width) }, paint }

  if (entry) {
    entry.mesh.update(options)
    entry.outline = outline
    entry.width = width
  } else {
    const mesh = createMeshProjection(options)

    mesh.attach(g)
    borders.set(g, { outline, width, mesh })
  }

  return true
}
