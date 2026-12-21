import type { Point } from '../domain/model'
import type { createBoardController } from '../controllers/board'

const step = 5

const visible = (zoom: number) => step * zoom >= 10

export function gridSample(
  point: Point,
  start: Point,
  origin: Point,
  zoom: number
) {
  if (!visible(zoom)) {
    return point
  }

  const x = origin.x + (point.x - start.x),
    y = origin.y + (point.y - start.y)
  const dx = Math.round(x / step) * step - x,
    dy = Math.round(y / step) * step - y

  return Math.hypot(dx, dy) * zoom <= 3
    ? { x: point.x + dx, y: point.y + dy }
    : point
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
