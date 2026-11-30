import { normalSpeed, SectionFront } from './front'
import { hasExactOwnKeys } from '../../domain/records'

export const etchingMethod = 'cubic-section-v1'
export const etchingDefaults = Object.freeze({
  method: etchingMethod,
  width: 32e-6,
  thickness: 10e-6,
  opening: 8e-6,
  slow: 0.15e-6,
  fast: 0.3e-6,
  duration: 12,
  resolution: 128,
  slices: 9
})

export type EtchingInput = {
  -readonly [K in keyof typeof etchingDefaults]: K extends 'method'
    ? string
    : number
}
export interface EtchingSlice {
  time: number
  contour: number[]
  depth: number
  remaining: number
  rightWallAngle: number | null
  leftUndercut: number
  rightUndercut: number
}

export function validEtchingInput(v: unknown): v is EtchingInput {
  if (
    !hasExactOwnKeys(v, Object.keys(etchingDefaults)) ||
    v.method !== etchingMethod
  ) {
    return false
  }

  const finite = (k: string, min: number, max: number) =>
    typeof v[k] === 'number' &&
    Number.isFinite(v[k]) &&
    v[k] >= min &&
    v[k] <= max

  return (
    finite('width', 1e-7, 1e-3) &&
    finite('thickness', 1e-8, 1e-3) &&
    finite('opening', 1e-9, Number(v.width)) &&
    Number(v.opening) < Number(v.width) &&
    finite('fast', 0, 1e-4) &&
    finite('slow', 0, Number(v.fast)) &&
    finite('duration', 0, 3600) &&
    [32, 64, 128, 256].includes(Number(v.resolution)) &&
    Number.isInteger(v.resolution) &&
    finite('slices', 2, 32) &&
    Number.isInteger(v.slices)
  )
}

export function etchingFront(input: EtchingInput) {
  if (!validEtchingInput(input)) {
    throw new Error(
      'Invalid etching section, speed, duration or sampling budget'
    )
  }

  return new SectionFront(
    input.resolution,
    (x) => (Math.abs(x) * input.opening) / 2,
    (x, z) => normalSpeed(x, z, input.slow, input.fast)
  )
}

/** Angle to the mask plane of a single right wall facet spanning 25–75% depth. */
export function rightWallAngle(contour: readonly number[], depth: number) {
  if (depth <= 0) {
    return null
  }

  for (let i = contour.length - 2; i >= 2; i -= 2) {
    const rise = contour[i - 1] - contour[i + 1]

    if (contour[i + 1] <= depth / 4 && contour[i - 1] >= 0.75 * depth) {
      return (Math.atan2(rise, contour[i] - contour[i - 2]) * 180) / Math.PI
    }
  }

  return null
}

export function measureSlice(
  front: SectionFront,
  input: EtchingInput,
  time: number
): EtchingSlice {
  const contour =
    time === 0 || input.fast === 0
      ? [-input.opening / 2, 0, input.opening / 2, 0]
      : front.contour(time, input.width, input.thickness)

  if (contour.length < 4) {
    throw new Error('Unresolved exposed interface')
  }

  let left = Infinity,
    right = -Infinity,
    depth = 0

  for (let i = 0; i < contour.length; i += 2) {
    left = Math.min(left, contour[i])
    right = Math.max(right, contour[i])
    depth = Math.max(depth, contour[i + 1])
  }

  return {
    time,
    contour,
    depth,
    rightWallAngle: rightWallAngle(contour, depth),
    remaining: input.thickness - depth,
    leftUndercut: -input.opening / 2 - left,
    rightUndercut: right - input.opening / 2
  }
}
