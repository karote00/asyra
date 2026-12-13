import {
  lineMask,
  validTransfer,
  type OpticalTransfer
} from '../lithography/transfer'
import {
  resolveMeasurementMap,
  siteRate,
  validMapInput,
  type MeasurementMap
} from './measurement-map'
import type { RateField } from '../../extensions/process'
import { hasExactOwnKeys, isPlainRecord } from '../../domain/records'

/** Local mask coordinates are micrometres. Site centers are millimetres. Film and travel are nanometres. */
export interface MaskOpening {
  x: number
  y: number
  w: number
  h: number
}
export interface Witness {
  dieX: number
  dieY: number
  x: number
  y: number
  seconds: number
  remainingNm: number
}
export interface WaferRecipe {
  method: 'buffered-oxide-transfer-v1'
  opticalTransfer?: OpticalTransfer
  measurementMap?: MeasurementMap
  diameterMm: number
  pitchMm: number
  oxideNm: number
  centerRate: number
  edgeRate: number
  seconds: number
  rateSource: string
  mask: MaskOpening[]
}
export interface DieSite {
  x: number
  y: number
}
export interface EtchedDie extends DieSite {
  travelNm: number
}
export interface WaferRun {
  version: 1
  id: string
  source: WaferRecipe
  sites: EtchedDie[]
}
export const fieldWidth = 32,
  fieldHeight = 22
export const waferExposureSeconds = { min: 1, max: 3600 } as const

export const defaultWafer: WaferRecipe = {
  method: 'buffered-oxide-transfer-v1',
  diameterMm: 100,
  pitchMm: 10,
  oxideNm: 500,
  centerRate: 100,
  edgeRate: 75,
  seconds: 320,
  rateSource: 'Engineering assumption',
  mask: [
    { x: -10, y: -6, w: 3, h: 3 },
    { x: -4, y: -6, w: 3, h: 3 },
    { x: 2, y: -6, w: 3, h: 3 },
    { x: 8, y: -6, w: 3, h: 3 },
    { x: -10, y: 3, w: 11, h: 2 },
    { x: 4, y: 2, w: 3, h: 5 },
    { x: 7, y: 5, w: 4, h: 2 }
  ]
}

const within = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

export function validOpening(o: unknown): o is MaskOpening {
  return (
    hasExactOwnKeys(o, ['x', 'y', 'w', 'h']) &&
    within(o.x, -fieldWidth / 2, fieldWidth / 2) &&
    within(o.y, -fieldHeight / 2, fieldHeight / 2) &&
    within(o.w, 0.05, fieldWidth / 2 - o.x) &&
    within(o.h, 0.05, fieldHeight / 2 - o.y)
  )
}

function validMeasurementField(
  input: unknown,
  diameter: number,
  center: number,
  edge: number
) {
  if (!validMapInput(input)) {
    return false
  }

  try {
    const { field } = resolveMeasurementMap(input, diameter)

    return field.centerRate === center && field.edgeRate === edge
  } catch {
    return false
  }
}

function sameOpening(a: MaskOpening, b: MaskOpening) {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
}

export type WaferSubstrate = Omit<
  WaferRecipe,
  'method' | 'mask' | 'seconds' | 'opticalTransfer'
>

export function validSubstrate(r: unknown): r is WaferSubstrate {
  return (
    isPlainRecord(r) &&
    typeof r.diameterMm === 'number' &&
    [100, 150, 200, 300].includes(r.diameterMm) &&
    within(r.pitchMm, 5, 20) &&
    within(r.oxideNm, 20, 3000) &&
    within(r.centerRate, 1, 1000) &&
    within(r.edgeRate, 1, 1000) &&
    typeof r.rateSource === 'string' &&
    r.rateSource.trim().length > 0 &&
    r.rateSource.length <= 180 &&
    (!Object.hasOwn(r, 'measurementMap') ||
      validMeasurementField(
        r.measurementMap,
        r.diameterMm,
        r.centerRate,
        r.edgeRate
      ))
  )
}

