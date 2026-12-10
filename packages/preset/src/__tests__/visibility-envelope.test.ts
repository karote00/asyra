import { expect, it } from 'vitest'
import { resolveEnvelope } from './fixtures/visibility-envelope.js'
import { resolveRegions } from './fixtures/region-coverage.js'
import {
  footprintCases,
  uniformSurfaceCase,
  hiddenIntersectionCase
} from './fixtures/footprint-cases.js'
import type { ProjectedFace } from './fixtures/general-coverage-reference.js'
import { vertexDepthFace } from './fixtures/general-coverage-reference.js'
import cases from './fixtures/landmark-pixel-cases.json'
import vertexCases from './fixtures/landmark-vertex-cases.json'

function compare(
  faces: readonly ProjectedFace[],
  pixel: [number, number] = [0, 0]
) {
  const expected = resolveRegions(faces, ...pixel, [1, 1, 1]).color
  const snapshot = JSON.stringify(faces)
  const actual = resolveEnvelope(faces, ...pixel, [1, 1, 1])

  actual.color.forEach((v, channel) =>
    expect(v).toBeCloseTo(expected[channel], 7)
  )
  expect(resolveEnvelope([...faces].reverse(), ...pixel, [1, 1, 1])).toEqual(
    actual
  )
  const unsplit = resolveEnvelope(faces, ...pixel, [1, 1, 1], 1)

  expect(unsplit.maximumIntervals).toBeLessThanOrEqual(64)
  actual.color.forEach((v, channel) =>
    expect(v).toBeCloseTo(unsplit.color[channel], 10)
  )
  expect(JSON.stringify(faces)).toBe(snapshot)

  return actual
}

it.each(footprintCases())(
  '$name preserves the exact boundary area',
  (sample) => {
    const result = compare(sample.faces)

    expect(result.color[0]).toBeCloseTo(1 - sample.area, 12)
  }
)

it('retires irrelevant depth when all remaining surface outputs are identical', () => {
  const sample = uniformSurfaceCase()
  const result = compare(sample.faces)

  expect(result.color).toEqual([0, 0, 0])
  expect(result.maximumIntervals).toBeLessThanOrEqual(2)
})

it('does not resolve boundaries proved hidden on both sides', () => {
  const sample = hiddenIntersectionCase()
  const result = compare(sample.faces)

  expect(result.color).toEqual([0, 0, 0])
  expect(result.boundaries).toBe(4)
  expect('retainedSources' in result ? result.retainedSources : undefined).toBe(
    1
  )
})

it('retains every positive uncovered sliver during source admission', () => {
  for (const width of [2 ** -10, 2 ** -20, 2 ** -30]) {
    const faces: ProjectedFace[] = [
      {
        id: 0,
        polygon: [
          [width, -1],
          [3, -1],
          [width, 3]
        ],
        depth: [0, 0, -1],
        color: [1, 1, 1]
      },
      {
        id: 1,
        polygon: [
          [0, 0],
          [1, 0],
          [0, 1]
        ],
        depth: [0, 0, 0],
        color: [0, 0, 0]
      }
    ]
    const result = compare(faces)
    const area = width - (width * width) / 2

    expect((1 - result.color[0]) / area).toBeCloseTo(1, 6)
  }
})

it('does not resolve certified continuous internal tessellation edges', () => {
  const faces: ProjectedFace[] = []

  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const a = [0.25 + x / 8, 0.25 + y / 8] as const
      const b = [a[0] + 0.125, a[1]] as const
      const c = [b[0], b[1] + 0.125] as const
      const d = [a[0], c[1]] as const

      for (const polygon of [
        [a, b, c],
        [a, c, d]
      ]) {
        faces.push({
          id: faces.length,
          polygon,
          depth: [1, 2, -4],
          color: [0, 0, 0]
        })
      }
    }
  }

  const result = compare(faces)

  expect(result.color).toEqual([0.75, 0.75, 0.75])
  expect(result.boundaries).toBe(20)
})

it('preserves depth seams, shade seams, nonmanifold edges and coplanar identity ties', () => {
  const base: ProjectedFace[] = [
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
      id: 2,
      polygon: [
        [0, 0],
        [1, 1],
        [0, 1]
      ],
      depth: [0, 0, 0],
      color: [0, 0, 0]
    }
  ]
  const contrast: ProjectedFace = {
    id: 1,
    polygon: [
      [-1, -1],
      [3, -1],
      [-1, 3]
    ],
    depth: [1, -1, 0],
    color: [1, 0, 0]
  }

  expect(compare([...base, contrast]).color).toEqual([0.5, 0, 0])
  expect(compare([...base, { ...contrast, depth: [0, 0, 0] }]).color).toEqual([
    0.5, 0, 0
  ])
  compare([base[0], { ...base[1], color: [0, 1, 0] }, contrast])
  compare([base[0], { ...base[1], depth: [0, 0, -0.25] }, contrast])
  compare([...base, { ...base[0], id: 3, depth: [0, 0, 0.25] }, contrast])
})

it('resolves genuine depth crossings and stable coplanar owners', () => {
  const base = footprintCases()[0].faces.slice(0, 2)
  const a = base.map((face) => ({ ...face, depth: [1, 0, -0.5] as const }))
  const b = base.map((face) => ({
    ...face,
    id: face.id + 2,
    color: [1, 0, 0] as const
  }))

  expect(compare([...a, ...b]).color).toEqual([0.5, 0, 0])
  compare([...base, ...b])
  compare([
    ...a,
    ...b,
    ...base.map((face) => ({
      ...face,
      id: face.id + 4,
      depth: [-1, 1, 0.1] as const,
      color: [0, 0, 1] as const
    }))
  ])
})

it('preserves overlapping tilted layers and all prefix orders', () => {
  for (let phase = 0; phase < 24; phase++) {
    const faces: ProjectedFace[] = Array.from({ length: 6 }, (_, i) => {
      const x = ((i * 17 + phase * 3) % 73) / 100
      const y = ((i * 11 + phase * 7) % 89) / 100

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

    for (let count = 1; count <= faces.length; count++) {
      compare(faces.slice(0, count))
    }
  }
})

it.each(cases)(
  '$name matches independent visible color without owner depth ordering',
  (sample) => {
    const result = compare(
      sample.faces as ProjectedFace[],
      sample.pixel as [number, number]
    )

    expect(result.maximumIntervals).toBeLessThanOrEqual(64)
  },
  30000
)

it.each(vertexCases)(
  '$name retires only certified internal edges while retaining exact visibility',
  (sample) => {
    const faces = (sample.faces as ProjectedFace[]).map(vertexDepthFace)
    const pixel = sample.pixel as [number, number]
    const before = resolveEnvelope(
      faces.map(({ vertexDepth: _, ...face }) => face),
      ...pixel,
      [1, 1, 1]
    )
    const result = compare(faces, pixel)

    expect(result.boundaries).toBeLessThan(before.boundaries * 0.8)
  },
  30000
)
