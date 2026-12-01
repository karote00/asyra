import { optics, type OpticalRecipe } from './model'
import { opticalField, diffractionKernel } from './optics'

export interface ExposureFrame {
  time: number
  shift: number
  intensity: number[]
  dose: number[]
  concentration: number[]
  absorbed: number[]
}

/** Midpoint shutter sampling with exact integration across its closing edge.
 * Frames are recorded at fixed physical times independent of display playback. */
export function expose(
  recipe: OpticalRecipe,
  n: number = optics.columns,
  layers: number = optics.layers,
  steps: number = optics.steps
) {
  const size = n * (layers + 1),
    dz = optics.thickness / layers
  const kernel = diffractionKernel(n, dz)
  const initial = new Float64Array(size).fill(1),
    m = initial.slice(),
    dose = new Float64Array(size)
  const end = recipe.exposure * recipe.shutter
  const frames: ExposureFrame[] = []
  let elapsed = 0
  let absorptionRevision = 0
  let prior:
    { shift: number; revision: number; field: Float64Array } | undefined

  function solve(t: number) {
    const shift = t * recipe.velocity

    if (
      prior &&
      prior.shift === shift &&
      prior.revision === absorptionRevision
    ) {
      return prior.field
    }

    const field = opticalField(
      recipe,
      shift,
      recipe.feedback ? m : initial,
      n,
      layers,
      kernel
    ).intensity

    prior = { shift, revision: absorptionRevision, field }

    return field
  }

  const save = (t: number) => {
    const light =
      t <= end && recipe.shutter > 0 ? solve(t) : new Float64Array(size)

    frames.push({
      time: t,
      shift: t * recipe.velocity,
      intensity: Array.from(light),
      dose: Array.from(dose),
      concentration: Array.from(m),
      absorbed: Array.from(
        light,
        (v, i) =>
          v *
          (optics.baseLoss +
            optics.reactiveLoss * (recipe.feedback ? m[i] : 1)) *
          1e6
      )
    })
  }

  save(0)
  for (let i = 1; i <= steps; i++) {
    const t = (i * recipe.exposure) / steps
    const dt = Math.max(0, Math.min(t, end) - elapsed)

    if (dt > 0) {
      const intensity = solve(elapsed + dt / 2)

      for (let j = 0; j < size; j++) {
        const increment = intensity[j] * dt

        dose[j] += increment
        m[j] *= Math.exp(-optics.sensitivity * increment)
      }

      if (recipe.feedback) {
        absorptionRevision++
      }
    }

    elapsed = t
    if (i % (steps / optics.intervals) === 0) {
      save(t)
    }
  }

  return frames
}
