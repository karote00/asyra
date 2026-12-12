import { expect, it } from 'vitest'
import { resolveRegions } from './fixtures/region-coverage.js'
import type { ProjectedFace } from './fixtures/general-coverage-reference.js'

function subdivided(faces: ProjectedFace[], divisions: number) {
  const scaled = faces.map((face) => ({
    ...face,
    polygon: face.polygon.map(
      ([x, y]) => [x * divisions, y * divisions] as const
    ),
    depth: [
      face.depth[0] / divisions,
      face.depth[1] / divisions,
      face.depth[2]
    ] as const
  }))
  const color = [0, 0, 0]
  let area = 0

  for (let y = 0; y < divisions; y++) {
    for (let x = 0; x < divisions; x++) {
      const result = resolveRegions(scaled, x, y, [1, 1, 1], 0)

      area += result.area / (divisions * divisions)
      result.color.forEach(
        (value, channel) => (color[channel] += value / (divisions * divisions))
      )
    }
  }

  return { color, area }
}

it('preserves arbitrarily thin contrast across exact cell boundaries', () => {
  for (const divisions of [1, 2, 4, 8, 16, 32]) {
    for (const width of [1e-3, 1e-6, 1e-9]) {
      for (const phase of [0.125, 0.251, 0.4999]) {
        const faces: ProjectedFace[] = [
          {
            id: 0,
            polygon: [
              [phase, 0],
              [phase + width, 0],
              [phase + width, 1],
              [phase, 1]
            ],
            depth: [0, 0, 0],
            color: [0, 0, 0]
          }
        ]
        const result = subdivided(faces, divisions)

        expect(result.area).toBeCloseTo(1, 12)
        expect((1 - result.color[0]) / width).toBeCloseTo(1, 5)
      }
    }
  }
})

it('preserves depth-crossing and coplanar ownership independently of partition size', () => {
  const faces: ProjectedFace[] = [
    {
      id: 0,
      polygon: [
        [-1, -1],
        [2, -1],
        [2, 2],
        [-1, 2]
      ],
      depth: [1, 1, -0.8],
      color: [1, 0, 0]
    },
    {
      id: 1,
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ],
      depth: [0, 0, 0],
      color: [0, 0, 1]
    },
    {
      id: 2,
      polygon: [
        [0.2, 0.1],
        [0.8, 0.2],
        [0.4, 0.9]
      ],
      depth: [0, 0, 0],
      color: [0, 1, 0]
    },
    {
      id: 3,
      polygon: [
        [0.2, 0.1],
        [0.8, 0.2],
        [0.4, 0.9]
      ],
      depth: [-1, 0, 0.25],
      color: [0.3, 0.6, 0.7]
    }
  ]
  const before = JSON.stringify(faces)
  const expected = resolveRegions(faces, 0, 0, [1, 1, 1]).color

  for (const divisions of [1, 2, 4, 8, 16, 32]) {
    const result = subdivided(faces, divisions)

    expect(result.area).toBeCloseTo(1, 12)
    result.color.forEach((value, channel) =>
      expect(value).toBeCloseTo(expected[channel], 10)
    )
  }

  expect(JSON.stringify(faces)).toBe(before)
})
