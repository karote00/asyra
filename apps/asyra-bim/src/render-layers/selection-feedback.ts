import { createOverlayLayerRegistration, type Core } from '@asyra/core'
import type { SpatialBounds } from '@asyra/preset/spatial'
import type { ModelProjection } from '../derived-state/model.js'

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
  model: ModelProjection,
  read: () => { ids: readonly string[]; hover: string | null },
  invalidate: () => void = () => undefined
) {
  const subscribers = new Set<() => void>()
  let dirty = true
  let boundsDirty = true
  let hoverBoundsDirty = true
  let hoveredId: string | null = null
  let hoveredBounds: SpatialBounds | null = null
  let selectedBounds: {
    min: [number, number, number]
    max: [number, number, number]
  } | null = null
  let marquee: Marquee | null = null
  let snapshot = { selected: 0, hovered: 0, edges: 0, draws: 0 }

  const project = (bounds: SpatialBounds) =>
    boundsCorners(bounds).map((point) => core.projectSpatialPoint(point))

  const resolveSelectedBounds = () => {
    if (boundsDirty) {
      selectedBounds = null
      for (const id of read().ids) {
        const bounds = model.readBounds(id)

        if (!bounds) {
          continue
        }

        if (!selectedBounds) {
          selectedBounds = { min: [...bounds.min], max: [...bounds.max] }
        } else {
          for (let axis = 0; axis < 3; axis++) {
            selectedBounds.min[axis] = Math.min(
              selectedBounds.min[axis],
              bounds.min[axis]
            )
            selectedBounds.max[axis] = Math.max(
              selectedBounds.max[axis],
              bounds.max[axis]
            )
          }
        }
      }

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

      resolveSelectedBounds()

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

      if (hover && !ids.includes(hover)) {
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
        selected: ids.length,
        hovered: hover && hoveredBounds && !ids.includes(hover) ? 1 : 0,
        edges,
        draws: snapshot.draws + 1
      }

      return true
    }
  })

  registration.subscribe = (changed) => {
    subscribers.add(changed)

    return () => {
      subscribers.delete(changed)
    }
  }

  const refresh = (invalidateBounds = true) => {
    boundsDirty ||= invalidateBounds
    hoverBoundsDirty ||= invalidateBounds
    dirty = true
    invalidate()
    subscribers.forEach((changed) => changed())
  }

  return {
    registration,
    refresh,

    snapshot: () => ({ ...snapshot }),

    moveAnchor(point: Point): [number, number, number] | null {
      resolveSelectedBounds()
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

          const points = project(row.bounds)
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
      subscribers.clear()
      core.unregisterRenderLayer(FeedbackLayerName)
      ;(registration.layer as { destroy(): void }).destroy()
    }
  }
}
