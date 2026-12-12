import { optics } from '../lithography/model'
import { oxideRemaining } from '../wafer/process'
import { conversion, depthSteps } from './image'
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

function thicknessAt(history: Float64Array, index: number, seconds: number) {
  let previous = 0

  for (let layer = 0; layer < depthSteps; layer++) {
    const end = history[index * depthSteps + layer]

    if (seconds < end) {
      const cleared = layer + (seconds - previous) / (end - previous)

      return optics.thickness * (1 - cleared / depthSteps)
    }

    previous = end
  }

  return 0
}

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
  const strip = stage === 'Strip' ? 1 - fraction : 1

  return {
    site,
    exposure,
    development,
    etch,
    travel,

    doseAt: (i: number) => intensity[i] * exposure,

    conversionAt: (i: number, depthUm = 0) =>
      conversion(intensity[i] * exposure, depthUm),

    resistUm: (i: number) => thicknessAt(history, i, development) * strip,

    oxideNm: (i: number) => oxideRemaining(oxide, travel, distance[i])
  }
}
