// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { Box3, Quaternion, Vector3 } from 'three'
import { SpatialBoundsOwner } from '../spatial.js'
import {
  readSpatialDescriptor,
  type SpatialDescriptor
} from '../spatial-contract.js'

const mesh = (patch: Record<string, unknown> = {}) => {
  const value = readSpatialDescriptor({
    kind: 'mesh',
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    shape: { kind: 'box', size: [2, 4, 6] },
    color: 0,
    opacity: 1,
    wireframe: false,
    selectable: true,
    ...patch
  })

  if (value.kind !== 'mesh') {
    throw new Error('Expected mesh')
  }

  return value
}

it('bounds primitives, empty scenes and current mesh/instance transforms using corner equivalence', () => {
  const owner = new SpatialBoundsOwner()

  expect(owner.measure([])).toBeNull()
  for (const angle of [0, 0.6, Math.PI / 2]) {
    const q = new Quaternion().setFromAxisAngle(
      new Vector3(0.3, 0.8, 0.2).normalize(),
      angle
    )
    const value = mesh({
      position: [7, -2, 3],
      rotation: q.toArray(),
      scale: [2, 1, 3],
      instances: [
        {
          position: [2, 1, 0],
          rotation: [0, Math.sin(0.7 / 2), 0, Math.cos(0.7 / 2)],
          id: 'instance-1',
          scale: [1, 2, 0.5]
        },
        {
          position: [-3, 0, 5],
          rotation: [0, Math.sin(-0.4 / 2), 0, Math.cos(-0.4 / 2)],
          id: 'instance-2'
        }
      ]
    })
    const expected = new Box3()

    for (const instance of value.instances ?? []) {
      for (const x of [-1, 1]) {
        for (const y of [-2, 2]) {
          for (const z of [-3, 3]) {
            expected.expandByPoint(
              new Vector3(x, y, z)
                .multiply(new Vector3(...(instance.scale ?? [1, 1, 1])))
                .applyQuaternion(new Quaternion(...instance.rotation))
                .add(new Vector3(...instance.position))
                .multiply(new Vector3(...(value.scale ?? [1, 1, 1])))
                .applyQuaternion(q)
                .add(new Vector3(...value.position))
            )
          }
        }
      }
    }

    const result = owner.measure([value])

    if (!result) {
      throw new Error('Missing bounds')
    }

    result.min.forEach((n, i) =>
      expect(n).toBeCloseTo(expected.min.toArray()[i])
    )
    result.max.forEach((n, i) =>
      expect(n).toBeCloseTo(expected.max.toArray()[i])
    )
  }

  expect(
    owner.measure([mesh({ shape: { kind: 'sphere', radius: 2 } })])
  ).toEqual({ min: [-2, -2, -2], max: [2, 2, 2] })
  expect(
    owner.measure([mesh({ shape: { kind: 'capsule', radius: 1, length: 4 } })])
  ).toEqual({ min: [-1, -3, -1], max: [1, 3, 1] })
  owner.dispose()
  expect(() => owner.measure([])).toThrow(/disposed/)
})
it('scans admitted local vertices once, with bounded corner work for repeated placements', () => {
  const positions = Array.from({ length: 3000 }, (_, i) => i % 31)
  const value = mesh({
    shape: { kind: 'triangles', positions, indices: [0, 1, 2] },
    instances: [
      {
        position: [0, 0, 0],
        rotation: [0, Math.sin(0 / 2), 0, Math.cos(0 / 2)],
        id: 'instance-3'
      },
      {
        position: [2, 0, 1],
        rotation: [0, Math.sin(0.4 / 2), 0, Math.cos(0.4 / 2)],
        id: 'instance-4'
      }
    ]
  })
  const owner = new SpatialBoundsOwner()
  const min = vi.spyOn(Math, 'min')

  try {
    owner.measure([value])
    expect(min.mock.calls.length).toBeGreaterThanOrEqual(positions.length)
    min.mockClear()
    const moved = mesh({ ...value, position: [4, 2, 1] })
    const actual = owner.measure([moved])

    expect(min.mock.calls.length).toBeLessThanOrEqual(48)
    min.mockRestore()
    expect(actual).toEqual(new SpatialBoundsOwner().measure([moved]))
    const changed = mesh({
      ...moved,
      shape: { ...value.shape, positions: positions.map((n) => n * 2) }
    })

    expect(owner.measure([changed])).toEqual(
      new SpatialBoundsOwner().measure([changed])
    )
    expect(owner.measure([changed])).not.toEqual(actual)
  } finally {
    min.mockRestore()
    owner.dispose()
  }
})
it('validates unadmitted caller data before retained lookup without freezing result values', () => {
  const positions = [0, 0, 0, 1, 0, 0, 0, 1, 2]
  const value = {
    ...mesh(),
    shape: Object.freeze({ kind: 'triangles', positions, indices: [0, 1, 2] })
  } as SpatialDescriptor & { kind: 'mesh' }
  const owner = new SpatialBoundsOwner()
  const before = owner.measure([value])

  if (!before) {
    throw new Error('Missing bounds')
  }

  expect(Object.isFrozen(before.min)).toBe(false)
  positions[3] = 8
  expect(owner.measure([value])?.max[0]).toBe(8)
  positions[3] = NaN
  expect(() => owner.measure([value])).toThrow()
  expect(before.max[0]).toBe(1)
  owner.dispose()
})

