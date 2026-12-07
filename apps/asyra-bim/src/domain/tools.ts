import { solidFill } from './fill.js'
import { admitMember, defaultMember } from './member.js'

/** App tool identities are transient; persisted member schemas stay unchanged. */
export const CreationTools = [
  {
    id: 'create-box',
    label: 'Create box',
    icon: 'cube',
    key: 'KeyB',
    shortcut: 'B',
    member: admitMember({
      ...defaultMember,
      name: 'Box',
      role: 'geometry',
      geometry: {
        kind: 'prism',
        width: 1,
        height: 1,
        depth: 1,
        topWidth: 1,
        topDepth: 1
      }
    })
  },
  {
    id: 'create-cylinder',
    label: 'Create cylinder',
    icon: 'pier',
    key: 'KeyC',
    shortcut: 'C',
    member: admitMember({
      ...defaultMember,
      name: 'Cylinder',
      role: 'geometry',
      fill: solidFill(0x7f9caa),
      geometry: {
        kind: 'round',
        radius: 0.5,
        topRadius: 0.5,
        height: 1,
        tolerance: 0.001
      }
    })
  }
] as const

export type CreationTool = (typeof CreationTools)[number]['id']
export type ModelTool = 'select' | 'pan' | 'orbit' | CreationTool
export const CameraViews = {
  front: [0, 0, 1],
  back: [0, 0, -1],
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 0.00001],
  bottom: [0, -1, 0.00001],
  perspective: [1, 0.65, 1]
} as const

export type CameraView = keyof typeof CameraViews

export function creationTool(tool: string) {
  return CreationTools.find(({ id }) => id === tool)
}

/** Intersect the public camera ray with the product's current work plane. */
export function placementPoint(
  ray: { origin: readonly number[]; direction: readonly number[] } | null,
  view: CameraView,
  target: readonly number[]
): [number, number, number] | null {
  if (!ray) {
    return null
  }

  let axis = 1,
    offset = target[1]

  if (view === 'front' || view === 'back') {
    axis = 2
    offset = target[2]
  }

  if (view === 'left' || view === 'right') {
    axis = 0
    offset = target[0]
  }

  const denominator = ray.direction[axis]

  if (Math.abs(denominator) < 1e-8) {
    return null
  }

  const distance = (offset - ray.origin[axis]) / denominator

  if (!Number.isFinite(distance) || distance < 0) {
    return null
  }

  const point = ray.origin.map(
    (value, i) => value + distance * ray.direction[i]
  )

  point[axis] = offset

  return point.every(Number.isFinite)
    ? (point as [number, number, number])
    : null
}
