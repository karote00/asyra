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
  clickId?: string | null
  selected?: readonly string[]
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

  let hover:
    | {
        x: number
        y: number
        hit: MemberHit | null
        alternateId: string | null
      }
    | undefined

  const resolveMoveTarget = (
    point: Pointer,
    hit = surface(point),
    ids = selection()
  ) => {
    if (!ids.length || (hit && ids.includes(hit.id))) {
      return null
    }

    const plane = anchor(point)
    const id = plane && ids.find(movable)

    return plane && id ? { id, plane } : null
  }

  return {
    hover(point: Pointer, alternateId: string | null) {
      if (
        hover &&
        hover.x === point.x &&
        hover.y === point.y &&
        hover.alternateId === alternateId
      ) {
        return hover.hit?.id ?? null
      }

      const hit =
        (alternateId ? alternate(point, alternateId) : null) ?? surface(point)

      hover = { ...point, hit, alternateId }

      return hit?.id ?? null
    },

    invalidate() {
      hover = undefined
    },

    resolveMoveTarget,

    pick(point: Pointer, alternateId?: string | null) {
      const target = alternateId ? alternate(point, alternateId) : null

      return target?.id ?? surface(point)?.id ?? null
    },

    moveTarget(point: Pointer, alternateId: string | null) {
      const current = hover

      hover = undefined
      const hit =
        current &&
        current.x === point.x &&
        current.y === point.y &&
        current.alternateId === alternateId
          ? current.hit
          : ((alternateId ? alternate(point, alternateId) : null) ??
            surface(point))
      const ids = selection()

      if (hit && ids.includes(hit.id)) {
        return { ...hit, selected: ids }
      }

      const target = resolveMoveTarget(point, null, ids)

      return target
        ? { ...target, selected: ids, clickId: hit?.id ?? null }
        : hit
    }
  }
}
