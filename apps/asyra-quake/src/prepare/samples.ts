import { hz, oscillator, pulse, response } from '../domain/response'

export type Mode = 'shape' | 'static' | 'history'
export type Axis = '+X' | '-X' | '+Y' | '-Y'
export const axes: Axis[] = ['+X', '-X', '+Y', '-Y']
export const floors = 6
export const period = 0.86
export const limit = { shape: 360, static: 20, history: 10 * hz } as const

export interface Sample {
  id: string
  basis: string
  unit: string
  levels: number
  mode: Mode
  axis: Axis
  option: boolean
  steps: Float64Array
  values: Float32Array
}

export function validateSample(data: Sample) {
  const n = limit[data.mode] + 1

  if (
    !data.id ||
    !data.basis ||
    !axes.includes(data.axis) ||
    data.levels !== floors ||
    data.unit !== 'mm' ||
    data.values.length !== n ||
    data.steps.length !== n
  ) {
    return false
  }

  return (
    data.values.every(Number.isFinite) &&
    data.steps.every(
      (x, i) => Number.isFinite(x) && x === coordinate(data.mode, i)
    )
  )
}

export function coordinate(mode: Mode, i: number) {
  if (mode === 'history') {
    return i / hz
  }

  return i
}

export function compatible(a: Sample, b: Sample) {
  return (
    a.id === b.id &&
    a.mode === b.mode &&
    a.axis === b.axis &&
    a.basis === b.basis &&
    validateSample(a) &&
    validateSample(b)
  )
}

// A fictional six-storey teaching model. Static values and normalized mode
// shapes are authored examples. Only the time series uses the app oscillator.
export function samples(mode: Mode, axis: Axis, option: boolean) {
  const n = limit[mode] + 1
  const sign = axis.startsWith('-') ? -1 : 1
  const ratio = axis.endsWith('Y') ? 0.8 : 1
  const steps = Float64Array.from({ length: n }, (_, i) => coordinate(mode, i))
  let values: Float32Array

  if (mode === 'history') {
    const input = Float32Array.from(steps, (t) => sign * ratio * pulse(t))

    values = response(period, option, input).series
  } else if (mode === 'static') {
    values = Float32Array.from(
      steps,
      (i) =>
        sign *
        ratio *
        (2 * i + Math.max(0, i - 10) ** 2 * 0.18) *
        (option ? 0.63 : 1)
    )
  } else {
    values = Float32Array.from(
      steps,
      (angle) => sign * 40 * Math.sin((angle * Math.PI) / 180)
    )
  }

  return {
    id: 'D2-v02',
    basis: mode + '-exercise-v1',
    axis,
    mode,
    option,
    levels: floors,
    unit: 'mm',
    steps,
    values
  }
}

export function loadPair(mode: Mode, axis: Axis, get = samples) {
  const a = get(mode, axis, false)
  const b = get(mode, axis, true)

  if (!compatible(a, b)) {
    throw Error('Incompatible example')
  }

  return { a, b }
}

export function createLibrary(get = samples) {
  const data = new Map<string, ReturnType<typeof loadPair>>()

  return (mode: Mode, axis: Axis) => {
    const key = mode + axis
    const cached = data.get(key)

    if (cached) {
      return cached
    }

    const result = loadPair(mode, axis, get)

    data.set(key, result)

    return result
  }
}

export function seconds(option: boolean) {
  return oscillator(period, option).period
}

export const profile = Array.from({ length: floors + 1 }, (_, i) =>
  Math.sin((i * Math.PI) / (2 * floors))
)

// The diagram moves between adjacent samples. A static result always belongs
// to the last completed analysis step, including when paused between steps.
export function frameAt(sample: Sample, position: number) {
  const i = Math.floor(position)
  const current = sample.values[i]
  const displacement =
    position === i
      ? current
      : current + (sample.values[i + 1] - current) * (position - i)

  return {
    displacement,
    reading: sample.mode === 'static' ? current : displacement
  }
}

export function floorValue(sample: Sample, step: number, floor: number) {
  const value = Number.isInteger(step)
    ? sample.values[step]
    : frameAt(sample, step).reading

  return value * profile[floor]
}
