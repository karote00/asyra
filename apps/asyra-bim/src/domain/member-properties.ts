import type { MemberPropertyField, Member } from './member.js'
import { fillFields, fillValue, admitFill } from './fill.js'

/** Runtime ownership follows independent edit semantics, not the stored envelope. */
export const MemberPropertyOwners = {
  position: {
    type: 'model-member-position',
    slot: 'memberPosition',
    kind: 'number'
  },
  rotation: {
    type: 'model-member-rotation',
    slot: 'memberRotation',
    kind: 'array'
  },
  scale: {
    type: 'model-member-scale',
    slot: 'memberScale',
    kind: 'array'
  },
  geometry: {
    type: 'model-member-geometry',
    slot: 'memberGeometry',
    kind: 'object'
  },
  fill: { type: 'model-member-fill', slot: 'memberFill', kind: 'object' },
  role: { type: 'model-member-role', slot: 'memberRole', kind: 'string' }
} as const satisfies Record<
  MemberPropertyField,
  { type: string; slot: string; kind: 'number' | 'array' | 'object' | 'string' }
>

export const coordinateKeys = ['x', 'y', 'z'] as const

export type CoordinateKey = (typeof coordinateKeys)[number]
export type MemberCoordinates = Record<CoordinateKey, number>

export const positionFields = ([
  x,
  y,
  z
]: Member['position']): MemberCoordinates => ({ x, y, z })

export const positionTuple = (
  fields: Readonly<Record<string, unknown>>
): Member['position'] => [
  fields.x as number,
  fields.y as number,
  fields.z as number
]

export function ownerValues(
  key: MemberPropertyField,
  value: unknown
): Record<string, unknown> {
  if (key === 'position') {
    return positionFields(value as Member['position'])
  }

  if (key === 'fill') {
    return { ...fillFields(admitFill(value)) }
  }

  return { [key]: value }
}

export function memberValue(
  key: MemberPropertyField,
  fields: Readonly<Record<string, unknown>>
) {
  if (key === 'position') {
    return positionTuple(fields)
  }

  if (key === 'fill') {
    return fillValue(fields.fillColor, fields.fillOpacity)
  }

  return fields[key]
}
