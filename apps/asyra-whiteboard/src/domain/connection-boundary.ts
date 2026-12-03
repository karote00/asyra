import type { BoardValues, Point } from './model'

/** Project a center ray onto the actual local outline, not its bounding box. */
export function connectionBoundary(
  node: BoardValues,
  point: Point,
  polygon?: readonly (readonly [number, number])[]
): Point {
  const w = node.width / 2,
    h = node.height / 2
  const dx = point.x - w,
    dy = point.y - h

  if (polygon) {
    let t = Infinity

    for (const [index, [u, v]] of polygon.entries()) {
      const [a, b] = polygon[(index + 1) % polygon.length] as readonly [
        number,
        number
      ]
      const ex = (a - u) * node.width,
        ey = (b - v) * node.height
      const distance =
        ((u * node.width - w) * ey - (v * node.height - h) * ex) /
        (dx * ey - dy * ex)

      if (distance > 0) {
        t = Math.min(t, distance)
      }
    }

    return { x: w + t * dx, y: h + t * dy }
  }

  if (node.kind === 'ellipse') {
    const scale = 1 / Math.hypot(dx / w, dy / h)

    return { x: w + dx * scale, y: h + dy * scale }
  }

  let scale = Math.min(
    dx ? w / Math.abs(dx) : Infinity,
    dy ? h / Math.abs(dy) : Infinity
  )
  const radius =
    node.kind === 'group' || node.kind === 'text'
      ? 0
      : Math.min(node.radius, w, h)

  if (
    radius &&
    Math.abs(dx * scale) > w - radius &&
    Math.abs(dy * scale) > h - radius
  ) {
    const cx = Math.sign(dx) * (w - radius),
      cy = Math.sign(dy) * (h - radius)
    const a = dx * dx + dy * dy,
      b = dx * cx + dy * cy

    scale =
      (b +
        Math.sqrt(
          Math.max(0, b * b - a * (cx * cx + cy * cy - radius * radius))
        )) /
      a
  }

  return { x: w + dx * scale, y: h + dy * scale }
}
