import { coordinateKeys } from './member-properties.js'
import { admitDeformation, linearAffine } from '../geometry/affine.js'
import { admitISection, type ISection } from '../geometry/i-section.js'
import { IdentityScale, admitScale, type Scale } from '../geometry/scale.js'
import {
  profileResolution,
  type ProfileLoft
} from '../geometry/profile-loft.js'
import { notchedSection } from '../geometry/notched-prism.js'
import { admitFill, solidFill, fillKeys, type SolidFill } from './fill.js'
import {
  admitWallOpenings,
  assertDimension,
  circularSegments,
  type Opening
} from '../geometry/solids.js'
import { loftResolution, type EllipticLoft } from '../geometry/loft.js'

export const MemberKeys = Object.freeze({
  component: 'model-member',
  group: 'model-group',
  storedProperty: 'model-member-data',
  storedSlot: 'memberData',
  feature: 'model-member-commands',
  moveGesture: 'model-member-drag',
  createGesture: 'model-member-create',
  areaGesture: 'model-area-select',
  panGesture: 'model-view-pan',
  orbitGesture: 'model-view-orbit',
  wheelPan: 'model-view-wheel-pan',
  wheelZoom: 'model-view-wheel-zoom',
  version: '8.0.0',
  storage: 'building-model.document.v1'
})

export type PrimitiveGeometry =
  | ({ readonly kind: 'i-section' } & ISection)
  | {
      readonly kind: 'notched-prism'
      readonly width: number
      readonly depth: number
      readonly height: number
      readonly topWidth: number
      readonly topDepth: number
      readonly cornerRatio: number
    }
  | {
      readonly kind: 'prism'
      readonly width: number
      readonly depth: number
      readonly height: number
      readonly topWidth: number
      readonly topDepth: number
    }
  | {
      readonly kind: 'skew-prism'
      readonly width: number
      readonly depth: number
      readonly height: number
      readonly topWidth: number
      readonly topDepth: number
      readonly offsetX: number
      readonly offsetZ: number
      readonly sectionInset: number
    }
  | {
      readonly kind: 'ring'
      readonly radius: number
      readonly innerRadius: number
      readonly height: number
      readonly tolerance: number
    }
  | {
      readonly kind: 'round'
      readonly radius: number
      readonly height: number
      readonly topRadius: number
      readonly tolerance: number
    }
  | {
      readonly kind: 'wall'
      readonly width: number
      readonly height: number
      readonly thickness: number
      readonly openings: readonly Opening[]
    }
  | ({ readonly kind: 'loft' } & EllipticLoft)
  | ({ readonly kind: 'profile-loft' } & ProfileLoft)
export type Geometry =
  | PrimitiveGeometry
  | {
      readonly kind: 'affine-solid'
      readonly source: PrimitiveGeometry
      readonly linear: readonly number[]
      readonly offset: readonly [number, number, number]
    }
export interface MemberData {
  readonly scale: Scale
  readonly role: string
  readonly geometry: Geometry
  readonly position: readonly [number, number, number]
  readonly rotation: readonly [number, number, number, number]
  readonly fill: SolidFill
}

export interface Member extends MemberData {
  readonly name: string
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const fields = (
  value: Record<string, unknown>,
  names: readonly string[]
): void => {
  if (
    Object.keys(value).length !== names.length ||
    names.some((name) => !Object.hasOwn(value, name))
  ) {
    throw new Error('Unsupported or missing model fields')
  }
}

export function admitGeometry(value: unknown): Geometry {
  if (!record(value)) {
    throw new Error('Expected semantic geometry parameters')
  }

  switch (value.kind) {
    case 'affine-solid':
      fields(value, ['kind', 'source', 'linear', 'offset'])
      if (!record(value.source) || value.source.kind === 'affine-solid') {
        throw new Error('Invalid affine solid source')
      }

      admitGeometry(value.source)
      admitDeformation(linearAffine(value.linear, value.offset))
      break
    case 'i-section':
      fields(value, ['kind', 'width', 'depth', 'height', 'web', 'flange'])
      admitISection(value as unknown as ISection)
      break
    case 'notched-prism':
    case 'prism':
    case 'skew-prism':
      fields(value, [
        'kind',
        'width',
        'depth',
        'height',
        'topWidth',
        'topDepth',
        ...(value.kind === 'notched-prism' ? ['cornerRatio'] : []),
        ...(value.kind === 'skew-prism'
          ? ['offsetX', 'offsetZ', 'sectionInset']
          : [])
      ])
      if (value.kind === 'notched-prism') {
        notchedSection(value.cornerRatio as number)
      }

      if (
        value.kind === 'skew-prism' &&
        ![value.offsetX, value.offsetZ].every(
          (v) =>
            typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 10000
        )
      ) {
        throw new Error('Invalid section offset')
      }

      if (
        value.kind === 'skew-prism' &&
        (typeof value.sectionInset !== 'number' ||
          !Number.isFinite(value.sectionInset) ||
          value.sectionInset < 0 ||
          value.sectionInset * 2 >=
            Math.min(value.depth as number, value.topDepth as number))
      ) {
        throw new Error('Invalid section inset')
      }

      ;[
        value.width,
        value.depth,
        value.height,
        value.topWidth,
        value.topDepth
      ].forEach((dimension) => assertDimension(dimension as number))
      break
    case 'ring':
      fields(value, ['kind', 'radius', 'innerRadius', 'height', 'tolerance'])
      ;[value.radius, value.innerRadius, value.height].forEach((v) =>
        assertDimension(v as number)
      )
      if ((value.innerRadius as number) >= (value.radius as number)) {
        throw new Error('Invalid ring radii')
      }

      circularSegments(value.radius as number, value.tolerance as number)
      break
    case 'round':
      fields(value, ['kind', 'radius', 'height', 'topRadius', 'tolerance'])
      ;[value.radius, value.topRadius, value.height].forEach((dimension) =>
        assertDimension(dimension as number)
      )
      circularSegments(
        Math.max(value.radius as number, value.topRadius as number),
        value.tolerance as number
      )
      break
    case 'wall':
      fields(value, ['kind', 'width', 'height', 'thickness', 'openings'])
      admitWallOpenings(
        value.width as number,
        value.height as number,
        value.thickness as number,
        value.openings as readonly Opening[]
      )
      break
    case 'profile-loft':
    case 'loft':
      fields(value, [
        'kind',
        'height',
        'centerX',
        'centerZ',
        'radiusX',
        'radiusZ',
        'tolerance',
        ...(value.kind === 'profile-loft' ? ['profile'] : [])
      ])
      if (value.kind === 'profile-loft') {
        profileResolution(value as unknown as ProfileLoft)
      } else {
        loftResolution(value as unknown as EllipticLoft)
      }

      break
    default:
      throw new Error('Unsupported semantic geometry kind')
  }

  return value as unknown as Geometry
}

function freeze<T>(value: T): T {
  if (typeof value === 'number' && Object.is(value, -0)) {
    return 0 as T
  }

  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const key of Object.keys(value)) {
      const record = value as Record<string, unknown>

      record[key] = freeze(record[key])
    }

