import {
  createOverlayLayerRegistration,
  type OverlayCanvas
} from '@asyra/render'
import type { BoardController, ViewState } from '../controllers/board'
import type { Point } from '../domain/model'
import { prepareShape, type ShapePath } from '../domain/shape-path'
import { drawShapeContour } from './shape-contour'

export const PREVIEW_LAYER = 'board-preview-layer'

/** Prepared world geometry lives for one preview revision; viewport changes only project it. */
export function createPreviewUpdate(view: Pick<BoardController, 'get'>) {
  let preview: ViewState['preview'] | undefined
  let camera: Point | undefined
  let zoom: number | undefined
  let points: readonly Point[] = []
  let path: ShapePath | undefined
  let origin = { x: 0, y: 0 }

  return (canvas: OverlayCanvas) => {
    const next = view.get('preview')
    const nextCamera = view.get('camera')
    const nextZoom = view.get('zoom')

    if (next === preview && camera === nextCamera && zoom === nextZoom) {
      return false
    }

    if (next !== preview) {
      path = undefined
      if (!next) {
        points = []
      } else if (next.tool === 'draw' || next.tool === 'arrow') {
        points = next.points
      } else if (next.tool === 'select') {
        const x = Math.min(next.start.x, next.end.x)
        const y = Math.min(next.start.y, next.end.y)
        const right = Math.max(next.start.x, next.end.x)
        const bottom = Math.max(next.start.y, next.end.y)

        points = [
          { x, y },
          { x: right, y },
          { x: right, y: bottom },
          { x, y: bottom },
          { x, y }
        ]
      } else {
        const shape = prepareShape({
          kind: next.tool === 'ellipse' ? 'ellipse' : 'rectangle',
          width: Math.abs(next.end.x - next.start.x),
          height: Math.abs(next.end.y - next.start.y),
          radius: 8
        })

        origin = {
          x: Math.min(next.start.x, next.end.x),
          y: Math.min(next.start.y, next.end.y)
        }
        path = shape.shapePath
        points = []
      }
    }

    preview = next
    camera = nextCamera
    zoom = nextZoom
    canvas.clear()
    if (!next) {
      return true
    }

    const projected = points.map((point) => ({
      x: point.x * nextZoom + nextCamera.x,
      y: point.y * nextZoom + nextCamera.y
    }))
    const stroke = {
      color: 0x157ae7,
      width: next.tool === 'select' ? 1 : 2,
      join: 'round' as const
    }

    if (path) {
      drawShapeContour(
        canvas,
        path,
        (point) => ({
          x: (point.x + origin.x) * nextZoom + nextCamera.x,
          y: (point.y + origin.y) * nextZoom + nextCamera.y
        }),
        stroke
      )
    } else if (next.tool === 'select') {
      canvas.polygon(projected, { color: stroke.color, alpha: 0.08 }, stroke)
    } else {
      canvas.polyline(projected, stroke)
    }

    return true
  }
}

export const createDrawingPreviewLayer = (view: Pick<BoardController, 'get'>) =>
  createOverlayLayerRegistration({
    name: PREVIEW_LAYER,
    zIndex: 9,
    update: createPreviewUpdate(view)
  })
