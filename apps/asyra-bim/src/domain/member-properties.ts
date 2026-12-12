import type { MemberPropertyField } from './member.js'

/** Runtime ownership follows independent edit semantics, not the stored envelope. */
export const MemberPropertyOwners = {
  position: {
    type: 'model-member-position',
    slot: 'memberPosition',
    kind: 'array'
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
  { type: string; slot: string; kind: 'array' | 'object' | 'string' }
>
