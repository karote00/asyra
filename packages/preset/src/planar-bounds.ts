import { calculateEllipseBounds } from '@asyra/utils/geometry-bounds'
// Pure geometry shared by Preset operations and server-side preparation.
export interface GroupBounds {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly type?: string
  readonly scaleX?: number
  readonly scaleY?: number
  readonly skewX?: number
  readonly skewY?: number
  readonly rotation?: number
}

// Parent-local translation and physical scale share Render's rotate-after-scale order.
export const transformGroupOffset = (
  pose: Pick<GroupBounds, 'rotation' | 'scaleX' | 'scaleY'>,
  point: Readonly<{ x: number; y: number }>,
  inverse: boolean
) => {
  const angle = pose.rotation ?? 0
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const sx = pose.scaleX ?? 1
  const sy = pose.scaleY ?? 1

  return inverse
    ? {
        x: (c * point.x + s * point.y) / sx,
        y: (-s * point.x + c * point.y) / sy
      }
    : {
        x: c * sx * point.x - s * sy * point.y,
        y: s * sx * point.x + c * sy * point.y
      }
}

// Parent poses run from the immediate parent to the workspace root.
export interface PlanarBasis {
  readonly type?: string
  readonly parents: readonly GroupBounds[]
}

function projectAxes(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
  skewX: number,
  skewY: number,
  parents: readonly GroupBounds[]
) {
  // Project the origin and both axis vectors before taking extrema.
  // An intermediate axis-aligned box would grow on every rotation.
  let origin = { x, y }
  let horizontal = {
    x: Math.cos(rotation + skewY) * width,
    y: Math.sin(rotation + skewY) * width
  }
  let vertical = {
    x: -Math.sin(rotation - skewX) * height,
    y: Math.cos(rotation - skewX) * height
  }

  for (const parent of parents) {
    origin = transformGroupOffset(parent, origin, false)
    origin.x += parent.x
    origin.y += parent.y
    horizontal = transformGroupOffset(parent, horizontal, false)
    vertical = transformGroupOffset(parent, vertical, false)
  }

  return { origin, horizontal, vertical }
}

function axisExtents(
  { origin, horizontal: u, vertical: v }: ReturnType<typeof projectAxes>,
  ellipse: boolean
) {
  if (ellipse) {
    const cx = origin.x + (u.x + v.x) / 2
    const cy = origin.y + (u.y + v.y) / 2
    const rx = Math.hypot(u.x, v.x) / 2
    const ry = Math.hypot(u.y, v.y) / 2

    return { x: cx - rx, y: cy - ry, width: 2 * rx, height: 2 * ry }
  }

  return {
    x: origin.x + Math.min(0, u.x) + Math.min(0, v.x),
    y: origin.y + Math.min(0, u.y) + Math.min(0, v.y),
    width: Math.abs(u.x) + Math.abs(v.x),
    height: Math.abs(u.y) + Math.abs(v.y)
  }
}

function projectRectangle(rectangle: GroupBounds, basis?: PlanarBasis) {
  const type = basis?.type ?? rectangle.type
  const { x, y, rotation = 0 } = rectangle
  const width = rectangle.width * (rectangle.scaleX ?? 1)
  const height = rectangle.height * (rectangle.scaleY ?? 1)
  const skewX = type === 'vector' ? (rectangle.skewX ?? 0) : 0
  const skewY = type === 'vector' ? (rectangle.skewY ?? 0) : 0

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(rotation) ||
    !Number.isFinite(skewX) ||
    !Number.isFinite(skewY)
  ) {
    return null
  }

  if (!basis?.parents.length) {
    if (rotation === 0 && skewX === 0 && skewY === 0) {
      return { x, y, width, height }
    }

    if (type === 'oval') {
      return calculateEllipseBounds({ x, y, width, height, rotation })
    }
  }

  const axes = projectAxes(
    x,
    y,
    width,
    height,
    rotation,
    skewX,
    skewY,
    basis?.parents ?? []
  )

  return axisExtents(axes, type === 'oval')
}

export function measurePlanarBounds(
  rectangles: readonly GroupBounds[],
  basisFor?: (row: GroupBounds) => PlanarBasis | undefined
) {
  if (rectangles.length === 0) {
    return Object.freeze({ x: 0, y: 0, width: 0, height: 0 })
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const row of rectangles) {
    const bounds = projectRectangle(row, basisFor?.(row))

    if (!bounds) {
      return null
    }

    const { x, y, width, height } = bounds

    minX = Math.min(minX, x, x + width)
    minY = Math.min(minY, y, y + height)
    maxX = Math.max(maxX, x, x + width)
    maxY = Math.max(maxY, y, y + height)
  }

  if (![minX, minY, maxX, maxY].every(Number.isFinite)) {
    return null
  }

  return Object.freeze({
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  })
}
