import { baseProgram } from '../program/catalog'
import { atTime, compile, type Progress } from '../program/sequence'
import { sampleStage, type Inspection, type Stage } from '../pattern/sample'
import { column, grow } from './material'

// The two contact passes use the same playback clock, with a separate
// growth interval before each resist coat. Physical timings stay per pass.
export function playback(detail: Inspection) {
  if (!detail.contact) {
    return {
      ...detail.timeline,

      at: (time: number) => ({
        ...atTime(detail.timeline, time),
        cycle: undefined
      })
    }
  }

  const cycle = compile(
    {
      ...baseProgram,
      steps: [{ operation: 'coat@1', percent: 100 }, ...baseProgram.steps]
    },
    detail.source
  )
  const lead = 3
  const span = lead + cycle.end
  const steps = ['A', 'B'].flatMap((name, k) => [
    { label: k ? 'Deposit' : 'Oxidize', occurrence: 1 },
    ...cycle.steps.map((s) => ({
      ...s,
      label: name + ' ' + (s.phase === 'Wet etch' ? 'Etch' : s.label)
    }))
  ])
  const marks = [0, ...cycle.boundaries.slice(0, -1).map((v) => v + lead)]
  const boundaries = [...marks, ...marks.map((v) => v + span), span * 2]

  function at(time: number) {
    const second = time >= span
    const local = second ? time - span : time
    const phase = atTime(cycle, Math.max(0, local - lead))
    const growing = local < lead
    const index = (second ? marks.length : 0) + (growing ? 0 : 1 + phase.index)
    const fraction = growing ? local / lead : phase.fraction
    let focus = 1

    if (phase.step.phase === 'Coat' && !growing) {
      focus = 1 - fraction
    }

    if (phase.step.phase === 'Expose') {
      focus = Math.max(0, (fraction - 0.76) / 0.24)
    }

    return {
      ...phase,
      index,
      fraction,
      cycle: { second, growing, focus },
      step: { ...phase.step, label: steps[index].label }
    }
  }

  return { steps, boundaries, end: span * 2, at }
}

export function stackSample(
  detail: Inspection,
  site: number,
  stage: Stage,
  fraction: number,
  progress: Progress,
  cycle: { second: boolean; growing: boolean; focus: number }
) {
  if (!detail.contact) {
    throw Error('Missing contact state')
  }

  const { design, first } = detail.contact
  const { stack, substrate } = design
  const { second, growing } = cycle
  const pass = second ? detail : first
  const state = sampleStage(pass, stage, fraction, site, progress, second)
  const oxide = grow(
    substrate.oxideNm,
    stack.consumedFraction,
    !second && growing ? fraction : 1
  )
  const firstTravel = second
    ? (state.site.travelNm * stack.firstEtch) / 60
    : state.travel
  const { films } = detail.contact
  const deposition = Number(second) * (growing ? fraction : 1)

  const travel = (i: number) =>
    second && detail.distance[i] === 0 ? state.travel : 0

  function layerNm(i: number, k: number) {
    const part = Math.max(0, Math.min(1, deposition * films.layers.length - k))

    return films.thickness(k, travel(i)) * part
  }

  function oxideNm(i: number) {
    return column(
      oxide.thickness,
      firstTravel,
      first.distance[i],
      films,
      travel(i)
    )
  }

  const totalFilmNm = (i: number) =>
    films.layers.reduce((sum, _, k) => sum + layerNm(i, k), 0)

  const surfaceNm =
    oxide.siliconNm +
    oxide.thickness +
    films.layers.reduce((sum, f) => sum + f.nm, 0) * Number(second)

  return {
    ...state,
    ...cycle,
    pass,
    films,
    oxide,
    firstTravel,
    deposition,
    layerNm,
    oxideNm,
    totalFilmNm,
    surfaceNm,

    resistBottomUm: (i: number) =>
      second
        ? (oxideNm(i) + totalFilmNm(i)) / 1000
        : oxide.thickness / 1000 + state.resistBaseUm(i)
  }
}

export type StackSample = ReturnType<typeof stackSample>
