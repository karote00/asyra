import { describe, expect, it } from 'vitest'
import {
  visibleCoverage,
  type CoverageFace
} from './fixtures/visible-coverage.js'

const square = (
  depth: readonly [number, number, number],
  ink = 1
): CoverageFace => ({
  polygon: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1]
  ],
  depth,
  ink,
  solid: ink
})

describe('visible pixel area reference', () => {
  it('rejects unsupported overlap instead of returning plausible coverage', () => {
    expect(() =>
      visibleCoverage([square([0, 0, 0]), square([0, 0, 0], 0)], 1, 1)
    ).toThrow('Coincident')
    expect(() =>
      visibleCoverage(
        [
          square([0, 0, 0]),
          square([0, 0, 0], 0),
          { ...square([0, 0, 0]), solid: 2 }
        ],
        1,
        1
      )
    ).toThrow('two convex solids')
  })
  it('partitions a pixel at the actual depth crossing instead of sorting whole objects', () => {
    const dark = square([1, 0, -0.5])
    const light = square([0, 0, 0], 0)

    expect(visibleCoverage([dark, light], 1, 1)[0]).toBeCloseTo(0.5, 12)
    expect(visibleCoverage([light, dark], 1, 1)[0]).toBeCloseTo(0.5, 12)
  })

  it('preserves subpixel holes and touching boundaries without alpha multiplication', () => {
    const dark = square([0, 0, 0.5])
    const light = square([0, 0, 0], 0)

    light.polygon = [
      [0.4, 0],
      [0.6, 0],
      [0.6, 1],
      [0.4, 1]
    ]
    expect(visibleCoverage([dark, light], 1, 1)[0]).toBeCloseTo(0.8, 12)
    const left = {
      ...dark,
      polygon: [
        [0, 0],
        [0.4, 0],
        [0.4, 1],
        [0, 1]
      ] as const
    }
    const right = {
      ...dark,
      solid: 2,
      polygon: [
        [0.4, 0],
        [1, 0],
        [1, 1],
        [0.4, 1]
      ] as const
    }

    expect(visibleCoverage([left, right], 1, 1)[0]).toBeCloseTo(1, 12)
  })

  it('clips near and far depth per surface without retaining removed surfaces', () => {
    expect(visibleCoverage([square([2, 0, -2])], 1, 1)[0]).toBeCloseTo(0.5, 12)
    expect(visibleCoverage([square([2, 0, 0])], 1, 1)[0]).toBeCloseTo(0.5, 12)
    expect(visibleCoverage([], 1, 1)[0]).toBe(0)
  })
})
