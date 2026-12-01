import * as csvReader from '../../domain/csv'
import { expect, it, vi } from 'vitest'
import {
  measurementHeader,
  resolveMeasurementMap
} from '../wafer/measurement-map'
import {
  defaultWafer,
  solveWafer,
  validRecipe,
  validWaferRun,
  waferTravelField
} from '../wafer/process'

const fit = [
  'A,0,0,500,400,60,fit,',
  'A,24,0,500,396,60,fit,',
  'A,-24,0,500,412,60,fit,',
  'A,0,24,500,408,60,fit,',
  'A,0,-24,500,400,60,fit,'
]
const check = ['B,-24,24,500,422,60,fit,79', 'B,24,-24,500,394,60,check,106']
const map = {
  csv: [measurementHeader, ...fit, ...check].join('\n'),
  holdoutWafer: 'B'
}

it('fits directional rates independently of reserved measurements and propagates them to wafer evidence', () => {
  const report = resolveMeasurementMap(map, 100)

  expect(report.fitCount).toBe(5)
  expect(report.field.centerRate).toBeCloseTo(100, 9)
  expect(report.field.edgeRate).toBeCloseTo(84, 9)
  expect(report.field.xSlope).toBeCloseTo(16, 9)
  expect(report.field.ySlope).toBeCloseTo(-8, 9)
  expect(report.checks.map((p) => p.predictedNm)).toEqual([420, 396])
  expect(report.radialThickness?.rms).toBeCloseTo(14)
  expect(report.thickness.rms).toBeCloseTo(2)
  expect(report.thickness.bias).toBeCloseTo(0)
  expect(report.lateral?.bias).toBeCloseTo(-0.5)
  expect(report.lateral?.rms).toBeCloseTo(Math.sqrt(2.5))
  const independent = resolveMeasurementMap(
    { ...map, csv: map.csv.replace('422,60', '410,60') },
    100
  )

  expect(independent.field).toEqual(report.field)
  expect(independent.thickness.rms).toBeGreaterThan(7)
  const recipe = {
    ...defaultWafer,
    centerRate: report.field.centerRate,
    edgeRate: report.field.edgeRate,
    measurementMap: map,
    seconds: 60
  }
  const run = solveWafer(recipe, 'measured')

  const at = (x: number, y: number) =>
    run.sites.find((s) => s.x === x && s.y === y)?.travelNm ?? NaN

  expect(at(20, -20) - at(-20, 20)).toBeCloseTo(20)
  expect(validWaferRun(run)).toBe(true)
  expect(waferTravelField(recipe)).toEqual(run.sites)
  expect(validRecipe({ ...recipe, centerRate: 101 })).toBe(false)
  run.sites[0].travelNm += 0.1
  expect(validWaferRun(run)).toBe(false)
})

it('rejects leakage, unidentifiable fits, unsupported rates and malformed measurements', () => {
  const study = (rows: string[], holdoutWafer = '') =>
    resolveMeasurementMap(
      { csv: [measurementHeader, ...rows].join('\n'), holdoutWafer },
      100
    )

  const point = 'B,24,-24,500,394,60,check,'

  expect(() => study([...fit, 'A,0,0,500,390,60,check,'])).toThrow(/duplicate/i)
  expect(() => study([...fit, point], 'absent')).toThrow(/wafer/i)
  expect(() => study(fit)).toThrow(/check/i)
  expect(() => study([...fit.slice(0, 3), point])).toThrow(/four/i)
  expect(() =>
    study([...fit.slice(0, 3), 'A,12,0,500,401,60,fit,', point])
  ).toThrow(/independent/i)
  for (const row of [
    'A,0,12,500,0,60,fit,',
    'B,49,0,500,430,60,check,',
    'B,24,-24,500,,60,check,',
    'A,0,12,500,499,0,check,',
    'B,20,20,500,499,60,check,-1'
  ]) {
    expect(() => study([...fit, row, point])).toThrow()
  }

  expect(() =>
    study([...fit.map((s) => s.replace('500,412', '500,490')), point])
  ).toThrow(/rate/i)
  const cleared = study([...fit, 'C,0,0,100,0,120,check,'])

  expect(cleared.checks[0].predictedNm).toBe(0)
  expect(cleared.lateral).toBeNull()
  expect(study([...fit, point]).field.centerRate).toBeCloseTo(100)
  expect(resolveMeasurementMap({ ...map }, 100)).toBe(
    resolveMeasurementMap(map, 100)
  )
})

