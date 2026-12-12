import { createOverlayLayerRegistration, type Core } from '@asyra/core'
import type { SpatialBounds } from '@asyra/preset/spatial'
import type { MemberGeometry } from './member-geometry.js'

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
  read: () => { ids: ReadonlySet<string>; hover: string | null },
  invalidate: () => void = () => undefined
) {
  let dirty = true
  let boundsDirty = true
  let hoverBoundsDirty = true
  let hoveredId: string | null = null
  let hoveredBounds: SpatialBounds | null = null
  let selectedBounds: SpatialBounds | null = null
  let marquee: Marquee | null = null
  let snapshot = { selected: 0, hovered: 0, edges: 0, draws: 0 }

  const project = (bounds: SpatialBounds) =>
    boundsCorners(bounds).map((point) => core.projectSpatialPoint(point))

  const resolveSelectedBounds = (ids: ReadonlySet<string>) => {
    if (boundsDirty) {
      selectedBounds = ids.size ? model.readBounds(ids) : null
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
      const { ids, hover } = read()
      let edges = 0

      if (hoverBoundsDirty || hoveredId !== hover) {
        hoveredBounds = hover ? model.readBounds(hover) : null
        hoveredId = hover
        hoverBoundsDirty = false
      }

      resolveSelectedBounds(ids)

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
    boundsDirty ||= invalidateBounds
    hoverBoundsDirty ||= invalidateBounds
    dirty = true
    invalidate()
  }

  return {
    registration,
    refresh,

    // Render has scheduled this frame already. Only invalidate the affected overlay.
    markBounds(id: string) {
      if (boundsDirty && (hoverBoundsDirty || !hoveredId)) {
        return
      }

      const selected = boundsDirty ? null : read().ids

      let current: string | undefined = id

      while (current) {
        if (selected?.has(current)) {
          dirty = boundsDirty = true
        }

        if (hoveredId === current) {
          dirty = hoverBoundsDirty = true
        }

        if (
          (boundsDirty || !selected?.size) &&
          (hoverBoundsDirty || !hoveredId)
        ) {
          return
        }

        current = model.hierarchy.rows.get(current)?.parentId
      }
    },

    snapshot: () => ({ ...snapshot }),

    moveAnchor(point: Point): [number, number, number] | null {
      resolveSelectedBounds(read().ids)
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
      core.unregisterRenderLayer(FeedbackLayerName)
      ;(registration.layer as { destroy(): void }).destroy()
    }
  }
}
