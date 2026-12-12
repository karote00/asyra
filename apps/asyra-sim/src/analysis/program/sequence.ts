import { hasExactOwnKeys } from '../../domain/records'
import type { Phase, ProcessProgram } from '../../extensions/process'
import { baseProgram, catalog, objectives, type Catalog } from './catalog'

const identifier = /^[a-z][a-z0-9-]{0,62}@[1-9][0-9]{0,5}$/

const validKey = (v: unknown) => typeof v === 'string' && identifier.test(v)

export function isProgram(v: unknown): v is ProcessProgram {
  return (
    hasExactOwnKeys(v, [
      'methods',
      'steps',
      'objective',
      'timeCostNmPerMinute'
    ]) &&
    typeof v.timeCostNmPerMinute === 'number' &&
    v.timeCostNmPerMinute >= 0 &&
    v.timeCostNmPerMinute <= 10000 &&
    typeof v.objective === 'string' &&
    Object.hasOwn(objectives, v.objective) &&
    hasExactOwnKeys(v.methods, Object.keys(baseProgram.methods)) &&
    Object.values(v.methods).every(validKey) &&
    Array.isArray(v.steps) &&
    v.steps.length > 0 &&
    v.steps.length <= 16 &&
    Array.from(v.steps).every(
      (s) =>
        hasExactOwnKeys(s, ['operation', 'percent']) &&
        validKey(s.operation) &&
        typeof s.percent === 'number' &&
        Number.isInteger(s.percent) &&
        s.percent > 0 &&
        s.percent <= 100
    )
  )
}

const lengths: Record<Phase, number> = {
  Coat: 2,
  Expose: 4,
  Develop: 4,
  'Wet etch': 7,
  Rinse: 1.5,
  Strip: 2.5,
  Measure: 1
}

export const timed = (p: Phase) =>
  p === 'Expose' || p === 'Develop' || p === 'Wet etch'

interface Durations {
  exposureSeconds: number[]
  developmentSeconds: number[]
  etchSeconds: number[]
}
export interface Progress {
  coat: number
  exposure: number
  development: number
  etch: number
  strip: number
}

export function compile(
  program: ProcessProgram,
  input: Durations,
  registry: Catalog = catalog
) {
  if (!isProgram(program)) {
    throw Error('Use 1–16 steps and whole percentages from 1 to 100.')
  }

  const total = { coat: 1, exposure: 0, development: 0, etch: 0, strip: 0 }
  const clock = { exposure: 0, development: 0, etch: 0 }
  const boundaries = [0]
  let rinsed = false
  const counts = new Map<string, number>()
  const passes = program.steps.map(({ operation, percent }, i) => {
    const { phase, title, factor, conditions } = registry.get(
      'operation',
      operation
    )

    function requireState(ok: boolean, message: string) {
      if (!ok) {
        throw Error('Step ' + (i + 1) + ' - ' + message)
      }
    }

    requireState(
      timed(phase) || (percent === 100 && factor === 1),
      'Only timed passes can change dose or travel.'
    )
    const startingClock = { ...clock }
    const part = percent / 100

    if (phase === 'Coat') {
      requireState(i === 0, 'Apply the uniform coat at the start.')
      total.coat = 0
    }

    const before = { ...total }

    switch (phase) {
      case 'Coat':
        total.coat = 1
        break
      case 'Expose':
        requireState(
          !total.development,
          'Expose the resist before development.'
        )
        total.exposure += part * factor
        clock.exposure += part
        break
      case 'Develop':
        requireState(
          !!total.exposure && !total.etch,
          'Develop after exposure and before the bath.'
        )
        total.development += part * factor
        clock.development += part
        break
      case 'Wet etch':
        requireState(
          !!total.development && !total.strip,
          'Etch after development while the resist is present.'
        )
        total.etch += part * factor
        clock.etch += part
        rinsed = false
        break
      case 'Rinse':
        requireState(
          !!total.etch && !total.strip && !rinsed,
          'Rinse once after each bath.'
        )
        rinsed = true
        break
      case 'Strip':
        requireState(
          rinsed && !total.strip,
          'Rinse before removing the resist once.'
        )
        total.strip = 1
        break
      case 'Measure':
        break
    }

    boundaries.push(boundaries[i] + lengths[phase])

    const occurrence = (counts.get(title) ?? 0) + 1

    counts.set(title, occurrence)

    return {
      phase,
      title,
      before,
      after: { ...total },
      conditions,
      percent,
      occurrence,
      startingClock,
      clock: { ...clock }
    }
  })
  const steps = passes.map((p) => ({
    ...p,
    label:
      (counts.get(p.title) ?? 0) > 1 ? p.title + ' ' + p.occurrence : p.title
  }))

  if (!total.etch || !rinsed) {
    throw Error('Include exposure, development, wet etch and a final rinse.')
  }

  const limit = (values: number[], scale: number, wall: number, max: number) =>
    Math.max(...values) * Math.max(scale, wall) <= max + 1e-9

  if (
    !limit(input.exposureSeconds, total.exposure, clock.exposure, 8) ||
    !limit(
      input.developmentSeconds,
      total.development,
      clock.development,
      12
    ) ||
    !limit(input.etchSeconds, total.etch, clock.etch, 3600)
  ) {
    throw Error(
      'Total exposure, development and etch must stay within 8, 12 and 3,600 seconds respectively.'
    )
  }

  return { steps, boundaries, total, clock, end: boundaries[steps.length] }
}

export type Timeline = ReturnType<typeof compile>

export function atTime(t: Timeline, time: number) {
  const { steps, boundaries, total } = t
  const index = steps.findIndex((_, i) => time < boundaries[i + 1])
  const i = index === -1 ? steps.length - 1 : index
  const step = steps[i]
  const fraction = Math.max(
    0,
    Math.min(1, (time - boundaries[i]) / (boundaries[i + 1] - boundaries[i]))
  )

  const value = (key: keyof Progress) => {
    if (!total[key]) {
      return 0
    }

    const a = step.before[key],
      b = step.after[key]

    return (a + (b - a) * fraction) / total[key]
  }

  const progress = {
    coat: value('coat'),
    exposure: value('exposure'),
    development: value('development'),
    etch: value('etch'),
    strip: value('strip')
  }

  const elapsed = (axis: keyof Timeline['clock']) => {
    const from = step.startingClock[axis]

    return (from + (step.clock[axis] - from) * fraction) / t.clock[axis]
  }

  let elapsedFraction = 0

  if (step.phase === 'Expose') {
    elapsedFraction = elapsed('exposure')
  }

  if (step.phase === 'Develop') {
    elapsedFraction = elapsed('development')
  }

  if (step.phase === 'Wet etch') {
    elapsedFraction = elapsed('etch')
  }

  return { index: i, step, fraction, progress, elapsedFraction }
}
