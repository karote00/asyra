import type { Point } from '../domain/model'
import type { createBoardController } from '../controllers/board'

const step = 5

const visible = (zoom: number) => step * zoom >= 10

// Resolve one displacement in workspace units. A grid point needs both
// axes within the screen-space radius. Never align individual members.
export function movementDelta(
  point: Point,
  start: Point,
  origin: Point,
  zoom: number,
  bypassGrid: boolean
): Point {
  const delta = { x: point.x - start.x, y: point.y - start.y }

  if (bypassGrid || !visible(zoom) || (!delta.x && !delta.y)) {
    return delta
  }

  const x = origin.x + delta.x,
    y = origin.y + delta.y
  const dx = Math.round(x / step) * step - x,
    dy = Math.round(y / step) * step - y

  return Math.hypot(dx, dy) * zoom <= 3
    ? { x: delta.x + dx, y: delta.y + dy }
    : delta
}

export function bindGrid(
  surface: HTMLElement,
  controller: ReturnType<typeof createBoardController>
) {
  const refresh = () => {
    const zoom = controller.get('zoom')
    const { x, y } = controller.get('camera')
    const pitch = zoom * step

    surface.style.background = visible(zoom)
      ? `radial-gradient(circle, #94a3b8 1px, transparent 1.25px) ${x - pitch / 2}px ${y - pitch / 2}px / ${pitch}px ${pitch}px #f8fafc`
      : '#f8fafc'
  }

  const camera = controller.subscribe('camera', refresh)
  const zoom = controller.subscribe('zoom', refresh)

  refresh()

  return () => {
    camera()
    zoom()
  }
}
