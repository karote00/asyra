import { describe, expect, it } from 'vitest'
import {
  circularSegments,
  roundMember,
  taperedPrism,
  wallWithOpenings
} from '../solids.js'

import { volume, assertSolid } from './solid-oracle.js'

describe('analytic building solids', () => {
  it('preserves exact prism bounds, outward topology and analytic volume', () => {
    const mesh = taperedPrism(12, 8, 30)

    assertSolid(mesh)
    expect(volume(mesh)).toBeCloseTo(2880, 8)
    expect(Math.max(...mesh.positions.filter((_, i) => i % 3 === 1))).toBe(30)
    expect(Object.isFrozen(mesh.positions)).toBe(true)
  })

  it('matches a tapered rectangular frustum integral independently', () => {
    const mesh = taperedPrism(12, 8, 30, 6, 5)
    const expected = 30 * (12 * 8 + (12 * -3 + 8 * -6) / 2 + (-6 * -3) / 3)

    assertSolid(mesh)
    expect(volume(mesh)).toBeCloseTo(expected, 8)
  })

  it('cuts real wall openings with a watertight boundary and exact net volume', () => {
    const result = wallWithOpenings(12, 4, 0.3, [
      { x: 1, y: 1, width: 2, height: 2 },
      { x: 6, y: 0.5, width: 3, height: 2.5 }
    ])

    assertSolid(result.mesh)
    expect(result.volume).toBeCloseTo((48 - 4 - 7.5) * 0.3, 10)
    expect(volume(result.mesh)).toBeCloseTo(result.volume, 9)
  })

  it('rejects overlapping, touching, outside and unbounded openings', () => {
    expect(() =>
      wallWithOpenings(10, 3, 0.2, [{ x: 0, y: 1, width: 1, height: 1 }])
    ).toThrow()
    expect(() =>
      wallWithOpenings(10, 3, 0.2, [
        { x: 1, y: 1, width: 2, height: 1 },
        { x: 3, y: 1, width: 1, height: 1 }
      ])
    ).toThrow()
    expect(() =>
      wallWithOpenings(
        10,
        3,
        0.2,
        Array(65).fill({ x: 1, y: 1, width: 1, height: 1 })
      )
    ).toThrow()
  })
})

describe('error-bounded bridge round members', () => {
  it.each([0.02, 0.2, 2, 20])(
    'bounds chord error and closes the solid at radius %s',
    (radius) => {
      const tolerance = 0.0001
      const n = circularSegments(radius, tolerance)
      const mesh = roundMember(radius, 200, tolerance)

      expect(radius * (1 - Math.cos(Math.PI / n))).toBeLessThanOrEqual(
        tolerance
      )
      assertSolid(mesh)
      const polygonArea =
        (n * radius * radius * Math.sin((2 * Math.PI) / n)) / 2

      expect(volume(mesh)).toBeCloseTo(polygonArea * 200, 6)
      expect(mesh.indices.length / 3).toBe(n * 4)
    }
  )

  it('preserves exact taper and smooth normals without smoothing caps', () => {
    const mesh = roundMember(2, 100, 0.001, 0.2)

    assertSolid(mesh)
    expect(mesh.normals[1]).toBeGreaterThan(0)
    expect(volume(mesh)).toBeLessThan((Math.PI * 100 * (4 + 0.4 + 0.04)) / 3)
  })

  it('rejects impossible accuracy rather than silently degrading', () => {
    expect(() => circularSegments(100, 1e-14)).toThrow(/budget/)
    expect(() => roundMember(0, 2, 0.001)).toThrow()
    expect(() => taperedPrism(NaN, 2, 3)).toThrow()
    expect(() => roundMember(1, Infinity, 0.001)).toThrow()
    expect(() => circularSegments(1, 0)).toThrow()
  })
})
