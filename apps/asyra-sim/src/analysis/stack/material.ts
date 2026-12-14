import { oxideRemaining } from '../wafer/process'
import type { StackDesign } from './design'

// Reference oxide-equivalent travel is a common clock for all exposed films.
export function deposit(films: StackDesign['films']) {
  let budget = 0
  const layers = films
    .slice()
    .reverse()
    .map((f) => {
      const start = budget

      budget += f.nm / f.relativeRate

      return { ...f, start, end: budget }
    })
    .reverse()

  const thickness = (index: number, travel: number) => {
    const layer = layers[index]

    if (travel <= layer.start) {
      return layer.nm
    }

    return travel >= layer.end ? 0 : (layer.end - travel) * layer.relativeRate
  }

  return { layers, budget, thickness }
}

export function grow(oxideNm: number, consumedFraction: number, fraction = 1) {
  const thickness = oxideNm * fraction

  return { thickness, siliconNm: -consumedFraction * thickness }
}

export function column(
  oxideNm: number,
  firstTravel: number,
  firstDistance: number,
  films: ReturnType<typeof deposit>,
  secondTravel: number
) {
  const base = oxideRemaining(oxideNm, firstTravel, firstDistance)

  return Math.max(0, base - Math.max(0, secondTravel - films.budget))
}
