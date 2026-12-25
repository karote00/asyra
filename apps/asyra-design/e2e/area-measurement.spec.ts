import { expect, test } from '@playwright/test'
import { dueSlot } from './area-input'
import { report, type TraceEvent } from './area-presentation'

test('does not backfill a late batch or schedule beyond the endpoint', () => {
  expect(dueSlot(55, 973.1, 60, 120)).toBe(58)
  expect(dueSlot(59, 984, 60, 120)).toBe(59)
  expect(dueSlot(110, 2200, 60, 120)).toBe(120)
})

test('distinguishes delivered events, completions and unique presentations', () => {
  const event = (
    name: string,
    ts: number,
    id?: string,
    ph = 'i'
  ): TraceEvent => ({ name, ts, tid: 1, pid: 1, args: { id }, ph })

  const events = [
    event('marquee-input-1', 1000),
    event('marquee-input-2', 4000),
    event('AnimationFrame', 5000, 'a', 'b'),
    event('marquee-done-2', 6000),
    event('AnimationFrame::Presentation', 11000, 'a'),
    event('marquee-input-3', 12000),
    event('AnimationFrame', 13000, 'b', 'b'),
    event('marquee-done-3', 14000),
    event('AnimationFrame::Presentation', 21000, 'b'),
    event('marquee-input-4', 15000),
    event('marquee-done-4', 16000),
    event('AnimationFrame', 22000, 'c', 'b'),
    event('marquee-input-5', 23000),
    event('marquee-done-5', 24000)
  ]
  const r = report(events, [0, 1, 3, 5, 7, 8])

  expect([
    r.sent.count,
    r.input.count,
    r.completed.count,
    r.presentation.count,
    r.unmatched
  ]).toEqual([6, 5, 4, 2, 1])
  expect(r.presentation.hz).toBe(100)
  expect(r.samples[0]).toMatchObject({
    inputCount: 2,
    firstInputToPresentationMs: 10,
    latestInputToPresentationMs: 7
  })
  expect(() =>
    report([...events, event('marquee-input-6', 25000)], [])
  ).toThrow('Unfinished')
})
