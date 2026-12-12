import { describe, expect, it } from 'vitest'
import { resolveRegions } from './fixtures/region-coverage.js'
import {
  resolvePixel,
  type ProjectedFace
} from './fixtures/general-coverage-reference.js'
import { visibilityPixelCases } from './fixtures/visibility-pixel-cases.js'

const background = [1, 1, 1] as const

function check(faces: ProjectedFace[]) {
  const source = JSON.stringify(faces)
  const expected = resolvePixel(faces, 0, 0, background).color

  for (const order of [faces, [...faces].reverse()]) {
    const result = resolveRegions(order, 0, 0, background)
    const bounded = resolveRegions(order, 0, 0, background, 0)

    result.color.forEach((value, i) =>
      expect(value).toBeCloseTo(expected[i], 8)
    )
    expect(result.area).toBeCloseTo(1, 10)
    expect(bounded.area).toBeCloseTo(1, 10)
    bounded.color.forEach((value, channel) => {
      expect(bounded.errorBounds[channel]).toBeLessThanOrEqual(0.0001)
      expect(Math.abs(value - expected[channel])).toBeLessThanOrEqual(
        bounded.errorBounds[channel] + 1e-8
      )
    })
  }

  expect(JSON.stringify(faces)).toBe(source)
}

describe('disjoint visibility regions', () => {
  it('retains unambiguous subpixel area without a minimum feature size', () => {
    for (const width of [1e-3, 1e-6, 1e-9]) {
      const faces: ProjectedFace[] = [
        {
          id: 0,
          polygon: [
            [0, 0],
            [width, 0],
            [width, 1],
            [0, 1]
          ],
          depth: [0, 0, 0],
          color: [0, 0, 0]
        }
      ]
      const result = resolveRegions(faces, 0, 0, background, 0)

      expect(result.color).toEqual([1 - width, 1 - width, 1 - width])
      expect(result.errorBounds).toEqual([0, 0, 0])
    }
  })

  it('rejects invalid integration budgets before producing output', () => {
    for (const budget of [-1, NaN, Infinity]) {
      expect(() => resolveRegions([], 0, 0, background, budget)).toThrow(
        'Color error budget'
      )
    }
  })
  it('retains convex regions without introducing fan diagonals after one source cut', () => {
    const faces: ProjectedFace[] = [
      {
        id: 0,
        polygon: [
          [-1, -1],
          [0.4, -1],
          [0.4, 2],
          [-1, 2]
        ],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      }
    ]
    const result = resolveRegions(faces, 0, 0, background)

    check(faces)
    expect(result.splits).toBe(1)
    expect(result.regions).toBe(3)
    expect(result.maximumStack).toBe(2)
  })

  it('does not split for a surface whose nearer plane lies outside its actual footprint', () => {
    const faces: ProjectedFace[] = [
      {
        id: 0,
        polygon: [
          [-1, -1],
          [3, -1],
          [-1, 3]
        ],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      },
      {
        id: 1,
        polygon: [
          [0.6, 0],
          [1, 0],
          [1, 0.4]
        ],
        depth: [1, 0, -0.5],
        color: [1, 0, 0]
      }
    ]

    check(faces)
    const result = resolveRegions(faces, 0, 0, background)

    expect(result.splits).toBe(0)
    expect(result.regions).toBe(1)
  })

  it('conserves all pixel area with empty input, shared edges, holes and coplanar ties', () => {
    check([])
    check([
      {
        id: 0,
        polygon: [
          [0, 0],
          [1, 0],
          [1, 1]
        ],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      },
      {
        id: 1,
        polygon: [
          [0, 0],
          [1, 1],
          [0, 1]
        ],
        depth: [1, -1, 0],
        color: [1, 0, 0]
      }
    ])
    check([
      {
        id: 2,
        polygon: [
          [0, 0],
          [0.25, 0],
          [0.25, 1],
          [0, 1]
        ],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      },
      {
        id: 1,
        polygon: [
          [0.75, 0],
          [1, 0],
          [1, 1],
          [0.75, 1]
        ],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      },
      {
        id: 9,
        polygon: [
          [0, 0],
          [0.25, 0],
          [0.25, 1],
          [0, 1]
        ],
        depth: [0, 0, 0],
        color: [1, 0, 0]
      }
    ])
  })

  it('resolves all tilted layer prefixes and relative-depth crossings independent of order', () => {
    for (let phase = 0; phase < 24; phase++) {
      const faces: ProjectedFace[] = Array.from({ length: 6 }, (_, i) => {
        const x = ((i * 17 + phase * 3) % 73) / 100,
          y = ((i * 11 + phase * 7) % 89) / 100

        return {
          id: i,
          polygon: [
            [x - 0.2, y - 0.1],
            [x + 0.6, y],
            [x + 0.2, y + 0.7]
          ],
          depth: [(i % 3) / 2, (i % 2) / 3, -i / 10],
          color: [i / 6, (i % 2) / 2, (i % 3) / 3]
        }
      })

      for (let length = 1; length <= faces.length; length++) {
        check(faces.slice(0, length))
      }
    }
  })

  it('retains positive subpixel strips through all translation phases', () => {
    for (const width of [0.1, 0.001, 0.000001]) {
      for (let phase = 0; phase < 16; phase++) {
        const x = phase / 17
        const faces: ProjectedFace[] = [
          {
            id: 0,
            polygon: [
              [x, 0],
              [x + width, 0],
              [x + width, 1],
              [x, 1]
            ],
            depth: [0, 0, 0],
            color: [0, 0, 0]
          }
        ]
        const result = resolveRegions(faces, 0, 0, background)

        expect(result.color[0]).toBeCloseTo(1 - width, 12)
        check(faces)
      }
    }
  })

  for (const fixture of visibilityPixelCases) {
    it(`preserves native projected input ${fixture.name}`, () => {
      const result = resolveRegions(fixture.faces, 0, 0, background)

      result.color.forEach((value, i) =>
        expect(value).toBeCloseTo(fixture.expected[i], 8)
      )
      check(fixture.faces)
    })
  }

  it('excludes proven hidden layers with linear work instead of repartitioning every subject', () => {
    const run = (length: number) => {
      const faces: ProjectedFace[] = Array.from({ length }, (_, i) => ({
        id: i,
        polygon: [
          [-1, -1],
          [3, -1],
          [-1, 3]
        ],
        depth: [0, 0, i / length],
        color: [i / length, 0, 0]
      }))
      const result = resolveRegions(faces, 0, 0, background)

      expect(result.color).toEqual([0, 0, 0])
      expect(result.splits).toBe(0)
      expect(result.regions).toBe(1)
      expect(result.maximumStack).toBe(1)

      return result.planeTests
    }

    expect(run(128)).toBeLessThanOrEqual(run(32) * 4.1)
  })
})
