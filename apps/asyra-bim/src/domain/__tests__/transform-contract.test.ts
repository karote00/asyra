import { expect, it } from 'vitest'
import { defaultMember, admitMember } from '../member.js'
import { MemberPropertyOwners } from '../member-properties.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

it('owns scale separately and rejects matrix state in ordinary members', () => {
  expect(defaultMember).toHaveProperty('scale', [1, 1, 1])
  expect(defaultMember).not.toHaveProperty('deformation')
  expect(MemberPropertyOwners).toHaveProperty('scale.slot', 'memberScale')
  expect(MemberPropertyOwners).not.toHaveProperty('deformation')
  expect(() =>
    admitMember({
      ...defaultMember,
      deformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
    })
  ).toThrow()
})

it('admits independent signed scale and rejects collapsed or malformed axes', () => {
  expect(admitMember({ ...defaultMember, scale: [2, -3, 0.5] }).scale).toEqual([
    2, -3, 0.5
  ])
  for (const scale of [
    [0, 1, 1],
    [Infinity, 1, 1],
    [1, 2],
    Array(3),
    [1, 2, 3, 4]
  ]) {
    expect(() => admitMember({ ...defaultMember, scale })).toThrow()
  }
})

it('retains source mesh across positive resize and derives mirror geometry only when signs change', () => {
  const owner = new GeometryPreparation()
  const original = owner.prepare(defaultMember)
  const stretched = owner.prepare(
    admitMember({ ...defaultMember, scale: [2, 3, 4] }),
    original
  )

  expect(stretched.shape).toBe(original.shape)
  expect(owner.builds).toBe(1)
  const mirrored = owner.prepare(
    admitMember({ ...defaultMember, scale: [-2, 3, 4] }),
    stretched
  )

  expect(mirrored.shape).not.toBe(stretched.shape)
  expect(owner.builds).toBe(1)
  expect(owner.reflections).toBe(1)
  expect(
    owner.prepare(
      admitMember({ ...defaultMember, scale: [-4, 6, 8] }),
      mirrored
    ).shape
  ).toBe(mirrored.shape)
  expect(owner.prepare(defaultMember, mirrored).shape).toBe(original.shape)
})

it('rejects malformed fixed affine geometry without inferring missing offsets', () => {
  const geometry = {
    kind: 'affine-solid',
    source: defaultMember.geometry,
    linear: [1, 0.2, 0, 0, 1, 0, 0, 0, 1],
    offset: [0, 0, 0]
  }

  for (const invalid of [
    { ...geometry, offset: undefined },
    { ...geometry, offset: [0, 0] },
    { ...geometry, linear: Array(9) },
    { ...geometry, linear: [0, 0, 0, 0, 1, 0, 0, 0, 1] },
    { ...geometry, source: geometry }
  ]) {
    expect(() => admitMember({ ...defaultMember, geometry: invalid })).toThrow()
  }
})
