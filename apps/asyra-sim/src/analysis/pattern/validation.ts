import { validEvidence } from '../program/evidence'
import { hasExactOwnKeys } from '../../domain/records'
import { grid } from './mask'
import { trialCount, validStudy, type PatternStudy } from './study'
import { validScore } from '../stack/window'
import type { StudyRun, Trial } from './search'

export function validTrial(
  value: unknown,
  source: PatternStudy
): value is Trial {
  if (
    !hasExactOwnKeys(value, [
      ...(source.stack ? ['score'] : []),
      'minWidthUm',
      'maxWidthUm',
      'openCells',
      'remainingNm',
      'lateralNm',
      ...(source.program ? ['activeSeconds'] : []),
      ...(value && typeof value === 'object' && Object.hasOwn(value, 'rejected')
        ? ['rejected']
        : [])
    ]) ||
    (source.stack &&
      (!validScore(value.score) || Object.hasOwn(value, 'rejected'))) ||
    (Object.hasOwn(value, 'rejected') && value.rejected !== true)
  ) {
    return false
  }

  const layout = grid(source.columns)

  const validWidth = (w: unknown): w is number | null =>
    w === null ||
    (typeof w === 'number' &&
      w >= 0 &&
      Number.isInteger(w / layout.pitch) &&
      w / layout.pitch <= layout.columns - 2)

  return (
    (!source.program ||
      (typeof value.activeSeconds === 'number' &&
        value.activeSeconds >= 0 &&
        value.activeSeconds <= 3620.000001)) &&
    validWidth(value.minWidthUm) &&
    validWidth(value.maxWidthUm) &&
    (value.maxWidthUm === null ||
      (value.minWidthUm !== null && value.minWidthUm <= value.maxWidthUm)) &&
    typeof value.openCells === 'number' &&
    Number.isInteger(value.openCells) &&
    value.openCells >= 0 &&
    value.openCells <= layout.size &&
    typeof value.remainingNm === 'number' &&
    value.remainingNm >= 0 &&
    value.remainingNm <=
      source.substrate.oxideNm +
        (source.stack?.films.reduce((sum, f) => sum + f.nm, 0) ?? 0) &&
    typeof value.lateralNm === 'number' &&
    value.lateralNm >= 0 &&
    Number.isFinite(value.lateralNm)
  )
}

export function validStudyRun(value: unknown): value is StudyRun {
  if (
    !hasExactOwnKeys(value, [
      'id',
      'source',
      'outcome',
      'trials',
      ...(value && typeof value === 'object' && Object.hasOwn(value, 'evidence')
        ? ['evidence']
        : [])
    ]) ||
    typeof value.id !== 'string' ||
    !value.id.length ||
    value.id.length > 128 ||
    !validStudy(value.source) ||
    !Array.isArray(value.trials)
  ) {
    return false
  }

  const source = value.source
  const count = trialCount(source)

  if (source.program && value.outcome === 'complete') {
    const { evidence } = value

    if (
      !validEvidence(
        evidence,
        source.program,
        !!source.substrate.measurementMap
      ) ||
      !value.trials.every(
        (t) => !!t?.rejected === (evidence.checks.accepted === false)
      )
    ) {
      return false
    }
  } else if (Object.hasOwn(value, 'evidence')) {
    return false
  }

  return (
    (value.outcome === 'complete'
      ? value.trials.length === count
      : (value.outcome === 'deadline' || value.outcome === 'cancelled') &&
        value.trials.length < count) &&
    Array.from(value.trials).every((trial) => validTrial(trial, source))
  )
}