    Object.freeze(value)
  }

  return value
}

export function admitMember(value: unknown): Member {
  if (!record(value)) {
    throw new Error('Expected a model member')
  }

  fields(value, [
    'name',
    'role',
    'geometry',
    'position',
    'rotation',
    'fill',
    'scale'
  ])
  if (
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.length > 200 ||
    typeof value.role !== 'string' ||
    !value.role.trim() ||
    value.role.length > 80
  ) {
    throw new Error('Member name and role must be bounded nonempty strings')
  }

  const position = admitPosition(value.position)

  const rotation = admitRotation(value.rotation)

  const fill = admitFill(value.fill)

  const geometry = admitGeometry(value.geometry)

  return freeze({
    name: value.name,
    role: value.role,
    position,
    rotation,
    geometry,
    fill,
    scale: admitScale(value.scale)
  }) as unknown as Member
}

export const defaultMember: Member = admitMember({
  scale: IdentityScale,
  name: 'Column',
  role: 'column',
  geometry: {
    kind: 'prism',
    width: 0.5,
    depth: 0.5,
    height: 3,
    topWidth: 0.5,
    topDepth: 0.5
  },
  position: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  fill: solidFill(0xaab5bc)
})

/** Schema and file admission share the same semantic owner. */
export function admitMemberData(value: unknown): MemberData {
  if (!record(value)) {
    throw new Error('Expected member data')
  }

  fields(value, ['role', 'geometry', 'position', 'rotation', 'fill', 'scale'])
  const { name: _name, ...data } = admitMember({ ...value, name: 'Member' })

  return Object.freeze(data)
}

export function isMemberCoordinate(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.abs(value) <= 10000
  )
}

export function assertPosition(
  value: unknown
): asserts value is MemberData['position'] {
  if (Array.isArray(value) && value.length === 3) {
    let valid = true

    for (let axis = 0; axis < 3; axis++) {
      valid &&= isMemberCoordinate(value[axis])
    }

    if (valid) {
      return
    }
  }

  throw new Error(
    'Member position must be finite local coordinates within 10 km'
  )
}

export function admitPosition(value: unknown): MemberData['position'] {
  assertPosition(value)

  return freeze([...value]) as unknown as MemberData['position']
}

export const memberPropertyFields = [
  'role',
  'geometry',
  'position',
  'rotation',
  'scale',
  'fill'
] as const

export type MemberPropertyField = (typeof memberPropertyFields)[number]

export function admitRotation(value: unknown): MemberData['rotation'] {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    !Array.from(value).every(Number.isFinite) ||
    Math.abs(Math.hypot(...value) - 1) > 1e-8
  ) {
    throw new Error('Member rotation must be a unit quaternion')
  }

  return freeze([...value]) as unknown as MemberData['rotation']
}

export function admitRole(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 80) {
    throw new Error('Member role must be a bounded nonempty string')
  }

  return value
}

export const memberPropertyAdmission = {
  role: admitRole,
  geometry: admitGeometry,
  position: admitPosition,
  rotation: admitRotation,
  scale: admitScale,
  fill: admitFill
} as const

/** Canonical field dependencies shared by projection and spatial publication. */
export const MemberBoundsFields = [
  'geometry',
  'scale',
  ...coordinateKeys,
  'rotation'
] as const
export const MemberSpatialFields = [...MemberBoundsFields, ...fillKeys] as const
