import type { Core } from '@asyra/core'
import type { BoardGeometry } from '../projections/board'
import {
  validatePatch,
  type BoardNode,
  type BoardValues
} from '../domain/model'
export interface NodeUpdate {
  id: string
  values: Partial<BoardValues>
}

export function subtreeIds(core: Core, ids: readonly string[]): Set<string> {
  const result = new Set<string>()
  const pending = [...ids].reverse()

  while (pending.length) {
    const id = pending.pop()

    if (id === undefined || result.has(id)) {
      continue
    }

    result.add(id)
    const count = core.getElementMetadata(id)?.childCount

    if (count) {
      const { elementIds } = core.getElementChildren(id, 0, count)

      for (const child of elementIds.reverse()) {
        pending.push(child)
      }
    }
  }

  return result
}

export interface TransformOrigin {
  local: BoardNode
  layout: ReturnType<BoardGeometry['groupLayout']>
  children?: BoardNode[]
}

function captureChildren(core: Core, projection: BoardGeometry, id: string) {
  const nodes: BoardNode[] = []

  for (const childId of subtreeIds(core, [id])) {
    if (childId === id) {
      continue
    }

    const child = projection.get(childId)

    if (!child) {
      throw new Error('Missing group child')
    }

    nodes.push(child)
  }

  return nodes
}

export function planTransform(
  core: Core,
  projection: BoardGeometry,
  id: string,
  patch: Partial<BoardValues>,
  node: BoardNode | undefined,
  origin?: TransformOrigin
): NodeUpdate[] {
  if (!node) {
    throw new Error('Unknown board object')
  }

  if (node.kind !== 'group') {
    return [{ id, values: patch }]
  }

  const layout = origin?.layout ?? projection.groupLayout(id) ?? node
  const resize = patch.height !== undefined || patch.width !== undefined
  let scale = 1

  if (patch.width !== undefined) {
    scale = patch.width / layout.width
  } else if (patch.height !== undefined) {
    scale = patch.height / layout.height
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error('Cannot resize an empty group')
  }

  if (
    patch.height !== undefined &&
    patch.width !== undefined &&
    Math.abs(patch.height / layout.height - scale) > 1e-6
  ) {
    throw new Error('Group resizing preserves its aspect ratio')
  }

  const pose = { ...patch }

  if (resize) {
    pose.width = layout.width * scale
    pose.height = layout.height * scale
  }

  // Preserve the selected content's anchoring when its origin is no longer
  // the stored group origin. Child offsets scale in the local basis.
  if (resize || patch.x !== undefined || patch.y !== undefined) {
    const dx = (layout.x - node.x) * scale,
      dy = (layout.y - node.y) * scale
    const angle = (patch.rotation ?? node.rotation) - node.rotation

    pose.x = (patch.x ?? layout.x) - dx * Math.cos(angle) + dy * Math.sin(angle)
    pose.y = (patch.y ?? layout.y) - dx * Math.sin(angle) - dy * Math.cos(angle)
  }

  validatePatch(pose)
  const updates: NodeUpdate[] = [{ id, values: pose }]

  if (!resize) {
    return updates
  }

  const children = origin
    ? (origin.children ??= captureChildren(core, projection, id))
    : captureChildren(core, projection, id)

  for (const child of children) {
    const childId = child.id
    const values: Partial<BoardValues> = {
      x: child.x * scale,
      y: child.y * scale,
      width: child.width * scale,
      height: child.height * scale
    }

    if (child.kind !== 'group') {
      Object.assign(values, {
        fontSize: child.fontSize * scale,
        borderWidth: child.borderWidth * scale,
        radius: child.radius * scale,
        waypoints: child.waypoints.map((point) => ({
          ...point,
          x: point.x * scale,
          y: point.y * scale
        })),
        points: child.points.map((point) => ({
          x: point.x * scale,
          y: point.y * scale
        }))
      })
    }

    validatePatch(values)
    updates.push({ id: childId, values })
  }

  return updates
}
