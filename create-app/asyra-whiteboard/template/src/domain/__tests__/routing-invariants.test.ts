import { expect, it } from 'vitest'
import { searchRoute } from '../routing-search'
import { createRoutingWork, type RouteObstacle } from '../routing-graph'
import {
  independentRouteCost,
  latticeRouteCost
} from '../../test-support/route-oracle'
import {
  createValues,
  type BoardNode,
  type Point,
  type RouteWaypoint
} from '../model'
import { routeConnection } from '../routing'

const obstacles: RouteObstacle[] = [
  { x: 3, y: 2, width: 4, height: 3 },
  { x: 5, y: 7, width: 4, height: 2 }
].map((bounds, i) => ({
  id: String(i),
  bounds,
  body: bounds,
  margin: {
    x: bounds.x - 1,
    y: bounds.y - 1,
    width: bounds.width + 2,
    height: bounds.height + 2
  }
}))

it.each([0, 1, 2, 3, 4, 5, 6, 7])(
  'matches whole-route optimum with two ordered preferences and terminal directions %i',
  (seed) => {
    const start = { x: 0, y: 0 },
      end = { x: 12, y: 10 }
    const guides: RouteWaypoint[] = [
      { x: 1, y: 8, ...(seed & 1 ? { tangent: Math.PI / 2 } : {}) },
      { x: 11, y: 2, ...(seed & 2 ? { tangent: 0 } : {}) }
    ]
    const last = seed & 4 ? { x: 12, y: 11 } : { x: 13, y: 10 }
    const path = searchRoute(
      [{ point: start, endpoint: { x: -1, y: 0 } }],
      [{ point: end, endpoint: last }],
      guides,
      obstacles,
      createRoutingWork()
    )

    expect(path).not.toBeNull()
    expect(independentRouteCost(path ?? [], obstacles)).toBeCloseTo(
      2 +
        latticeRouteCost(start, end, guides, obstacles, {
          start: 0,
          end: seed & 4 ? 1 : 0
        }),
      7
    )
  }
)

it.each([false, true])(
  'preserves route cost under fractional translation and transposition %s',
  (transpose) => {
    const translate = (p: Point): Point => ({
      x: (transpose ? p.y : p.x) + 0.375,
      y: (transpose ? p.x : p.y) - 10.125
    })

    const shifted = obstacles.map((o) => ({
      ...o,
      ...Object.fromEntries(
        ['body', 'bounds', 'margin'].map((field) => {
          const box = o[field as 'body' | 'bounds' | 'margin']

          return [
            field,
            {
              ...translate({ x: box.x, y: box.y }),
              width: transpose ? box.height : box.width,
              height: transpose ? box.width : box.height
            }
          ]
        })
      )
    }))
    const start = { x: 0, y: 0 },
      end = { x: 12, y: 10 }
    const guides = [
      { x: 1, y: 8, tangent: 0 },
      { x: 11, y: 2, tangent: Math.PI / 2 }
    ]
    const path = searchRoute(
      [{ point: translate(start), endpoint: translate(start) }],
      [{ point: translate(end), endpoint: translate(end) }],
      guides.map((g) => ({
        ...translate(g),
        tangent: transpose ? Math.PI / 2 - g.tangent : g.tangent
      })),
      shifted,
      createRoutingWork()
    )

    expect(path).not.toBeNull()
    expect(independentRouteCost(path ?? [], shifted)).toBeCloseTo(
      latticeRouteCost(start, end, guides, obstacles),
      7
    )
  }
)

it('routes different ports on one target and rejects coincident ports without invalid output', () => {
  const node: BoardNode = {
    id: 'shape',
    parentId: '',
    ...createValues('rectangle', { x: 0, y: 0, width: 100, height: 100 })
  }
  const nodes = new Map([[node.id, node]])

  const query = () => [
    { id: node.id, bounds: { x: -1, y: -1, width: 102, height: 102 } }
  ]

  const route = routeConnection(
    {
      start: { targetId: node.id, u: 1, v: 0.5 },
      end: { targetId: node.id, u: 0.5, v: 0 },
      borderWidth: 2
    },
    nodes,
    [
      { x: 100, y: 50 },
      { x: 50, y: 0 }
    ],
    query
  )

  expect(route.blocked).toBe(false)
  expect(route.points[0]).toEqual({ x: 100, y: 50 })
  expect(route.points.at(-1)).toEqual({ x: 50, y: 0 })
  expect(() =>
    independentRouteCost(route.points, [
      {
        bounds: { x: 0, y: 0, width: 100, height: 100 },
        margin: { x: 0, y: 0, width: 100, height: 100 }
      }
    ])
  ).not.toThrow()
  const coincident = routeConnection(
    {
      start: { targetId: node.id, u: 1, v: 0.5 },
      end: { targetId: node.id, u: 1, v: 0.5 },
      borderWidth: 2
    },
    nodes,
    [
      { x: 100, y: 50 },
      { x: 100, y: 50 }
    ],
    query
  )

  // A same-port loop is permitted only as finite nondegenerate geometry.
  if (coincident.blocked) {
    expect(coincident.points).toEqual([])
  } else {
    expect(coincident.points.length).toBeGreaterThan(3)
    expect(
      coincident.points.every(
        (p) => Number.isFinite(p.x) && Number.isFinite(p.y)
      )
    ).toBe(true)
    expect(() =>
      independentRouteCost(coincident.points, [
        {
          bounds: { x: 0, y: 0, width: 100, height: 100 },
          margin: { x: 0, y: 0, width: 100, height: 100 }
        }
      ])
    ).not.toThrow()
  }
})
