import { expect, it } from 'vitest'
import cases from './fixtures/landmark-pixel-cases.json'
import { resolveRegions } from './fixtures/region-coverage.js'
import type { ProjectedFace } from './fixtures/general-coverage-reference.js'

// Native Float32 source records from the complete App query. No fixture-specific resolver.
it.each(cases)(
  '$name retains finite conserved coverage within region work bounds',
  (sample) => {
    const faces = sample.faces as ProjectedFace[]
    const exact = resolveRegions(
      faces,
      sample.pixel[0],
      sample.pixel[1],
      [1, 1, 1]
    )
    const before = JSON.stringify(faces)
    const result = resolveRegions(
      faces,
      sample.pixel[0],
      sample.pixel[1],
      [1, 1, 1],
      0
    )

    console.info(JSON.stringify({ name: sample.name, ...result }))
    expect(result.errorBounds).toHaveLength(3)
    for (let channel = 0; channel < 3; channel++) {
      expect(result.errorBounds[channel]).toBeLessThanOrEqual(0)
      expect(
        Math.abs(result.color[channel] - exact.color[channel])
      ).toBeLessThanOrEqual(result.errorBounds[channel] + 1e-9)
    }

    expect(JSON.stringify(faces)).toBe(before)
    const reversed = resolveRegions(
      [...faces].reverse(),
      sample.pixel[0],
      sample.pixel[1],
      [1, 1, 1],
      0
    )

    expect(reversed).toEqual(result)
    expect(result.area).toBeCloseTo(1, 8)
    expect(
      result.color.every(
        (value) => Number.isFinite(value) && value >= 0 && value <= 1
      )
    ).toBe(true)
    expect(result.regions).toBeLessThanOrEqual(4096)
    expect(result.maximumStack).toBeLessThanOrEqual(64)
  },
  10000
)