export function validRecipe(r: unknown): r is WaferRecipe {
  const mapped = isPlainRecord(r) && Object.hasOwn(r, 'measurementMap')

  const linked = isPlainRecord(r) && Object.hasOwn(r, 'opticalTransfer')

  return (
    hasExactOwnKeys(r, [
      ...Object.keys(defaultWafer),
      ...(mapped ? ['measurementMap'] : []),
      ...(linked ? ['opticalTransfer'] : [])
    ]) &&
    r.method === defaultWafer.method &&
    within(r.seconds, waferExposureSeconds.min, waferExposureSeconds.max) &&
    Array.isArray(r.mask) &&
    r.mask.length >= 1 &&
    r.mask.length <= 32 &&
    r.mask.every(validOpening) &&
    (!linked ||
      (validTransfer(r.opticalTransfer) &&
        r.mask.length === 1 &&
        sameOpening(r.mask[0], lineMask(r.opticalTransfer)))) &&
    validSubstrate(r)
  )
}

export function waferSites(r: WaferSubstrate): DieSite[] {
  const radius = r.diameterMm / 2 - 2,
    half = r.pitchMm / 2,
    extent = Math.floor(radius / r.pitchMm)
  const sites: DieSite[] = []

  for (let row = -extent; row <= extent; row++) {
    for (let col = -extent; col <= extent; col++) {
      const x = col * r.pitchMm,
        y = row * r.pitchMm

      if (Math.hypot(Math.abs(x) + half, Math.abs(y) + half) <= radius) {
        sites.push({ x, y })
      }
    }
  }

  return sites
}

function recipeField(r: WaferSubstrate): RateField {
  return r.measurementMap
    ? resolveMeasurementMap(r.measurementMap, r.diameterMm).field
    : { centerRate: r.centerRate, edgeRate: r.edgeRate, xSlope: 0, ySlope: 0 }
}

function travel(
  r: WaferSubstrate & { seconds: number },
  s: DieSite,
  field: RateField
) {
  return (siteRate(field, s.x, s.y, r.diameterMm / 2 - 2) * r.seconds) / 60
}

export function waferTravelField(
  recipe: WaferSubstrate & { seconds: number }
): EtchedDie[] {
  const field = recipeField(recipe)

  return waferSites(recipe).map((site) => ({
    ...site,
    travelNm: travel(recipe, site, field)
  }))
}

export function solveWafer(source: WaferRecipe, id: string): WaferRun {
  if (!validRecipe(source)) {
    throw new Error('Invalid wafer, mask or process settings')
  }

  const recipe = structuredClone(source)

  return {
    version: 1,
    id,
    source: recipe,
    sites: waferTravelField(recipe)
  }
}

export function validWaferRun(v: unknown): v is WaferRun {
  if (
    !hasExactOwnKeys(v, ['version', 'id', 'source', 'sites']) ||
    v.version !== 1 ||
    typeof v.id !== 'string' ||
    !v.id.length ||
    v.id.length > 128 ||
    !validRecipe(v.source) ||
    !Array.isArray(v.sites) ||
    v.sites.length > 3000
  ) {
    return false
  }

  const recipe = v.source,
    field = recipeField(recipe),
    sites = waferSites(recipe)

  return (
    sites.length === v.sites.length &&
    v.sites.every(
      (s, i) =>
        hasExactOwnKeys(s, ['x', 'y', 'travelNm']) &&
        s.x === sites[i].x &&
        s.y === sites[i].y &&
        within(s.travelNm, 0, 60000) &&
        Math.abs(s.travelNm - travel(recipe, sites[i], field)) <= 1e-9
    )
  )
}

/** Distance to a union preserves corners, overlap and disconnected openings. */
export function maskDistance(
  mask: readonly MaskOpening[],
  x: number,
  y: number
) {
  let squared = Infinity

  for (const r of mask) {
    const dx = Math.max(r.x - x, 0, x - r.x - r.w),
      dy = Math.max(r.y - y, 0, y - r.y - r.h)

    squared = Math.min(squared, dx * dx + dy * dy)
  }

  return Math.sqrt(squared)
}

export function siteTravel(site: EtchedDie, fraction: number) {
  return site.travelNm * fraction
}

export function oxideRemaining(
  thicknessNm: number,
  travelNm: number,
  distanceUm: number
) {
  const lateral = 1000 * distanceUm

  if (lateral >= travelNm) {
    return thicknessNm
  }

  return Math.max(
    0,
    thicknessNm - Math.sqrt((travelNm - lateral) * (travelNm + lateral))
  )
}

