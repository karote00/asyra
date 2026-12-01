import type { Core } from '@asyra/core'
import { opticalRunReader } from '../../common-apis/lithography'
import { PropertyFields } from '../../constants'
import { expect, it, vi } from 'vitest'
import { beamAt, diffractionKernel, opticalField } from '../lithography/optics'
import { coordinate, opticalDefaults, optics } from '../lithography/model'
import { developerArrival, clearedIntervals } from '../lithography/development'
import { solveLithography, validOpticalRun } from '../lithography/process'

it('bounds wave and attenuation error on compatible beam and material grids', () => {
  const recipe = structuredClone(opticalDefaults)

  recipe.heads[1].irradiance = 0
  const head = recipe.heads[0]

  for (const n of [48, 96, 192]) {
    const l = 8,
      field = opticalField(
        recipe,
        0,
        new Float64Array(n * (l + 1)).fill(1),
        n,
        l,
        diffractionKernel(n, optics.thickness / l),
        0.5,
        0
      )
    let error = 0,
      power = 0

    for (let j = 0; j < n; j++) {
      const x = coordinate(j, n),
        beam = beamAt(x, head.height + optics.thickness, head, 0, 0)
      const expected =
        Math.hypot(...beam) ** 2 * Math.exp(-0.5 * optics.thickness)

      error = Math.max(
        error,
        Math.abs(field.intensity[l * n + j] - expected) / head.irradiance
      )
      power += (field.intensity[j] * optics.width) / n
    }

    expect(error).toBeLessThan(0.01)
    expect(
      power / (head.irradiance * optics.waist * Math.sqrt(Math.PI / 2))
    ).toBeCloseTo(1, 6)
  }

  expect(Math.abs(Math.sin(0.1) - 0.1) / 0.1).toBeLessThan(0.002)
})
it('checks solved reaction, developer travel and moving-window dose against independent limits', () => {
  const run = solveLithography(opticalDefaults, 'proof')
  const final = run.frames[optics.intervals]

  expect(Math.max(...final.dose)).toBeGreaterThan(0)
  for (let i = 0; i < final.dose.length; i++) {
    expect(final.concentration[i]).toBeCloseTo(
      Math.exp(-optics.sensitivity * final.dose[i]),
      10
    )
  }

  const front = developerArrival(Array(20).fill(0.2), 4, 4, 0.25, 0.1)

  expect(front[19]).toBeCloseTo(2, 10)
  expect(clearedIntervals(run.arrival, run.source.development)).toHaveLength(1)
  const moving = solveLithography(
    { ...opticalDefaults, velocity: 0.5, shutter: 0 },
    'dark'
  )

  expect(moving.frames[optics.intervals].dose.every((v) => v === 0)).toBe(true)
})

it('reuses retained numerical fields and rereads a reintroduced result', () => {
  const run = solveLithography(opticalDefaults, 'immutable')
  let ids = [run.id]
  const read = vi.fn(() => ({
    [PropertyFields.OPTICAL_RESULT]: structuredClone(run)
  }))
  const reader = opticalRunReader({
    getElementComputedData: read,

    getElementChildren: () => ({ elementIds: ids })
  } as unknown as Core)
  const first = reader()[0]

  expect(Object.isFrozen(first.frames[0].dose)).toBe(true)
  expect(reader()[0]).toBe(first)
  expect(read).toHaveBeenCalledTimes(1)
  ids = []
  expect(reader()).toEqual([])
  ids = [run.id]
  expect(reader()[0]).not.toBe(first)
  expect(read).toHaveBeenCalledTimes(2)
})

it('rejects incompatible stack units, inconsistent fields and impossible developer arrival', () => {
  const run = solveLithography(opticalDefaults, 'archive')

  expect(validOpticalRun(run)).toBe(true)
  expect(
    validOpticalRun({ ...run, stack: { ...run.stack, lengthUnit: 'nm' } })
  ).toBe(false)
  const broken = structuredClone(run)

  broken.frames[2].concentration[48] = 0
  expect(validOpticalRun(broken)).toBe(false)
  run.arrival[optics.columns * optics.layers] = 0
  expect(validOpticalRun(run)).toBe(false)
})
