import { expect, it } from 'vitest'
import { beamAt, diffractionKernel, opticalField } from '../lithography/optics'
import {
  optics,
  opticalDefaults,
  validOpticalRecipe
} from '../lithography/model'
it('L01 resolves normalized fields, fringe pitch, phase shift and coherence groups', () => {
  const s = structuredClone(opticalDefaults),
    h = s.heads[0]
  const pitch = optics.wavelength / (2 * Math.sin(h.angle))

  // At the waist the two symmetric carriers have the same real envelope.
  for (const [x, maximum] of [
    [0, true],
    [pitch / 2, false],
    [pitch, true]
  ] as const) {
    const beams = [h, { ...h, angle: -h.angle }].map((v) =>
      beamAt(x, 0, { ...v, x: 0 }, 0, 0)
    )
    const sum =
      (beams[0][0] + beams[1][0]) ** 2 + (beams[0][1] + beams[1][1]) ** 2

    expect(sum).toBeCloseTo(
      maximum
        ? 4 * h.irradiance * Math.exp((-2 * x * x) / optics.waist ** 2)
        : 0,
      9
    )
  }

  const n = 96,
    l = 8,
    m = new Float64Array(n * (l + 1)).fill(1),
    kernel = diffractionKernel(n, 0.1)

  const field = (phase: number, coherent: boolean) =>
    opticalField({ ...s, phase, coherent }, 0, m, n, l, kernel).intensity

  const plus = field(0, true),
    minus = field(180, true),
    mixed = field(0, false)

  expect(plus[48]).toBeGreaterThan(10 * minus[48])
  expect(mixed).toEqual(field(90, false))
  expect(plus[48] + minus[48]).toBeCloseTo(2 * mixed[48], 10)
  expect(validOpticalRecipe({ ...s, heads: [{ ...h, angle: 0.3 }, h] })).toBe(
    false
  )
})
it('L02 balances energy and converges to exponential attenuation with bounded edge error', () => {
  const n = 96,
    l = 8,
    m = new Float64Array(n * (l + 1)).fill(1),
    kernel = diffractionKernel(n, 0.1)

  for (const loss of [0, 0.8]) {
    const { intensity, absorbed } = opticalField(
      opticalDefaults,
      0,
      m,
      n,
      l,
      kernel,
      loss,
      0
    )

    const total = (z: number) =>
      (intensity.slice(z * n, (z + 1) * n).reduce((a, b) => a + b, 0) *
        optics.width) /
      n

    expect(total(l) / total(0)).toBeCloseTo(
      Math.exp(-loss * optics.thickness),
      8
    )
    expect(total(0) - total(l)).toBeCloseTo(absorbed, 8)
    expect(intensity[l * n]).toBeLessThan(1e-8)
  }
})
