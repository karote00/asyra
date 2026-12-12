import { describe, expect, it } from 'vitest'
import {
  convexHull,
  coverageErrors,
  coverageImage,
  intersectConvex,
  pixelCoverage
} from './fixtures/coverage-oracle.js'

describe('independent pixel coverage oracle', () => {
  it('conserves fractional rectangular area across translation and winding', () => {
    for (let i = 0; i < 16; i++) {
      const x = 2 + i / 16
      const rect = [
        [x, 2],
        [x + 0.125, 2],
        [x + 0.125, 6],
        [x, 6]
      ] as const
      const forward = coverageImage(rect, 10, 10)

      expect(forward.reduce((a, b) => a + b, 0)).toBeCloseTo(0.5, 10)
      expect(coverageImage([...rect].reverse(), 10, 10)).toEqual(forward)
    }
  })

  it('clips diagonals analytically and removes interior hull vertices', () => {
    expect(
      pixelCoverage(
        [
          [0, 0],
          [2, 0],
          [0, 2]
        ],
        0,
        0
      )
    ).toBe(1)
    expect(
      pixelCoverage(
        [
          [0, 0],
          [2, 0],
          [0, 2]
        ],
        1,
        0
      )
    ).toBe(0.5)
    expect(
      convexHull([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0.5, 0.5]
      ])
    ).toHaveLength(4)
    expect(coverageImage([], 2, 2)).toEqual(new Float64Array(4))
  })

  it('detects missing coverage, displaced history and blur despite equal total contrast', () => {
    const reference = [0, 0, 1, 0, 0]

    expect(coverageErrors([0, 0, 0, 0, 0], reference).absoluteError).toBe(1)
    expect(coverageErrors([0, 1, 0, 0, 0], reference).outsideInk).toBe(1)
    const blur = coverageErrors([0, 0.25, 0.5, 0.25, 0], reference)

    expect(blur.actualInk).toBe(blur.referenceInk)
    expect(blur.outsideInk).toBe(0.5)
    expect(blur.interiorError).toBe(0.5)
    expect(coverageErrors(reference, reference).absoluteError).toBe(0)
  })

  it('subtracts occlusion by exact polygon intersection, not multiplication of pixel averages', () => {
    const subject = [
      [0, 0],
      [0.75, 0],
      [0.75, 1],
      [0, 1]
    ] as const
    const occluder = [
      [0.5, 0],
      [1, 0],
      [1, 1],
      [0.5, 1]
    ] as const

    expect(pixelCoverage(intersectConvex(subject, occluder), 0, 0)).toBe(0.25)
    expect(
      pixelCoverage(subject, 0, 0) -
        pixelCoverage(intersectConvex(subject, occluder), 0, 0)
    ).toBe(0.5)
  })
})
