import {
  validStack,
  type StackDesign,
  type ContactStudy
} from '../stack/design'
import { isProgram } from '../program/sequence'
import { isPlainRecord } from '../../domain/records'
import type { ProcessProgram } from '../../extensions/process'
import { hasExactOwnKeys } from '../../domain/records'
import { inRange, opticalDefaults } from '../lithography/model'
import {
  defaultWafer,
  validSubstrate,
  waferExposureSeconds,
  type WaferSubstrate
} from '../wafer/process'
import {
  field,
  grid,
  insideField,
  validMask,
  type Aperture,
  type Point,
  type Resolution
} from './mask'
import { validIllumination, type Illumination } from './image'

export interface PatternStudy {
  stack?: StackDesign
  program?: ProcessProgram
  method: 'contact-pattern-v1'
  columns: Resolution
  apertures: Aperture[]
  substrate: WaferSubstrate
  sources: Illumination[]
  exposureSeconds: number[]
  developmentSeconds: number[]
  etchSeconds: number[]
  probe: Point
  widthUm: number
  toleranceUm: number
  lateralLimitNm: number
  variationPercent: number
}

export const defaultStudy: PatternStudy = {
  method: 'contact-pattern-v1',
  columns: 128,
  apertures: [-0.75, 0.75].map((x) => ({
    kind: 'rectangle',
    x,
    y: 0,
    width: 0.625,
    height: 2
  })),
  substrate: {
    diameterMm: defaultWafer.diameterMm,
    pitchMm: defaultWafer.pitchMm,
    oxideNm: defaultWafer.oxideNm,
    centerRate: defaultWafer.centerRate,
    edgeRate: 95,
    rateSource: defaultWafer.rateSource
  },
  sources: [
    { heads: structuredClone(opticalDefaults.heads), phase: 0, coherent: true }
  ],
  exposureSeconds: [3, 2, 4],
  developmentSeconds: [5, 3, 4],
  etchSeconds: [350, 300, 325],
  probe: { x: -0.625, y: 0 },
  widthUm: 0.875,
  toleranceUm: 0.25,
  lateralLimitNm: 600,
  variationPercent: 2
}

export function contactStudy(): ContactStudy {
  const study = structuredClone(defaultStudy)

  study.sources[0].coherent = false
  const locations = [-1, 1]

  return {
    ...study,
    apertures: locations.map((x) => ({
      kind: 'rectangle',
      x,
      y: 0,
      width: 0.625,
      height: 1.25
    })),
    probe: { x: -1, y: 0 },
    widthUm: 0.625,
    toleranceUm: 0.125,
    lateralLimitNm: 650,
    variationPercent: 6,
    exposureSeconds: [6, 5, 7],
    developmentSeconds: [5],
    etchSeconds: [160, 145, 180, 200],
    stack: {
      method: 'aligned-contact-v1',
      first: locations.map((x) => ({
        kind: 'rectangle',
        x,
        y: 0,
        width: 1.125,
        height: 2
      })),
      firstExposure: 6,
      firstDevelopment: 5,
      firstEtch: 345,
      consumedFraction: 0.44,
      films: [
        { material: 'Nitride', nm: 80, relativeRate: 0.5 },
        { material: 'Glass', nm: 180, relativeRate: 2 }
      ],
      offset: { x: 0, y: 0 },
      probes: [{ x: 1, y: 0.25 }],
      dosePercent: 8,
      distribution: 'centered'
    }
  }
}

function timings(value: unknown, min: number, max: number): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 1000 &&
    new Set(value).size === value.length &&
    Array.from(value).every((x) => inRange(x, min, max))
  )
}

function validSources(values: unknown): values is Illumination[] {
  if (!Array.isArray(values) || !values.length || values.length > 1000) {
    return false
  }

  const keys = new Set<string>()

  for (const source of values) {
    if (!validIllumination(source)) {
      return false
    }

    const key = [
      source.coherent,
      source.phase,
      ...source.heads.flatMap((h) => [h.x, h.height, h.angle, h.irradiance])
    ].join(',')

    if (keys.has(key)) {
      return false
    }

    keys.add(key)
  }

  return true
}

export function validStudy(value: unknown): value is PatternStudy {
  if (
    !isPlainRecord(value) ||
    !hasExactOwnKeys(value, [
      ...Object.keys(defaultStudy),
      ...(Object.hasOwn(value, 'stack') ? ['stack'] : []),
      ...(Object.hasOwn(value, 'program') ? ['program'] : [])
    ]) ||
    (Object.hasOwn(value, 'program') && !isProgram(value.program)) ||
    value.method !== defaultStudy.method ||
    (value.columns !== 64 && value.columns !== 128 && value.columns !== 256)
  ) {
    return false
  }

  const { pitch } = grid(value.columns)
  const substrate = value.substrate

  return (
    validMask(value.apertures, pitch) &&
    validSubstrate(substrate) &&
    hasExactOwnKeys(substrate, [
      ...Object.keys(defaultStudy.substrate),
      ...(Object.hasOwn(substrate, 'measurementMap') ? ['measurementMap'] : [])
    ]) &&
    hasExactOwnKeys(value.probe, ['x', 'y']) &&
    typeof value.probe.x === 'number' &&
    typeof value.probe.y === 'number' &&
    insideField(value.probe.x, value.probe.y) &&
    inRange(value.widthUm, 2 * pitch, field.width) &&
    inRange(value.toleranceUm, 2 * pitch, field.width) &&
    inRange(value.lateralLimitNm, 0, 60000) &&
    inRange(value.variationPercent, 0, 99) &&
    validSources(value.sources) &&
    timings(value.exposureSeconds, 0, 8) &&
    timings(value.developmentSeconds, 0, 12) &&
    timings(
      value.etchSeconds,
      waferExposureSeconds.min,
      waferExposureSeconds.max
    ) &&
    value.sources.length *
      value.exposureSeconds.length *
      value.developmentSeconds.length *
      value.etchSeconds.length <=
      1000 &&
    (!Object.hasOwn(value, 'stack') ||
      validStack(value.stack, value as unknown as PatternStudy, pitch))
  )
}

export function trialCount(study: PatternStudy) {
  return (
    study.sources.length *
    study.exposureSeconds.length *
    study.developmentSeconds.length *
    study.etchSeconds.length
  )
}

export function trialAt(study: PatternStudy, index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= trialCount(study)) {
    throw Error('Unknown candidate')
  }

  const take = (values: number[]) => {
    const value = values[index % values.length]

    index = Math.floor(index / values.length)

    return value
  }

  const etch = take(study.etchSeconds),
    development = take(study.developmentSeconds),
    exposure = take(study.exposureSeconds)

  return { source: study.sources[index], exposure, development, etch }
}
