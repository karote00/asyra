import { expect, it } from 'vitest'
import { footprintUnion } from './fixtures/footprint-union.js'
import { resolveRegions } from './fixtures/region-coverage.js'
import type { ProjectedFace } from './fixtures/general-coverage-reference.js'
import cases from './fixtures/landmark-pixel-cases.json'
import ranges from './fixtures/landmark-owner-ranges.json'
import { footprintCases } from './fixtures/footprint-cases.js'

it.each(footprintCases())(
  '$name matches its independent native input area',
  (sample) => {
    const result = footprintUnion(sample.faces, ...sample.pixel)

    expect(result.area).toBeCloseTo(sample.area, 14)
    if (sample.area > 0) {
      expect(result.area / sample.area).toBeCloseTo(1, 10)
    }
  }
)

const rect = (
  id: number,
  x: number,
  y: number,
  width: number,
  height: number
): ProjectedFace => ({
  id,
  polygon: [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height]
  ],
  depth: [0, 0, 0],
  color: [0, 0, 0]
})

it('preserves holes, duplicate and shared boundaries, touching and clipped polygons', () => {
  const fixtures = [
    { faces: [rect(0, 0, 0, 1, 1), rect(1, 0, 0, 1, 1)], area: 1 },
    { faces: [rect(0, 0, 0, 0.5, 1), rect(1, 0.5, 0, 0.5, 1)], area: 1 },
    { faces: [rect(0, -1, 0, 1, 1)], area: 0 },
    {
      faces: [
        rect(0, 0, 0, 1, 0.2),
        rect(1, 0, 0.8, 1, 0.2),
        rect(2, 0, 0.2, 0.2, 0.6),
        rect(3, 0.8, 0.2, 0.2, 0.6)
      ],
      area: 0.64
    },
    {
      faces: [rect(0, -0.2, -0.2, 0.7, 0.7), rect(1, 0.25, 0.25, 0.5, 0.5)],
      area: 0.4375
    }
  ]

  for (const { faces, area } of fixtures) {
    expect(footprintUnion(faces, 0, 0).area).toBeCloseTo(area, 12)
    expect(footprintUnion([...faces].reverse(), 0, 0)).toEqual(
      footprintUnion(faces, 0, 0)
    )
  }
})

it('retains tiny positive area across pixel phases without a width cutoff', () => {
  for (const width of [1e-3, 1e-6, 1e-9]) {
    for (const phase of [0, 0.1, 0.5, 1 - width]) {
      const result = footprintUnion([rect(0, phase, 0, width, 1)], 0, 0)

      expect(result.area / width).toBeCloseTo(1, 6)
    }
  }
})

it.each(cases)(
  '$name preserves every captured owner footprint without hull substitution',
  (sample) => {
    const ownerRanges = ranges.find((value) => value.name === sample.name)

    if (!ownerRanges) {
      throw new Error('Missing immutable source ownership')
    }

    const original = JSON.stringify(sample.faces)

    for (const owner of ownerRanges.owners) {
      const faces = (sample.faces as ProjectedFace[]).filter(
        (face) =>
          face.id / 3 >= owner.firstTriangle && face.id / 3 < owner.endTriangle
      )

      expect(faces.length).toBeGreaterThan(0)
      const expected = resolveRegions(
        faces.map((face) => ({ ...face, color: [0, 0, 0] })),
        ...(sample.pixel as [number, number]),
        [1, 1, 1],
        0
      )
      const result = footprintUnion(
        faces,
        ...(sample.pixel as [number, number])
      )

      expect(result.area, `source ${owner.source}`).toBeCloseTo(
        1 - expected.color[0],
        8
      )
      expect(
        footprintUnion(
          [...faces].reverse(),
          ...(sample.pixel as [number, number])
        )
      ).toEqual(result)
      expect(result.boundaryTests).toBeLessThanOrEqual(
        (faces.length * 3 + 4) * faces.length
      )
    }

    expect(JSON.stringify(sample.faces)).toBe(original)
  },
  10000
)
