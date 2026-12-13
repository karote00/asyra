import { it, expect, vi } from 'vitest'
import { baseProgram, catalog, processCatalog } from '../program/catalog'
import { compile, atTime, isProgram } from '../program/sequence'
import { processModel } from '../program/model'
import { defaultStudy, validStudy } from '../pattern/study'
import {
  enumerate,
  inspectTrial,
  rank,
  validStudyRun,
  verdict,
  type StudyRun
} from '../pattern/search'
import { sampleStage } from '../pattern/sample'
import { differences } from '../pattern/sensitivity'
import { StudyFields } from '../pattern/reuse'
import * as optics from '../pattern/image'
import {
  measurementHeader,
  resolveMeasurementMap
} from '../wafer/measurement-map'

function experiment() {
  return structuredClone({ ...defaultStudy, program: baseProgram })
}

it('compiles split baths, a coat and inspections with exact cumulative state and rejects impossible handoffs', () => {
  const source = experiment()
  const { steps } = source.program
  const [expose, develop, etch, rinse, strip] = steps
  const measure = { operation: 'measure@1', percent: 100 }

  source.program.steps = [
    { operation: 'coat@1', percent: 100 },
    expose,
    develop,
    { ...etch, percent: 40 },
    rinse,
    measure,
    { ...etch, percent: 60 },
    rinse,
    strip,
    measure
  ]
  const detail = inspectTrial(source, 0)

  const sample = (i: number, part: number) => {
    const t = detail.timeline
    const frame = atTime(
      t,
      t.boundaries[i] + (t.boundaries[i + 1] - t.boundaries[i]) * part
    )

    return sampleStage(
      detail,
      frame.step.phase,
      frame.fraction,
      0,
      frame.progress
    )
  }

  expect(sample(0, 0).resistUm(0)).toBe(0)
  expect(sample(0, 0.5).resistUm(0)).toBeCloseTo(0.4)
  expect(sample(1, 0).resistUm(0)).toBeCloseTo(0.8)
  expect(sample(3, 0.5).etch).toBeCloseTo(70)
  expect(sample(4, 0.6).etch).toBeCloseTo(140)
  expect(sample(5, 0.7).travel).toBeCloseTo(
    (detail.sites[0].travelNm * 140) / 60
  )
  expect(sample(6, 0.5).etch).toBeCloseTo(245)
  expect(sample(9, 1).resistUm(0)).toBe(0)
  expect(sample(9, 1).travel).toBeCloseTo((detail.sites[0].travelNm * 350) / 60)
  expect(detail.trial).toEqual(Array.from(enumerate(source))[0])
  expect(() =>
    compile(
      { ...source.program, steps: [develop, expose, etch, rinse] },
      source
    )
  ).toThrow(/Step 1/)
  expect(() =>
    compile(
      { ...source.program, steps: [expose, develop, etch, strip] },
      source
    )
  ).toThrow(/Rinse/)
  expect(() =>
    compile(
      { ...source.program, steps: [expose, develop, etch, rinse, strip, etch] },
      source
    )
  ).toThrow(/Step 6/)
  expect(() =>
    compile(source.program, { ...source, etchSeconds: [3601] })
  ).toThrow(/3,600/)
  expect(
    isProgram({ ...source.program, steps: [{ ...etch, percent: NaN }] })
  ).toBe(false)
})

it('resolves versioned local tools and solvers without loading code from projects or replacing missing versions', () => {
  const comparison = experiment()

  comparison.variationPercent = 0
  comparison.substrate.edgeRate = 100
  comparison.etchSeconds = [60]
  const reference = inspectTrial(comparison, 0)

  comparison.program.methods.solver = 'limited-rate@1'
  const limited = inspectTrial(comparison, 0, reference)

  expect(limited.distance).toBe(reference.distance)
  expect(reference.trial.openCells).toBeGreaterThan(0)
  expect(reference.trial).toMatchObject({ remainingNm: 400, lateralNm: 100 })
  expect(limited.trial).toMatchObject({ remainingNm: 415, lateralNm: 85 })
  const source = experiment()
  const p = source.program

  Object.assign(p.methods, {
    solver: 'limited-rate@1',
    material: 'dense-oxide@1',
    equipment: 'tilted-bath@1'
  })
  p.steps[2] = { operation: 'gentle-etch@1', percent: 80 }
  const detail = inspectTrial(source, 0)

  expect(detail.sites.find((s) => !s.x && !s.y)?.travelNm).toBeCloseTo(80)
  expect(detail.recipe.etch).toBeCloseTo(140)
  const pass = atTime(detail.timeline, 11.5)

  expect(pass.elapsedFraction).toBeCloseTo(0.5)
  expect(detail.time.etch).toBeCloseTo(280)
  expect(detail.trial.activeSeconds).toBeCloseTo(288)
  expect(detail.trial).toEqual(Array.from(enumerate(source))[0])
  const local = processCatalog([
    {
      key: 'own@3',
      title: 'Private',
      kind: 'solver',
      conditions: 'Synthetic constant',

      rate: () => 77
    }
  ])

  p.methods = { ...baseProgram.methods, solver: 'own@3' }
  expect(processModel(p, source.substrate, local).rate(0, 0)).toBe(77)
  const run: StudyRun = {
    id: 'private',
    source,
    outcome: 'cancelled',
    trials: [detail.trial]
  }

  expect(validStudyRun(JSON.parse(JSON.stringify(run)))).toBe(true)
  expect(() => inspectTrial(source, 0)).toThrow(/own@3/)
  expect(() => Array.from(enumerate(source))).toThrow(/own@3/)
  expect(
    validStudy({
      ...source,
      program: {
        ...p,

        execute: () => false
      }
    })
  ).toBe(false)
  expect(() => processCatalog(catalog.list('solver'))).toThrow(/duplicate/)
})

