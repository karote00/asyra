import { describe, expect, it } from 'vitest'
import { CreationTools } from '../tools.js'
import { createResize, resizeMember } from '../resize.js'
import { GeometryPreparation } from '../../geometry/prepare.js'

const frame = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1]
] as const

describe('shared anchored resize', () => {
  for (const tool of CreationTools) {
    it(`${tool.id} retains one source and independently changes view extents`, () => {
      const preparation = new GeometryPreparation()
      const source = createResize(
        tool.member,
        preparation.prepare(tool.member).shape,
        [2, 3, 4],
        frame
      )
      const member = resizeMember(source, [5, 2, 0.1])

      expect(member.geometry).toEqual(tool.member.geometry)
      expect(member.fill).toEqual(tool.member.fill)
      const mesh = preparation.prepare(member).shape
      // Apply the retained tool rotation to local transformed vertices.
      const q = member.rotation
      const world = [] as number[][]

      for (let i = 0; i < mesh.positions.length; i += 3) {
        const [x, y, z] = mesh.positions.slice(i, i + 3)
        const tx = 2 * (q[1] * z - q[2] * y),
          ty = 2 * (q[2] * x - q[0] * z),
          tz = 2 * (q[0] * y - q[1] * x)

        world.push([
          x + q[3] * tx + q[1] * tz - q[2] * ty + 2,
          y + q[3] * ty + q[2] * tx - q[0] * tz + 3,
          z + q[3] * tz + q[0] * ty - q[1] * tx + 4
        ])
      }

      for (let axis = 0; axis < 3; axis++) {
        expect(
          Math.abs(Math.min(...world.map((p) => p[axis])) - [2, 3, 4][axis])
        ).toBeLessThan(0.001)
        expect(
          Math.abs(Math.max(...world.map((p) => p[axis])) - [7, 5, 4.1][axis])
        ).toBeLessThan(0.001)
      }

      const reverse = resizeMember(source, [-5, 2, 0.1])

      expect(reverse.position).toEqual(member.position)
      expect(reverse.geometry).toEqual(member.geometry)
    })
  }
})

it('resizes all three world extents from an oblique frame without accumulating', () => {
  const tool = CreationTools[0]
  const preparation = new GeometryPreparation()
  const basis = [
    [Math.SQRT1_2, 0, -Math.SQRT1_2],
    [-0.5, Math.SQRT1_2, -0.5],
    [0.5, Math.SQRT1_2, 0.5]
  ] as const
  const source = createResize(
    tool.member,
    preparation.prepare(tool.member).shape,
    [0, 0, 0],
    basis
  )
  const a = preparation.prepare(resizeMember(source, [2, 3, 0.1])).shape
  const b = preparation.prepare(resizeMember(source, [4, 7, 0.1])).shape

  for (let axis = 0; axis < 3; axis++) {
    const extent = (values: readonly number[]) => {
      const selected = values.filter((_, i) => i % 3 === axis)

      return Math.max(...selected) - Math.min(...selected)
    }

    expect(extent(b.positions)).toBeGreaterThan(extent(a.positions))
  }
})

it('accepts a different extent policy without replacing the source or resize operation', () => {
  const member = CreationTools[0].member
  const source = createResize(
    member,
    new GeometryPreparation().prepare(member).shape,
    [0, 0, 0],
    frame
  )

  const independent = (input: readonly [number, number, number]) => input

  const constrained = (input: readonly [number, number, number]) =>
    [
      Math.max(input[0], input[1]),
      Math.max(input[0], input[1]),
      input[2]
    ] as const

  const input = [2, 5, 0.1] as const
  const free = resizeMember(source, independent(input))
  const constrainedResult = resizeMember(source, constrained(input))

  expect(free.geometry).toBe(member.geometry)
  expect(constrainedResult.geometry).toBe(member.geometry)
  expect(free.position).toEqual(constrainedResult.position)
  expect(free.deformation[0]).not.toEqual(constrainedResult.deformation[0])
  expect(free.deformation[5]).toEqual(constrainedResult.deformation[5])
})
