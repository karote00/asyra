import { point, type Point } from './exercises'
import type { View } from './viewport'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

function intersects(a: Rect, b: Rect) {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  )
}

export function labels(
  view: View,
  positions: Point[],
  obstacles: Rect[],
  selected: number
) {
  const placed: (Point | undefined)[] = []
  const blocked = positions.map((p) => ({
    x: p.x - 20,
    y: p.y - 20,
    w: 40,
    h: 40
  }))
  const w = 82,
    h = 26

  for (let index = 0; index < positions.length; index++) {
    const i = (selected + index) % positions.length
    const { x, y } = positions[i]

    if (x < 0 || y < 0 || x > view.width || y > view.height) {
      continue
    }

    const at = [
      point(x + 24, y - 13),
      point(x - w - 24, y - 13),
      point(x - w / 2, y - h - 25),
      point(x - w / 2, y + 25)
    ].find((candidate) => {
      if (
        candidate.x < 2 ||
        candidate.y < 2 ||
        candidate.x + w > view.width - 2 ||
        candidate.y + h > view.height - 2
      ) {
        return false
      }

      const rect = { ...candidate, w, h }

      return (
        !blocked.some((b) => intersects(rect, b)) &&
        !obstacles.some((b) => intersects(rect, b))
      )
    })

    if (at) {
      placed[i] = at
      blocked.push({ ...at, w, h })
    }
  }

  return placed
}

export function exclusions(view: View, sites: readonly Point[]) {
  const areas: Rect[] = sites.map((site) => {
    const { x, y } = view.project(site)

    return { x: x - 21, y: y - 21, w: 42, h: 42 }
  })

  areas.push(
    { x: 0, y: 0, w: 158, h: 82 },
    { x: view.width / 2 - 197, y: view.height - 78, w: 394, h: 78 }
  )
  if (view.width < 640) {
    areas.push({ x: view.width - 211, y: 0, w: 211, h: 73 })
  } else {
    areas.push({ x: view.width - 62, y: 0, w: 62, h: 213 })
  }

  return areas
}