/** At a mask edge, the ideal isotropic front travels one radius laterally per side. */
export function etchTimeWindow(
  recipe: WaferRecipe,
  slowestTravelNm: number,
  fastestTravelNm: number,
  lateralLimitNm: number | null,
  variationPercent: number
) {
  if (
    !Number.isFinite(variationPercent) ||
    variationPercent < 0 ||
    variationPercent >= 100 ||
    (lateralLimitNm !== null &&
      (!Number.isFinite(lateralLimitNm) || lateralLimitNm < 0))
  ) {
    return null
  }

  const variation = variationPercent / 100
  const slowest = slowestTravelNm * (1 - variation)
  const fastest = fastestTravelNm * (1 + variation)
  const clearance = (recipe.oxideNm * recipe.seconds) / slowest
  const lateral =
    lateralLimitNm === null
      ? waferExposureSeconds.max
      : Math.min(
          waferExposureSeconds.max,
          (lateralLimitNm / fastest) * recipe.seconds
        )
  // Preserve inclusive integer endpoints after floating-point rate conversion.
  const earliest = Math.max(
    waferExposureSeconds.min,
    Math.ceil(clearance - 4 * Number.EPSILON * clearance)
  )
  const latest = Math.floor(lateral + 4 * Number.EPSILON * lateral)

  return {
    earliest,
    latest,
    feasible: earliest <= latest,
    worstRemainingNm: oxideRemaining(recipe.oxideNm, slowest, 0),
    worstLateralNm: fastest
  }
}

export function compareWitness(run: WaferRun, w: Witness) {
  const site = run.sites.find((s) => s.x === w.dieX && s.y === w.dieY)

  if (
    !site ||
    !within(w.x, -fieldWidth / 2, fieldWidth / 2) ||
    !within(w.y, -fieldHeight / 2, fieldHeight / 2) ||
    !within(w.seconds, 0, run.source.seconds) ||
    !within(w.remainingNm, 0, 10000)
  ) {
    throw new Error('Witness is outside the wafer, mask field or run interval')
  }

  const predictedNm = oxideRemaining(
    run.source.oxideNm,
    siteTravel(site, w.seconds / run.source.seconds),
    maskDistance(run.source.mask, w.x, w.y)
  )

  return { predictedNm, residualNm: predictedNm - w.remainingNm }
}

export interface BlanketCoupon {
  radiusMm: number
  beforeNm: number
  afterNm: number
  seconds: number
}

/** Fit v(r) = a + b(r/R)^2 using two independent blanket-oxide losses before breakthrough. */
export function fitWaferRates(
  recipe: WaferRecipe,
  reference: string,
  coupons: readonly BlanketCoupon[]
) {
  const radius = recipe.diameterMm / 2 - 2

  if (!reference.trim() || coupons.length !== 2) {
    throw new Error('Provide a measurement reference and two blanket coupons.')
  }

  const samples = coupons.map((c) => {
    if (
      !within(c.radiusMm, 0, radius) ||
      !within(c.seconds, 0.001, 86400) ||
      !within(c.beforeNm, 0.001, 10000) ||
      !within(c.afterNm, 0.001, c.beforeNm) ||
      c.beforeNm === c.afterNm
    ) {
      throw new Error(
        'Each coupon needs a positive, partial thickness loss and a valid wafer radius.'
      )
    }

    return {
      rho: (c.radiusMm / radius) ** 2,
      rate: (60 * (c.beforeNm - c.afterNm)) / c.seconds
    }
  })
  const [first, second] = samples

  if (first.rho === second.rho) {
    throw new Error('Use two different radial positions.')
  }

  const slope = (second.rate - first.rate) / (second.rho - first.rho)
  const centerRate = first.rate - slope * first.rho
  const fit = {
    centerRate,
    edgeRate: centerRate + slope,
    rateSource: `${reference.trim()} - R=${radius} mm - r,before,after,t: ${coupons.map((c) => [c.radiusMm, c.beforeNm, c.afterNm, c.seconds].join(',')).join(' - ')}`
  }

  const fittedRecipe = { ...recipe, ...fit }

  delete fittedRecipe.measurementMap
  if (!validRecipe(fittedRecipe)) {
    throw new Error(
      'Fit is outside the supported rate range or the reference is too long.'
    )
  }

  return fit
}

/** The run contains the exact continuous field, including corners between samples on a display grid. */
export function waferMaterialState(run: WaferRun) {
  return {
    format: 'wafer-material-state',
    version: 1,
    stage: 'after-strip',
    substrate: 'Si',
    film: 'SiO2',
    resistNm: 0,
    units: { die: 'mm', mask: 'um', film: 'nm', time: 's' },
    surfaceModel: 'isotropic-distance-to-mask-union-v1',
    run
  }
}
