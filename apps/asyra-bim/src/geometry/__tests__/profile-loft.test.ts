import { expect, it } from 'vitest'
import { admitMember, defaultMember } from '../../domain/member.js'
import { GeometryPreparation } from '../prepare.js'
import { assertSolid, volume } from './solid-oracle.js'

const geometry = {
  kind: 'profile-loft',
  height: 12,
  centerX: [0, 0, 0, 0],
  centerZ: [0, 0, 0, 0],
  radiusX: [2, 2, 2, 2],
  radiusZ: [3, 3, 3, 3],
  tolerance: 0.01,
  profile: [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1]
  ]
}

it('preserves an authored nonelliptical loft section and closed volume', () => {
  const shape = new GeometryPreparation().prepare(
    admitMember({ ...defaultMember, geometry })
  ).shape

  assertSolid(shape)
  expect(volume(shape)).toBeCloseTo(4 * 6 * 12, 8)
})
it('rejects a self-crossing or nonradial section before canonical admission', () => {
  for (const profile of [
    [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1]
    ],
    [
      [1, 1],
      [2, 1],
      [2, 2]
    ],
    []
  ]) {
    expect(() =>
      admitMember({ ...defaultMember, geometry: { ...geometry, profile } })
    ).toThrow()
  }
})
