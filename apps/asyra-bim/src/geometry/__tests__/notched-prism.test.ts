import { expect, it } from 'vitest'
import { admitMember, defaultMember } from '../../domain/member.js'
import { GeometryPreparation } from '../prepare.js'
import { assertSolid, volume } from './solid-oracle.js'

it('preserves double-step corner voids and exact tapered volume', () => {
  const member = admitMember({
    ...defaultMember,
    geometry: {
      kind: 'notched-prism',
      width: 40,
      depth: 40,
      topWidth: 50,
      topDepth: 50,
      height: 32,
      cornerRatio: 0.05
    }
  })
  const mesh = new GeometryPreparation().prepare(member).shape

  assertSolid(mesh)
  expect(volume(mesh)).toBeCloseTo(
    (((1 - 12 * 0.05 ** 2) * 32) / 3) * (40 ** 2 + 40 * 50 + 50 ** 2),
    6
  )
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const [x, y, z] = mesh.positions.slice(i, i + 3)
    const width = 40 + (y / 32) * 10

    expect(Math.min(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(
      width * 0.45 + 1e-9
    )
  }
})

it('rejects collapsed or inverted corner profiles before geometry preparation', () => {
  for (const cornerRatio of [0, -0.01, 0.25, NaN, Infinity]) {
    expect(() =>
      admitMember({
        ...defaultMember,
        geometry: {
          kind: 'notched-prism',
          width: 40,
          depth: 40,
          topWidth: 50,
          topDepth: 50,
          height: 32,
          cornerRatio
        }
      })
    ).toThrow()
  }
})
