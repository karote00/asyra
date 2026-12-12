import type {
  ProcessProgram,
  RateInput,
  RateField,
  ReferenceSite
} from '../../extensions/process'
import type { WaferSubstrate } from '../wafer/process'
import { siteRate, resolveMeasurementMap } from '../wafer/measurement-map'
import { catalog, type Catalog } from './catalog'

export function resolveMethods(
  program: ProcessProgram,
  registry: Catalog = catalog
) {
  const ids = program.methods

  return {
    equipment: registry.get('equipment', ids.equipment),
    material: registry.get('material', ids.material),
    solver: registry.get('solver', ids.solver),
    measurement: registry.get('measurement', ids.measurement),
    calibration: registry.get('calibration', ids.calibration),
    validation: registry.get('validation', ids.validation)
  }
}

export function processModel(
  program: ProcessProgram,
  wafer: WaferSubstrate,
  registry: Catalog = catalog
) {
  const methods = resolveMethods(program, registry)
  const { equipment, material, solver, calibration, validation } = methods
  const radiusMm = wafer.diameterMm / 2 - 2
  const report =
    wafer.measurementMap &&
    resolveMeasurementMap(wafer.measurementMap, wafer.diameterMm)
  let field: RateField = {
    centerRate: wafer.centerRate,
    edgeRate: wafer.edgeRate,
    xSlope: 0,
    ySlope: 0
  }

  if (report) {
    const sites: ReferenceSite[] = report.training.map((s) => ({ ...s }))

    field = calibration.fit(sites, radiusMm, { ...report.field })
    if (
      ![field.centerRate, field.edgeRate, field.xSlope, field.ySlope].every(
        Number.isFinite
      )
    ) {
      throw Error('The calibrated field is invalid.')
    }
  }

  function rate(xMm: number, yMm: number, oxideNm = wafer.oxideNm) {
    let rateNmMin = siteRate(field, xMm, yMm, radiusMm)

    for (const step of [equipment, material, solver]) {
      const input: RateInput = { rateNmMin, xMm, yMm, radiusMm, oxideNm }

      rateNmMin = step.rate(input)
      if (!(Number.isFinite(rateNmMin) && rateNmMin > 0 && rateNmMin <= 1000)) {
        throw Error('Rate outside the supported range for ' + step.key)
      }
    }

    return rateNmMin
  }

  const errors =
    report?.checks.map((s) => {
      const predictedNm = Math.max(
        0,
        s.beforeNm - (rate(s.x, s.y, s.beforeNm) * s.seconds) / 60
      )

      return {
        predictedNm,
        observedNm: s.afterNm,
        residualNm: predictedNm - s.afterNm
      }
    }) ?? []
  const maxErrorNm = errors.length
    ? Math.max(...errors.map((e) => Math.abs(e.residualNm)))
    : null
  const accepted = errors.length ? validation.accept(errors) : null

  if (accepted !== null && typeof accepted !== 'boolean') {
    throw Error('The validation method returned an invalid outcome.')
  }

  return {
    rate,
    conditions: Object.values(methods).map(
      (method) => method.key + ' - ' + method.conditions
    ),
    checks: { errors, maxErrorNm, accepted, fitCount: report?.fitCount ?? 0 }
  }
}
