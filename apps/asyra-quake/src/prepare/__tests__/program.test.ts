import { it, expect } from 'vitest'
import { newProgram, group, report, vote, threshold } from '../program'
it('keeps a request private until the threshold and retracts it on withdrawal', () => {
  let p = newProgram()

  for (let i = 0; i < threshold - 1; i++) {
    p = vote(p, i, 1, '2026-11-01')
  }

  const hidden = report(p)

  expect(hidden).toBe(report(newProgram()))
  p = vote(p, 0, 1, '2026-11-02')
  expect(group(p, 1)).toBeUndefined()
  p = vote(p, 4, 1, '2026-11-02')
  expect(group(p, 1)?.count).toBe(threshold)
  p.responses[1].what = 'private'
  expect(report(p)).not.toContain('private')
  const withdrawn = vote(p, 0, 1, '')

  expect(report(withdrawn)).toBe(hidden)
  expect(withdrawn.seats[0]).toEqual({ topic: 0, consent: '' })
})
