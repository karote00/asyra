import type { RateField } from '../../extensions/process'
import { parseCsv } from '../../domain/csv'
import { hasExactOwnKeys } from '../../domain/records'

export interface MeasurementMap {
  csv: string
  holdoutWafer: string
}

export const measurementHeader =
  'wafer,x_mm,y_mm,before_nm,after_nm,seconds,use,side_etch_nm'
export const measurementByteLimit = 1024 * 1024

export function validMapInput(input: unknown): input is MeasurementMap {
  return (
    hasExactOwnKeys(input, ['csv', 'holdoutWafer']) &&
    typeof input.csv === 'string' &&
    input.csv.length <= measurementByteLimit &&
    typeof input.holdoutWafer === 'string' &&
    input.holdoutWafer.length <= 80
  )
}

function readMeasurements(input: MeasurementMap, radius: number) {
  if (
    !validMapInput(input) ||
    new TextEncoder().encode(input.csv).length > measurementByteLimit
  ) {
    throw new Error('Use a measurement CSV of at most 1 MiB.')
  }

  const [header, ...rows] = parseCsv(input.csv.trim(), 8192, 8, 'measurement')
  const columns = measurementHeader.split(',')
  const indices = columns.map((c) => header?.cells.indexOf(c) ?? -1)

  if (
    indices.slice(0, 7).includes(-1) ||
    header.cells.length !== indices.filter((i) => i >= 0).length
  ) {
    throw new Error(
      'Use the measurement template headers. The side_etch_nm column is optional.'
    )
  }

  const seen = new Set<string>()

  return rows.map(({ cells, line }) => {
    const [wafer, xText, yText, before, after, time, role, lateral] =
      indices.map((i) => cells[i] ?? '')

    const numeric = (s: string) =>
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)
        ? Number(s)
        : NaN

    const [x, y, beforeNm, afterNm, seconds] = [
      xText,
      yText,
      before,
      after,
      time
    ].map(numeric)
    const sideNm = lateral === '' ? null : numeric(lateral)

    if (
      cells.length !== header.cells.length ||
      !wafer ||
      wafer.length > 80 ||
      (role !== 'fit' && role !== 'check') ||
      ![x, y, beforeNm, afterNm, seconds].every(Number.isFinite) ||
      Math.hypot(x, y) > radius ||
      beforeNm <= 0 ||
      beforeNm > 10000 ||
      afterNm < 0 ||
      afterNm > 10000 ||
      seconds <= 0 ||
      seconds > 86400 ||
      (sideNm !== null && (!Number.isFinite(sideNm) || sideNm < 0))
    ) {
      throw new Error(
        `Invalid measurement on line ${line}. Check coordinates, film thicknesses, time and use.`
      )
    }

    const key = JSON.stringify([wafer, x, y])

    if (seen.has(key)) {
      throw new Error(`Duplicate wafer and position on line ${line}.`)
    }

    seen.add(key)
    const reserved = role === 'check' || wafer === input.holdoutWafer

    if (!reserved && (afterNm === 0 || afterNm >= beforeNm)) {
      throw new Error(
        `Fit line ${line} requires a partial oxide loss with oxide remaining.`
      )
    }

    return { wafer, x, y, beforeNm, afterNm, seconds, sideNm, reserved }
  })
}

type Sample = ReturnType<typeof readMeasurements>[number]

/** Evaluate the same spatial field for measurement coordinates and printable dies. */
export function siteRate(
  field: RateField,
  x: number,
  y: number,
  radius: number
) {
  return (
    field.centerRate +
    (field.edgeRate - field.centerRate) *
      ((x * x + y * y) / (radius * radius)) +
    (field.xSlope * x + field.ySlope * y) / radius
  )
}

