import { expect, it } from 'vitest'
import { searchRoute } from '../routing-search'
import { createRoutingWork, type RouteObstacle } from '../routing-graph'
import {
  independentRouteCost,
  latticeRouteCost
} from '../../test-support/route-oracle'
import type { RouteWaypoint } from '../model'

it.each(Array.from({ length: 36 }, (_, seed) => seed))(
  'matches an independent lattice optimum for layout %i',
  (seed) => {
    let state = seed + 1

    const random = (limit: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0

      return state % limit
    }

    const obstacles: RouteObstacle[] = Array.from({ length: 3 }, (_, i) => {
      const bounds = {
        x: 2 + random(7),
        y: 2 + random(6),
        width: 1 + random(2),
        height: 1 + random(2)
      }

      return {
        id: String(i),
        bounds,
        body: bounds,
        margin: {
          x: bounds.x - 1,
          y: bounds.y - 1,
          width: bounds.width + 2,
          height: bounds.height + 2
        }
      }
    })
    const start = { x: 0, y: 0 },
      end = { x: 12, y: 10 }
    const preferences: RouteWaypoint[] =
      seed % 3 === 0
        ? []
        : [{ x: 1, y: 8, ...(seed % 3 === 1 ? { tangent: 0 } : {}) }]
    const work = createRoutingWork()
    const path = searchRoute(
      [{ point: start, endpoint: start }],
      [{ point: end, endpoint: end }],
      preferences,
      obstacles,
      work
    )
    const expected = latticeRouteCost(start, end, preferences, obstacles)

    expect(path, `seed ${seed}`).not.toBeNull()
    expect(
      independentRouteCost(path ?? [], obstacles),
      `seed ${seed}`
    ).toBeCloseTo(expected, 7)
    expect(work.graphBuilds).toBe(1)
    expect(work.intervalBuilds).toBeLessThanOrEqual(2 * (2 * 3 * 4 + 5))
  }
)
