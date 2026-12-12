import { expect, it } from 'vitest'
import { defaultMember } from '../member.js'
import {
  createResize,
  objectResizeFrame,
  creationResizePolicy,
  pointerResizeExtents,
  resizeMember
} from '../resize.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

const source = () =>
  createResize(
    defaultMember,
    new GeometryPreparation().prepare(defaultMember).shape,
    [0, 0, 0],
    objectResizeFrame(defaultMember)
  )

it('resolves all three object dimensions from an oblique pointer displacement', () => {
  const input = source()
  const normal = [1, 1, 1].map((v) => v / Math.sqrt(3)) as [
    number,
    number,
    number
  ]
  const policy = creationResizePolicy(input, normal)

  expect(policy.fixed).toEqual([null, null, null])
  const result = pointerResizeExtents(
    input,
    [4, 2, -6],
    [1, 1, 1],
    policy.fixed
  )

  expect(result.extents).toEqual([4, 2, -6])
  const member = resizeMember(input, result.extents)

  expect(member.scale[0]).toBe(8)
  expect(member.scale[1]).toBeCloseTo(2 / 3)
  expect(member.scale[2]).toBe(-12)
})

it('retains a face-view default depth away from the camera instead of a 0.1 sheet', () => {
  const input = source()
  const policy = creationResizePolicy(input, [0, 0, -1])

  expect(policy.fixed).toEqual([null, null, -0.5])
  const result = pointerResizeExtents(input, [4, 2, 0], [1, 1, 1], policy.fixed)

  expect(result.extents).toEqual([4, 2, -0.5])
})

it('retains a sign through the zero dead zone without moving the source anchor', () => {
  const input = source()
  const first = pointerResizeExtents(
    input,
    [-2, 3, -4],
    [1, 1, 1],
    [null, null, null]
  )
  const zero = pointerResizeExtents(input, [0, 0, 0], first.signs, [
    null,
    null,
    null
  ])

  expect(zero.extents).toEqual([-0.001, 0.001, -0.001])
  const resized = resizeMember(input, zero.extents)

  expect([
    -0.25 * resized.scale[0] + resized.position[0],
    resized.position[1],
    -0.25 * resized.scale[2] + resized.position[2]
  ]).toEqual(input.anchor)
})
