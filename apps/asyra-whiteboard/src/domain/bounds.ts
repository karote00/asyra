import type { BoardNode, BoardValues } from './model'
import { transformPoint, inversePoint } from './geometry'

export function worldBounds(
  node: Pick<BoardValues, 'x' | 'y' | 'width' | 'height' | 'rotation'>
) {
  if (node.rotation === 0) {
    const { x, y, width, height } = node

    return { x, y, width, height }
  }

  const points = [
    { x: 0, y: 0 },
    { x: node.width, y: 0 },
    { x: node.width, y: node.height },
    { x: 0, y: node.height }
  ].map((point) => transformPoint(node, point))
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y)

  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys)
  }
}

export function containsNode(
  frame: BoardValues,
  node: Pick<BoardValues, 'x' | 'y' | 'width' | 'height' | 'rotation'>
) {
  return [
    { x: 0, y: 0 },
    { x: node.width, y: 0 },
    { x: node.width, y: node.height },
    { x: 0, y: node.height }
  ].every((point) => {
    const p = inversePoint(frame, transformPoint(node, point))

    return p.x >= 0 && p.y >= 0 && p.x <= frame.width && p.y <= frame.height
  })
}

export function worldPose(node: BoardNode, parent: BoardNode | undefined) {
  return parent
    ? {
        ...transformPoint(parent, node),
        rotation: node.rotation + parent.rotation
      }
    : { x: node.x, y: node.y, rotation: node.rotation }
}
