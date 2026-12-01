import { hasExactOwnKeys } from '../../domain/records'
import { developerArrival } from './development'
import { expose, type ExposureFrame } from './exposure'
import {
  inRange,
  optics,
  validOpticalRecipe,
  type OpticalRecipe
} from './model'

export const opticalStack = Object.freeze({
  ...optics,
  origin: 'die-center',
  axes: 'x-lateral-z-into-resist',
  lengthUnit: 'um',
  irradianceUnit: 'W/m2',
  doseUnit: 'J/m2',
  absorbedUnit: 'W/m3',
  timeUnit: 's',
  index: 1,
  rateExponent: 2,
  provenance: 'Synthetic index-matched positive resist'
})

function validStack(value: unknown) {
  return (
    hasExactOwnKeys(value, Object.keys(opticalStack)) &&
    Object.entries(opticalStack).every(([key, v]) => value[key] === v)
  )
}

export interface OpticalRun {
  stack: typeof opticalStack
  id: string
  version: 1
  source: OpticalRecipe
  frames: ExposureFrame[]
  arrival: number[]
}

export function solveLithography(
  source: OpticalRecipe,
  id: string
): OpticalRun {
  if (!validOpticalRecipe(source)) {
    throw Error('Optical pose, scan or recipe is outside the model limits')
  }

  const frames = expose(source)
  const speed = frames[frames.length - 1].concentration.map(
    (m) => optics.darkRate + (optics.clearRate - optics.darkRate) * (1 - m) ** 2
  )
  const arrival = developerArrival(
    speed,
    optics.columns,
    optics.layers,
    optics.width / optics.columns,
    optics.thickness / optics.layers
  )

  return {
    id,
    version: 1,
    stack: { ...opticalStack },
    source: structuredClone(source),
    frames,
    arrival: Array.from(arrival)
  }
}

export function validOpticalRun(v: unknown): v is OpticalRun {
  if (
    !hasExactOwnKeys(v, [
      'id',
      'version',
      'stack',
      'source',
      'frames',
      'arrival'
    ]) ||
    v.version !== 1 ||
    !validStack(v.stack) ||
    typeof v.id !== 'string' ||
    !v.id.length ||
    v.id.length > 128 ||
    !validOpticalRecipe(v.source) ||
    !Array.isArray(v.frames) ||
    v.frames.length !== optics.intervals + 1
  ) {
    return false
  }

  const recipe = v.source,
    size = optics.columns * (optics.layers + 1)

  const field = (a: unknown, max: number): a is number[] =>
    Array.isArray(a) && a.length === size && a.every((x) => inRange(x, 0, max))

  return (
    field(v.arrival, 110) &&
    v.arrival.every((t, i) => {
      const depth =
        (Math.floor(i / optics.columns) * optics.thickness) / optics.layers

      return (
        t + 1e-9 >= depth / optics.clearRate &&
        t <= depth / optics.darkRate + 1e-8
      )
    }) &&
    v.frames.every(
      (f, i) =>
        hasExactOwnKeys(f, [
          'time',
          'shift',
          'intensity',
          'dose',
          'concentration',
          'absorbed'
        ]) &&
        typeof f.time === 'number' &&
        Math.abs(f.time - (recipe.exposure * i) / optics.intervals) < 1e-9 &&
        f.shift === f.time * recipe.velocity &&
        field(f.intensity, 100) &&
        field(f.dose, 800) &&
        field(f.concentration, 1) &&
        field(f.absorbed, 1e8) &&
        consistentFrame(f as unknown as ExposureFrame, recipe, i === 0)
    )
  )
}

function consistentFrame(
  frame: ExposureFrame,
  recipe: OpticalRecipe,
  initial: boolean
) {
  return frame.dose.every((d, j) => {
    const m = frame.concentration[j]
    const expected =
      frame.intensity[j] *
      (optics.baseLoss + optics.reactiveLoss * (recipe.feedback ? m : 1)) *
      1e6

    return (
      (!initial || d === 0) &&
      Math.abs(m - Math.exp(-optics.sensitivity * d)) < 1e-9 &&
      Math.abs(frame.absorbed[j] - expected) < 1e-8 * Math.max(1, expected)
    )
  })
}
