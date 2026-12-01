import { createOverlayLayerRegistration, type OverlayCanvas } from '@asyra/core'
import type { BoardController, ViewState } from '../controllers/board'
import type { Point } from '../domain/model'
import { shapeOutline } from '../domain/outline'

export const PREVIEW_LAYER = 'board-preview-layer'

/** Prepared world geometry lives for one preview revision; viewport changes only project it. */
export function createPreviewUpdate(view: Pick<BoardController, 'get'>) {
  let preview: ViewState['preview'] | undefined
  let camera: Point | undefined
  let zoom: number | undefined
  let points: readonly Point[] = []

  return (canvas: OverlayCanvas) => {
    const next = view.get('preview')
    const nextCamera = view.get('camera')
    const nextZoom = view.get('zoom')

    if (next === preview && camera === nextCamera && zoom === nextZoom) {
      return false
    }

    if (next !== preview) {
      if (!next) {
        points = []
      } else if (next.tool === 'draw' || next.tool === 'arrow') {
        points = next.points
      } else {
        points = shapeOutline({
          kind: next.tool === 'ellipse' ? 'ellipse' : 'rectangle',
          width: Math.abs(next.end.x - next.start.x),
          height: Math.abs(next.end.y - next.start.y),
          radius: next.tool === 'select' ? 0 : 8
        }).map((point) => ({
          x: point.x + Math.min(next.start.x, next.end.x),
          y: point.y + Math.min(next.start.y, next.end.y)
        }))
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

    if (next.tool === 'select') {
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
