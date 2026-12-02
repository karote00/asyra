import {
  createOverlayLayerRegistration,
  type OverlayCanvas,
  type Core
} from '@asyra/core'
import type { BoardProjection } from '../projections/board'
import { transformPoint } from '../domain/geometry'
import type { BoardNode, Point } from '../domain/model'
import type { ShapePath } from '../domain/shape-path'
import type { ConnectionRoute } from '../domain/routing'
import { drawShapeContour } from './shape-contour'

export function createSelectionUpdate(
  core: Pick<
    Core,
    'getSelectedElementIds' | 'getViewportPosition' | 'getViewportScale'
  >,
  projection: BoardProjection
) {
  let selected: readonly string[] | undefined
  let camera: Point | undefined
  let zoom: number | undefined
  const previous = new Map<
    string,
    { node?: BoardNode; path?: ShapePath; route?: ConnectionRoute }
  >()

  return (canvas: OverlayCanvas) => {
    const ids = core.getSelectedElementIds()
    const nextCamera = core.getViewportPosition()
    const nextZoom = core.getViewportScale()
    const changed =
      !selected ||
      ids.length !== selected.length ||
      ids.some((id, index) => id !== selected?.[index]) ||
      ids.some((id) => {
        const old = previous.get(id)

        return (
          old?.node !== projection.worldNodes.get(id) ||
          old?.path !== projection.paths.get(id) ||
          old?.route !== projection.routes.get(id)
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

    selected = ids
    camera = { ...nextCamera }
    zoom = nextZoom
    previous.clear()
    canvas.clear()

    const screen = (point: Point): Point => ({
      x: point.x * nextZoom + nextCamera.x,
      y: point.y * nextZoom + nextCamera.y
    })

    const stroke = { color: 0x157ae7, width: 1, join: 'round' as const }

    for (const id of ids) {
      const node = projection.worldNodes.get(id)
      const path = projection.paths.get(id)
      const route = projection.routes.get(id)

      previous.set(id, { node, path, route })
      if (!node) {
        continue
      }

      const project = (point: Point) => screen(transformPoint(node, point))

      if (node.kind === 'arrow') {
        if (route) {
          canvas.polyline(route.points.map(screen), stroke)
        }
      } else if (node.kind === 'draw') {
        canvas.polyline(node.points.map(project), stroke)
      } else if (path) {
        drawShapeContour(canvas, path, project, stroke)
      } else if (node.kind === 'text' || node.kind === 'group') {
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

    return true
  }
}

/** Replace Preset bounds for the App's custom node schema, in the same layer slot. */
export const createSelectionContourLayer = (
  core: Pick<
    Core,
    'getSelectedElementIds' | 'getViewportPosition' | 'getViewportScale'
  >,
  projection: BoardProjection
) =>
  createOverlayLayerRegistration({
    name: 'selection-overlay-layer',
    zIndex: 8,
    update: createSelectionUpdate(core, projection)
  })
