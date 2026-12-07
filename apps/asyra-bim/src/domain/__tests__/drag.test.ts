import { describe, expect, it } from 'vitest'
import { dragPoint } from '../drag.js'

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
