import { hasExactOwnKeys } from '../../domain/records'

export interface OpticalHead {
  x: number
  height: number
  angle: number
  irradiance: number
}
export interface OpticalRecipe {
  method: 'two-beam-positive-v1'
  heads: [OpticalHead, OpticalHead]
  coherent: boolean
  phase: number
  exposure: number
  development: number
  velocity: number
  shutter: number
  feedback: boolean
}

export const optics = {
  wavelength: 0.365,
  waist: 2.2,
  width: 24,
  thickness: 0.8,
  columns: 96,
  layers: 8,
  steps: 24,
  intervals: 6,
  baseLoss: 0.18,
  reactiveLoss: 0.5,
  sensitivity: 0.065,
  darkRate: 0.008,
  clearRate: 0.34,
  lineLength: 18
} as const

// Optical lengths in µm, time in s, irradiance in W/m², sensitivity in m²/J.
export const opticalDefaults: OpticalRecipe = {
  method: 'two-beam-positive-v1',
  heads: [
    { x: -0.48, height: 8, angle: 0.06, irradiance: 4 },
    { x: 0.48, height: 8, angle: -0.06, irradiance: 4 }
  ],
  coherent: true,
  phase: 0,
  exposure: 3,
  development: 4,
  velocity: 0,
  shutter: 1,
  feedback: true
}

export const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

export function validOpticalRecipe(v: unknown): v is OpticalRecipe {
  return (
    hasExactOwnKeys(v, Object.keys(opticalDefaults)) &&
    v.method === opticalDefaults.method &&
    typeof v.coherent === 'boolean' &&
    typeof v.feedback === 'boolean' &&
    inRange(v.phase, -180, 180) &&
    inRange(v.exposure, 0, 8) &&
    inRange(v.development, 0, 12) &&
    inRange(v.shutter, 0, 1) &&
    inRange(v.velocity, -1, 1) &&
    Array.isArray(v.heads) &&
    v.heads.length === 2 &&
    v.heads.every(
      (h) =>
        hasExactOwnKeys(h, ['x', 'height', 'angle', 'irradiance']) &&
        inRange(h.x, -4, 4) &&
        inRange(h.height, 3, 12) &&
        inRange(h.angle, -0.1, 0.1) &&
        inRange(h.irradiance, 0, 12) &&
        Math.max(
          Math.abs(h.x + h.height * Math.sin(h.angle)),
          Math.abs(
            h.x +
              h.height * Math.sin(h.angle) +
              Number(v.velocity) * Number(v.exposure)
          )
        ) <= 5
    )
  )
}

export const coordinate = (i: number, columns: number) =>
  ((i + 0.5 - columns / 2) * optics.width) / columns

export function illuminationSettings({
  heads: _heads,
  ...settings
}: OpticalRecipe) {
  return settings
}

export function validSettings(v: unknown): v is Omit<OpticalRecipe, 'heads'> {
  return (
    hasExactOwnKeys(v, Object.keys(illuminationSettings(opticalDefaults))) &&
    validOpticalRecipe({
      ...v,
      heads: opticalDefaults.heads.map((h) => ({
        ...h,
        x: 0,
        height: 3,
        angle: 0
      })),
      velocity: 0
    }) &&
    inRange(v.velocity, -1, 1)
  )
}

export function validEmitter(v: unknown): v is { irradiance: number } {
  return hasExactOwnKeys(v, ['irradiance']) && inRange(v.irradiance, 0, 12)
}
