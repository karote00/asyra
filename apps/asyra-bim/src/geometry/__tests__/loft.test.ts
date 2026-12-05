import { assertSolid } from './solid-oracle.js'
import { describe, expect, it } from 'vitest'
import { readSpatialDescriptor } from '@asyra/preset/spatial-contract'
import {
  ellipticLoft,
  loftPoint,
  loftResolution,
  type EllipticLoft
} from '../loft.js'

const profile: EllipticLoft = {
  height: 200,
  centerX: [0, 10, -4, 2],
  centerZ: [0, 0, 0, 0],
  radiusX: [6, 4, 3, 1],
  radiusZ: [8, 5, 4, 1.5],
  tolerance: 0.02
}

describe('smooth analytic tower loft', () => {
  it('bounds the full surface interpolation and remains within the admitted budget', () => {
    const resolution = loftResolution(profile)
    const mesh = ellipticLoft(profile)

    assertSolid(mesh)

    expect(resolution.errorBound).toBeLessThanOrEqual(profile.tolerance)
    expect(mesh.positions.length / 3).toBeLessThanOrEqual(250000)
    expect(() =>
      readSpatialDescriptor({
        kind: 'mesh',
        shape: mesh,
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        color: 0xffffff,
        opacity: 1,
        wireframe: false,
        selectable: true
      })
    ).not.toThrow()
    for (let row = 0; row < resolution.rings; row += 5) {
      for (let col = 0; col < resolution.sides; col += 7) {
        const t = row / resolution.rings
        const u = (col * Math.PI * 2) / resolution.sides
        const a = loftPoint(profile, t, u)
        const b = loftPoint(
          profile,
          (row + 1) / resolution.rings,
          ((col + 1) * Math.PI * 2) / resolution.sides
        )
        const exact = loftPoint(
          profile,
          (row + 0.5) / resolution.rings,
          ((col + 0.5) * Math.PI * 2) / resolution.sides
        )

        expect(
          Math.hypot(...exact.map((v, i) => v - (a[i] + b[i]) / 2))
        ).toBeLessThanOrEqual(profile.tolerance)
      }
    }
  })

  it('preserves authored endpoint sections and rejects degenerate or unbounded demands', () => {
    expect(loftPoint(profile, 0, 0)).toEqual([6, 0, 0])
    expect(loftPoint(profile, 1, 0)).toEqual([3, 200, 0])
    expect(() => ellipticLoft({ ...profile, radiusX: [6, 4, 0, 1] })).toThrow(
      /positive/
    )
    expect(() => ellipticLoft({ ...profile, tolerance: 1e-12 })).toThrow(
      /budget/
    )
    expect(() => ellipticLoft({ ...profile, centerX: [0, NaN, 0, 0] })).toThrow(
      /finite/
    )
  })
})
