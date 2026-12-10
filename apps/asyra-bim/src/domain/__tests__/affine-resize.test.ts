import { expect, it } from 'vitest'
import { admitMember, defaultMember } from '../member.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

it('represents nonuniform extents with scale without altering parametric geometry', () => {
  const member = admitMember({
    ...defaultMember,
    scale: [2, 3, 4],
    position: [1, 2, 3]
  })
  const mesh = new GeometryPreparation().prepare(member).shape
  const world = [0, 1, 2].map((axis) =>
    mesh.positions
      .filter((_, i) => i % 3 === axis)
      .map((v) => v * Math.abs(member.scale[axis]) + member.position[axis])
  )

  expect(
    world.map((values) => [Math.min(...values), Math.max(...values)])
  ).toEqual([
    [0.5, 1.5],
    [2, 11],
    [2, 4]
  ])
  expect(member.geometry).toEqual(defaultMember.geometry)
})

it('retains primitive tessellation through positive resize and pose updates', () => {
  const owner = new GeometryPreparation()
  let previous = owner.prepare(defaultMember)
  const original = previous.shape

  for (let i = 1; i <= 20; i++) {
    previous = owner.prepare(
      admitMember({ ...defaultMember, scale: [1 + i / 10, 2, 1] }),
      previous
    )
    expect(previous.shape).toBe(original)
  }

  expect(owner.builds).toBe(1)
  expect(owner.reflections).toBe(0)
  expect(
    owner.prepare({ ...previous.member, position: [1, 2, 3] }, previous).shape
  ).toBe(original)
})

it('preserves outward normals and winding under signed nonuniform scale', () => {
  const member = admitMember({ ...defaultMember, scale: [-2, 3, 4] })
  const mesh = new GeometryPreparation().prepare(member).shape

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices
      .slice(i, i + 3)
      .map((index) =>
        mesh.positions
          .slice(index * 3, index * 3 + 3)
          .map((v, j) => v * Math.abs(member.scale[j]))
      )
    const ab = b.map((v, j) => v - a[j]),
      ac = c.map((v, j) => v - a[j])
    const cross = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0]
    ]
    const raw = mesh.normals
      .slice(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3)
      .map((v, j) => v / Math.abs(member.scale[j]))
    const n = raw.map((v) => v / Math.hypot(...raw))

    expect(cross.reduce((sum, v, j) => sum + v * n[j], 0)).toBeGreaterThan(0)
    expect(ab.reduce((sum, v, j) => sum + v * n[j], 0)).toBeCloseTo(0, 10)
    expect(Math.hypot(...n)).toBeCloseTo(1, 10)
  }
})

it('preserves world chord tolerance and reuses curve precision between required refinements', () => {
  const owner = new GeometryPreparation()
  const member = admitMember({
    ...defaultMember,
    geometry: {
      kind: 'round',
      radius: 0.6,
      topRadius: 0.6,
      height: 3,
      tolerance: 0.001
    },
    scale: [20, 1, 2]
  })
  const prepared = owner.prepare(member),
    count = prepared.shape.indices.length / 12

  const point = (angle: number) => [
    12 * Math.cos(angle),
    0,
    1.2 * Math.sin(angle)
  ]

  for (let i = 0; i < count; i++) {
    const a = point((i * 2 * Math.PI) / count),
      b = point(((i + 1) * 2 * Math.PI) / count),
      mid = point(((i + 0.5) * 2 * Math.PI) / count)

    expect(
      Math.hypot(...mid.map((v, j) => v - (a[j] + b[j]) / 2))
    ).toBeLessThanOrEqual(0.001)
  }

  expect(owner.prepare({ ...member, scale: [21, 1, 2] }, prepared).shape).toBe(
    prepared.shape
  )
  expect(owner.builds).toBe(1)
  expect(
    owner.prepare({ ...member, scale: [33, 1, 2] }, prepared).shape
  ).not.toBe(prepared.shape)
  expect(owner.builds).toBe(2)
})

it('rejects collapsed, nonfinite and sparse scale before mesh preparation', () => {
  const sparse = [1, 1, 1]

  Reflect.deleteProperty(sparse, 1)
  for (const scale of [[0, 1, 1], [NaN, 1, 1], sparse]) {
    expect(() => admitMember({ ...defaultMember, scale })).toThrow()
  }
})
