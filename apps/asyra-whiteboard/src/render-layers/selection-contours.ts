import { createSelectionView } from '../projections/selection'
import { CONTOUR_LIMIT } from '../projections/board-translation'
import type { ArrowPresentation } from '../domain/arrow-label'
import {
  createOverlayLayerRegistration,
  type OverlayCanvas,
  type Core
} from '@asyra/core'
import type { BoardProjection } from '../projections/board'
import type { Bounds } from '@asyra/utils'
import { worldBounds } from '../domain/bounds'
import { transformPoint } from '../domain/geometry'
import type { BoardNode, Point } from '../domain/model'
import type { ShapePath } from '../domain/shape-path'
import type { ConnectionRoute } from '../domain/routing'
import { drawShapeContour } from './shape-contour'

function multiSelectionBounds(
  projection: BoardProjection,
  ids: readonly string[]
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

  for (const id of ids) {
    const node = projection.worldNodes.get(id)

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

      include({ x: box.x, y: box.y })
      include({ x: box.x + box.width, y: box.y + box.height })
    } else {
      continue
    }

    count++
  }

  return count > 1 ? bounds : undefined
}

export function createSelectionUpdate(core: Core, projection: BoardProjection) {
  const selection = createSelectionView(core)
  let revision = -1
  let selected: readonly string[] | undefined
  let camera: Point | undefined
  let zoom: number | undefined
  let bounds: Bounds | undefined
  const previous = new Map<
    string,
    {
      node?: BoardNode
      path?: ShapePath
      route?: ConnectionRoute
      presentation?: ArrowPresentation
    }
  >()

  return (canvas: OverlayCanvas) => {
    const ids = selection.getValue()
    const collective = ids.length > CONTOUR_LIMIT
    const position = core.getViewportPosition()
    const offset = projection.translation.offset
    const nextZoom = core.getViewportScale()
    const nextCamera = {
      x: position.x + (offset?.x ?? 0) * nextZoom,
      y: position.y + (offset?.y ?? 0) * nextZoom
    }
    const changed = collective
      ? selected !== ids || revision !== projection.revision
      : !selected ||
        ids.length !== selected.length ||
        ids.some((id, index) => id !== selected?.[index]) ||
        ids.some((id) => {
          const old = previous.get(id)

          return (
            old?.node !== projection.worldNodes.get(id) ||
            old?.path !== projection.paths.get(id) ||
            old?.route !== projection.routes.get(id) ||
            old?.presentation !== projection.arrowPresentations.get(id)
          )
        })

    if (
      !changed &&
      camera?.x === nextCamera.x &&
      camera?.y === nextCamera.y &&
      zoom === nextZoom
    ) {
      return false
    }

    if (changed) {
      bounds = multiSelectionBounds(projection, ids)
    }

    revision = projection.revision
    selected = ids
    camera = { ...nextCamera }
    zoom = nextZoom
    previous.clear()
    canvas.clear()

    const screen = (point: Point): Point => ({
      x: point.x * nextZoom + nextCamera.x,
      y: point.y * nextZoom + nextCamera.y
    })

    const stroke = { color: 0x157ae7, width: 2, join: 'round' as const }

    for (const id of collective ? [] : ids) {
      const node = projection.worldNodes.get(id)
      const path = projection.paths.get(id)
      const route = projection.routes.get(id)

      previous.set(id, {
        node,
        path,
        route,
        presentation: projection.arrowPresentations.get(id)
      })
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
  projection: BoardProjection
) =>
  createOverlayLayerRegistration({
    name: 'selection-overlay-layer',
    zIndex: 8,
    update: createSelectionUpdate(core, projection)
  })
