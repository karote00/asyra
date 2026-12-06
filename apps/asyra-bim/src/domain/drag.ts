import { admitMember, type Member } from './member.js'
import {
  placementPoint,
  type CameraView,
  type CreationTool,
  creationTool
} from './tools.js'
import type { Point } from '../geometry/solids.js'

export const workPlaneAxis = (view: CameraView): number => {
  if (view === 'front' || view === 'back') {
    return 2
  }

  if (view === 'left' || view === 'right') {
    return 0
  }

  return 1
}

/** Intersect a public Core ray with a gesture-owned, fixed world plane. */
export function dragPlanePoint(
  ray: Parameters<typeof placementPoint>[0],
  normal: Point,
  offset: number
): Point | null {
  if (!ray) {
    return null
  }

  const denominator = normal.reduce(
    (sum, value, i) => sum + value * ray.direction[i],
    0
  )

  if (Math.abs(denominator) < 1e-8) {
    return null
  }

  const distance =
    (offset -
      normal.reduce((sum, value, i) => sum + value * ray.origin[i], 0)) /
    denominator

  if (!Number.isFinite(distance) || distance < 0) {
    return null
  }

  const point = ray.origin.map(
    (value, i) => value + distance * ray.direction[i]
  )

  return point.every(Number.isFinite) ? (point as unknown as Point) : null
}

export function dragPoint(
  ray: Parameters<typeof placementPoint>[0],
  axis: number,
  offset: number
): Point | null {
  const normal: [number, number, number] = [0, 0, 0]

  normal[axis] = 1

  return dragPlanePoint(ray, normal, offset)
}

export function draggedMember(
  tool: CreationTool,
  a: Point,
  b: Point,
  axis: number
): Member {
  const entry = creationTool(tool)

  if (!entry) {
    throw new Error('Unknown creation tool')
  }

  const template = entry.member
  const delta = b.map((v, i) => v - a[i])
  const size = delta.map((v) => Math.max(0.001, Math.abs(v)))
  const position = a.map((v, i) => (v + b[i]) / 2) as [number, number, number]

  position[1] = axis === 1 ? a[1] : Math.min(a[1], b[1])
  if (tool === 'create-beam') {
    const length = Math.hypot(...delta)

    if (length < 0.001) {
      throw new Error('Beam endpoints must be distinct')
    }

    const unit = delta.map((v) => v / length)
    const q = [unit[2], 0, -unit[0], 1 + unit[1]]
    const norm = Math.hypot(...q)

    return admitMember({
      ...template,
      position: a,
      rotation: norm < 1e-12 ? [1, 0, 0, 0] : q.map((v) => v / norm),
      geometry: {
        kind: 'prism',
        width: 0.3,
        depth: 0.4,
        topWidth: 0.3,
        topDepth: 0.4,
        height: length
      }
    })
  }

  if (tool === 'create-wall') {
    const width = Math.hypot(delta[0], delta[2])
    const height = axis === 1 ? 3 : size[1]
    const angle = Math.atan2(-delta[2], delta[0])

    return admitMember({
      ...template,
      name: 'Wall',
      position,
      rotation: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)],
      geometry: {
        kind: 'wall',
        width: Math.max(0.001, width),
        height,
        thickness: 0.25,
        openings: []
      }
    })
  }

  if (tool === 'create-pier') {
    const radius = Math.max(0.001, Math.hypot(delta[0], delta[2]))

    return admitMember({
      ...template,
      position: [a[0], Math.min(a[1], b[1]), a[2]],
      geometry: {
        kind: 'round',
        radius,
        topRadius: radius,
        height: axis === 1 ? 5 : size[1],
        tolerance: 0.001
      }
    })
  }

  const base = template.geometry

  if (base.kind !== 'prism') {
    throw new Error('Expected a rectangular creation tool')
  }

  const width = axis === 0 ? base.width : size[0]
  const depth = axis === 2 ? base.depth : size[2]

  return admitMember({
    ...template,
    position,
    geometry: {
      ...base,
      width,
      depth,
      topWidth: width,
      topDepth: depth,
      height: axis === 1 ? base.height : size[1]
    }
  })
}
