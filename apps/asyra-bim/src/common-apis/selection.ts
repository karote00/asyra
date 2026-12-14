import type { Core } from '@asyra/core'
import type { Point } from '../geometry/solids.js'

export interface SelectionIntent {
  toggle?: boolean
  range?: readonly string[]
}

/** Product semantics only; Core remains the selection owner. */
export function nextSelection(
  current: readonly string[],
  id: string | null,
  intent: SelectionIntent,
  anchor: string | null
): string[] {
  if (!id) {
    return intent.toggle || intent.range ? [...current] : []
  }

  if (intent.range) {
    const order = intent.range
    const start =
      anchor && current.includes(anchor) && order.includes(anchor)
        ? order.indexOf(anchor)
        : order.findIndex((value) => current.includes(value))
    const end = order.indexOf(id)

    if (end < 0) {
      return [...current]
    }

    const added =
      start < 0
        ? [id]
        : order.slice(Math.min(start, end), Math.max(start, end) + 1)

    return [...new Set([...current, ...added])]
  }

  if (intent.toggle) {
    return current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id]
  }

  return [id]
}

interface Pointer {
  x: number
  y: number
}

export interface MemberHit {
  id: string
  plane: Point
}

/** Resolve the grabbed surface and its depth together for this session only. */
export function createMemberPicking(
  core: Pick<
    Core,
    'pickSpatialAtClientPoint' | 'getSpatialRayAtClientPoint' | 'raycastSpatial'
  >,
  selection: () => readonly string[],
  anchor: (point: Pointer) => Point | null,
  movable: (id: string) => boolean
) {
  const surface = (point: Pointer): MemberHit | null => {
    const picked = core.pickSpatialAtClientPoint(point)

    return picked?.kind === 'spatial' && picked.hit.elementId
      ? { id: picked.hit.elementId, plane: picked.hit.point }
      : null
  }

  const alternate = (point: Pointer, id: string): MemberHit | null => {
    const ray = core.getSpatialRayAtClientPoint(point)
    const hit =
      ray && core.raycastSpatial(ray).find((hit) => hit.elementId === id)

    return hit ? { id, plane: hit.point } : null
  }

  const resolveMoveTarget = (point: Pointer, hit = surface(point)) => {
    const ids = selection()

    if (!ids.length || (hit && ids.includes(hit.id))) {
      return null
    }

    const plane = anchor(point)
    const id = plane && ids.find(movable)

    return plane && id ? { id, plane } : null
  }

  return {
    resolveMoveTarget,

    pick(point: Pointer, alternateId?: string | null) {
      const target = alternateId ? alternate(point, alternateId) : null

      return target?.id ?? surface(point)?.id ?? null
    },

    moveTarget(point: Pointer, alternateId: string | null) {
      const hit = surface(point)
      const target = resolveMoveTarget(point, hit)

      if (target) {
        return target
      }

      return alternateId && alternateId !== hit?.id
        ? (alternate(point, alternateId) ?? hit)
        : hit
    }
  }
}
