import { inversePoint, transformPoint } from './geometry'
import type { BoardNode, BoardValues, Point } from './model'

export const RESIZE_HANDLES = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5]
} as const

export type ResizeHandle = keyof typeof RESIZE_HANDLES

export function resizeFromAnchor(
  node: BoardNode,
  start: Point,
  point: Point,
  handle: ResizeHandle,
  proportional: boolean,
  limits?: import('./extensions').NodeDefinition['resize']
): Pick<BoardValues, 'x' | 'y' | 'width' | 'height'> {
  const [u, v] = RESIZE_HANDLES[handle]
  const from = inversePoint(node, start)
  const to = inversePoint(node, point)
  let width = node.width,
    height = node.height

  if (u !== 0.5) {
    width = Math.max(1, node.width + (to.x - from.x) * (u === 0 ? -1 : 1))
  }

  if (v !== 0.5) {
    height = Math.max(1, node.height + (to.y - from.y) * (v === 0 ? -1 : 1))
  }

  width = Math.max(width, limits?.minWidth ?? 1)
  height = Math.max(height, limits?.minHeight ?? 1)
  if (
    (proportional || limits?.proportional) &&
    node.width > 0 &&
    node.height > 0
  ) {
    let scale = width / node.width

    if (
      u === 0.5 ||
      (v !== 0.5 && Math.abs(height / node.height - 1) > Math.abs(scale - 1))
    ) {
      scale = height / node.height
    }

    scale = Math.max(
      scale,
      (limits?.minWidth ?? 1) / node.width,
      (limits?.minHeight ?? 1) / node.height
    )
    width = node.width * scale
    height = node.height * scale
  }

  const origin = transformPoint(node, {
    x: (node.width - width) * (1 - u),
    y: (node.height - height) * (1 - v)
  })

  return { x: origin.x, y: origin.y, width, height }
}

export function rotateAroundCenter(
  node: BoardNode,
  start: Point,
  point: Point,
  snap: boolean
): Pick<BoardValues, 'x' | 'y' | 'rotation'> {
  const center = transformPoint(node, { x: node.width / 2, y: node.height / 2 })
  let rotation =
    node.rotation +
    Math.atan2(point.y - center.y, point.x - center.x) -
    Math.atan2(start.y - center.y, start.x - center.x)

  if (snap) {
    rotation = (Math.round(rotation / (Math.PI / 12)) * Math.PI) / 12
  }

  const offset = transformPoint(
    { x: 0, y: 0, rotation },
    { x: node.width / 2, y: node.height / 2 }
  )

  return { x: center.x - offset.x, y: center.y - offset.y, rotation }
}
