import type { Core } from '@asyra/core'
import type { BoardProjection } from '../projections/board'
import { validatePatch, type BoardValues } from '../domain/model'
export interface NodeUpdate {
  id: string
  values: Partial<BoardValues>
}

export function subtreeIds(core: Core, ids: readonly string[]): string[] {
  const result = new Set<string>()

  function visit(id: string) {
    if (result.has(id)) {
      return
    }

    result.add(id)
    const data = core.getElementData(id)

    if (
      data &&
      core.isContainerType(data.type) &&
      'children' in data &&
      Array.isArray(data.children)
    ) {
      data.children.forEach(visit)
    }
  }

  ids.forEach(visit)

  return [...result]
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

  for (const childId of subtreeIds(core, [id]).slice(1)) {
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
