import { afterEach, expect, it, vi } from 'vitest'
import { IDENTITY_POSE } from '../../../domain/math'
import * as mesh from '../mesh-index'
import { projectedBoundsGap } from '../mesh-projection'
import { ops, directions, crossGap } from './cross-axis-profile-support'

afterEach(() => vi.restoreAllMocks())

it('certifies independent rational skew boxes that overlap on all six face directions', () => {
  const bounds: mesh.Bounds = [
    [-1, 1],
    [-1 / 128, 1 / 128],
    [-1 / 128, 1 / 128]
  ]
  const a = ops.fromPose(IDENTITY_POSE),
    b = ops.fromPose({
      ...IDENTITY_POSE,
      position: [0, 1 / 16, 1 / 4],
      rotation: [1, 2, 3, 4]
    })
  // Exact normalized integer quaternion: R = [[2,-10,11],[14,5,2],[-5,10,10]] / 15.
  // All corner coordinates below use the independent common denominator 1920.
  const corners = [-1n, 1n].flatMap((x) =>
    [-1n, 1n].flatMap((y) => [-1n, 1n].map((z) => [x, y, z]))
  )
  const ac = corners.map(([x, y, z]) => [1920n * x, 15n * y, 15n * z])
  const bc = corners.map(([x, y, z]) => [
    256n * x - 10n * y + 11n * z,
    1792n * x + 5n * y + 2n * z + 120n,
    -640n * x + 10n * y + 10n * z + 480n
  ])

  const dot = (p: bigint[], axis: bigint[]) =>
    p.reduce((sum, v, i) => sum + v * axis[i], 0n)

  const min = (v: bigint[]) => v.reduce((a, b) => (a < b ? a : b)),
    max = (v: bigint[]) => v.reduce((a, b) => (a > b ? a : b))

  const gap = (axis: bigint[]) =>
    max([
      min(bc.map((p) => dot(p, axis))) - max(ac.map((p) => dot(p, axis))),
      min(ac.map((p) => dot(p, axis))) - max(bc.map((p) => dot(p, axis)))
    ])

  for (const axis of [
    [15n, 0n, 0n],
    [0n, 15n, 0n],
    [0n, 0n, 15n],
    [2n, 14n, -5n],
    [-10n, 5n, 10n],
    [11n, 2n, 10n]
  ]) {
    expect(gap(axis)).toBeLessThan(0n)
  }

  expect(gap([0n, 5n, 14n])).toBe(6720n) // 6720/28800 = 7/30.
  expect(projectedBoundsGap(bounds, a, bounds, b, 0, () => undefined)).toBe(0)
  let preparation = 0,
    attempts = 0
  const axes = directions(a, b, () => preparation++)
  const lower = crossGap(bounds, a, bounds, b, axes, () => attempts++)

  expect(preparation).toBe(15)
  expect(attempts).toBe(9)
  expect(lower).toBeGreaterThan(1 / 5)
  // Exact closest supporting edges lie inside both long extents; distance²=49/884.
  expect(lower * lower).toBeLessThanOrEqual(49 / 884)
})
