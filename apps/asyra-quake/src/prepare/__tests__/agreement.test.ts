import { it, expect } from 'vitest'
import {
  agree,
  match,
  cardText,
  revisit,
  check,
  practice,
  obsolete,
  emptyMeeting
} from '../agreement'
import { blank, decode, readDevice } from '../record'
const date = '2026-12-01'
const input = {
  place: 'Park',
  entrance: 'East',
  backup: 'School',
  owner: 'Host',
  contact: 'private channel',
  due: date
}

it('keeps disagreement, visit, recall and print revision independent', () => {
  expect(match(input, { place: ' park ', entrance: 'West' })).toBe('entrance')
  expect(match(input, { place: 'Park', entrance: 'Ｅast' })).toBe('same')
  const m = agree(emptyMeeting(), input, date)

  expect(practice(m, date)).toBe(m)
  const done = practice(check(m, date), date)

  expect(done.practiced).toBe(date)
  const revised = revisit({ ...done, issued: done.revision }, 'barrier', date)

  expect(obsolete(revised)).toBe(true)
  expect(revised.practiced).toBe('')
  expect(cardText(done, date)).not.toContain(input.contact)
  expect(cardText(done, date, true)).toContain(input.contact)
  expect(agree(m, { ...input, backup: 'park' }, date)).toBe(m)
})
it('rejects partial, invalid or unreadable records without writing', () => {
  const data = blank()

  expect(decode(JSON.stringify(data))).toEqual(data)
  expect(() => decode('{"meeting":{}}')).toThrow()
  expect(() => decode(JSON.stringify({ ...data, unexpected: 1 }))).toThrow()
  expect(
    readDevice(() => {
      throw Error('Denied')
    }).mode
  ).toBe('protected')
})