it('reuses the fit for cloned sources and recomputes after a split, geometry or CSV change', () => {
  const parse = vi.spyOn(csvReader, 'parseCsv')

  try {
    const source = { ...map, csv: map.csv.replaceAll('A,', '"fit, A",') }
    const report = resolveMeasurementMap(source, 100)
    const recipe = {
      ...defaultWafer,
      centerRate: report.field.centerRate,
      edgeRate: report.field.edgeRate,
      measurementMap: source
    }

    expect(validWaferRun(solveWafer(recipe, 'reuse'))).toBe(true)
    expect(resolveMeasurementMap(structuredClone(source), 100)).toBe(report)
    expect(parse).toHaveBeenCalledTimes(1)
    resolveMeasurementMap(source, 150)
    resolveMeasurementMap({ ...source, holdoutWafer: '' }, 150)
    resolveMeasurementMap({ ...source, csv: source.csv + '\r\n' }, 150)
    expect(parse).toHaveBeenCalledTimes(4)
  } finally {
    parse.mockRestore()
  }
})

it('compares lateral and oxide evidence separately and tolerates noise in a reserved measurement', () => {
  const source = {
    csv: [
      measurementHeader.replace(',side_etch_nm', ''),
      ...fit.map((s) => s.slice(0, -1)),
      'A,12,-12,500,505,10,check'
    ].join('\r\n'),
    holdoutWafer: ''
  }
  const report = resolveMeasurementMap(source, 100)

  expect(report.lateral).toBeNull()
  expect(report.checks[0].residualNm).toBeLessThan(-5)
  expect(report.checks[0].wafer).toBe('A')
})

it('accepts supported endpoint rates and resolves a full 300 mm wafer from a bounded map', () => {
  for (const rate of [1, 1000]) {
    const rows = fit.map((row) =>
      row.replace(/500,\d+,60/, `2000,${2000 - rate},60`)
    )
    const report = resolveMeasurementMap(
      {
        csv: [measurementHeader, ...rows, ...check].join('\n'),
        holdoutWafer: 'B'
      },
      100
    )

    expect(report.field.centerRate).toBeCloseTo(rate, 9)
    const recipe = {
      ...defaultWafer,
      seconds: 3600,
      centerRate: report.field.centerRate,
      edgeRate: report.field.edgeRate,
      measurementMap: {
        csv: [measurementHeader, ...rows, ...check].join('\n'),
        holdoutWafer: 'B'
      }
    }

    expect(validWaferRun(solveWafer(recipe, 'boundary'))).toBe(true)
  }

  const recipe = { ...defaultWafer, diameterMm: 300, pitchMm: 5 }
  const sites = waferTravelField(recipe)
  const rows = sites.flatMap(({ x, y }) => {
    const rate =
      100 + (12 * x - 7 * y) / 148 - (14 * (x * x + y * y)) / (148 * 148)

    return ['A', 'B'].map((wafer) =>
      [wafer, x, y, 500, 500 - rate, 60, 'fit', ''].join(',')
    )
  })
  const source = {
    csv: [measurementHeader, ...rows].join('\n'),
    holdoutWafer: 'B'
  }
  const report = resolveMeasurementMap(source, 300)

  expect(report.fitCount).toBeGreaterThan(2500)
  expect(report.checks).toHaveLength(sites.length)
  expect(report.thickness.maxAbs).toBeLessThan(1e-8)
  expect(report.radialThickness?.rms).toBeGreaterThan(5)
})