function fitField(samples: Sample[], radius: number) {
  if (samples.length < 4) {
    throw new Error('Use at least four independent fit positions.')
  }

  // Four normalized basis columns, reorthogonalized QR for the least-squares fit.
  const basis = [
    samples.map(() => 1),
    samples.map((s) => (s.x * s.x + s.y * s.y) / (radius * radius)),
    samples.map((s) => s.x / radius),
    samples.map((s) => s.y / radius)
  ]
  const b = samples.map((s) => (60 * (s.beforeNm - s.afterNm)) / s.seconds)
  const triangular = basis.map(() => [0, 0, 0, 0])

  const dot = (a: number[], b: number[]) =>
    a.reduce((sum, v, i) => sum + v * b[i], 0)

  const coefficients: number[] = []

  for (let j = 0; j < 4; j++) {
    const v = basis[j]

    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < j; k++) {
        const projection = dot(basis[k], v)

        triangular[k][j] += projection
        for (let i = 0; i < v.length; i++) {
          v[i] -= projection * basis[k][i]
        }
      }
    }

    const norm = Math.sqrt(dot(v, v))

    if (norm <= 1e-8 * Math.sqrt(samples.length)) {
      throw new Error(
        'Fit positions must cover independent radii and both coordinate directions.'
      )
    }

    triangular[j][j] = norm
    for (let i = 0; i < v.length; i++) {
      v[i] /= norm
    }

    coefficients[j] = dot(v, b)
  }

  // The leading QR block already contains the radial-only least-squares fit.
  const radialSlope = coefficients[1] / triangular[1][1]
  const intercept =
    (coefficients[0] - triangular[0][1] * radialSlope) / triangular[0][0]
  const baseline = {
    centerRate: intercept,
    edgeRate: intercept + radialSlope,
    xSlope: 0,
    ySlope: 0
  }

  for (let j = 3; j >= 0; j--) {
    for (let k = j + 1; k < 4; k++) {
      coefficients[j] -= triangular[j][k] * coefficients[k]
    }

    coefficients[j] /= triangular[j][j]
  }

  const [centerRate, radial, xSlope, ySlope] = coefficients

  const gradient = Math.hypot(xSlope, ySlope)

  // On a ring the extrema lie along the gradient. Check both radial quadratics.
  for (const slope of [gradient, -gradient]) {
    const vertex = -slope / (2 * radial)

    for (const r of [0, 1, ...(vertex > 0 && vertex < 1 ? [vertex] : [])]) {
      const rate = centerRate + radial * r * r + slope * r

      if (!Number.isFinite(rate) || rate < 1 - 1e-10 || rate > 1000 + 1e-10) {
        throw new Error(
          'Fitted rate leaves the supported 1–1000 nm/min range on this wafer.'
        )
      }
    }
  }

  const radialSupported = [baseline.centerRate, baseline.edgeRate].every(
    (r) => r >= 1 - 1e-10 && r <= 1000 + 1e-10
  )

  // Snap endpoint roundoff to the recipe's inclusive bounds after checking disk extrema.
  const field = {
    centerRate: Math.max(1, Math.min(1000, centerRate)),
    edgeRate: Math.max(1, Math.min(1000, centerRate + radial)),
    xSlope,
    ySlope
  }

  return { field, radialField: radialSupported ? baseline : null }
}

function residualStats(values: number[]) {
  return {
    count: values.length,
    bias: values.reduce((s, v) => s + v, 0) / values.length,
    rms: Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length),
    maxAbs: values.reduce((max, v) => Math.max(max, Math.abs(v)), 0)
  }
}

function evaluateMap(input: MeasurementMap, diameter: number) {
  const radius = diameter / 2 - 2
  const samples = readMeasurements(input, radius)

  if (
    input.holdoutWafer &&
    !samples.some((s) => s.wafer === input.holdoutWafer)
  ) {
    throw new Error('The reserved wafer ID does not appear in the CSV.')
  }

  const fit = samples.filter((s) => !s.reserved)
  const reserved = samples.filter((s) => s.reserved)

  if (!reserved.length) {
    throw new Error('Reserve at least one check site or a whole wafer.')
  }

  const { field, radialField } = fitField(fit, radius)
  const checks = reserved.map((s) => {
    const predictedSideNm = (siteRate(field, s.x, s.y, radius) * s.seconds) / 60
    const predictedNm = Math.max(0, s.beforeNm - predictedSideNm)
    const radialNm = radialField
      ? Math.max(
          0,
          s.beforeNm -
            (siteRate(radialField, s.x, s.y, radius) * s.seconds) / 60
        )
      : null

    return {
      ...s,
      radialNm,
      predictedNm,
      residualNm: predictedNm - s.afterNm,
      predictedSideNm,
      sideResidualNm: s.sideNm === null ? null : predictedSideNm - s.sideNm
    }
  })
  const lateral = checks.flatMap((p) =>
    p.sideResidualNm === null ? [] : [p.sideResidualNm]
  )

  return {
    field,
    radialField,
    radialThickness: radialField
      ? residualStats(checks.map((p) => (p.radialNm as number) - p.afterNm))
      : null,
    training: fit.map((s) => ({
      xMm: s.x,
      yMm: s.y,
      rateNmMin: (60 * (s.beforeNm - s.afterNm)) / s.seconds
    })),
    fitCount: fit.length,
    checks,
    thickness: residualStats(checks.map((p) => p.residualNm)),
    lateral: lateral.length ? residualStats(lateral) : null
  }
}

export type MeasurementReport = ReturnType<typeof evaluateMap>

// UI previews, recipe validation and worker dispatch may read cloned inputs.
// Retain one completed analysis per realm, keyed only by its physical inputs.
let previous:
  | {
      csv: string
      holdoutWafer: string
      diameter: number
      report: MeasurementReport
    }
  | undefined

export function resolveMeasurementMap(input: MeasurementMap, diameter: number) {
  if (
    previous &&
    previous.csv === input.csv &&
    previous.holdoutWafer === input.holdoutWafer &&
    previous.diameter === diameter
  ) {
    return previous.report
  }

  const report = evaluateMap(input, diameter)

  previous = { ...input, diameter, report }

  return report
}
