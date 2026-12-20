// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { PropertyTypes } from '@asyra/utils'
import { movementApis } from '../movement'

const core = vi.hoisted(() => ({
  readElementPropertyValues: vi.fn(),
  getElementComputedReader: vi.fn()
}))

vi.mock('../../contexts', () => ({ default: core }))

it('reads only the ordered position fields and samples presentation on each gesture', () => {
  const ids = ['b', 'a']

  core.readElementPropertyValues.mockReturnValue([
    [2, 1],
    [3, 4]
  ])
  const get = vi.fn((key: string) => (key === 'x' ? 2 : 3))

  core.getElementComputedReader.mockReturnValue({ get })

  const targets = movementApis.targets(ids)

  expect(core.readElementPropertyValues).toHaveBeenCalledExactlyOnceWith(
    ids,
    PropertyTypes.POSITION,
    ['x', 'y']
  )
  expect(get.mock.calls.flat()).toEqual(['x', 'y', 'x', 'y'])
  expect(targets[0].presented).toBe(targets[0].authored)
  expect(targets[1]).toEqual({
    elementId: 'a',
    authored: { x: 1, y: 4 },
    presented: { x: 2, y: 3 }
  })
  get.mockReturnValue(7)
  expect(movementApis.targets(ids)[0].presented).toEqual({ x: 7, y: 7 })
  core.getElementComputedReader.mockReturnValue(undefined)
  expect(() => movementApis.targets(ids)).toThrow(
    'Missing move target position'
  )
})
