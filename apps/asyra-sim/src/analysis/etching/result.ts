import { hasExactOwnKeys } from '../../domain/records'
import {
  rightWallAngle,
  validEtchingInput,
  type EtchingInput,
  type EtchingSlice
} from './model'

export interface EtchingRun {
  version: 1
  id: string
  source: EtchingInput
  slices: EtchingSlice[]
  workingBytes: number
  outputBytes: number
  elapsedMs: number
}

export function sliceCount(input: EtchingInput) {
  return input.duration === 0 ? 1 : input.slices
}

export function validEtchingSlice(
  value: unknown,
  input: EtchingInput,
  index: number
): value is EtchingSlice {
  if (
    !hasExactOwnKeys(value, [
      'time',
      'contour',
      'depth',
      'remaining',
      'leftUndercut',
      'rightUndercut',
      'rightWallAngle'
    ])
  ) {
    return false
  }

  const { contour } = value

  if (
    value.time !== (index * input.duration) / (input.slices - 1) ||
    !Array.isArray(contour) ||
    contour.length < 4 ||
    contour.length % 2 ||
    contour.length > 2 * (input.resolution + 8)
  ) {
    return false
  }

  let left = Infinity,
    right = -Infinity,
    depth = 0
  const tolerance = input.width * 1e-12

  for (let i = 0; i < contour.length; i += 2) {
    const x = contour[i],
      z = contour[i + 1]

    if (
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      Math.abs(x) >= input.width / 2 ||
      z < 0 ||
      z >= input.thickness ||
      (i > 0 && x + tolerance < contour[i - 2])
    ) {
      return false
    }

    left = Math.min(left, x)
    right = Math.max(right, x)
    depth = Math.max(depth, z)
  }

  if (
    index === 0 &&
    (contour.length !== 4 ||
      left !== -input.opening / 2 ||
      right !== input.opening / 2 ||
      depth !== 0)
  ) {
    return false
  }

  if (
    left > -input.opening / 2 + tolerance ||
    right < input.opening / 2 - tolerance
  ) {
    return false
  }

  return (
    value.rightWallAngle === rightWallAngle(contour, depth) &&
    contour[1] === 0 &&
    contour.at(-1) === 0 &&
    value.depth === depth &&
    value.remaining === input.thickness - depth &&
    value.leftUndercut === -input.opening / 2 - left &&
    value.rightUndercut === right - input.opening / 2
  )
}

export function validEtchingRun(v: unknown): v is EtchingRun {
  if (
    !hasExactOwnKeys(v, [
      'version',
      'id',
      'source',
      'slices',
      'workingBytes',
      'outputBytes',
      'elapsedMs'
    ]) ||
    v.version !== 1 ||
    typeof v.id !== 'string' ||
    !v.id.length ||
    v.id.length > 128 ||
    !validEtchingInput(v.source) ||
    !Array.isArray(v.slices)
  ) {
    return false
  }

  const source = v.source

  return (
    v.slices.length === sliceCount(source) &&
    v.slices.every((s, i) => validEtchingSlice(s, source, i)) &&
    v.outputBytes ===
      v.slices.reduce((n, s) => n + (6 + s.contour.length) * 8, 0) &&
    Number.isSafeInteger(v.workingBytes) &&
    Number(v.workingBytes) > 0 &&
    Number(v.workingBytes) <= 32768 &&
    typeof v.elapsedMs === 'number' &&
    Number.isFinite(v.elapsedMs) &&
    v.elapsedMs >= 0
  )
}
