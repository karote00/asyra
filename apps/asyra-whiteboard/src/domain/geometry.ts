import type { Anchor, BoardNode, Point } from './model'

export function transformPoint(
  node: Pick<BoardNode, 'x' | 'y' | 'rotation'>,
  p: Pick<Point, 'x' | 'y'>
): Point {
  const c = Math.cos(node.rotation)
  const s = Math.sin(node.rotation)

  return { x: node.x + p.x * c - p.y * s, y: node.y + p.x * s + p.y * c }
}

export function inversePoint(
  node: Pick<BoardNode, 'x' | 'y' | 'rotation'>,
  p: Pick<Point, 'x' | 'y'>
): Point {
  const x = p.x - node.x
  const y = p.y - node.y
  const c = Math.cos(node.rotation)
  const s = Math.sin(node.rotation)

  return { x: x * c + y * s, y: -x * s + y * c }
}

export function resolveAnchor(
  anchor: Anchor | null,
  fallback: Point,
  nodes: ReadonlyMap<string, BoardNode>
): Point {
  const target = anchor ? nodes.get(anchor.targetId) : undefined

  if (!target || !anchor) {
    return fallback
  }

  return transformPoint(target, {
    x: target.width * anchor.u,
    y: target.height * anchor.v
  })
}

export function arrowEndpoints(
  node: BoardNode,
  nodes: ReadonlyMap<string, BoardNode>
): readonly [Point, Point] {
  const first = node.points[0] ?? { x: 0, y: 0 }
  const last = node.points.at(-1) ?? { x: node.width, y: node.height }

  return [
    resolveAnchor(node.start, transformPoint(node, first), nodes),
    resolveAnchor(node.end, transformPoint(node, last), nodes)
  ]
}

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const divisor = dx * dx + dy * dy
  const t = divisor
    ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / divisor))
    : 0

  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

export function hitNode(
  node: BoardNode,
  p: Point,
  resolved: readonly Point[] | undefined,
  tolerance = 6,
  outline?: readonly Point[]
): boolean {
  if (node.kind === 'arrow') {
    if (!resolved) {
      throw new Error('Missing projected arrow geometry')
    }

    return resolved.slice(1).some((b, i) => {
      const a = resolved[i]

      return (
        a !== undefined &&
        segmentDistance(p, a, b) <= Math.max(tolerance, node.borderWidth / 2)
      )
    })
  }

  const q = inversePoint(node, p)

  if (node.kind === 'draw') {
    return node.points.some((point, i) => {
      const previous = node.points[i - 1]

      return (
        previous !== undefined &&
        segmentDistance(q, previous, point) <=
          Math.max(tolerance, node.borderWidth / 2)
      )
    })
  }

  if (outline?.length) {
    let inside = false

    for (let i = 1; i < outline.length; i++) {
      const a = outline[i - 1],
        b = outline[i]

      if (!a || !b) {
        continue
      }

      if (segmentDistance(q, a, b) <= tolerance) {
        return true
      }

      if (
        a.y > q.y !== b.y > q.y &&
        q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x
      ) {
        inside = !inside
      }
    }

    return inside
  }

  return (
    q.x >= -tolerance &&
    q.y >= -tolerance &&
    q.x <= node.width + tolerance &&
    q.y <= node.height + tolerance
  )
}
