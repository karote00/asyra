import { IdentityScale } from '../geometry/scale.js'
import { solidFill } from '../domain/fill.js'
import { admitMember, type Geometry, type Member } from '../domain/member.js'
import type { Point } from '../geometry/solids.js'

const identity = [0, 0, 0, 1] as const

/** Fixed authored precision makes equivalent repeated dimensions identical data. */
function authoredParameters(value: unknown): unknown {
  if (typeof value === 'number') {
    return Number(value.toFixed(12))
  }

  if (Array.isArray(value)) {
    return value.map(authoredParameters)
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        authoredParameters(item)
      ])
    )
  }

  return value
}

export function member(
  name: string,
  role: string,
  geometry: Geometry,
  position: Point = [0, 0, 0],
  color = 0x7f9caa
): Member {
  return admitMember({
    name,
    role,
    scale: IdentityScale,
    geometry: authoredParameters(geometry),
    position,
    rotation: identity,
    fill: solidFill(color)
  })
}

export function block(
  name: string,
  width: number,
  height: number,
  depth: number,
  position: Point,
  color: number,
  role = 'envelope',
  topWidth = width,
  topDepth = depth
): Member {
  return member(
    name,
    role,
    { kind: 'prism', width, depth, height, topWidth, topDepth },
    position,
    color
  )
}

/** Y-axis member aligned to two admitted endpoints, without engine-specific math. */
export function between(
  name: string,
  a: Point,
  b: Point,
  radius: number,
  color: number,
  role = 'stay'
): Member {
  const d = b.map((n, i) => n - a[i]),
    length = Math.hypot(...d)

  if (length < 0.001) {
    throw new Error('Endpoints must be distinct')
  }

  const unit = d.map((n) => n / length)
  const q = [unit[2], 0, -unit[0], 1 + unit[1]]
  const norm = Math.hypot(...q)
  const rotation = norm < 1e-12 ? [1, 0, 0, 0] : q.map((n) => n / norm)

  return admitMember({
    ...member(
      name,
      role,
      {
        kind: 'round',
        radius,
        topRadius: radius,
        height: length,
        tolerance: Math.min(0.001, radius / 100)
      },
      a,
      color
    ),
    rotation
  })
}

/** Rectangular section along an exact endpoint pair. */
export function beam(
  name: string,
  a: Point,
  b: Point,
  width: number,
  depth: number,
  color: number,
  role: string
): Member {
  const aligned = between(name, a, b, Math.min(width, depth) / 2, color, role)

  if (aligned.geometry.kind !== 'round') {
    throw new Error('Expected aligned round member')
  }

  return admitMember({
    ...aligned,
    geometry: {
      kind: 'prism',
      width,
      depth,
      height: aligned.geometry.height,
      topWidth: width,
      topDepth: depth
    }
  })
}

export function facePoint(
  face: number,
  u: number,
  y: number,
  outward: number
): Point {
  switch (face) {
    case 0:
      return [u, y, outward]
    case 1:
      return [outward, y, -u]
    case 2:
      return [-u, y, -outward]
    default:
      return [-outward, y, u]
  }
}

/** Author a deterministic family schedule; repeated sections stay adjacent. */
export function assembleMembers(members: readonly Member[]): readonly Member[] {
  return Object.freeze(
    members
      .map((value, index) => ({
        value,
        index,
        family: JSON.stringify([value.fill, value.geometry])
      }))
      .sort((a, b) => {
        if (a.family < b.family) {
          return -1
        }

        if (a.family > b.family) {
          return 1
        }

        return a.index - b.index
      })
      .map((entry) => entry.value)
  )
}
