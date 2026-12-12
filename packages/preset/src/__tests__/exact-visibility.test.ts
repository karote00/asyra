import { expect, it } from 'vitest'
import { type ProjectedFace } from './fixtures/general-coverage-reference.js'

import { exactVisibleFaces } from './fixtures/exact-visibility.js'
import captures from './fixtures/query-visibility-cases.json'

it('keeps positive tiny source area without a numerical area cutoff', () => {
  const size = 2 ** -30
  const source: ProjectedFace = {
    id: 1,
    polygon: [
      [0, 0],
      [size, 0],
      [0, size]
    ],
    depth: [0, 0, 0],
    color: [0, 0, 0]
  }
  const result = exactVisibleFaces([source], 0, 0)

  expect(result).toEqual([{ id: 1, area: (size * size) / 2 }])
})

it('distinguishes exact occlusion from positive source slivers in retained captures', () => {
  const results = captures.map((capture) => ({
    id: capture.id,
    visible: exactVisibleFaces(
      capture.faces as unknown as ProjectedFace[],
      capture.x,
      capture.y,
      capture.id
    )
  }))

  expect(results.map((result) => result.visible)).toEqual(
    captures.map(() => [])
  )
})

it('retains stable coplanar identity, depth intersections and shared boundaries', () => {
  const face = (
    id: number,
    depth: readonly [number, number, number]
  ): ProjectedFace => ({
    id,
    polygon: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ],
    depth,
    color: [0, 0, 0]
  })

  expect(
    exactVisibleFaces([face(2, [0, 0, 0]), face(1, [0, 0, 0])], 0, 0)
  ).toEqual([{ id: 1, area: 1 }])
  expect(
    exactVisibleFaces([face(1, [1, 0, -0.5]), face(2, [0, 0, 0])], 0, 0)
  ).toEqual([
    { id: 1, area: 0.5 },
    { id: 2, area: 0.5 }
  ])
  expect(
    exactVisibleFaces(
      [
        {
          ...face(1, [0, 0, 0]),
          polygon: [
            [0, 0],
            [1, 0],
            [0, 1]
          ]
        },
        {
          ...face(2, [0, 0, 0]),
          polygon: [
            [1, 0],
            [1, 1],
            [0, 1]
          ]
        }
      ],
      0,
      0
    )
  ).toEqual([
    { id: 1, area: 0.5 },
    { id: 2, area: 0.5 }
  ])
})
