import { afterEach, expect, it, vi } from 'vitest'
import { IDENTITY_POSE } from '../../../domain/math'
import type { ConvexShape } from '../convex-query'
import {
  ops,
  type Packet,
  transportBackward
} from './adjacent-witness-profile-support'

afterEach(() => vi.restoreAllMocks())

it('encloses exact source vertices and their rational squared distance while transporting backward in time', () => {
  // A cube corner (1/8,1/8,1/8) under exact quarter-turn then translation.
  const geometry = {
    kind: 'box' as const,
    size: [1 / 4, 1 / 4, 1 / 4] as const
  }

  const shape = (
    position: readonly [number, number, number],
    rotation: readonly [number, number, number, number] = [0, 0, 0, 1]
  ): ConvexShape => ({
    geometry,
    pose: ops.fromPose({ ...IDENTITY_POSE, position, rotation })
  })

  const source: Packet = {
    segment: 1,
    time: 1,
    boundary: 1,
    shapes: [
      shape([1 / 2, 0, 0], [0, 0, 1, 1]),
      shape([-1 / 8, -1 / 8, -1 / 8])
    ],
    evidence: {
      lower: 0,
      upper: 1,
      penetration: false,
      converged: false,
      iterations: 1,
      axis: [1, 0, 0],
      witnessA: [
        [3 / 8, 3 / 8],
        [1 / 8, 1 / 8],
        [1 / 8, 1 / 8]
      ],
      witnessB: [
        [0, 0],
        [0, 0],
        [0, 0]
      ]
    }
  }
  let work = 0
  const result = transportBackward(
    source,
    {
      segment: 0,
      time: 0,
      boundary: 1,
      shapes: [shape([0, 0, 0]), shape([-1 / 8, -1 / 8, -1 / 8])]
    },
    () => work++
  )

  expect(work).toBe(6)
  result.a.forEach((axis) => {
    expect(axis[0]).toBeLessThanOrEqual(1 / 8)
    expect(axis[1]).toBeGreaterThanOrEqual(1 / 8)
  })
  result.b.forEach((axis) => {
    expect(axis[0]).toBeLessThanOrEqual(0)
    expect(axis[1]).toBeGreaterThanOrEqual(0)
  })
  const view = new DataView(new ArrayBuffer(8))

  view.setFloat64(0, result.upper)
  const bits = view.getBigUint64(0),
    exponent = Number((bits >> 52n) & 2047n)
  let n = bits & ((1n << 52n) - 1n)

  if (exponent) {
    n += 1n << 52n
  }

  const shift = exponent ? exponent - 1075 : -1074,
    d = shift < 0 ? 1n << BigInt(-shift) : 1n

  if (shift >= 0) {
    n <<= BigInt(shift)
  }

  expect(n * n * 64n).toBeGreaterThanOrEqual(d * d * 3n)
})
