import type { Core } from '@asyra/core'
import { PropertyFields } from '../../constants'
import { waferRunReader } from '../../common-apis/wafer'
import { WaferRunner } from '../wafer/runner'
import { expect, it, vi } from 'vitest'
import {
  defaultWafer,
  fitWaferRates,
  etchTimeWindow,
  waferMaterialState,
  solveWafer,
  validWaferRun,
  oxideRemaining,
  maskDistance,
  compareWitness,
  validRecipe,
  siteTravel,
  waferSites
} from '../wafer/process'

it('W01 transfers an editable mask across complete wafer dies and resolves depth, corners and silicon stop', () => {
  const recipe = {
    ...defaultWafer,
    oxideNm: 500,
    centerRate: 100,
    edgeRate: 50,
    seconds: 330,
    mask: [{ x: -2, y: -2, w: 4, h: 4 }]
  }
  const run = solveWafer(recipe, 'run')
  const center = run.sites.find((s) => s.x === 0 && s.y === 0)

  if (!center) {
    throw Error('Missing central die')
  }

  expect(center.travelNm).toBe(550)
  expect(oxideRemaining(recipe.oxideNm, siteTravel(center, 0), 0)).toBe(500)
  expect(oxideRemaining(500, center.travelNm, 0)).toBe(0)
  expect(
    oxideRemaining(500, center.travelNm, maskDistance(recipe.mask, 2.3, 2.4))
  ).toBeCloseTo(500 - Math.sqrt(550 ** 2 - 500 ** 2), 8)
  expect(
    oxideRemaining(500, center.travelNm, maskDistance(recipe.mask, 5, 0))
  ).toBe(500)
  expect(maskDistance(recipe.mask, 3, 3)).toBeCloseTo(Math.SQRT2, 12)
  expect(run.sites.some((s) => s.travelNm < 500)).toBe(true)
  expect(
    run.sites.every(
      (s) =>
        Math.hypot(
          Math.abs(s.x) + recipe.pitchMm / 2,
          Math.abs(s.y) + recipe.pitchMm / 2
        ) <=
        recipe.diameterMm / 2 - 2
    )
  ).toBe(true)
  expect(waferSites({ ...recipe, diameterMm: 150 }).length).toBeGreaterThan(
    run.sites.length
  )
  expect(validRecipe({ ...recipe, mask: [] })).toBe(false)
})
it('W02 rejects corrupt process evidence and compares independent thickness witnesses', () => {
  const run = solveWafer(defaultWafer, 'retained'),
    site = run.sites[0]

  expect(validWaferRun(run)).toBe(true)
  expect(validWaferRun({ ...run, sites: run.sites.slice(1) })).toBe(false)
  expect(
    validWaferRun({
      ...run,
      sites: [{ ...site, travelNm: site.travelNm + 1 }, ...run.sites.slice(1)]
    })
  ).toBe(false)
  const value = compareWitness(run, {
    dieX: site.x,
    dieY: site.y,
    x: 12,
    y: 8,
    seconds: 0,
    remainingNm: defaultWafer.oxideNm - 5
  })

  expect(value).toEqual({ predictedNm: defaultWafer.oxideNm, residualNm: 5 })
})

it('derives radial rates only from uncleared calibration coupons and preserves independent holdouts', () => {
  const fit = fitWaferRates(defaultWafer, 'lot A', [
    { radiusMm: 0, beforeNm: 500, afterNm: 300, seconds: 120 },
    { radiusMm: 24, beforeNm: 500, afterNm: 310, seconds: 120 }
  ])

  expect(fit.centerRate).toBe(100)
  expect(fit.edgeRate).toBe(80)
  expect(fit.rateSource).toContain('lot A')
  expect(fit.rateSource).toContain('24,500,310,120')
  expect(() =>
    fitWaferRates(defaultWafer, 'lot A', [
      { radiusMm: 0, beforeNm: 500, afterNm: 0, seconds: 120 },
      { radiusMm: 24, beforeNm: 500, afterNm: 310, seconds: 120 }
    ])
  ).toThrow()
  const run = solveWafer({ ...defaultWafer, ...fit }, 'fit')
  const state = waferMaterialState(run)
  const restored = JSON.parse(JSON.stringify(state))

  expect(restored.stage).toBe('after-strip')
  expect(restored.resistNm).toBe(0)
  expect(validWaferRun(restored.run)).toBe(true)
  expect(
    compareWitness(restored.run, {
      dieX: 0,
      dieY: 0,
      x: -9,
      y: -5,
      seconds: 60,
      remainingNm: 397
    })
  ).toEqual({ predictedNm: 400, residualNm: 3 })
})

