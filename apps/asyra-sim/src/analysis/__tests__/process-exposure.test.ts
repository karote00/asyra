import { expect, it, vi } from 'vitest'
import { expose } from '../lithography/exposure'
import { opticalDefaults, optics, coordinate } from '../lithography/model'
import * as wave from '../lithography/optics'
it('L03 matches constant-irradiance decay and converges with updated absorption', () => {
  const n = 48,
    l = 4

  const last = (steps: number, feedback = true) =>
    expose({ ...opticalDefaults, feedback }, n, l, steps)[optics.intervals]

  const a = last(12),
    b = last(24),
    c = last(48),
    i = n * l + n / 2

  expect(Math.abs(c.dose[i] - b.dose[i])).toBeLessThan(
    Math.abs(b.dose[i] - a.dose[i])
  )
  expect(c.dose[i]).toBeGreaterThan(last(48, false).dose[i])
  expect(a.concentration[n / 2]).toBeCloseTo(
    Math.exp(
      -optics.sensitivity * a.intensity[n / 2] * opticalDefaults.exposure
    ),
    10
  )
  expect(
    expose({ ...opticalDefaults, exposure: 0 }, n, l).every((f) =>
      f.concentration.every((v) => v === 1)
    )
  ).toBe(true)
})
it('L05 matches stationary, closed-shutter and moving-window dose limits', () => {
  const recipe = structuredClone(opticalDefaults)

  recipe.heads[1].irradiance = 0
  recipe.velocity = 0.7
  recipe.shutter = 0.5
  const n = 48,
    l = 4,
    x = coordinate(n / 2, n),
    end = recipe.exposure * recipe.shutter
  let oracle = 0

  for (let i = 0; i < 2000; i++) {
    const h = recipe.heads[0]
    const t = ((i + 0.5) * end) / 2000
    const spread =
      (h.height * optics.wavelength) / (Math.PI * optics.waist ** 2)
    const offset = x - h.x - t * recipe.velocity - h.height * Math.sin(h.angle)
    const irradiance =
      (h.irradiance / Math.sqrt(1 + spread ** 2)) *
      Math.exp((-2 * offset ** 2) / (optics.waist ** 2 * (1 + spread ** 2)))

    oracle += (irradiance * end) / 2000
  }

  const dose = (steps: number) =>
    expose(recipe, n, l, steps)[optics.intervals].dose[n / 2]

  expect(Math.abs(dose(48) - oracle)).toBeLessThan(Math.abs(dose(12) - oracle))
  expect(dose(48) / oracle).toBeCloseTo(1, 3)
  const dark = expose({ ...recipe, shutter: 0 }, n, l)

  expect(dark[optics.intervals].dose.every((v) => v === 0)).toBe(true)
  const fixed = expose({ ...recipe, velocity: 0 }, n, l)

  expect(fixed[optics.intervals].dose[n / 2]).toBeCloseTo(
    fixed[0].intensity[n / 2] * end,
    10
  )
})

it('reuses one stationary frozen field within a solve and invalidates it on motion or feedback', () => {
  const field = vi.spyOn(wave, 'opticalField')

  try {
    const recipe = { ...opticalDefaults, feedback: false }

    expose(recipe, 24, 2, 6)
    expect(field).toHaveBeenCalledTimes(1)
    expose({ ...recipe, phase: 90 }, 24, 2, 6)
    expect(field).toHaveBeenCalledTimes(2)
    field.mockClear()
    expose({ ...recipe, velocity: 0.5 }, 24, 2, 6)
    expect(field.mock.calls.length).toBeGreaterThan(6)
    field.mockClear()
    expose({ ...recipe, feedback: true }, 24, 2, 6)
    expect(field).toHaveBeenCalledTimes(7)
  } finally {
    field.mockRestore()
  }
})

it('integrates the independent dwell dose of a uniform window crossing a sample before shutter closure', () => {
  const intensity = 3
  const speed = 1
  const field = vi
    .spyOn(wave, 'opticalField')
    .mockImplementation((_recipe, shift, _m, columns, layers) => ({
      intensity: new Float64Array(columns * (layers + 1)).fill(
        shift >= 0.5 && shift < 1.5 ? intensity : 0
      ),
      absorbed: 0
    }))

  try {
    const recipe = {
      ...opticalDefaults,
      velocity: speed,
      exposure: 3,
      shutter: 0.4,
      feedback: false
    }
    const expected =
      intensity *
      (Math.min(recipe.exposure * recipe.shutter, 1.5 / speed) - 0.5 / speed)
    const frames = expose(recipe, 24, 2, 60)

    expect(frames[optics.intervals].dose[12]).toBeCloseTo(expected, 12)
  } finally {
    field.mockRestore()
  }
})
