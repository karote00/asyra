import { it, expect } from 'vitest'
import { brief, writeDecision, newDossier } from '../dossier'
import { decode, blank } from '../record'
it('requires scoped authorization and omits private fields and drafts', () => {
  const d = newDossier(),
    date = '2026-01-01'

  d.expiry = date
  d.question = 'private'
  expect(brief(d, date)).toBe('')
  d.permit = true
  expect(brief(d, '2026-01-02')).toBe('')
  const step = {
    action: 'private',
    owner: 'private',
    date,
    when: date,
    evidence: 'private'
  }

  expect(writeDecision(d, 1, step)).toBe(d)
  expect(writeDecision(d, 0, { ...step, evidence: '' })).toBe(d)
  const next = writeDecision(d, 0, step)

  expect(writeDecision(next, 0, step)).toBe(next)
  expect(brief(next, date)).toContain('P1')
  expect(brief(next, date)).not.toContain('private')
  expect(brief({ ...next, permit: false }, date)).toBe('')
  expect(() =>
    decode(JSON.stringify({ ...blank(), dossier: { ...d, sample: 3 } }))
  ).toThrow()
})
