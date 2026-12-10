import { expect, it } from 'vitest'
import cases from './fixtures/landmark-pixel-cases.json'
import {
  resolvePixel,
  type ProjectedFace
} from './fixtures/general-coverage-reference.js'
import { resolveFaces } from './fixtures/face-coverage.js'
import { resolveRegions } from './fixtures/region-coverage.js'

it.each(cases)(
  '$name resolves independent source faces without workspace overflow',
  (sample) => {
    const faces = sample.faces as ProjectedFace[]
    const expected = resolveRegions(
      faces,
      ...(sample.pixel as [number, number]),
      [1, 1, 1]
    ).color
    const before = JSON.stringify(faces)
    const actual = resolveFaces(
      faces,
      ...(sample.pixel as [number, number]),
      [1, 1, 1]
    )
    const baseExpected = resolveRegions(
      faces.filter((face) => actual.baseline.includes(face.id)),
      ...(sample.pixel as [number, number]),
      [1, 1, 1]
    ).color

    actual.baseColor.forEach((value, channel) =>
      expect(value, 'base color').toBeCloseTo(baseExpected[channel], 8)
    )
    expect(
      actual.partitionError,
      JSON.stringify(actual.partitionViolation)
    ).toBeLessThan(1e-8)

    actual.color.forEach((value, channel) =>
      expect(value).toBeCloseTo(expected[channel], 8)
    )
    expect(actual.maximumPieces).toBeLessThanOrEqual(64)
    expect(actual.baseArea).toBeCloseTo(1, 8)
    expect(
      actual.maximumWork,
      JSON.stringify({
        baseline: actual.baseline,
        jobs: [...actual.jobs].sort((a, b) => b.work - a.work).slice(0, 3)
      })
    ).toBeLessThanOrEqual(128)
    expect(JSON.stringify(faces)).toBe(before)
    expect(
      resolveFaces(
        [...faces].reverse(),
        ...(sample.pixel as [number, number]),
        [1, 1, 1]
      )
    ).toEqual(actual)
  },
  10000
)

it('preserves thin contrast against empty and covered backgrounds', () => {
  for (const width of [1e-3, 1e-6, 1e-9]) {
    const thin: ProjectedFace = {
      id: 0,
      polygon: [
        [0.25, 0],
        [0.25 + width, 0],
        [0.25 + width, 1],
        [0.25, 1]
      ],
      depth: [0, 0, 0],
      color: [0, 0, 0]
    }
    const back: ProjectedFace = {
      id: 1,
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1]
      ],
      depth: [0, 0, 1],
      color: [1, 1, 1]
    }

    for (const faces of [[thin], [thin, back]]) {
      const result = resolveFaces(faces, 0, 0, [1, 1, 1])

      expect((1 - result.color[0]) / width).toBeCloseTo(1, 6)
    }
  }
})

it('preserves a tiny foreground contrast against a colored full-pixel cover', () => {
  const width = 1e-9
  const cover: ProjectedFace = {
    id: 1,
    polygon: [
      [-1, -1],
      [2, -1],
      [2, 2],
      [-1, 2]
    ],
    depth: [0, 0, 1],
    color: [0.2, 0.3, 0.4]
  }
  const thin: ProjectedFace = {
    id: 0,
    polygon: [
      [0.25, 0],
      [0.25 + width, 0],
      [0.25 + width, 1],
      [0.25, 1]
    ],
    depth: [0, 0, 0],
    color: [0.8, 0.7, 0.9]
  }
  const result = resolveFaces([cover, thin], 0, 0, [1, 1, 1])

  for (let channel = 0; channel < 3; channel++) {
    expect(
      (result.color[channel] - cover.color[channel]) /
        (width * (thin.color[channel] - cover.color[channel]))
    ).toBeCloseTo(1, 6)
  }

  expect(result.coverage).toBe(1)
})

it('matches independent polygon subtraction for depth crossings and coplanar ownership', () => {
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
    const expected = resolvePixel(faces, 0, 0, [1, 1, 1])

    for (const baseLimit of [0, 1, 2, 4, 8]) {
      const result = resolveFaces(faces, 0, 0, [1, 1, 1], baseLimit)

      result.color.forEach((v, i) =>
        expect(v).toBeCloseTo(expected.color[i], 9)
      )
      expect(result.coverage).toBeCloseTo(expected.coverage, 9)
      expect(result.baseArea).toBeCloseTo(1, 9)
    }
  }
})
