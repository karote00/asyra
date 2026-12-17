import { afterEach, expect, it, vi } from 'vitest'
import { IDENTITY_POSE } from '../../../domain/math'
import type { ConvexShape } from '../convex-query'
import {
  ops,
  type Packet,
  transport
} from './nonwarning-boundary-profile-support'

afterEach(() => vi.restoreAllMocks())

it.each([1 / 8, 1 / 16])(
  'retains exact source points when nonwarning upper %s transports below threshold',
  (gap) => {
    const geometry = {
      kind: 'box' as const,
      size: [1 / 4, 1 / 4, 1 / 4] as const
    }

    const shape = (x: number): ConvexShape => ({
      geometry,
      pose: ops.fromPose({ ...IDENTITY_POSE, position: [x, 0, 0] })
    })

    const a = shape(0),
      oldB = shape(1 / 4 + gap),
      nextB = shape(9 / 32)
    const packet: Packet = {
      shapes: [a, oldB],
      a: [
        [1 / 8, 1 / 8],
        [0, 0],
        [0, 0]
      ],
      b: [
        [1 / 8 + gap, 1 / 8 + gap],
        [0, 0],
        [0, 0]
      ],
      upper: gap
    }
    let work = 0
    const result = transport(packet, a, nextB, () => {
      work++
    })

    expect(packet.upper).toBeGreaterThanOrEqual(1 / 16)
    expect(work).toBe(6)
    expect(result.a[0][0]).toBeLessThanOrEqual(1 / 8)
    expect(result.a[0][1]).toBeGreaterThanOrEqual(1 / 8)
    expect(result.b[0][0]).toBeLessThanOrEqual(5 / 32)
    expect(result.b[0][1]).toBeGreaterThanOrEqual(5 / 32)
    expect(result.upper).toBeGreaterThanOrEqual(1 / 32)
    expect(result.upper).toBeLessThan(1 / 16)
  }
)
