import { it, expect } from 'vitest'
import { inspectTrial } from '../pattern/search'
import { contactStudy } from '../pattern/study'
import { playback, stackSample } from '../stack/sample'
import { createPatternProjection } from '../../render-app/pattern-frame'
import { probeIndex } from '../pattern/material'

it('keeps material boundaries continuous through both masks and the final strip', () => {
  const study = contactStudy()
  const detail = inspectTrial(study, 2)
  const schedule = playback(detail)
  const i = probeIndex(detail.layout, study.probe)
  const site = detail.sites.findIndex((s) => s.x === 0 && s.y === 0)

  const frame = (time: number) => {
    const { step, fraction, progress, cycle } = schedule.at(time)

    if (!cycle) {
      throw Error('Missing playback cycle')
    }

    const stack = stackSample(
      detail,
      site,
      step.phase,
      fraction,
      progress,
      cycle
    )

    return { stack, site, stage: step.phase, fraction, progress, liquid: false }
  }

  expect(schedule.steps).toHaveLength(14)
  for (const boundary of schedule.boundaries.slice(1)) {
    const before = frame(boundary - 1e-8).stack,
      after = frame(boundary).stack

    for (const j of [0, i, i + 7, i + 10, detail.layout.size - 1]) {
      expect(after.oxideNm(j)).toBeCloseTo(before.oxideNm(j), 4)
      expect(after.totalFilmNm(j)).toBeCloseTo(before.totalFilmNm(j), 4)
      expect(after.resistUm(j)).toBeCloseTo(before.resistUm(j), 5)
    }
  }

  expect(frame(0).stack.oxideNm(i)).toBe(0)
  expect(frame(schedule.boundaries[7]).stack.oxideNm(i)).toBe(0)
  const second = frame(schedule.boundaries[9])

  expect(second.stack.totalFilmNm(i)).toBe(260)
  expect(second.stack.resistBottomUm(0)).toBeCloseTo(0.76)
  expect(second.stack.resistBottomUm(i)).toBeCloseTo(0.26)
  const end = frame(schedule.end)

  expect(end.stack.totalFilmNm(i)).toBe(0)
  expect(end.stack.oxideNm(i)).toBe(0)
  expect(end.stack.totalFilmNm(0)).toBe(260)
  expect(end.stack.resistUm(0)).toBe(0)
  for (const cut of [true, false]) {
    const project = createPatternProjection(detail, cut)
    const start = project(second)

    expect(start.some((m) => m.id.startsWith('mask'))).toBe(true)
    const final = project(end)

    expect(final.some((m) => m.id.startsWith('resist'))).toBe(false)
    expect(final.some((m) => m.id.startsWith('deposit-1'))).toBe(true)
    expect(final.find((m) => m.id.startsWith('oxide'))).not.toBe(
      start.find((m) => m.id.startsWith('oxide'))
    )
    expect(
      project(frame(schedule.end - 0.5)).find((m) => m.id.startsWith('oxide'))
    ).toBe(final.find((m) => m.id.startsWith('oxide')))
  }
})
