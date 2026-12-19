import {
  coordinateKeys,
  type CoordinateKey
} from '../domain/member-properties.js'
import {
  createOverlayLayerRegistration,
  type Core,
  type RenderGraphics
} from '@asyra/core'
import type { SpatialBounds } from '@asyra/preset/spatial'
import { preparePositionExtents } from './position-extents.js'
import type { MemberGeometry } from './member-geometry.js'

export type CoordinateChanges = readonly {
  readonly key: string
  readonly after: unknown
}[]

interface Point {
  x: number
  y: number
}
export interface Marquee {
  start: Point
  end: Point
}
export const FeedbackLayerName = 'model-selection-feedback'

export function boundsCorners(
  bounds: SpatialBounds
): [number, number, number][] {
  return Array.from({ length: 8 }, (_, i) => [
    (i & 1 ? bounds.max : bounds.min)[0],
    (i & 2 ? bounds.max : bounds.min)[1],
    (i & 4 ? bounds.max : bounds.min)[2]
  ])
}

export const boxEdges = Array.from({ length: 8 }, (_, i) =>
  [1, 2, 4].filter((bit) => !(i & bit)).map((bit) => [i, i | bit])
).flat()

export function createSelectionFeedback(
  core: Core,
  model: MemberGeometry,
  read: () => {
    ids: ReadonlySet<string>
    members?: readonly string[]
    hover: string | null
  },
  invalidate: () => void = () => undefined
) {
  let positions: ReturnType<typeof preparePositionExtents>

  function clearPositions() {
    positions = undefined
    model.groupExtents = undefined
  }

  let dirty = true
  let boundsDirty = true
  let hoverBoundsDirty = true
  let hoveredId: string | null = null
  let hoveredBounds: SpatialBounds | null = null
  let selectedBounds: SpatialBounds | null = null
  // Retain only the extremities and coverage for the pending draw. Independent
  // floating point rounding of translated positions must not drift the box.
  let coverage:
    | {
        ids: ReadonlySet<string>
        seen: Map<string, number>
        counts: number[]
        min: [number, number, number]
        max: [number, number, number]
      }
    | undefined
  let marquee: Marquee | null = null
  let snapshot = { selected: 0, hovered: 0, edges: 0, draws: 0 }

  const project = (bounds: SpatialBounds) =>
    boundsCorners(bounds).map((point) => core.projectSpatialPoint(point))

  const resolveSelectedBounds = ({ ids, members }: ReturnType<typeof read>) => {
    if (boundsDirty) {
      if (
        coverage &&
        ids === coverage.ids &&
        ids.size > 0 &&
        coverage.counts.every(
          (count) => count === 0 || count === (members?.length ?? ids.size)
        )
      ) {
        selectedBounds = { min: coverage.min, max: coverage.max }
      } else {
        selectedBounds = ids.size ? model.readBounds(ids) : null
      }

      coverage = undefined
      boundsDirty = false
    }
  }

  const registration = createOverlayLayerRegistration({
    name: FeedbackLayerName,
    zIndex: 10,

    update(canvas) {
      if (!dirty) {
        return false
      }

      dirty = false
      canvas.clear()
      const selection = read()
      const { ids, hover } = selection
      let edges = 0

      if (hoverBoundsDirty || hoveredId !== hover) {
        hoveredBounds = hover ? model.readBounds(hover) : null
        hoveredId = hover
        hoverBoundsDirty = false
      }

      resolveSelectedBounds(selection)

      const draw = (
        bounds: SpatialBounds | null | undefined,
        color: number
      ) => {
        if (!bounds) {
          return
        }

        const points = project(bounds)

        for (const [a, b] of boxEdges) {
          const p = points[a],
            q = points[b]

          if (
            !p.point ||
            !q.point ||
            p.depth === null ||
            q.depth === null ||
            p.depth < -1 ||
            p.depth > 1 ||
            q.depth < -1 ||
            q.depth > 1
          ) {
            continue
          }

          canvas.line(p.point, q.point, { width: 1, color })
          edges++
        }
      }

      if (hover && !ids.has(hover)) {
        draw(hoveredBounds, 0xf59e0b)
      }

      draw(selectedBounds, 0x2563eb)
      if (marquee) {
        const { start: a, end: b } = marquee

        canvas.polygon(
          [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }],
          { color: 0x2563eb, alpha: 0.12 },
          { width: 1, color: 0x2563eb }
        )
      }

      snapshot = {
        selected: ids.size,
        hovered: hover && hoveredBounds && !ids.has(hover) ? 1 : 0,
        edges,
        draws: snapshot.draws + 1
      }

      return true
    }
  })

  const refresh = (invalidateBounds = true) => {
    if (invalidateBounds) {
      clearPositions()
      coverage = undefined
    }

    boundsDirty ||= invalidateBounds
    hoverBoundsDirty ||= invalidateBounds
    dirty = true
    invalidate()
  }

  return {
    registration,
    refresh,

    // Render has scheduled this frame already. Only invalidate the affected overlay.
    // Movement targets expand selected roots once. A complete sample can use
    // this exact order without another hierarchy walk or a per-leaf mask.
    markPositions(
      graphics: readonly RenderGraphics[],
      keys: readonly [string, string],
      after: readonly [Float64Array, Float64Array],
      order?: object
    ) {
      if (boundsDirty || !selectedBounds || !graphics.length) {
        return false
      }

      const { members, ids } = read()

      if (!members || members.length !== graphics.length) {
        return false
      }

      const a = coordinateKeys.indexOf(keys[0] as CoordinateKey)
      const b = coordinateKeys.indexOf(keys[1] as CoordinateKey)

      if (a < 0 || b < 0 || a === b) {
        return false
      }

      if (
        !positions ||
        !order ||
        positions.order !== order ||
        positions.graphics !== graphics ||
        positions.members !== members ||
        positions.ids !== ids ||
        positions.a !== a ||
        positions.b !== b
      ) {
        clearPositions()
        positions = preparePositionExtents(
          model,
          graphics,
          members,
          ids,
          order,
          a,
          b
        )
        if (!positions) {
          return false
        }
      }

      selectedBounds = positions.measure(selectedBounds, after[0], after[1])
      model.groupExtents = positions.groups
      dirty = true
      if (hoveredId) {
        hoverBoundsDirty = true
      }

      return true
    },

    markBounds(
      id: string,
      linear?: SpatialBounds,
      axis?: number | CoordinateChanges,
      coordinate?: number
    ) {
      if (positions) {
        clearPositions()
      }

      if (boundsDirty && !coverage && (hoverBoundsDirty || !hoveredId)) {
        return
      }

      const selected = coverage?.ids ?? (boundsDirty ? null : read().ids)

      // Changes identify leaves, while selection and feedback identify roots.
      let current: string | undefined = id
      let covered = false

      while (current) {
        if (hoveredId === current) {
          dirty = hoverBoundsDirty = true
        }

        if (selected?.has(current)) {
          covered = true
        }

        if ((covered || !selected?.size) && (hoverBoundsDirty || !hoveredId)) {
          break
        }

        current = model.hierarchy.rows.get(current)?.parentId
      }

      if (covered && selected) {
        dirty = boundsDirty = true
        if (
          linear &&
          selectedBounds &&
          axis !== undefined &&
          (typeof axis !== 'number' || coordinate !== undefined)
        ) {
          coverage ??= {
            ids: selected,
            seen: new Map(),
            counts: [0, 0, 0],
            min: [...selectedBounds.min],
            max: [...selectedBounds.max]
          }
          const { seen, min, max, counts } = coverage
          let mask = seen.get(id) ?? 0
          const count = typeof axis === 'number' ? 1 : axis.length

          for (let i = 0; i < count; i++) {
            const index =
              typeof axis === 'number'
                ? axis
                : coordinateKeys.indexOf(axis[i].key as CoordinateKey)
            const value =
              typeof axis === 'number'
                ? (coordinate as number)
                : (axis[i].after as number)

            if (index < 0 || mask & (1 << index)) {
              coverage = undefined
              break
            }

            const first = counts[index]++ === 0

            mask |= 1 << index
            const low = linear.min[index] + value
            const high = linear.max[index] + value

            min[index] = first ? low : Math.min(min[index], low)
            max[index] = first ? high : Math.max(max[index], high)
          }

          if (coverage) {
            seen.set(id, mask)
          }
        } else {
          coverage = undefined
        }
      }
    },

    snapshot: () => ({ ...snapshot }),

    moveAnchor(point: Point): [number, number, number] | null {
      resolveSelectedBounds(read())
      if (!selectedBounds) {
        return null
      }

      const projected = project(selectedBounds).flatMap((value) =>
        value.point &&
        value.depth !== null &&
        value.depth >= -1 &&
        value.depth <= 1
          ? [value.point]
          : []
      )

      if (
        !projected.length ||
        point.x < Math.min(...projected.map((p) => p.x)) ||
        point.x > Math.max(...projected.map((p) => p.x)) ||
        point.y < Math.min(...projected.map((p) => p.y)) ||
        point.y > Math.max(...projected.map((p) => p.y))
      ) {
        return null
      }

      return selectedBounds.min.map(
        (v, i) => (v + (selectedBounds?.max[i] ?? v)) / 2
      ) as [number, number, number]
    },

    marquee(value: Marquee | null) {
      if (!marquee && !value) {
        return
      }

      marquee = value
      refresh(false)
    },

    intersect(value: Marquee) {
      const minX = Math.min(value.start.x, value.end.x),
        maxX = Math.max(value.start.x, value.end.x)
      const minY = Math.min(value.start.y, value.end.y),
        maxY = Math.max(value.start.y, value.end.y)

      return [...model.rows.values()]
        .filter((row) => {
          if (
            !model.hierarchy.isVisible(row.id) ||
            model.hierarchy.isLocked(row.id)
          ) {
            return false
          }

          const bounds = model.readBounds(row.id)

          if (!bounds) {
            return false
          }

          const points = project(bounds)
            .filter((p) => p.depth !== null && p.depth >= -1 && p.depth <= 1)
            .flatMap((p) => (p.point ? [p.point] : []))

          if (!points.length) {
            return false
          }

          const xs = points.map((p) => p.x),
            ys = points.map((p) => p.y)

          return (
            Math.max(...xs) >= minX &&
            Math.min(...xs) <= maxX &&
            Math.max(...ys) >= minY &&
            Math.min(...ys) <= maxY
          )
        })
        .map((row) => row.id)
    },

    dispose() {
      clearPositions()
      core.unregisterRenderLayer(FeedbackLayerName)
      ;(registration.layer as { destroy(): void }).destroy()
    }
  }
}
