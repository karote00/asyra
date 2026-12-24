import type { Rect } from '@asyra/utils'
import type { ArrowPresentation } from './arrow-label'
import { segmentDistance } from './geometry'
import { isFillVisible, type BoardNode, type Point } from './model'
import type { LabelLayout } from './text-layout'

// Keep the same replace/toggle contract as Design, independent of how an App
// gets its hits. Each update starts from the selection at pointer down.
export function resolveSelectionIds(
  areaSelectionIds: string[],
  baseSelectionIds: readonly string[],
  mode: 'replace' | 'toggle'
) {
  if (mode === 'replace' || baseSelectionIds.length === 0) {
    return areaSelectionIds
  }

  const baseSet = new Set(baseSelectionIds)
  const result = new Set(baseSelectionIds)

  areaSelectionIds.forEach((id) => {
    if (baseSet.has(id)) {
      result.delete(id)
    } else {
      result.add(id)
    }
  })

  return Array.from(result)
}

function distanceToBox(p: Point, box: Rect) {
  return Math.hypot(
    Math.max(box.x - p.x, 0, p.x - box.x - box.width),
    Math.max(box.y - p.y, 0, p.y - box.y - box.height)
  )
}

function touchesSegment(box: Rect, a: Point, b: Point, radius: number) {
  const right = box.x + box.width
  const bottom = box.y + box.height

  if (
    Math.max(a.x, b.x) < box.x - radius ||
    Math.min(a.x, b.x) > right + radius ||
    Math.max(a.y, b.y) < box.y - radius ||
    Math.min(a.y, b.y) > bottom + radius
  ) {
    return false
  }

  // The box axes and the segment normal are the three separating axes.
  const dx = b.x - a.x,
    dy = b.y - a.y
  const cross = dx * (box.y - a.y) - dy * (box.x - a.x)
  const low = cross + Math.min(0, dx * box.height) - Math.max(0, dy * box.width)
  const high =
    cross + Math.max(0, dx * box.height) - Math.min(0, dy * box.width)

  if (
    low <= 0 &&
    high >= 0 &&
    Math.max(a.x, b.x) >= box.x &&
    Math.min(a.x, b.x) <= right &&
    Math.max(a.y, b.y) >= box.y &&
    Math.min(a.y, b.y) <= bottom
  ) {
    return true
  }

  // For disjoint segments the closest pair includes at least one vertex.
  return (
    radius > 0 &&
    (distanceToBox(a, box) <= radius ||
      distanceToBox(b, box) <= radius ||
      segmentDistance({ x: box.x, y: box.y }, a, b) <= radius ||
      segmentDistance({ x: right, y: box.y }, a, b) <= radius ||
      segmentDistance({ x: box.x, y: bottom }, a, b) <= radius ||
      segmentDistance({ x: right, y: bottom }, a, b) <= radius)
  )
}

export function touchesMarquee(
  box: Rect,
  node: BoardNode,
  outline: readonly Point[] | undefined,
  arrow: ArrowPresentation | undefined,
  label: LabelLayout | undefined
) {
  if (node.opacity === 0 || node.kind === 'group') {
    return false
  }

  const { x, y, rotation } = node
  const c = Math.cos(rotation),
    s = Math.sin(rotation)

  const world = (p: Point) => ({
    x: x + p.x * c - p.y * s,
    y: y + p.x * s + p.y * c
  })

  function touchesPath(
    points: readonly Point[],
    radius: number,
    filled = false
  ) {
    let previous: Point | undefined
    let inside = false

    for (const p of points) {
      const current = world(p)

      if (previous) {
        if (touchesSegment(box, previous, current, radius)) {
          return true
        }

        // If no edge crosses, a filled contour may still enclose the marquee.
        if (
          filled &&
          previous.y > box.y !== current.y > box.y &&
          box.x <
            previous.x +
              ((current.x - previous.x) * (box.y - previous.y)) /
                (current.y - previous.y)
        ) {
          inside = !inside
        }
      }

      previous = current
    }

    return inside
  }

  if (label?.text) {
    const { x, y, width, height } = label

    if (
      touchesPath(
        [
          { x, y },
          { x: x + width, y },
          { x: x + width, y: y + height },
          { x, y: y + height },
          { x, y }
        ],
        0,
        true
      )
    ) {
      return true
    }
  }

  const radius =
    node.borderStyle === 'none' || node.border === 'none'
      ? 0
      : node.borderWidth / 2

  if (node.kind === 'arrow') {
    return (
      !!arrow &&
      radius > 0 &&
      (arrow.paths.some((path) => touchesPath(path.points, radius)) ||
        arrow.head.some((path) => touchesPath(path.points, radius)))
    )
  }

  if (node.kind === 'draw') {
    return radius > 0 && touchesPath(node.points, radius)
  }

  const filled =
    isFillVisible(node) && (node.kind === 'image' || node.fillOpacity > 0)

  return (
    !!outline && (filled || radius > 0) && touchesPath(outline, radius, filled)
  )
}
