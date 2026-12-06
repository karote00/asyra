import { describe, expect, it } from 'vitest'
import { readSpatialDescriptor } from '@asyra/preset/spatial-contract'
import { roundMember, taperedPrism, wallWithOpenings } from '../solids.js'

describe('public spatial geometry admission', () => {
  it('admits actual building and bridge solids without a concrete engine', () => {
    const shapes = [
      taperedPrism(60, 60, 40, 65, 65),
      roundMember(0.2, 450, 0.0001),
      wallWithOpenings(10, 4, 0.3, [{ x: 2, y: 1, width: 2, height: 2 }]).mesh
    ]

    for (const shape of shapes) {
      const descriptor = readSpatialDescriptor({
        kind: 'mesh',
        shape,
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        color: 0x648d9b,
        opacity: 1,
        wireframe: false,
        selectable: true
      })

      expect(descriptor.kind).toBe('mesh')
      expect(Object.isFrozen(descriptor)).toBe(true)
      expect(readSpatialDescriptor(descriptor)).toBe(descriptor)
    }
  })

  it('retains submillimeter local coordinates at landmark scale after float conversion', () => {
    const shape = taperedPrism(60.123456, 59.654321, 508)
    let error = 0

    for (const coordinate of shape.positions) {
      error = Math.max(error, Math.abs(Math.fround(coordinate) - coordinate))
    }

    expect(error).toBeLessThan(0.0001)
  })
})
