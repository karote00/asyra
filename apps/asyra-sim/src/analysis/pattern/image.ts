import { hasExactOwnKeys } from '../../domain/records'
import {
  optics,
  validOpticalRecipe,
  opticalDefaults,
  type OpticalRecipe
} from '../lithography/model'
import { beamAt } from '../lithography/optics'
import type { Grid } from './mask'

export type Illumination = Pick<OpticalRecipe, 'heads' | 'coherent' | 'phase'>

export function validIllumination(source: unknown): source is Illumination {
  return (
    hasExactOwnKeys(source, ['heads', 'coherent', 'phase']) &&
    validOpticalRecipe({ ...opticalDefaults, ...source })
  )
}

export const spreadUm = 0.125
export const depthSteps = 8

// An effective intensity PSF follows incident beam interference at a contact mask.
export function spreadKernel(pitch: number) {
  const radius = Math.ceil((4 * spreadUm) / pitch)
  const weights = Float64Array.from({ length: 2 * radius + 1 }, (_, i) =>
    Math.exp(-0.5 * (((i - radius) * pitch) / spreadUm) ** 2)
  )
  const sum = weights.reduce((a, b) => a + b, 0)

  return weights.map((v) => v / sum)
}

export function incident(source: Illumination, x: number) {
  const [a, b] = source.heads
  const [ar, ai] = beamAt(x, a.height, a, 0, 0)
  const [br, bi] = beamAt(x, b.height, b, 0, (source.phase * Math.PI) / 180)

  return source.coherent
    ? (ar + br) ** 2 + (ai + bi) ** 2
    : ar ** 2 + ai ** 2 + br ** 2 + bi ** 2
}

export function imageField(
  layout: Grid,
  mask: Uint8Array,
  source: Illumination,
  kernel: Float64Array
) {
  const { columns, rows, pitch, size } = layout
  const radius = (kernel.length - 1) / 2
  const horizontal = new Float64Array(size)
  const intensity = new Float64Array(size)

  // Line sources are invariant along Y. Evaluate one column only once.
  for (let x = 0; x < columns; x++) {
    const power = incident(source, (x + 0.5 - columns / 2) * pitch)

    for (let y = 0; y < rows; y++) {
      if (!mask[y * columns + x]) {
        continue
      }

      for (
        let k = Math.max(-radius, -x);
        k <= Math.min(radius, columns - x - 1);
        k++
      ) {
        horizontal[y * columns + x + k] += kernel[k + radius] * power
      }
    }
  }

  for (let y = 0; y < rows; y++) {
    for (
      let k = Math.max(-radius, -y);
      k <= Math.min(radius, rows - y - 1);
      k++
    ) {
      const w = kernel[k + radius]

      for (let x = 0; x < columns; x++) {
        intensity[y * columns + x] += horizontal[(y + k) * columns + x] * w
      }
    }
  }

  return intensity
}

export function conversion(dose: number, depthUm: number) {
  const localDose = dose * Math.exp(-optics.baseLoss * depthUm)

  return -Math.expm1(-optics.sensitivity * localDose)
}

// Midpoint reciprocal dissolution rate. A column must be reached from its top.
export function developerTime(
  dose: number,
  depth: number,
  steps = depthSteps,
  history?: Float64Array,
  offset = 0
) {
  const dz = depth / steps
  let seconds = 0

  for (let i = 0; i < steps; i++) {
    const fraction = conversion(dose, (i + 0.5) * dz)
    const speed =
      optics.darkRate + (optics.clearRate - optics.darkRate) * fraction ** 2

    seconds += dz / speed
    if (history) {
      history[offset + i] = seconds
    }
  }

  return seconds
}

export function breakthrough(
  intensity: Float64Array,
  seconds: number,
  history?: Float64Array
) {
  return intensity.map((power, index) =>
    developerTime(
      power * seconds,
      optics.thickness,
      depthSteps,
      history,
      index * depthSteps
    )
  )
}
