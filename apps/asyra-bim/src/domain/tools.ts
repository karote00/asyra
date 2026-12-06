import { solidFill } from './fill.js'
import { admitMember, defaultMember } from './member.js'

/** App tool identities are transient; persisted member schemas stay unchanged. */
export const CreationTools = [
  {
    id: 'create-column',
    label: 'Create column',
    icon: 'column',
    key: 'KeyC',
    shortcut: 'C',
    member: defaultMember
  },
  {
    id: 'create-beam',
    label: 'Create beam',
    icon: 'beam',
    key: 'KeyB',
    shortcut: 'B',
    member: admitMember({
      ...defaultMember,
      name: 'Beam',
      role: 'beam',
      fill: solidFill(0x9caab0),
      geometry: {
        kind: 'prism',
        width: 6,
        height: 0.4,
        depth: 0.3,
        topWidth: 6,
        topDepth: 0.3
      }
    })
  },
  {
    id: 'create-slab',
    label: 'Create slab',
    icon: 'slab',
    key: 'KeyS',
    shortcut: 'S',
    member: admitMember({
      ...defaultMember,
      name: 'Slab',
      role: 'slab',
      fill: solidFill(0xb1bbb9),
      geometry: {
        kind: 'prism',
        width: 8,
        height: 0.25,
        depth: 6,
        topWidth: 8,
        topDepth: 6
      }
    })
  },
  {
    id: 'create-wall',
    label: 'Create wall opening',
    icon: 'wall',
    key: 'KeyW',
    shortcut: 'W',
    member: admitMember({
      ...defaultMember,
      name: 'Wall with opening',
      role: 'wall',
      fill: solidFill(0x7f9caa),
      geometry: {
        kind: 'wall',
        width: 8,
        height: 3,
        thickness: 0.25,
        openings: [{ x: 2, y: 0.8, width: 2, height: 1.4 }]
      }
    })
  },
  {
    id: 'create-pier',
    label: 'Create round pier',
    icon: 'pier',
    key: 'KeyP',
    shortcut: 'P',
    member: admitMember({
      ...defaultMember,
      name: 'Round pier',
      role: 'pier',
      fill: solidFill(0x7f9caa),
      geometry: {
        kind: 'round',
        radius: 0.6,
        topRadius: 0.6,
        height: 5,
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
