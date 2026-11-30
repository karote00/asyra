import { expect, it, vi } from 'vitest'
import type { Core } from '@asyra/core'
import {
  etchingDefaults,
  etchingFront,
  measureSlice,
  rightWallAngle
} from '../etching/model'
import { validEtchingRun } from '../etching/result'
import { createSectionRunReader } from '../../common-apis/etching'
import { PropertyFields } from '../../constants'

function evidence(id: string) {
  const source = { ...etchingDefaults, slices: 2 }
  const front = etchingFront(source)
  const slices = [0, source.duration].map((t) => measureSlice(front, source, t))

  return {
    version: 1 as const,
    id,
    source,
    slices,
    workingBytes: front.workingBytes,
    outputBytes: slices.reduce((n, s) => n + 8 * (6 + s.contour.length), 0),
    elapsedMs: 1
  }
}

it('admits consistent evidence, rejecting changed metrics, schedule, version and corrupt zero-time geometry', () => {
  const run = evidence('first')

  expect(validEtchingRun(run)).toBe(true)
  for (const patch of [
    { rightUndercut: 99 },
    { time: 1 },
    { rightWallAngle: 90 },
    { contour: [-1e-6, 0, 1e-6, 0] }
  ]) {
    expect(
      validEtchingRun({
        ...run,
        slices: [{ ...run.slices[0], ...patch }, run.slices[1]]
      })
    ).toBe(false)
  }

  expect(validEtchingRun({ ...run, version: 2 })).toBe(false)
  expect(rightWallAngle([-2, 0, 0, 2, 2, 0], 2)).toBe(45)
  expect(rightWallAngle([-2, 0, 2, 0], 0)).toBe(null)
})
it('reads immutable contours once per retained identity and discards removed or replaced document projections', () => {
  const ids = ['first']
  const read = vi.fn((id: string) => ({
    [PropertyFields.ETCHING_RESULT]: evidence(id)
  }))
  const core = {
    getElementChildren: () => ({ elementIds: ids }),

    getElementComputedData: read
  } as unknown as Core
  const runs = createSectionRunReader(core)
  const first = runs()[0]

  expect(runs()[0]).toBe(first)
  expect(Object.isFrozen(first.slices[1].contour)).toBe(true)
  ids.push('second')
  expect(runs()).toHaveLength(2)
  expect(read).toHaveBeenCalledTimes(2)
  ids.pop()
  runs()
  ids.push('second')
  runs()
  expect(read).toHaveBeenCalledTimes(3)
  expect(createSectionRunReader(core)()[0]).not.toBe(first)
})
