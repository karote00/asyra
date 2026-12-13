import { hasExactOwnKeys } from '../../domain/records'
import type { ProcessProgram } from '../../extensions/process'
import { baseProgram } from './catalog'
import type { processModel } from './model'
import type { Timeline } from './sequence'

export interface ProcessEvidence {
  conditions: string[]
  clock: Timeline['clock']
  checks: ReturnType<typeof processModel>['checks']
}

// Validate the recorded data without calling a possibly absent implementation.
export function validEvidence(
  record: unknown,
  program: ProcessProgram,
  measured: boolean
): record is ProcessEvidence {
  const keys = [
    ...Object.keys(baseProgram.methods).map(
      (k) => program.methods[k as keyof ProcessProgram['methods']]
    ),
    ...program.steps.map((step) => step.operation)
  ]

  if (
    !hasExactOwnKeys(record, ['conditions', 'checks', 'clock']) ||
    !Array.isArray(record.conditions) ||
    record.conditions.length !== keys.length ||
    !Array.from(record.conditions).every(
      (entry, i) =>
        typeof entry === 'string' &&
        entry.startsWith(keys[i] + ' - ') &&
        entry.length <= 600
    ) ||
    !hasExactOwnKeys(record.clock, ['exposure', 'development', 'etch']) ||
    !Object.values(record.clock).every(
      (n) => typeof n === 'number' && n > 0 && n <= 16
    )
  ) {
    return false
  }

  const { checks } = record

  if (
    !hasExactOwnKeys(checks, [
      'fitCount',
      'errors',
      'maxErrorNm',
      'accepted'
    ]) ||
    typeof checks.fitCount !== 'number' ||
    !Number.isInteger(checks.fitCount) ||
    !Array.isArray(checks.errors) ||
    checks.errors.length + checks.fitCount > 8192
  ) {
    return false
  }

  if (!measured) {
    return (
      checks.fitCount === 0 &&
      checks.accepted === null &&
      checks.maxErrorNm === null &&
      !checks.errors.length
    )
  }

  if (
    !checks.errors.length ||
    checks.fitCount < 1 ||
    typeof checks.accepted !== 'boolean'
  ) {
    return false
  }

  let maximum = 0

  for (const e of checks.errors) {
    if (
      !hasExactOwnKeys(e, ['predictedNm', 'observedNm', 'residualNm']) ||
      typeof e.predictedNm !== 'number' ||
      typeof e.observedNm !== 'number' ||
      !(e.predictedNm >= 0 && e.observedNm >= 0) ||
      e.residualNm !== e.predictedNm - e.observedNm ||
      !Number.isFinite(e.residualNm)
    ) {
      return false
    }

    maximum = Math.max(maximum, Math.abs(e.residualNm))
  }

  return maximum === checks.maxErrorNm
}
