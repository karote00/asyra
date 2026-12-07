import { describe, expect, it } from 'vitest'
import { admitMember, defaultMember } from '../member.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

describe('canonical nonuniform resize representation', () => {
  it('admits and prepares independent dimensions without changing base geometry', () => {
    const member = admitMember({
      ...defaultMember,
      deformation: [2, 0.5, 0, 1, 0, 3, 0, 2, 0, 0, 4, 3]
    })
    const mesh = new GeometryPreparation().prepare(member).shape
    const xs = mesh.positions.filter((_, index) => index % 3 === 0)
    const ys = mesh.positions.filter((_, index) => index % 3 === 1)
    const zs = mesh.positions.filter((_, index) => index % 3 === 2)

    expect(Math.min(...xs)).toBeCloseTo(0.5)
    expect(Math.max(...xs)).toBeCloseTo(3)
    expect(Math.min(...ys)).toBeCloseTo(2)
    expect(Math.max(...ys)).toBeCloseTo(11)
    expect(Math.min(...zs)).toBeCloseTo(2)
    expect(Math.max(...zs)).toBeCloseTo(4)
    expect(member.geometry).toEqual(defaultMember.geometry)
  })
})

it('retains source tessellation across resize and pose-only updates', () => {
  const preparation = new GeometryPreparation()
  let previous = preparation.prepare(defaultMember)

  for (let i = 1; i <= 20; i++) {
    previous = preparation.prepare(
      admitMember({
        ...defaultMember,
        deformation: [1 + i / 10, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0]
      }),
      previous
    )
  }

  expect(preparation.builds).toBe(1)
  expect(preparation.deformations).toBe(20)
  const moved = preparation.prepare(
    { ...previous.member, position: [1, 2, 3] },
    previous
  )

  expect(moved.shape).toBe(previous.shape)
  expect(preparation.deformations).toBe(20)
})

it('preserves outward unit normals and winding after reflection and shear', () => {
  const mesh = new GeometryPreparation().prepare(
    admitMember({
      ...defaultMember,
      deformation: [-2, 0.5, 0, 0, 0, 3, 0.25, 0, 0, 0, 4, 0]
    })
  ).shape

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices
      .slice(i, i + 3)
      .map((index) => mesh.positions.slice(index * 3, index * 3 + 3))
    const ab = b.map((v, j) => v - a[j]),
      ac = c.map((v, j) => v - a[j])
    const cross = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0]
    ]
    const n = mesh.normals.slice(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3)

    expect(Math.hypot(...n)).toBeCloseTo(1, 10)
    expect(cross.reduce((sum, v, j) => sum + v * n[j], 0)).toBeGreaterThan(0)
    expect(ab.reduce((sum, v, j) => sum + v * n[j], 0)).toBeCloseTo(0, 10)
  }
})

it('rejects singular and nonfinite deformation before geometry preparation', () => {
  for (const deformation of [
    [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
    [NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
  ]) {
    expect(() => admitMember({ ...defaultMember, deformation })).toThrow()
  }
})

it('retessellates a stretched curved member to retain its world-space chord tolerance', () => {
  const member = admitMember({
    ...defaultMember,
    geometry: {
      kind: 'round',
      radius: 0.6,
      topRadius: 0.6,
      height: 3,
      tolerance: 0.001
    },
    deformation: [20, 0, 3, 0, 0, 1, 0, 0, 0, 0, 2, 0]
  })
  const mesh = new GeometryPreparation().prepare(member).shape
  const count = mesh.indices.length / 12

  const point = (angle: number) => [
    12 * Math.cos(angle) + 1.8 * Math.sin(angle),
    0,
    1.2 * Math.sin(angle)
  ]

  for (let i = 0; i < count; i++) {
    const a = point((i * 2 * Math.PI) / count),
      b = point(((i + 1) * 2 * Math.PI) / count),
      mid = point(((i + 0.5) * 2 * Math.PI) / count)
    const error = Math.hypot(...mid.map((v, j) => v - (a[j] + b[j]) / 2))

    expect(error).toBeLessThanOrEqual(0.001)
  }
})

it('rejects sparse translation entries instead of admitting a nonfinite transform', () => {
  const deformation = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]

  Reflect.deleteProperty(deformation, 3)
  expect(() => admitMember({ ...defaultMember, deformation })).toThrow()
})
