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

export type Stage = (typeof stages)[number]

// Pose, die and playback time select a view of the same retained solution.
export function sampleStage(
  detail: Inspection,
  stage: Stage,
  fraction: number,
  siteIndex: number
) {
  const { recipe, sites, source, history, distance, intensity } = detail
  const site = sites[siteIndex]

  if (!site || !(fraction >= 0 && fraction <= 1)) {
    throw Error('Invalid process sample')
  }

  const exposure = recipe.exposure * (stage === 'Expose' ? fraction : 1)
  const development =
    stage === 'Expose'
      ? 0
      : recipe.development * (stage === 'Develop' ? fraction : 1)
  const etch =
    stage === 'Expose' || stage === 'Develop'
      ? 0
      : recipe.etch * (stage === 'Wet etch' ? fraction : 1)
  const travel = (site.travelNm * etch) / 60
  const oxide = source.substrate.oxideNm
  const developed = detail.developed
  const stripDepthUm = stage === 'Strip' ? developed.maximum * fraction : 0

  const oxideNm = (i: number) => oxideRemaining(oxide, travel, distance[i])

  // The solvent can reach the lower face only where etching separated
  // the resist from the oxide. A section cut never exposes new material.
  function lift(oxideUm: number) {
    return oxideUm < oxide / 1000 ? stripDepthUm : 0
  }

  function resistBaseUm(i: number) {
    return stripDepthUm > 0 ? lift(oxideNm(i) / 1000) : 0
  }

  function thickness(i: number, rise: number) {
    if (development !== recipe.development) {
      return thicknessAt(history, i, development)
    }

    const height = developed.heights[i]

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
