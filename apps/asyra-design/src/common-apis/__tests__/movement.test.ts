// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { PropertyTypes } from '@asyra/utils'
import { movementApis } from '../movement'

const core = vi.hoisted(() => ({
  readElementPropertyValues: vi.fn(),
  syncComputedToProperty: vi.fn(),
  getElementComputedReader: vi.fn()
}))

vi.mock('../../contexts', () => ({ default: core }))

it('borrows ordered Core values for the gesture and propagates a rejected position', () => {
  const ids = ['b', 'a']
  const values = [Float64Array.of(2, 1), Float64Array.of(3, 4)]

  core.readElementPropertyValues.mockReturnValue(values)
  expect(movementApis.origins(ids)).toBe(values)
  expect(core.readElementPropertyValues).toHaveBeenCalledExactlyOnceWith(
    ids,
    PropertyTypes.POSITION,
    ['x', 'y']
  )
  core.readElementPropertyValues.mockImplementationOnce(() => {
    throw Error('Missing move target position')
  })
  expect(() => movementApis.origins(ids)).toThrow(
    'Missing move target position'
  )
})

it('samples ordinary edit positions once without querying any Computed reader', () => {
  vi.clearAllMocks()
  core.readElementPropertyValues.mockReturnValue([
    Float64Array.of(1),
    Float64Array.of(4)
  ])
  core.getElementComputedReader.mockReturnValue({ get: vi.fn(() => 1) })
  movementApis.origins(['a'])
  expect(core.getElementComputedReader).not.toHaveBeenCalled()
})

it('syncs only the gesture fields once in order without an App reader', () => {
  vi.clearAllMocks()
  movementApis.commit(['b', 'a'], ['y'])
  expect(core.syncComputedToProperty).toHaveBeenCalledExactlyOnceWith(
    ['b', 'a'],
    ['y']
  )
  expect(core.getElementComputedReader).not.toHaveBeenCalled()
  expect(core.readElementPropertyValues).not.toHaveBeenCalled()
})
