import {
  coordinate,
  optics,
  type OpticalHead,
  type OpticalRecipe
} from './model'

const k = (2 * Math.PI) / optics.wavelength

/** Closed-form freely propagated 1D Gaussian envelope with a tilted carrier.
 * The common piston at the wafer is the phase reference for both arms. */
export function beamAt(
  x: number,
  distance: number,
  head: OpticalHead,
  shift: number,
  phase: number
) {
  const slope = Math.sin(head.angle)
  const offset = x - head.x - shift - slope * distance
  const spread = (2 * distance) / (k * optics.waist ** 2)
  const scaled = offset ** 2 / (optics.waist ** 2 * (1 + spread ** 2))
  const amplitude =
    (Math.sqrt(head.irradiance) * Math.exp(-scaled)) / (1 + spread ** 2) ** 0.25
  const angle =
    phase +
    k * (slope * (x - head.x - shift) - (slope ** 2 * distance) / 2) +
    scaled * spread -
    Math.atan(spread) / 2

  return [amplitude * Math.cos(angle), amplitude * Math.sin(angle)]
}

/** First column of F^-1 exp(-i kx² dz/(2k)) F, reused for each depth step.
 * This directly evaluated periodic convolution is the small-grid Fourier propagator. */
export function diffractionKernel(n: number, dz: number) {
  const re = new Float64Array(n),
    im = new Float64Array(n)

  for (let j = 0; j < n; j++) {
    for (let m = 0; m < n; m++) {
      const mode = m <= n / 2 ? m : m - n
      const q = (2 * Math.PI * mode) / optics.width
      const a = (2 * Math.PI * mode * j) / n - (q * q * dz) / (2 * k)

      re[j] += Math.cos(a) / n
      im[j] += Math.sin(a) / n
    }
  }

  return { re, im }
}

export function opticalField(
  recipe: OpticalRecipe,
  shift: number,
  concentration: ArrayLike<number>,
  n: number,
  layers: number,
  kernel: ReturnType<typeof diffractionKernel>,
  baseLoss: number = optics.baseLoss,
  reactiveLoss: number = optics.reactiveLoss
) {
  const intensity = new Float64Array(n * (layers + 1)),
    dz = optics.thickness / layers
  const groups = recipe.coherent ? [[0, 1]] : [[0], [1]]
  let absorbed = 0

  for (const group of groups) {
    let re = new Float64Array(n),
      im = new Float64Array(n)
    let nextRe = new Float64Array(n),
      nextIm = new Float64Array(n)
    const loss = new Float64Array(n)

    for (let j = 0; j < n; j++) {
      for (const i of group) {
        const h = recipe.heads[i]
        const [a, b] = beamAt(
          coordinate(j, n),
          h.height,
          h,
          shift,
          recipe.coherent ? (i * recipe.phase * Math.PI) / 180 : 0
        )

        re[j] += a
        im[j] += b
      }
    }

    for (let z = 0; z <= layers; z++) {
      for (let j = 0; j < n; j++) {
        intensity[z * n + j] += re[j] ** 2 + im[j] ** 2
      }

      if (z === layers) {
        break
      }

      for (let j = 0; j < n; j++) {
        const m =
          (concentration[z * n + j] + concentration[(z + 1) * n + j]) / 2

        loss[j] = Math.exp((-(baseLoss + reactiveLoss * m) * dz) / 4)
        absorbed += (re[j] ** 2 + im[j] ** 2) * (1 - loss[j] ** 2)
        re[j] *= loss[j]
        im[j] *= loss[j]
      }

      for (let j = 0; j < n; j++) {
        let a = 0,
          b = 0,
          index = j

        for (let i = 0; i < n; i++) {
          a += kernel.re[index] * re[i] - kernel.im[index] * im[i]
          b += kernel.re[index] * im[i] + kernel.im[index] * re[i]
          index = index === 0 ? n - 1 : index - 1
        }

        absorbed += (a * a + b * b) * (1 - loss[j] ** 2)
        nextRe[j] = a * loss[j]
        nextIm[j] = b * loss[j]
      }

      ;[re, nextRe] = [nextRe, re]
      ;[im, nextIm] = [nextIm, im]
    }
  }

  return { intensity, absorbed: (absorbed * optics.width) / n }
}
