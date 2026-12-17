import { expect, it, vi } from 'vitest'
import { createValues, type BoardNode, type Point } from '../model'
import { worldBounds } from '../bounds'
import { expandBounds } from '../bounds-index'
import { crossesObstacle, routeConnection } from '../routing'

const shape = (id: string, x: number, y: number): BoardNode => ({
  id,
  parentId: '',
  ...createValues('rectangle', { x, y, width: 200, height: 200 })
})

it.each(
  [
    { x: 309, y: 120 },
    { x: 91, y: 120 },
    { x: 120, y: 91 },
    { x: 120, y: 309 },
    { x: 309, y: 91 }
  ].flatMap((point) => ['start', 'end'].map((side) => ({ point, side })))
)(
  'routes a detached $side endpoint through clearance at $point',
  ({ point, side }) => {
    const source = shape('source', 100, 100)
    const target = shape('target', 700, 300)
    const nodes = new Map([source, target].map((node) => [node.id, node]))
    const obstacles = [...nodes.values()].map((node) => ({
      id: node.id,
      bounds: expandBounds(worldBounds(node), node.borderWidth / 2)
    }))
    const bound = { targetId: target.id, u: 0.5, v: 0 }
    const attached = { x: 800, y: 300 }
    const endpoints: [Point, Point] =
      side === 'start' ? [point, attached] : [attached, point]
    const route = routeConnection(
      {
        start: side === 'start' ? null : bound,
        end: side === 'end' ? null : bound,
        borderWidth: 2
      },
      nodes,
      endpoints,
      () => obstacles
    )

    expect(route.blocked).toBe(false)
    expect(route.points[0]).toEqual(endpoints[0])
    expect(route.points.at(-1)).toEqual(endpoints[1])
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1],
        b = route.points[i]

      if (!a || !b) {
        throw new Error('Missing route segment')
      }

      for (const node of nodes.values()) {
        expect(crossesObstacle(a, b, worldBounds(node))).toBe(false)
      }
    }
  }
)

it('escapes overlapping clearance envelopes while avoiding both actual bodies', () => {
  const a = shape('a', 100, 100),
    b = shape('b', 320, 100),
    target = shape('target', 700, 400)
  const nodes = new Map([a, b, target].map((node) => [node.id, node]))
  const obstacles = [...nodes.values()].map((node) => ({
    id: node.id,
    bounds: expandBounds(worldBounds(node), node.borderWidth / 2)
  }))
  const route = routeConnection(
    { start: null, end: { targetId: target.id, u: 0.5, v: 0 }, borderWidth: 2 },
    nodes,
    [
      { x: 310, y: 200 },
      { x: 800, y: 400 }
    ],
    () => obstacles
  )

  expect(route.blocked).toBe(false)
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1],
      b = route.points[i]

    if (!a || !b) {
      throw new Error('Missing route segment')
    }

    for (const node of nodes.values()) {
      expect(crossesObstacle(a, b, worldBounds(node))).toBe(false)
    }
  }
})

it('computes a second lead only for a constrained port', () => {
  const source = shape('source', 100, 100)
  const nodes = new Map([[source.id, source]])
  const read = vi.spyOn(nodes, 'get')
  const start = { targetId: source.id, u: 1, v: 0.5 }
  const endpoints: [Point, Point] = [
    { x: 300, y: 200 },
    { x: 600, y: 200 }
  ]

  const connect = (x: number) =>
    routeConnection(
      { start, end: null, borderWidth: 2 },
      nodes,
      endpoints,
      () => [{ id: 'blocker', bounds: { x, y: 170, width: 30, height: 60 } }]
    )

  expect(connect(420).blocked).toBe(false)
  expect(read).toHaveBeenCalledTimes(1)
  read.mockClear()
  expect(connect(302).blocked).toBe(true)
  expect(read).toHaveBeenCalledTimes(2)
})
