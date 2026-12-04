import { expect, it } from 'vitest'
import { createValues, type BoardNode, type Point } from '../model'
import { arrowEndpoints } from '../geometry'
import { worldBounds } from '../bounds'
import { crossesObstacle, routeConnection } from '../routing'
import { moveRouteSegment } from '../route-waypoints'

it.each(['vertical', 'horizontal'] as const)(
  'removes a retraced %s spur when a segment moves past the bound target',
  (direction) => {
    const transpose = direction === 'horizontal'

    const point = (x: number, y: number): Point =>
      transpose ? { x: y, y: x } : { x, y }

    const source: BoardNode = {
      id: 'source',
      parentId: '',
      ...createValues('rectangle', {
        ...point(80, 250),
        width: 300,
        height: 300
      })
    }
    const target: BoardNode = {
      id: 'target',
      parentId: '',
      ...createValues('ellipse', {
        ...point(700, 280),
        width: 350,
        height: 350
      })
    }
    const arrow: BoardNode = {
      id: 'arrow',
      parentId: '',
      ...createValues('arrow', {
        start: {
          targetId: source.id,
          u: transpose ? 0 : 0.5,
          v: transpose ? 0.5 : 0
        },
        end: {
          targetId: target.id,
          u: transpose ? 0.3 : 0.05,
          v: transpose ? 0.05 : 0.3
        }
      })
    }
    const nodes = new Map([source, target].map((n) => [n.id, n]))
    const endpoints = arrowEndpoints(arrow, nodes)
    const endAxis = transpose ? endpoints[1].x : endpoints[1].y
    const preferences = [
      point(230, 220),
      point(450, 220),
      point(450, 80),
      point(620, 80),
      point(620, endAxis)
    ]

    const resolve = (waypoints: Point[]) =>
      routeConnection(
        arrow,
        nodes,
        endpoints,
        () =>
          [source, target].map((n) => ({ id: n.id, bounds: worldBounds(n) })),
        waypoints
      )

    const initial = resolve(preferences)
    const segment = initial.points.findIndex((a, i) => {
      const b = initial.points[i + 1]

      return (
        b &&
        (transpose ? a.y === 620 && b.y === 620 : a.x === 620 && b.x === 620)
      )
    })

    expect(segment).toBeGreaterThanOrEqual(0)
    const authored = moveRouteSegment(initial.points, segment, point(480, 0))
    const saved = structuredClone(authored)
    const route = resolve(authored)

    expect(route.blocked).toBe(false)
    expect(route.points[0]).toEqual(endpoints[0])
    expect(route.points.at(-1)).toEqual(endpoints[1])
    expect(authored).toEqual(saved)
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1],
        b = route.points[i]

      if (!a || !b) {
        throw new Error('Missing route vertex')
      }

      expect(crossesObstacle(a, b, worldBounds(source))).toBe(false)
      // The bound ellipse port is inside its conservative rectangle. Check
      // its actual circle body, including the final outward lead.
      const center = { x: target.x + 175, y: target.y + 175 }
      const dx = b.x - a.x,
        dy = b.y - a.y
      const t = Math.max(
        0,
        Math.min(
          1,
          ((center.x - a.x) * dx + (center.y - a.y) * dy) / (dx * dx + dy * dy)
        )
      )

      expect(
        Math.hypot(a.x + t * dx - center.x, a.y + t * dy - center.y)
      ).toBeGreaterThanOrEqual(175 - 1e-6)

      const c = route.points[i + 1]

      if (c) {
        const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
        const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)

        expect(
          Math.abs(cross) < 1e-7 && dot < 0,
          JSON.stringify([a, b, c])
        ).toBe(false)
      }
    }

    const far = route.points.filter((p) => (transpose ? p.y : p.x) === 1100)

    expect(far.length).toBeGreaterThan(0)
    expect(Math.max(...far.map((p) => (transpose ? p.x : p.y)))).toBeLessThan(
      280
    )
  }
)

it('collapses repeated collinear returns without leaving duplicate or reversed segments', () => {
  const source: BoardNode = {
    id: 'source',
    parentId: '',
    ...createValues('rectangle', { width: 100, height: 100 })
  }
  const route = routeConnection(
    { start: { targetId: source.id, u: 1, v: 0.5 }, end: null, borderWidth: 2 },
    new Map([[source.id, source]]),
    [
      { x: 100, y: 50 },
      { x: 600, y: 200 }
    ],
    () => [{ id: source.id, bounds: worldBounds(source) }],
    [200, 300, 250, 250, 150]
      .map((x) => ({ x, y: 50 }))
      .concat([{ x: 150, y: 200 }])
  )

  expect(route.points).toEqual([
    { x: 100, y: 50 },
    { x: 150, y: 50 },
    { x: 150, y: 200 },
    { x: 600, y: 200 }
  ])
})
