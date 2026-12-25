import type { Core } from '@asyra/core'
import type { SpatialBounds } from '@asyra/preset/spatial'
import type { MemberGeometry } from './member-geometry.js'
import type { Marquee } from './selection-feedback.js'

export function boundsCorners(
  bounds: SpatialBounds
): [number, number, number][] {
  return Array.from({ length: 8 }, (_, i) => [
    (i & 1 ? bounds.max : bounds.min)[0],
    (i & 2 ? bounds.max : bounds.min)[1],
    (i & 4 ? bounds.max : bounds.min)[2]
  ])
}

interface Candidate {
  id: string
  bounds: SpatialBounds
  left: number
  right: number
  top: number
  bottom: number
}

/** The caller retains these extents only while both model and camera stay fixed. */
export function projectMembers(core: Core, model: MemberGeometry) {
  const candidates: Candidate[] = []

  for (const row of model.rows.values()) {
    const { id } = row

    if (!model.hierarchy.isVisible(id) || model.hierarchy.isLocked(id)) {
      continue
    }

    const { bounds } = row

    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity

    for (const corner of boundsCorners(bounds)) {
      const { point, depth } = core.projectSpatialPoint(corner)

      if (!point || depth === null || depth < -1 || depth > 1) {
        continue
      }

      left = Math.min(left, point.x)
      right = Math.max(right, point.x)
      top = Math.min(top, point.y)
      bottom = Math.max(bottom, point.y)
    }

    if (left <= right && top <= bottom) {
      candidates.push({ id, bounds, left, right, top, bottom })
    }
  }

  return candidates
}

export function intersectMembers(
  candidates: readonly Candidate[],
  { start, end }: Marquee,
  initial: SpatialBounds | null
) {
  const left = Math.min(start.x, end.x),
    right = Math.max(start.x, end.x)
  const top = Math.min(start.y, end.y),
    bottom = Math.max(start.y, end.y)
  const ids: string[] = []
  const min: [number, number, number] = initial
    ? [...initial.min]
    : [Infinity, Infinity, Infinity]
  const max: [number, number, number] = initial
    ? [...initial.max]
    : [-Infinity, -Infinity, -Infinity]

  for (const row of candidates) {
    if (
      row.right < left ||
      row.left > right ||
      row.bottom < top ||
      row.top > bottom
    ) {
      continue
    }

    ids.push(row.id)
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], row.bounds.min[i])
      max[i] = Math.max(max[i], row.bounds.max[i])
    }
  }

  return { ids, bounds: ids.length || initial ? { min, max } : null }
}
