import { expect, it } from 'vitest'
import { taperedPrism } from '../solids.js'
import { assertSolid, volume } from './solid-oracle.js'
import { admitGeometry } from '../../domain/member.js'

it('keeps offset end sections closed with exact station planes and analytic volume', () => {
  const shape = taperedPrism(4.1, 26.5, 4, 4.1, 26.49, -0.02, 0.12)

  assertSolid(shape)
  expect(volume(shape)).toBeCloseTo((4 * 4.1 * (26.5 + 26.49)) / 2, 8)
  for (let i = 0; i < shape.positions.length; i += 3) {
    const [x, y, z] = shape.positions.slice(i, i + 3)

    expect([0, 4]).toContain(y)
    if (y === 4) {
      expect(Math.abs(x + 0.02)).toBeCloseTo(2.05, 10)
      expect(Math.abs(z - 0.12)).toBeCloseTo(26.49 / 2, 10)
    }
  }

  const geometry = {
    kind: 'skew-prism',
    width: 4.1,
    depth: 26.5,
    height: 4,
    topWidth: 4.1,
    topDepth: 26.49,
    offsetX: -0.02,
    offsetZ: 0.12,
    sectionInset: 0
  }

  expect(admitGeometry(geometry)).toEqual(geometry)
  expect(() => admitGeometry({ ...geometry, offsetX: NaN })).toThrow()
})

it('preserves the sloped girder soffit section and its analytic volume', () => {
  const shape = taperedPrism(4.1, 26.5, 4, 4.1, 26.49, -0.02, 0.12, 4)

  assertSolid(shape)
  expect(volume(shape)).toBeCloseTo(4 * 4.1 * ((26.5 + 26.49) / 2 - 4), 8)
})
