import { describe, expect, it } from 'vitest'
import { dragPoint, rayIntersectsBounds } from '../drag.js'

describe('selection box drag priority', () => {
  const bounds = { min: [-1, -1, -1], max: [1, 1, 1] } as const

  it('includes the boundary but rejects a parallel ray just outside it', () => {
    const direction = [0, 0, -1] as const

    expect(rayIntersectsBounds({ origin: [1, 1, 4], direction }, bounds)).toBe(
      true
    )
    expect(
      rayIntersectsBounds({ origin: [1.001, 1, 4], direction }, bounds)
    ).toBe(false)
  })

  it('accepts an origin inside the box and rejects intersections behind the ray', () => {
    const direction = [0, 0, 1] as const

    expect(rayIntersectsBounds({ origin: [0, 0, 0], direction }, bounds)).toBe(
      true
    )
    expect(rayIntersectsBounds({ origin: [0, 0, 4], direction }, bounds)).toBe(
      false
    )
  })

  it('does not give priority without a usable ray', () => {
    expect(rayIntersectsBounds(null, bounds)).toBe(false)
    expect(
      rayIntersectsBounds({ origin: [0, 0, 0], direction: [0, 0, 0] }, bounds)
    ).toBe(false)
  })
})

describe('construction work planes', () => {
  it('intersects the actual ray without clamping parallel or rear intersections', () => {
    expect(
      dragPoint({ origin: [1, 10, 3], direction: [0, -1, 0] }, 1, 2)
    ).toEqual([1, 2, 3])
    expect(
      dragPoint({ origin: [1, 10, 3], direction: [1, 0, 0] }, 1, 2)
    ).toBeNull()
    expect(
      dragPoint({ origin: [1, 10, 3], direction: [0, 1, 0] }, 1, 2)
    ).toBeNull()
  })
})
