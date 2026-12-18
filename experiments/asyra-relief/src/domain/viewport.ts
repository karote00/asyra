import { clamp, point, type Point } from './exercises'
export interface Size {
  width: number
  height: number
}
export const extent = { width: 1000, height: 750 }
export const center = point(extent.width / 2, extent.height / 2)

export function viewport(size: Size, target: Point = center, zoom = 1) {
  const { width, height } = size
  const scale =
    Math.max(width / extent.width, height / extent.height) * clamp(zoom, 1, 6)
  const x = clamp(width / 2 - target.x * scale, width - extent.width * scale, 0)
  const y = clamp(
    height / 2 - target.y * scale,
    height - extent.height * scale,
    0
  )

  const project = (p: Point) => point(p.x * scale + x, p.y * scale + y)

  const invert = (p: Point) => point((p.x - x) / scale, (p.y - y) / scale)

  const mid = point(width / 2, height / 2)

  return {
    width,
    height,
    scale,
    x,
    y,
    zoom: clamp(zoom, 1, 6),
    project,
    invert,
    target: invert(mid)
  }
}

export type View = ReturnType<typeof viewport>

export function zoomAt(view: View, factor: number, anchor: Point) {
  const zoom = clamp(view.zoom * factor, 1, 6)
  const a = view.invert(anchor)
  const ratio = view.zoom / zoom

  return viewport(
    view,
    point(
      a.x + (view.target.x - a.x) * ratio,
      a.y + (view.target.y - a.y) * ratio
    ),
    zoom
  )
}
