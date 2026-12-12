import { describe, expect, it } from 'vitest'
import { CreationTools } from '../tools.js'
import { createResize, resizeMember, rotatePoint } from '../resize.js'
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
        const [x, y, z] = mesh.positions
          .slice(i, i + 3)
          .map((v, j) => v * Math.abs(member.scale[j]))
        const tx = 2 * (q[1] * z - q[2] * y),
          ty = 2 * (q[2] * x - q[0] * z),
          tz = 2 * (q[0] * y - q[1] * x)

        world.push([
          x + q[3] * tx + q[1] * tz - q[2] * ty + member.position[0],
          y + q[3] * ty + q[2] * tx - q[0] * tz + member.position[1],
          z + q[3] * tz + q[0] * ty - q[1] * tx + member.position[2]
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

      expect(
        rotatePoint(
          [-0.5 * reverse.scale[0], 0, -0.5 * reverse.scale[2]],
          reverse.rotation
        ).map((v, i) => v + reverse.position[i])
      ).toEqual([2, 3, 4])
      expect(reverse.geometry).toEqual(member.geometry)
    })
  }
})

it('rejects a non-object frame instead of generating shear during resize', () => {
  const tool = CreationTools[0]

  expect(() =>
    createResize(
      tool.member,
      new GeometryPreparation().prepare(tool.member).shape,
      [0, 0, 0],
      [
        [Math.SQRT1_2, 0, -Math.SQRT1_2],
        [0, 1, 0],
        [Math.SQRT1_2, 0, Math.SQRT1_2]
      ]
    )
  ).toThrow(/object frame/)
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
  expect(free.rotation).toEqual(constrainedResult.rotation)
  expect(free.scale[0]).not.toEqual(constrainedResult.scale[0])
  expect(free.scale[1]).toEqual(constrainedResult.scale[1])
})

it('keeps the grabbed world corner fixed for rotated and reflected members', () => {
  const rotations = [
    [Math.sin(0.4), 0, 0, Math.cos(0.4)],
    [0, Math.sin(0.6), 0, Math.cos(0.6)],
    [0.2, -0.3, 0.4, Math.sqrt(0.71)]
  ] as const

  for (const rotation of rotations) {
    const member = {
      ...CreationTools[0].member,
      rotation,
      scale: [-2, 3, 0.5] as const
    }
    const owner = new GeometryPreparation()
    const axes = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1]
    ].map((axis) =>
      rotatePoint(axis as [number, number, number], rotation)
    ) as unknown as readonly [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number]
    ]
    const anchor = [4, 7, 8] as const
    const source = createResize(
      member,
      owner.prepare(member).shape,
      anchor,
      axes
    )
    const extents = [-2, 5, 3] as const
    const result = resizeMember(source, extents)

    const world = (p: readonly number[]) =>
      rotatePoint(
        p.map((v, i) => v * result.scale[i]) as [number, number, number],
        result.rotation
      ).map((v, i) => v + result.position[i])

    world([0.5, 0, -0.5]).forEach((v, i) => expect(v).toBeCloseTo(anchor[i], 9))
    const opposite = anchor.map(
      (v, i) => v + axes.reduce((sum, axis, j) => sum + axis[i] * extents[j], 0)
    )

    world([-0.5, 1, 0.5]).forEach((v, i) =>
      expect(v).toBeCloseTo(opposite[i], 9)
    )
    expect(result.geometry).toBe(member.geometry)
    expect(result.rotation).toBe(member.rotation)
  }
})
