import { expect, it } from 'vitest'
import { blank } from '../record'
import { accessChange, inspectRoom, commonCrossing } from '../checks'
it('rechecks entrances without invalidating independent evidence', () => {
  const book = blank()

  book.meeting.checked = '2026-12-01'
  book.checks.places[0].visited = '2026-12-01'
  const changed = accessChange(book, true, '2026-12-02')

  expect(changed.meeting.checked).toBe('')
  expect(changed.checks.places[0].visited).toBe('')
  expect(changed.checks.kit).toBe(book.checks.kit)
  expect(changed.checks.rooms).toBe(book.checks.rooms)
  expect(accessChange(changed, true, '2026-12-03')).toBe(changed)
  const room = { layout: 'desk', checked: '2026-12-01' }

  expect(inspectRoom(room, 'desk')).toBe(room)
  expect(inspectRoom(room, 'cabinet').checked).toBe('')
  expect(commonCrossing(['Bridge,Gate', 'BRIDGE'])).toEqual(['bridge'])
  expect(commonCrossing(['', ''])).toEqual([])
})
