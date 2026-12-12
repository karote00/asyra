import { optics } from '../lithography/model'
import { depthSteps } from './image'

export function thicknessAt(
  history: Float64Array,
  index: number,
  seconds: number
) {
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

// Only selected trials need the developed topography, never the search loop.
export function developedFilm(history: Float64Array, seconds: number) {
  const heights = new Float64Array(history.length / depthSteps)
  let maximum = 0

  for (let i = 0; i < heights.length; i++) {
    const height = thicknessAt(history, i, seconds)

    heights[i] = height
    maximum = Math.max(maximum, height)
  }

  return { heights, maximum }
}

// A locally straight lateral front sweeps across one pitch. Preserve its
// remaining volume as a mean thickness in the grid's single column.
export function remainingResist(
  height: number,
  travel: number,
  rise: number,
  distance: number,
  pitch: number
) {
  const span = height - travel - rise

  if (span <= 0) {
    return 0
  }

  const coverage = Math.max(0, Math.min(1, 0.5 + (distance - travel) / pitch))

  return span * coverage
}
