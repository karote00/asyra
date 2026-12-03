import type { Core } from '@asyra/core'
import type { BoardProjection } from '../projections/board'
import { validatePatch, type BoardValues } from '../domain/model'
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

export function planTransform(
  core: Core,
  projection: BoardProjection,
  id: string,
  patch: Partial<BoardValues>
): NodeUpdate[] {
  validatePatch(patch)
  const node = projection.get(id)

  if (!node) {
    throw new Error('Unknown board object')
  }

  if (
    node.kind !== 'group' ||
    (patch.width === undefined && patch.height === undefined)
  ) {
    return [{ id, values: patch }]
  }

  const scale =
    patch.width === undefined
      ? (patch.height ?? node.height) / node.height
      : patch.width / node.width

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error('Cannot resize an empty group')
  }

  if (
    patch.height !== undefined &&
    patch.width !== undefined &&
    Math.abs(patch.height / node.height - scale) > 1e-6
  ) {
    throw new Error('Group resizing preserves its aspect ratio')
  }

  const updates: NodeUpdate[] = [
    {
      id,
      values: {
        ...patch,
        width: node.width * scale,
        height: node.height * scale
      }
    }
  ]

  for (const childId of subtreeIds(core, [id])) {
    if (childId === id) {
      continue
    }

    const child = projection.get(childId)

    if (!child) {
      continue
    }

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
