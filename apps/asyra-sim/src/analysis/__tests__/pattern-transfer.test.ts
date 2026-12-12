import { expect, it } from 'vitest'
import { grid, sampleMask } from '../pattern/mask'
import {
  openingDistance,
  probeIndex,
  rateEnvelope,
  siliconWidth
} from '../pattern/material'
import {
  measurementHeader,
  resolveMeasurementMap
} from '../wafer/measurement-map'
import { validSubstrate, oxideRemaining } from '../wafer/process'
import { breakthrough } from '../pattern/image'

it('matches exposed square distances through corners, separated fronts and complete blockage', () => {
  const g = grid(64)
  const cells = [
    [2, 5],
    [11, 9],
    [32, 16],
    [33, 16],
    [26, 6],
    [48, 27],
    [63, 31]
  ]
  const arrival = new Float64Array(g.size).fill(10)

  expect(openingDistance(g, arrival, 9).every((d) => d === Infinity)).toBe(true)
  for (const [x, y] of cells) {
    arrival[y * g.columns + x] = 3
  }

  const distances = openingDistance(g, arrival, 3)
  let worst = 0

  for (let i = 0; i < g.size; i++) {
    const x = i % g.columns,
      y = Math.floor(i / g.columns)
    const expected = Math.min(
      ...cells.map(
        ([a, b]) =>
          Math.hypot(
            Math.max(0, Math.abs(x - a) - 0.5),
            Math.max(0, Math.abs(y - b) - 0.5)
          ) * g.pitch
      )
    )

    worst = Math.max(worst, Math.abs(expected - distances[i]))
  }

  expect(worst).toBeLessThan(1e-9)
  expect(openingDistance(g, arrival, 10).every((d) => d === 0)).toBe(true)
})

it('checks residual film, isotropic merging, clipping and held-out wafer measurements', () => {
  const g = grid(64)
  const mask = sampleMask(
    g,
    [-0.75, 0.75].map((x) => ({
      kind: 'rectangle',
      x,
      y: 0,
      width: 1,
      height: 1
    }))
  )
  const arrival = breakthrough(
    Float64Array.from(mask, (v) => v * 16),
    4
  )
  const distance = openingDistance(g, arrival, 5)
  const p = probeIndex(g, { x: -0.75, y: 0 })

  expect(distance[p]).toBe(0)
  expect(openingDistance(g, arrival, 0)[p]).toBe(Infinity)
  expect(siliconWidth(g, distance, p, 500, 499)).toBe(0)
  expect(siliconWidth(g, distance, p, 500, 500)).toBe(1)
  expect(siliconWidth(g, distance, p, 500, 600)).toBeGreaterThan(2.5)
  expect(siliconWidth(g, distance, p, 500, 5000)).toBeNull()
  expect(oxideRemaining(500, 500, 0.3)).toBeCloseTo(100, 9)

  const measurementMap = {
    holdoutWafer: 'B',
    csv: [
      measurementHeader,
      'A,0,0,500,400,60,fit,',
      'A,24,0,500,396,60,fit,',
      'A,-24,0,500,412,60,fit,',
      'A,0,24,500,408,60,fit,',
      'A,0,-24,500,400,60,fit,',
      'B,-24,24,500,422,60,check,79'
    ].join('\n')
  }
  const report = resolveMeasurementMap(measurementMap, 100)
  const substrate = {
    pitchMm: 10,
    oxideNm: 500,
    diameterMm: 100,
    rateSource: 'Fit A',
    centerRate: report.field.centerRate,
    edgeRate: report.field.edgeRate,
    measurementMap
  }

  expect(validSubstrate(substrate)).toBe(true)
  expect(validSubstrate({ ...substrate, centerRate: 1 })).toBe(false)
  const envelope = rateEnvelope(substrate, 10)

  expect(report.thickness.rms).toBeCloseTo(2, 8)
  for (const site of envelope.sites) {
    const x = site.x / 48,
      y = site.y / 48
    const rate = 100 - 16 * (x * x + y * y) + 16 * x - 8 * y

    expect(site.travelNm).toBeCloseTo(rate, 8)
    expect(envelope.minRate).toBeLessThanOrEqual(rate)
    expect(envelope.maxRate).toBeGreaterThanOrEqual(rate)
  }
})
