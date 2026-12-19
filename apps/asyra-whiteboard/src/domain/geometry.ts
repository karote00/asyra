import { connectionBoundary } from './connection-boundary'
import type { Anchor, BoardNode, Point } from './model'

export function transformPoint(
  node: Pick<BoardNode, 'x' | 'y' | 'rotation'>,
  p: Pick<Point, 'x' | 'y'>
): Point {
  const angle = node.rotation
  const c = Math.cos(angle)
  const s = Math.sin(angle)

  return { x: node.x + p.x * c - p.y * s, y: node.y + p.x * s + p.y * c }
}

export function inversePoint(
  node: Pick<BoardNode, 'x' | 'y' | 'rotation'>,
  p: Pick<Point, 'x' | 'y'>
): Point {
  const x = p.x - node.x
  const y = p.y - node.y
  const angle = node.rotation
  const c = Math.cos(angle)
  const s = Math.sin(angle)

  return { x: x * c + y * s, y: -x * s + y * c }
}

type Geometry = (
  type: string
) => import('./extensions').NodeDefinition | undefined

export function resolveAnchor(
  anchor: Anchor | null,
  fallback: Point,
  nodes: Pick<ReadonlyMap<string, BoardNode>, 'get'>,
  toward?: Point,
  geometry?: Geometry
): Point {
  const target = anchor ? nodes.get(anchor.targetId) : undefined

  if (!target || !anchor) {
    return fallback
  }

  let point = { x: target.width * anchor.u, y: target.height * anchor.v }

  if (anchor.u === 0.5 && anchor.v === 0.5) {
    point = toward
      ? inversePoint(target, toward)
      : { x: 0, y: target.height / 2 }
    if (point.x === target.width / 2 && point.y === target.height / 2) {
      point = { x: 0, y: target.height / 2 }
    }
  }

  return transformPoint(
    target,
    connectionBoundary(target, point, geometry?.(target.nodeType)?.polygon)
  )
}

export function arrowEndpoints(
  node: BoardNode,
  nodes: Pick<ReadonlyMap<string, BoardNode>, 'get'>,
  geometry?: Geometry
): readonly [Point, Point] {
  const { points, start, end, x, y, rotation } = node
  const pose = { x, y, rotation }
  const first = points[0] ?? { x: 0, y: 0 }
  const last = points.at(-1) ?? { x: node.width, y: node.height }

  const authored = (anchor: Anchor | null, point: Point) => {
    const target = anchor && nodes.get(anchor.targetId)

    return target && anchor
      ? transformPoint(target, {
          x: target.width * anchor.u,
          y: target.height * anchor.v
        })
      : transformPoint(pose, point)
  }

  return [
    resolveAnchor(
      start,
      transformPoint(pose, first),
      nodes,
      start?.u === 0.5 && start.v === 0.5 ? authored(end, last) : undefined,
      geometry
    ),
    resolveAnchor(
      end,
      transformPoint(pose, last),
      nodes,
      end?.u === 0.5 && end.v === 0.5 ? authored(start, first) : undefined,
      geometry
    )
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
