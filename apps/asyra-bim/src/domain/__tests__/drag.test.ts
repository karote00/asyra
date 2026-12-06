import { describe, expect, it } from 'vitest'
import { draggedMember, dragPoint, workPlaneAxis } from '../drag.js'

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
    expect(workPlaneAxis('front')).toBe(2)
    expect(workPlaneAxis('right')).toBe(0)
    expect(workPlaneAxis('perspective')).toBe(1)
  })
  it('sizes rectangular footprints independently of drag direction', () => {
    for (const tool of ['create-column', 'create-slab'] as const) {
      const forward = draggedMember(tool, [1, 0, 2], [5, 0, 8], 1)
      const reverse = draggedMember(tool, [5, 0, 8], [1, 0, 2], 1)

      expect(forward).toEqual(reverse)
      expect(forward.position).toEqual([3, 0, 5])
      expect(forward.geometry).toMatchObject({ width: 4, depth: 6 })
    }
  })
  it('uses segment length for beams and walls and radius for round piers', () => {
    expect(
      draggedMember('create-beam', [0, 0, 0], [3, 0, 4], 1).geometry
    ).toMatchObject({ height: 5 })
    expect(
      draggedMember('create-wall', [0, 0, 0], [3, 0, 4], 1).geometry
    ).toMatchObject({ width: 5, height: 3, openings: [] })
    expect(
      draggedMember('create-pier', [0, 0, 0], [3, 0, 4], 1).geometry
    ).toMatchObject({ radius: 5, topRadius: 5 })
  })
  it('sizes elevation height from either direction without shifting its lower datum', () => {
    for (const tool of [
      'create-column',
      'create-slab',
      'create-wall'
    ] as const) {
      expect(draggedMember(tool, [0, 8, 0], [4, 2, 0], 2)).toMatchObject({
        position: [2, 2, 0],
        geometry: { height: 6 }
      })
    }
  })
})

it('a downward pier drag retains its center and uses the lower elevation', () => {
  expect(draggedMember('create-pier', [0, 8, 0], [4, 2, 0], 2)).toMatchObject({
    position: [0, 2, 0],
    geometry: { radius: 4, height: 6 }
  })
})