it('retires each wafer worker once and ignores delayed replies across cancellation and disposal', async () => {
  const workers: Worker[] = []
  const runner = new WaferRunner(() => {
    const worker = {
      postMessage: vi.fn(),
      terminate: vi.fn()
    } as unknown as Worker

    workers.push(worker)

    return worker
  })
  const first = new AbortController()
  const aborted = runner.run(defaultWafer, first.signal)
  const delayed = workers[0].onmessage

  if (!delayed) {
    throw new Error('Worker listener missing')
  }

  first.abort()
  await expect(aborted).rejects.toThrow('cancelled')
  const second = runner.run(defaultWafer, new AbortController().signal)

  delayed.call(workers[0], new MessageEvent('message', { data: {} }))
  expect(runner.running).toBe(true)
  expect(workers[0].terminate).toHaveBeenCalledTimes(1)
  runner.dispose()
  await expect(second).rejects.toThrow('cancelled')
  expect(workers[1].terminate).toHaveBeenCalledTimes(1)
  await expect(
    runner.run(defaultWafer, new AbortController().signal)
  ).rejects.toThrow('unavailable')
})

it('reuses immutable die fields across reads and invalidates a removed run', () => {
  const ids = ['one']
  const read = vi.fn((id: string) => ({
    [PropertyFields.WAFER_RESULT]: solveWafer(defaultWafer, id)
  }))
  const core = {
    getElementChildren: () => ({ elementIds: ids }),

    getElementComputedData: read
  } as unknown as Core
  const results = waferRunReader(core)
  const first = results()[0]

  expect(results()[0]).toBe(first)
  expect(Object.isFrozen(first.sites[0])).toBe(true)
  expect(Object.isFrozen(first.source.mask[0])).toBe(true)
  ids.push('two')
  expect(results()).toHaveLength(2)
  expect(read).toHaveBeenCalledTimes(2)
  ids.pop()
  results()
  ids.push('two')
  results()
  expect(read).toHaveBeenCalledTimes(3)
})

it('merges opposing lateral fronts in an oxide bridge and preserves the film outside their reach', () => {
  const recipe = {
    ...defaultWafer,
    oxideNm: 500,
    centerRate: 150,
    edgeRate: 150,
    seconds: 300,
    mask: [
      { x: -2, y: -1, w: 1.5, h: 2 },
      { x: 0.5, y: -1, w: 1.5, h: 2 }
    ]
  }
  const run = solveWafer(recipe, 'bridge')

  const witness = (x: number, y: number, seconds: number) =>
    compareWitness(run, { dieX: 0, dieY: 0, x, y, seconds, remainingNm: 0 })
      .predictedNm

  expect(witness(0, 0, 200)).toBe(500)
  expect(witness(0, 0, 240)).toBeCloseTo(
    500 - Math.sqrt(600 ** 2 - 500 ** 2),
    8
  )
  expect(witness(0, 0, 300)).toBe(0)
  expect(witness(0, 2, 300)).toBe(500)
  expect(witness(0, 1.4, 300)).toBeCloseTo(
    500 - Math.sqrt(750 ** 2 - 500 ** 2 - 400 ** 2),
    8
  )
})

it('matches exhaustive whole-second wafer screening for nominal and bounded rates', () => {
  for (const [centerRate, edgeRate, oxideNm] of [
    [100, 75, 500],
    [65, 130, 240],
    [60, 60, 500],
    [1, 1, 3000],
    [1000, 1000, 20]
  ]) {
    const recipe = {
      ...defaultWafer,
      centerRate,
      edgeRate,
      oxideNm,
      seconds: 137
    }
    const sites = solveWafer(recipe, 'screen').sites
    const travel = sites.map((s) => s.travelNm)

    for (const [limit, variation] of [
      [650, 0],
      [650, 2],
      [650, 5],
      [500, 0],
      [0, 0],
      [3000, 0]
    ]) {
      const actual = etchTimeWindow(
        recipe,
        Math.min(...travel),
        Math.max(...travel),
        limit,
        variation
      )
      const passing: number[] = []

      for (let t = 1; t <= 3600; t++) {
        if (
          sites.every((site) => {
            const nominal = (site.travelNm * t) / recipe.seconds

            return (
              nominal * (1 - variation / 100) >= oxideNm - 1e-9 &&
              nominal * (1 + variation / 100) <= limit + 1e-9
            )
          })
        ) {
          passing.push(t)
        }
      }

      expect(actual?.feasible).toBe(Boolean(passing.length))
      if (passing.length) {
        expect([actual?.earliest, actual?.latest]).toEqual([
          passing[0],
          passing.at(-1)
        ])
      }
    }
  }

  expect(etchTimeWindow(defaultWafer, 400, 500, -1, 0)).toBeNull()
  expect(etchTimeWindow(defaultWafer, 400, 500, 650, 100)).toBeNull()
})
