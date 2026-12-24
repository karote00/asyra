import type { RenderGraphics } from '@asyra/render'
import type { SpatialBounds } from '@asyra/preset/spatial'
import type { MemberGeometry } from './member-geometry.js'

export interface GroupExtents {
  readonly members: readonly string[]
  readonly indices: number[]
  readonly centers: (number | undefined)[]
}

/** A verified membership and geometry layout, never coordinates from a prior
 * gesture. Extrema are reduced from absolute samples on every update. */
export function preparePositionExtents(
  model: MemberGeometry,
  graphics: readonly RenderGraphics[],
  members: readonly string[],
  ids: ReadonlySet<string>,
  order: object | undefined,
  a: number,
  b: number
) {
  const n = members.length
  // SceneTree can replay the complete batch in reverse occurrence order.
  // Check every label and keep the bounds and group indices in sample order.
  const reverse = !!order && n > 1 && graphics[0].label !== members[0]
  const groups = new Map<string, GroupExtents>()
  const lowA = new Float64Array(n),
    highA = new Float64Array(n)
  const lowB = new Float64Array(n),
    highB = new Float64Array(n)

  for (let i = 0; i < n; i++) {
    if (graphics[i].label !== members[reverse ? n - i - 1 : i]) {
      return
    }

    const linear = model.linearBoundsFor(graphics[i])

    if (!linear) {
      return
    }

    lowA[i] = linear.min[a]
    highA[i] = linear.max[a]
    lowB[i] = linear.min[b]
    highB[i] = linear.max[b]
  }

  let lookup: Map<string, number> | undefined

  for (const id of ids) {
    const row = model.hierarchy.rows.get(id)

    if (!row?.group || !row.members.length) {
      continue
    }

    if (!lookup) {
      lookup = new Map()
      for (let i = 0; i < n; i++) {
        lookup.set(members[i], reverse ? n - i - 1 : i)
      }
    }

    const indices: number[] = []

    for (const child of row.members) {
      const index = lookup.get(child)

      if (index === undefined) {
        return
      }

      indices.push(index)
    }

    groups.set(id, { members: row.members, indices, centers: [] })
  }

  return {
    graphics,
    order,
    members,
    ids,
    groups,
    a,
    b,

    measure(
      previous: SpatialBounds,
      first: Float64Array,
      second: Float64Array
    ): SpatialBounds {
      const min: [number, number, number] = [...previous.min],
        max: [number, number, number] = [...previous.max]
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity

      for (let i = 0; i < n; i++) {
        x0 = Math.min(x0, lowA[i] + first[i])
        y0 = Math.min(y0, lowB[i] + second[i])
        x1 = Math.max(x1, highA[i] + first[i])
        y1 = Math.max(y1, highB[i] + second[i])
      }

      min[a] = x0
      min[b] = y0
      max[a] = x1
      max[b] = y1
      for (const { centers, indices } of groups.values()) {
        let left = Infinity,
          top = Infinity,
          right = -Infinity,
          bottom = -Infinity

        for (const i of indices) {
          left = Math.min(left, lowA[i] + first[i])
          top = Math.min(top, lowB[i] + second[i])
          right = Math.max(right, highA[i] + first[i])
          bottom = Math.max(bottom, highB[i] + second[i])
        }

        centers[a] = (left + right) / 2
        centers[b] = (top + bottom) / 2
      }

      return { min, max }
    }
  }
}
