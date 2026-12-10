import { describe, expect, it } from 'vitest'
import { resolveBoundary } from './fixtures/boundary-coverage.js'
import {
  resolvePixel,
  type ProjectedFace
} from './fixtures/general-coverage-reference.js'

const rectangle = (
  id: number,
  low: number,
  high: number,
  depth: readonly [number, number, number],
  color: readonly [number, number, number]
): ProjectedFace => ({
  id,
  polygon: [
    [low, 0],
    [high, 0],
    [high, 1],
    [low, 1]
  ],
  depth,
  color
})

const background = [1, 1, 1] as const

function check(faces: ProjectedFace[], label = 'fixture') {
  const expected = resolvePixel(faces, 0, 0, background).color

  for (const order of [faces, [...faces].reverse()]) {
    const actual = resolveBoundary(order, 0, 0, background)

    actual.color.forEach((value, i) =>
      expect(value, `${label} channel ${i} order ${order[0]?.id}`).toBeCloseTo(
        expected[i],
        8
      )
    )
  }
}

describe('visible boundary integration', () => {
  it('does not introduce a depth-order boundary between adjacent nonoverlapping triangles', () => {
    const faces: ProjectedFace[] = [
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
    ]

    check(faces)
    expect(resolveBoundary(faces, 0, 0, background).boundaries).toBe(10)
  })

  it('preserves shared edges, holes and primitive-owned coplanar overlaps', () => {
    check([
      rectangle(0, 0, 0.25, [0, 0, 0], [0, 0, 0]),
      rectangle(1, 0.75, 1, [0, 0, 0], [0, 0, 0])
    ])
    check([
      rectangle(0, 0, 0.5, [0, 0, 0], [1, 0, 0]),
      rectangle(1, 0.5, 1, [0, 0, 0], [0, 1, 0])
    ])
    check([
      rectangle(9, 0, 1, [0, 0, 0], [1, 0, 0]),
      rectangle(2, 0, 1, [0, 0, 0], [0, 1, 0])
    ])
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
        depth: [0, 0, 0],
        color: [0, 0, 0]
      }
    ])
  })

  it('includes boundaries introduced by intersecting depth planes', () => {
    check([
      rectangle(0, 0, 1, [1, 0, -0.5], [0, 0, 0]),
      rectangle(1, 0, 1, [0, 0, 0], [1, 0, 0])
    ])
    check([
      rectangle(0, 0, 1, [1, 1, -0.5], [0, 0, 0]),
      rectangle(1, 0, 1, [0, 0, 0], [1, 0, 0]),
      rectangle(2, 0.1, 0.7, [-1, 1, 0.1], [0, 0, 1])
    ])
  })

  it('retains positive subpixel area without a minimum width or sample grid', () => {
    for (const width of [0.1, 0.001, 0.000001]) {
      for (let phase = 0; phase < 16; phase++) {
        const faces = [
          rectangle(0, phase / 17, phase / 17 + width, [0, 0, 0], [0, 0, 0])
        ]
        const result = resolveBoundary(faces, 0, 0, background)

        expect(result.color[0]).toBeCloseTo(1 - width, 12)
        check(faces)
      }
    }
  })

  it('matches independent polygon subtraction for overlapping layers and tilted triangles', () => {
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

      for (let prefix = 1; prefix <= faces.length; prefix++) {
        check(faces.slice(0, prefix), `phase ${phase} prefix ${prefix}`)
      }
    }
  })
})
