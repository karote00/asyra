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
  order: object | undefined
) {
  const n = members.length
  // SceneTree can replay the complete batch in reverse occurrence order.
  // Check every label and keep the bounds and group indices in sample order.
  const reverse = !!order && n > 1 && graphics[0].label !== members[0]
  const groups = new Map<string, GroupExtents>()
  // A linear bound is available only on a live member graphic. The
  // exact same selected sequence therefore has no group roots to resolve.
  const selected = ids.values()
  let leaves = ids.size === n
  const linear = Array.from({ length: 3 }, () => ({
    low: new Float64Array(n),
    high: new Float64Array(n)
  }))

  for (let i = 0; i < n; i++) {
    if (graphics[i].label !== members[reverse ? n - i - 1 : i]) {
      return
    }

    leaves &&= selected.next().value === members[i]
    const bounds = model.linearBoundsFor(graphics[i])

    if (!bounds) {
      return
    }

    for (let j = 0; j < linear.length; j++) {
      linear[j].low[i] = bounds.min[j]
      linear[j].high[i] = bounds.max[j]
    }
  }

  let lookup: Map<string, number> | undefined

  for (const id of leaves ? [] : ids) {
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

  let bound = Object.isFrozen(graphics) ? graphics : graphics.slice()

  return {
    members,
    ids,
    groups,

    bind(next: readonly RenderGraphics[], nextOrder: object | undefined) {
      if (!nextOrder || !order || next.length !== n) {
        return false
      }

      if (bound === next && order === nextOrder) {
        return true
      }

      const flipped = next[0] !== bound[0]

      for (let i = 0; i < n; i++) {
        if (next[i] !== bound[flipped ? n - 1 - i : i]) {
          return false
        }
      }

      // Reversal preserves every binding. Realign only the geometric
      // layout. World coordinates are supplied by the incoming fields.
      if (flipped) {
        for (const { low, high } of linear) {
          low.reverse()
          high.reverse()
        }

        for (const { indices } of groups.values()) {
          for (let i = 0; i < indices.length; i++) {
            indices[i] = n - 1 - indices[i]
          }
        }
      }

      bound = Object.isFrozen(next) ? next : next.slice()
      order = nextOrder

      return true
    },

    measure(
      previous: SpatialBounds,
      axes: readonly number[],
      after: readonly Float64Array[]
    ): SpatialBounds {
      const min: [number, number, number] = [...previous.min],
        max: [number, number, number] = [...previous.max]

      for (let j = 0; j < axes.length; j++) {
        const axis = axes[j],
          values = after[j],
          { low, high } = linear[axis]
        let start = Infinity,
          end = -Infinity

        for (let i = 0; i < n; i++) {
          start = Math.min(start, low[i] + values[i])
          end = Math.max(end, high[i] + values[i])
        }

        min[axis] = start
        max[axis] = end
        for (const { centers, indices } of groups.values()) {
          let a = Infinity,
            b = -Infinity

          if (indices.length === n) {
            a = start
            b = end
          } else {
            for (const i of indices) {
              a = Math.min(a, low[i] + values[i])
              b = Math.max(b, high[i] + values[i])
            }
          }

          centers[axis] = (a + b) / 2
        }
      }

      return { min, max }
    }
  }
}
