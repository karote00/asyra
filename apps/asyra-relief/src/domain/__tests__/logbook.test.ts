import { it, expect } from 'vitest'
import { exercises, origin, type Report } from '../exercises'
import {
  hydrate,
  ReportProjection,
  latestTime,
  validateEntry
} from '../logbook'

const exercise = exercises.flood
const report: Report = {
  ...exercise.reports[0],
  id: 'local-1',
  time: origin + 40
}
const session = {
  scenario: 'flood',
  version: 1,
  added: [report],
  entries: { 'local-1': { time: origin + 51, reviewed: true, note: 'checked' } }
}

it('keeps the visible array stable between events, including rewinds and equal timestamps', () => {
  const book = hydrate(exercise, JSON.stringify(session))

  expect(latestTime(book)).toBe(origin + 51)
  const p = new ReportProjection(exercise, book)
  const all = p.at(origin + 51)

  expect(p.at(origin + 40)).toBe(all)
  expect(p.at(origin)).toEqual(exercise.reports)
  expect(p.at(0)).toEqual([])
  const before = p.at(160)

  expect(before).toHaveLength(2)
  expect(p.at(290)).toBe(before)
  expect(p.at(291)).toHaveLength(3)
  expect(p.at(420)).toEqual(all)
})

it('rejects inconsistent or cross-exercise tab data before admission', () => {
  for (const input of [
    { ...session, version: 0 },
    { ...session, scenario: 'fire' },
    { ...session, added: [report, report] },
    { ...session, added: [{ ...report, x: 1001 }] },
    { ...session, entries: { missing: session.entries['local-1'] } },
    { ...session, added: [{ ...report, priority: 'other' }] },
    { ...session, added: [{ ...report, title: ' ' }] }
  ]) {
    expect(() => hydrate(exercise, JSON.stringify(input))).toThrow()
  }

  expect(() =>
    validateEntry({ ...session.entries['local-1'], time: 0 }, report)
  ).toThrow()
})