it('ranks only feasible recipes by measured targets and quantifies sampled sensitivity without rerunning fields', () => {
  const source = experiment(),
    fields = new StudyFields()
  const light = vi.spyOn(optics, 'imageField')

  try {
    const trials = Array.from(enumerate(source, fields))
    const run: StudyRun = { id: 'test', source, trials, outcome: 'complete' }

    for (const objective of [
      'width',
      'duration',
      'window',
      'lateral',
      'balanced'
    ] as const) {
      source.program.objective = objective
      const result = rank(run)
      const scores = trials.map((t) => {
        if (verdict(t, source) !== 'Within limits') {
          return Infinity
        }

        if (
          t.activeSeconds === undefined ||
          t.minWidthUm === null ||
          t.maxWidthUm === null
        ) {
          throw Error('Missing feasible candidate metrics')
        }

        if (objective === 'duration') {
          return t.activeSeconds
        }

        if (objective === 'balanced') {
          return (
            Math.max(
              Math.abs(t.minWidthUm - source.widthUm),
              Math.abs(t.maxWidthUm - source.widthUm)
            ) *
              1000 +
            t.activeSeconds / 3
          )
        }

        if (objective === 'window') {
          return t.maxWidthUm - t.minWidthUm
        }

        if (objective === 'lateral') {
          return t.lateralNm
        }

        return Math.max(
          Math.abs(t.maxWidthUm - source.widthUm),
          Math.abs(t.minWidthUm - source.widthUm)
        )
      })

      expect(Number.isFinite(Math.min(...scores))).toBe(true)
      expect(result.best).toBe(scores.indexOf(Math.min(...scores)))
    }

    const first = inspectTrial(source, 0)
    const later = inspectTrial(source, 1, first)

    expect(first.wafer).toBe(later.wafer)
    expect(first.intensity).toBe(later.intensity)
    expect(later.distance).toBe(first.distance)
    const rows = differences(run, 0)

    expect(rows.some((r) => r.lateralNm < 0)).toBe(true)
    expect(rank({ ...run, outcome: 'cancelled' }).best).toBeNull()
    source.program.methods.solver = 'limited-rate@1'
    const changed = Array.from(enumerate(source, fields))

    expect(changed[0].lateralNm).toBeLessThan(trials[0].lateralNm)
    const refreshed = inspectTrial(source, 1, later)

    expect(refreshed.wafer).not.toBe(later.wafer)
    expect(refreshed.distance).toBe(later.distance)
    expect(light).toHaveBeenCalledTimes(2)
    source.apertures = []
    expect(() => Array.from(enumerate(source, fields))).toThrow()
  } finally {
    light.mockRestore()
  }
})

it('fits only training data and reports signed errors and unknown evidence on independent observations', () => {
  const source = experiment()
  const program = source.program

  Object.assign(program.methods, {
    measurement: 'tabs@1',
    calibration: 'constant@1',
    validation: 'ten-nm@1'
  })
  expect(processModel(program, source.substrate).checks.accepted).toBeNull()
  expect(() => Array.from(enumerate(source))).toThrow(/reserved sites/)
  const tsv = [
    measurementHeader,
    'A,0,0,500,400,60,fit,',
    'A,24,0,500,400,60,fit,',
    'A,-24,0,500,400,60,fit,',
    'A,0,24,500,400,60,fit,',
    'A,0,-24,500,400,60,fit,',
    'B,0,0,500,415,60,fit,'
  ]
    .join('\n')
    .replaceAll(',', '\t')
  const csv = catalog.get('measurement', program.methods.measurement).toCsv(tsv)
  const measurementMap = { csv, holdoutWafer: 'B' }
  const { field } = resolveMeasurementMap(measurementMap, 100)

  source.substrate = {
    ...source.substrate,
    centerRate: field.centerRate,
    edgeRate: field.edgeRate,
    measurementMap
  }
  const first = processModel(program, source.substrate)
  const archived: StudyRun = {
    id: 'calibration',
    source: structuredClone(source),
    outcome: 'complete',
    trials: []
  }
  const capture = vi.fn((evidence: NonNullable<StudyRun['evidence']>) => {
    archived.evidence = evidence
  })

  archived.trials = Array.from(enumerate(source, new StudyFields(), capture))
  expect(capture).toHaveBeenCalledTimes(1)
  expect(validStudyRun(archived)).toBe(true)
  expect(archived.evidence?.checks.errors[0].residualNm).toBe(-15)
  const corrupt = structuredClone(archived)

  if (corrupt.evidence) {
    corrupt.evidence.checks.errors[0].residualNm = 0
  }

  expect(validStudyRun(corrupt)).toBe(false)

  expect(first.checks).toMatchObject({
    fitCount: 5,
    maxErrorNm: 15,
    accepted: false,
    errors: [{ residualNm: -15 }]
  })
  expect(verdict(inspectTrial(source, 0).trial, source)).toBe(
    'Outside validation limit'
  )
  measurementMap.csv = csv.replace('415,60', '395,60')
  const next = processModel(program, source.substrate)

  expect(next.checks.errors[0].residualNm).toBe(5)
  expect(next.checks.accepted).toBe(true)
  expect(next.rate(0, 0)).toBe(first.rate(0, 0))
  expect(archived.evidence?.checks.errors[0].residualNm).toBe(-15)
})
