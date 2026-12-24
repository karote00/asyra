import type { Core } from '@asyra/core'
import { moveElementsWithGroupGeometry } from '@asyra/preset'
import type { BoardGeometry } from '../projections/board'
import { BoundsIndex } from '../domain/bounds-index'
import { containsNode, worldBounds } from '../domain/bounds'
import { inversePoint, transformPoint } from '../domain/geometry'
import type { BoardNode, Point } from '../domain/model'

export interface PositionEdit {
  elementId: string
  values: Partial<Point & { rotation: number }>
}
export interface Movement {
  edits: PositionEdit[]
  destinations: Map<string, string>
}

export function applyMovement(core: Core, movement: Movement) {
  for (const [elementId, targetParentId] of movement.destinations) {
    const parent = core.getElementMetadata(targetParentId)

    if (!parent) {
      throw new Error('Missing destination container')
    }

    moveElementsWithGroupGeometry(core, {
      elementIds: [elementId],
      targetParentId,
      targetIndex: parent.childCount
    })
  }

  if (movement.edits.length) {
    core.updateElementProperties(movement.edits)
  }
}

// The origin must be inside a candidate before the other corners can fit.
// Retain the frame index only while the gesture's dependency revision holds.
export function frameDrop(
  board: BoardGeometry,
  workspace: string,
  moving: readonly string[] | ReadonlySet<string>,
  origins?: { minX: number; minY: number; maxX: number; maxY: number }
) {
  const selection = 'has' in moving ? moving : new Set(moving)
  const index = new BoundsIndex()
  const frames = new Map<string, BoardNode>()
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity

  const movingAncestor = (id: string) => {
    let current: string | undefined = id

    while (current && current !== workspace) {
      if (selection.has(current)) {
        return true
      }

      current = board.nodes.reader(current)?.parentId
    }

    return false
  }

  for (const id of board.frameIds) {
    if (movingAncestor(id)) {
      continue
    }

    const frame = board.worldNodes.get(id)

    if (frame) {
      frames.set(id, frame)
      const box = worldBounds(frame)

      left = Math.min(left, box.x)
      top = Math.min(top, box.y)
      right = Math.max(right, box.x + box.width)
      bottom = Math.max(bottom, box.y + box.height)
      index.set(id, box)
    }
  }

  function intersects(dx: number, dy: number) {
    return (
      !origins ||
      (origins.minX + dx <= right &&
        origins.maxX + dx >= left &&
        origins.minY + dy <= bottom &&
        origins.maxY + dy >= top)
    )
  }

  function consider(id: string, x: number, y: number, parentId: string) {
    if (
      parentId === workspace &&
      (x < left || y < top || x > right || y > bottom)
    ) {
      return
    }

    const parent = frames.get(parentId)

    if ((parentId !== workspace && !parent) || board.frameIds.has(id)) {
      return
    }

    const origin = parent ? transformPoint(parent, { x, y }) : { x, y }
    const candidates = index.query({
      x: origin.x,
      y: origin.y,
      width: 0,
      height: 0
    })

    if (!parent && !candidates.length) {
      return
    }

    const node = board.nodes.read(id)

    if (!node) {
      throw new Error('Missing object')
    }

    const pose = {
      ...origin,
      rotation: node.rotation + (parent?.rotation ?? 0)
    }
    const bounds = { ...pose, width: node.width, height: node.height }
    const target =
      board.nodes.topCandidate(
        candidates.filter((key) => {
          const frame = frames.get(key)

          return frame && containsNode(frame, bounds)
        })
      ) ?? workspace

    if (target === parentId) {
      return
    }

    return target
  }

  // Compute the destination-local pose once from the effective source pose,
  // before reparenting changes the coordinate system.
  function place(id: string, target: string, x: number, y: number) {
    const node = board.nodes.read(id)

    if (!node) {
      throw new Error('Missing object')
    }

    const parent = frames.get(node.parentId)
    const origin = parent ? transformPoint(parent, { x, y }) : { x, y }
    const pose = {
      ...origin,
      rotation: node.rotation + (parent?.rotation ?? 0)
    }
    const destination = frames.get(target)

    return destination
      ? {
          ...inversePoint(destination, pose),
          rotation: pose.rotation - destination.rotation
        }
      : pose
  }

  return { intersects, consider, place }
}
