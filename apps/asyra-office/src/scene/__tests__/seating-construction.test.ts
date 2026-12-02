import { expect, it, vi } from 'vitest'
import * as furnishings from '../../assets/furnishings'
import * as tableware from '../../assets/discussion-tableware'
import { composeOfficeSeating } from '../office-seating'
import { prepareLoungeMaterials } from './fixtures/reference-scene'

prepareLoungeMaterials()

it('constructs shared tea geometry once per composition and gives the composer three instances', () => {
  const chair = vi.spyOn(furnishings, 'teaChair')
  const table = vi.spyOn(furnishings, 'teaTable')
  const add = vi.fn()

  composeOfficeSeating({ add })
  expect(chair).not.toHaveBeenCalled()
  expect(table).toHaveBeenCalledTimes(1)
  expect(add).toHaveBeenCalledTimes(3)
  composeOfficeSeating({ add })
  expect(chair).not.toHaveBeenCalled()
  expect(table).toHaveBeenCalledTimes(2)
  chair.mockRestore()
  table.mockRestore()
})

// Exercise consecutive scene lifetimes in the same module, with a separate
// runner deadline for each complete build.
it.each([1, 2])(
  'constructs the tabletop once for seating and decoration in scene %i',
  async () => {
    const { createReferenceScene } = await import('../reference-scene')
    const table = vi.spyOn(furnishings, 'teaTable')
    // Optical solids have separate geometry and visual coverage.
    const coffee = vi.spyOn(tableware, 'americanoGlass').mockReturnValue([])
    const sugar = vi.spyOn(tableware, 'sugarJar').mockReturnValue([])

    try {
      createReferenceScene('room-furnishings')
      expect(table).toHaveBeenCalledTimes(1)
    } finally {
      table.mockRestore()
      coffee.mockRestore()
      sugar.mockRestore()
    }
  }
)
