import { expect, it } from 'vitest'
import { manualRoute, slideSegment } from '../manual-route'

it('slides through another leg without changing the remote corners, even at alignment', () => {
  const start = { x: 0, y: 200 },
    end = { x: 400, y: 240 }
  const path = [
    start,
    { x: 0, y: 180 },
    { x: 90, y: 180 },
    { x: 90, y: 0 },
    { x: 400, y: 0 },
    end
  ]

  for (const x of [399, 400, 401, 550, 200]) {
    const guides = slideSegment(path, 2, { x: x - 90, y: 0 })
    const result = manualRoute(start, end, guides)

    expect(result).toEqual([
      start,
      path[1],
      { x, y: 180 },
      { x, y: 0 },
      path[4],
      end
    ])
  }
})

it('preserves a rotated port lead when moving a remote segment', () => {
  const start = { x: 0, y: 0 },
    end = { x: 300, y: 120 }
  const path = [
    start,
    { x: 20, y: 20 },
    { x: 100, y: 20 },
    { x: 100, y: 120 },
    end
  ]
  const guides = slideSegment(path, 2, { x: 260, y: 0 })

  expect(manualRoute(start, end, guides)).toEqual([
    start,
    path[1],
    { x: 360, y: 20 },
    { x: 360, y: 120 },
    end
  ])
})