it('evaluates each admitted placement extent once instead of reducing eight transformed corners', () => {
  const owner = new SpatialBoundsOwner()
  const value = mesh({
    position: [5, 7, 11],
    rotation: new Quaternion()
      .setFromAxisAngle(new Vector3(0, 1, 0), 0.7)
      .toArray(),
    scale: [2, 3, 4]
  })

  owner.measure([value])
  const minimum = vi.spyOn(Math, 'min')
  let result, calls

  try {
    result = owner.measure([value])
    calls = minimum.mock.calls.length
  } finally {
    minimum.mockRestore()
    owner.dispose()
  }

  expect(calls).toBeLessThanOrEqual(3)
  expect(result).toEqual(new SpatialBoundsOwner().measure([value]))
})

it('keeps finite off-center geometry bounds finite when forming affine centers', () => {
  const owner = new SpatialBoundsOwner()
  const value = mesh({
    shape: {
      kind: 'triangles',
      positions: [1e308, 0, 0, 1.1e308, 0, 0, 1e308, 1, 0],
      indices: [0, 1, 2]
    }
  })

  const bounds = owner.measure([value])

  if (!bounds) {
    throw new Error('Missing finite bounds')
  }

  expect(bounds.min[0] / 1e308).toBeCloseTo(1, 12)
  expect(bounds.max[0] / 1e308).toBeCloseTo(1.1, 12)
  owner.dispose()
})

it('measures a retained mesh after a position detail without readmitting or freezing its values', async () => {
  const { updateSpatialDescriptor } = await import('../spatial-contract.js')
  const owner = new SpatialBoundsOwner()
  const initial = mesh()

  owner.measure([initial])
  const position = [10, 20, 30]
  const freeze = vi.spyOn(Object, 'freeze')
  const clone = vi.spyOn(globalThis, 'structuredClone')
  let next, bounds, work

  try {
    next = updateSpatialDescriptor(initial, { position })
    if (next.kind !== 'mesh') {
      throw new Error('Expected mesh')
    }

    bounds = owner.measure([next])
    work = { freeze: freeze.mock.calls.length, clone: clone.mock.calls.length }
  } finally {
    freeze.mockRestore()
    clone.mockRestore()
    owner.dispose()
  }

  expect(work).toEqual({ freeze: 0, clone: 0 })
  expect(next.position).toBe(position)
  expect(next.shape).toBe(initial.shape)
  expect(bounds).toEqual({ min: [9, 18, 27], max: [11, 22, 33] })
})
