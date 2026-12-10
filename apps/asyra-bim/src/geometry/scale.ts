import type { Point } from './solids.js'

export type Scale = Point
export const IdentityScale: Scale = Object.freeze([1, 1, 1])

export function admitScale(value: unknown): Scale {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    !Array.from(value).every(
      (n) =>
        typeof n === 'number' &&
        Number.isFinite(n) &&
        Math.abs(n) > 0 &&
        Math.abs(n) <= 1e8
    )
  ) {
    throw new Error('Invalid member scale')
  }

  return Object.freeze([...value]) as unknown as Scale
}

export const isIdentityScale = (scale: Scale) => scale.every((n) => n === 1)

export const renderScale = (scale: Scale) =>
  scale.map(Math.abs) as unknown as Scale

export const scalePoint = (point: Point, scale: Scale) =>
  point.map((n, i) => n * scale[i]) as unknown as Point
