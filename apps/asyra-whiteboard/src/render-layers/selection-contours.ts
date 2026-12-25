import { createSelectionView } from '../projections/selection'
import {
  createOverlayLayerRegistration,
  type OverlayCanvas
} from '@asyra/render'
import { type Core } from '@asyra/core'
import type { BoardGeometry } from '../projections/board'
import type { Bounds } from '@asyra/utils'
import { worldBounds } from '../domain/bounds'
import { transformPoint } from '../domain/geometry'
import type { Point } from '../domain/model'
import { drawShapeContour } from './shape-contour'

// Only the overlay changes detail at this limit. Movement always targets elements.
const CONTOUR_LIMIT = 256

function multiSelectionBounds(
  projection: BoardGeometry,
  ids: readonly string[],
  boxes: Map<string, ReturnType<typeof worldBounds>>
) {
  if (ids.length < 2) {
    return undefined
  }

  let bounds: Bounds | undefined
  let count = 0

  const include = (point: Point) => {
    bounds = bounds
      ? {
          minX: Math.min(bounds.minX, point.x),
          minY: Math.min(bounds.minY, point.y),
          maxX: Math.max(bounds.maxX, point.x),
          maxY: Math.max(bounds.maxY, point.y)
        }
      : { minX: point.x, minY: point.y, maxX: point.x, maxY: point.y }
  }

  const includeBox = (box: ReturnType<typeof worldBounds>) => {
    include({ x: box.x, y: box.y })
    include({ x: box.x + box.width, y: box.y + box.height })
  }

  for (const id of ids) {
    const cached = boxes.get(id)

    if (cached) {
      includeBox(cached)
      count++
      continue
    }

    const node = projection.selectionNode(id)

    if (!node) {
      continue
    }

    if (node.kind === 'arrow') {
      const points = projection.routes.get(id)?.points

      if (!points?.length) {
        continue
      }

      points.forEach(include)
    } else if (node.kind === 'draw') {
      if (!node.points.length) {
        continue
      }

      node.points.forEach((point) => include(transformPoint(node, point)))
    } else if (
      projection.paths.has(id) ||
      node.kind === 'text' ||
      node.kind === 'group'
    ) {
      const box = worldBounds(node)

      if (node.kind !== 'group') {
        boxes.set(id, box)
      }

      includeBox(box)
    } else {
      continue
    }

    count++
  }

  return count > 1 ? bounds : undefined
}

export function createSelectionUpdate(core: Core, projection: BoardGeometry) {
  const selection = createSelectionView(core)
  const boxes = new Map<string, ReturnType<typeof worldBounds>>()
  let revision = -1
  let selected: readonly string[] | undefined
  let camera: Point | undefined
  let zoom: number | undefined
  let bounds: Bounds | undefined

  return (canvas: OverlayCanvas) => {
    const ids = selection.getValue()
    const collective = ids.length > CONTOUR_LIMIT
    const nextCamera = core.getViewportPosition()
    const nextZoom = core.getViewportScale()
    const changed = selected !== ids || revision !== projection.revision

    if (
      !changed &&
      camera?.x === nextCamera.x &&
      camera?.y === nextCamera.y &&
      zoom === nextZoom
    ) {
      return false
    }

    if (changed) {
      if (revision !== projection.revision || ids.length < 2) {
        boxes.clear()
      } else if (selected) {
        const current = selection.membership()

        for (const id of selected) {
          if (!current.has(id)) {
            boxes.delete(id)
          }
        }
      }

      const shift = projection.selectionShift

      if (
        bounds &&
        selected === ids &&
        shift &&
        shift.revision === projection.revision &&
        shift.revision === revision + 1 &&
        shift.selection === selection.membership()
      ) {
        bounds = {
          minX: bounds.minX + shift.dx,
          minY: bounds.minY + shift.dy,
          maxX: bounds.maxX + shift.dx,
          maxY: bounds.maxY + shift.dy
        }
      } else {
        bounds = multiSelectionBounds(projection, ids, boxes)
      }
    }

    revision = projection.revision
    selected = ids
    camera = { ...nextCamera }
    zoom = nextZoom
    canvas.clear()

    const screen = (point: Point): Point => ({
      x: point.x * nextZoom + nextCamera.x,
      y: point.y * nextZoom + nextCamera.y
    })

    const stroke = { color: 0x157ae7, width: 2, join: 'round' as const }

    for (const id of collective ? [] : ids) {
      const node = projection.selectionNode(id)
      const path = projection.paths.get(id)

      if (!node) {
        continue
      }

      const project = (point: Point) => screen(transformPoint(node, point))

      if (node.kind === 'arrow') {
        const presentation = projection.arrowPresentations.get(id)

        for (const path of presentation?.paths ?? []) {
          canvas.polyline(path.points.map(project), stroke)
        }
      } else if (node.kind === 'draw') {
        canvas.polyline(node.points.map(project), stroke)
      } else if (path) {
        drawShapeContour(canvas, path, project, stroke)
      }

      if (
        (ids.length === 1 && node.kind !== 'arrow') ||
        node.kind === 'text' ||
        node.kind === 'group'
      ) {
        canvas.polyline(
          [
            { x: 0, y: 0 },
            { x: node.width, y: 0 },
            { x: node.width, y: node.height },
            { x: 0, y: node.height },
            { x: 0, y: 0 }
          ].map(project),
          stroke
        )
      }
    }

    if (bounds) {
      canvas.polyline(
        [
          { x: bounds.minX, y: bounds.minY },
          { x: bounds.maxX, y: bounds.minY },
          { x: bounds.maxX, y: bounds.maxY },
          { x: bounds.minX, y: bounds.maxY },
          { x: bounds.minX, y: bounds.minY }
        ].map(screen),
        stroke
      )
    }

    return true
  }
}

/** Replace Preset bounds for the App's custom node schema, in the same layer slot. */
export const createSelectionContourLayer = (
  core: Core,
  projection: BoardGeometry
) =>
  createOverlayLayerRegistration({
    name: 'selection-overlay-layer',
    zIndex: 8,
    update: createSelectionUpdate(core, projection)
  })
