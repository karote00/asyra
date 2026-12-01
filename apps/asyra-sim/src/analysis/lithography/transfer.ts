import { clearedIntervals } from './development'
import { optics } from './model'
import type { OpticalRun } from './process'
import { hasExactOwnKeys } from '../../domain/records'

export interface OpticalTransfer {
  runId: string
  frame: 'die-local-x'
  unit: 'm'
  method: 'ideal-vertical-line-v1'
  left: number
  right: number
  length: number
}

export function transferOpening(run: OpticalRun): OpticalTransfer {
  const openings = clearedIntervals(run.arrival, run.source.development)

  if (!openings.length) {
    throw Error(
      'Residual resist covers the wafer. Increase exposure or development time.'
    )
  }

  if (openings.length !== 1) {
    throw Error(
      'Transfer requires one connected opening. This result has ' +
        openings.length +
        '.'
    )
  }

  const [left, right] = openings[0]

  if (
    left <= -optics.width / 2 ||
    right >= optics.width / 2 ||
    right - left < 0.05
  ) {
    throw Error(
      'Opening reaches the field boundary or is below the wafer mask resolution.'
    )
  }

  return {
    runId: run.id,
    frame: 'die-local-x',
    unit: 'm',
    method: 'ideal-vertical-line-v1',
    left: left * 1e-6,
    right: right * 1e-6,
    length: optics.lineLength * 1e-6
  }
}

export function validTransfer(v: unknown): v is OpticalTransfer {
  return (
    hasExactOwnKeys(v, [
      'runId',
      'frame',
      'unit',
      'method',
      'left',
      'right',
      'length'
    ]) &&
    typeof v.runId === 'string' &&
    v.runId.length > 0 &&
    v.runId.length <= 128 &&
    v.frame === 'die-local-x' &&
    v.unit === 'm' &&
    v.method === 'ideal-vertical-line-v1' &&
    typeof v.left === 'number' &&
    typeof v.right === 'number' &&
    v.left > -optics.width * 0.5e-6 &&
    v.right < optics.width * 0.5e-6 &&
    v.right - v.left >= 0.05e-6 &&
    v.length === optics.lineLength * 1e-6
  )
}

export function lineMask(source: OpticalTransfer) {
  if (!validTransfer(source)) {
    throw Error('Incompatible transfer frame, units or dimensions')
  }

  return {
    x: source.left * 1e6,
    y: -source.length * 0.5e6,
    w: (source.right - source.left) * 1e6,
    h: source.length * 1e6
  }
}
