import { expect, it, vi } from 'vitest'
import { createMemberPicking, nextSelection } from '../selection'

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

it('hands the hovered surface and depth to the press once and invalidates stale picks', () => {
  const point = { x: 40, y: 20 }
  const pick = vi.fn(() => ({
    kind: 'spatial',
    hit: { elementId: 'a', point: [2, 3, 4] }
  }))
  const picking = createMemberPicking(
    { pickSpatialAtClientPoint: pick } as never,
    () => ['a'],
    () => null,
    () => true
  )

  expect(picking.hover(point, null)).toBe('a')
  expect(picking.moveTarget({ ...point }, null)).toEqual({
    id: 'a',
    plane: [2, 3, 4],
    selected: ['a']
  })
  expect(pick).toHaveBeenCalledOnce()
  picking.hover(point, null)
  picking.invalidate()
  expect(picking.moveTarget(point, null)).toBeNull()
  expect(picking.pick(point)).toBeNull()
  expect(pick).toHaveBeenCalledOnce()
  picking.hover(point, null)
  expect(picking.moveTarget({ ...point, x: 42 }, null)).toBeNull()
  expect(pick).toHaveBeenCalledTimes(2)
})
