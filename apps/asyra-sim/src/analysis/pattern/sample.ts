import type { Phase } from '../../extensions/process'
import type { Progress } from '../program/sequence'
import { thicknessAt, remainingResist } from './resist'
import { oxideRemaining } from '../wafer/process'
import { conversion } from './image'
import type { inspectTrial } from './search'

export type Inspection = ReturnType<typeof inspectTrial>
export const stages = [
  'Expose',
  'Develop',
  'Wet etch',
  'Rinse',
  'Strip'
] as const

export type Stage = Phase

function defaultFraction(
  stage: Stage,
  phase: (typeof stages)[number],
  fraction: number
) {
  const index = stages.findIndex((s) => s === stage)

  if (index < 0) {
    throw Error('This step requires a compiled timeline.')
  }

  if (stage === phase) {
    return fraction
  }

  return index > stages.indexOf(phase) ? 1 : 0
}

// Pose, die and playback time select a view of the same retained solution.
export function sampleStage(
  detail: Omit<Inspection, 'contact'>,
  stage: Stage,
  fraction: number,
  siteIndex: number,
  progress?: Progress,
  directional = false
) {
  const { recipe, sites, source, history, distance, intensity } = detail
  const site = sites[siteIndex]

  if (!site || !(fraction >= 0 && fraction <= 1)) {
    throw Error('Invalid process sample')
  }

  const exposure =
    recipe.exposure *
    (progress?.exposure ?? (stage === 'Expose' ? fraction : 1))
  const development =
    recipe.development *
    (progress?.development ?? defaultFraction(stage, 'Develop', fraction))
  const etch =
    recipe.etch *
    (progress?.etch ?? defaultFraction(stage, 'Wet etch', fraction))
  const coat = progress?.coat ?? 1
  const travel = (site.travelNm * etch) / 60
  const oxide = source.substrate.oxideNm
  const developed = detail.developed
  const stripDepthUm =
    developed.maximum * (progress?.strip ?? (stage === 'Strip' ? fraction : 0))

  const oxideNm = (i: number) => oxideRemaining(oxide, travel, distance[i])

  // The solvent can reach the lower face only where etching separated
  // the resist from the oxide. A section cut never exposes new material.
  function lift(oxideUm: number) {
    return !directional && oxideUm < oxide / 1000 ? stripDepthUm : 0
  }

  function resistBaseUm(i: number) {
    return stripDepthUm > 0 ? lift(oxideNm(i) / 1000) : 0
  }

  function thickness(i: number, rise: number) {
    if (development !== recipe.development) {
      return coat * thicknessAt(history, i, development)
    }

    const height = coat * developed.heights[i]

    if (stripDepthUm === 0) {
      return height
    }

    return remainingResist(
      height,
      stripDepthUm,
      rise,
      distance[i],
      detail.layout.pitch
    )
  }

  return {
    site,
    exposure,
    development,
    etch,
    travel,

    doseAt: (i: number) => intensity[i] * exposure,

    conversionAt: (i: number, depthUm = 0) =>
      conversion(intensity[i] * exposure, depthUm),

    resistUm: (i: number) => thickness(i, resistBaseUm(i)),

    resistBaseUm,
    oxideNm,

    // Reuse the projection's frozen oxide, including when the section
    // cuts the grid short. Only the selected die changes this field.
    fillResist(
      heights: Float64Array,
      bottom: Float64Array,
      oxideUm: Float64Array
    ) {
      for (let i = 0; i < heights.length; i++) {
        const rise = lift(oxideUm[i])
        const h = thickness(i, rise)

        heights[i] = h
        bottom[i] = h > 0 ? rise : 0
      }
    }
  }
}
