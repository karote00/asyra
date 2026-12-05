import { expect, it } from 'vitest'
import { nextSelection } from '../selection'

it('replaces plain selection and toggles repeated modifiers without duplicates', () => {
  expect(nextSelection(['a', 'b'], 'c', {}, 'b')).toEqual(['c'])
  expect(nextSelection(['a'], 'b', { toggle: true }, 'a')).toEqual(['a', 'b'])
  expect(nextSelection(['a', 'b'], 'b', { toggle: true }, 'a')).toEqual(['a'])
  expect(nextSelection(['a'], null, { toggle: true }, 'a')).toEqual(['a'])
  expect(nextSelection(['a'], null, {}, 'a')).toEqual([])
})

it('extends only the visible anchored range and preserves other selected members', () => {
  const range = ['a', 'c', 'd', 'e']

  expect(nextSelection(['a', 'hidden'], 'd', { range }, 'a')).toEqual([
    'a',
    'hidden',
    'c',
    'd'
  ])
  expect(nextSelection(['d'], 'a', { range }, 'd')).toEqual(['d', 'a', 'c'])
  expect(nextSelection([], 'd', { range }, null)).toEqual(['d'])
  expect(nextSelection(['a'], 'hidden', { range }, 'a')).toEqual(['a'])
})
