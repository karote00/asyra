import { expect, it } from 'vitest'
import { createValues, type BoardNode, type RouteWaypoint } from '../model'
import { arrowEndpoints } from '../geometry'
import { worldBounds } from '../bounds'
import { expandBounds } from '../bounds-index'
import { routeConnection } from '../routing'

const shape = (id: string, x: number, y: number): BoardNode => ({
  id,
  parentId: '',
  ...createValues('rectangle', { x, y, width: 100, height: 100 })
})

function resolve(
  source: BoardNode,
  target: BoardNode,
  start: { u: number; v: number },
  end: { u: number; v: number },
  waypoints: RouteWaypoint[] = [],
  bodies: BoardNode[] = [source, target]
) {
  const arrow: BoardNode = {
    id: 'arrow',
    parentId: '',
    ...createValues('arrow', {
      start: { targetId: source.id, ...start },
      end: { targetId: target.id, ...end }
    })
  }
  const nodes = new Map(bodies.map((body) => [body.id, body]))

  return routeConnection(
    arrow,
    nodes,
    arrowEndpoints(arrow, nodes),
    () =>
      bodies.map((body) => ({
        id: body.id,
        bounds: expandBounds(worldBounds(body), body.borderWidth / 2)
      })),
    waypoints
  )
}

it('carries incoming direction through a preference instead of adding two avoidable bends', () => {
  const route = resolve(
    shape('source', -100, -100),
    shape('target', 50, -100),
    { u: 0.5, v: 1 },
    { u: 0.5, v: 1 },
    [{ x: 0, y: 100 }]
  )

  expect(route.blocked).toBe(false)
  expect(route.points).toEqual([
    { x: -50, y: 0 },
    { x: -50, y: 100 },
    { x: 100, y: 100 },
    { x: 100, y: 0 }
  ])
})

it('centers equal-cost bends between facing ports in open space', () => {
  const route = resolve(
    shape('source', 0, 0),
    shape('target', 400, 200),
    { u: 1, v: 0.5 },
    { u: 0, v: 0.5 }
  )

  expect(route.points).toEqual([
    { x: 100, y: 50 },
    { x: 250, y: 50 },
    { x: 250, y: 250 },
    { x: 400, y: 250 }
  ])
})

it('connects facing borders through a physically open gap narrower than preferred spacing', () => {
  const route = resolve(
    shape('source', 0, 0),
    shape('target', 110, 0),
    { u: 1, v: 0.5 },
    { u: 0, v: 0.5 }
  )

  expect(route.blocked).toBe(false)
  expect(route.points).toEqual([
    { x: 100, y: 50 },
    { x: 110, y: 50 }
  ])
})

it('uses the same route when obstacle enumeration is reversed', () => {
  const source = shape('source', 0, 0)
  const target = shape('target', 600, 0)
  const bodies = [source, target, shape('blocker', 280, -20)]
  const args = [
    { u: 1, v: 0.5 },
    { u: 0, v: 0.5 }
  ] as const

  expect(resolve(source, target, ...args, [], bodies).points).toEqual(
    resolve(source, target, ...args, [], [...bodies].reverse()).points
  )
})

it('admits each indexed obstacle bound once instead of rereading it for each preference', () => {
  const source = shape('source', 0, 0)
  const target = shape('target', 600, 0)
  const bodies = [source, target, shape('blocker', 280, -20)]
  let reads = 0
  const obstacles = bodies.map((body) => ({
    id: body.id,

    get bounds() {
      reads++

      return expandBounds(worldBounds(body), body.borderWidth / 2)
    }
  }))
  const route = routeConnection(
    {
      start: { targetId: source.id, u: 1, v: 0.5 },
      end: { targetId: target.id, u: 0, v: 0.5 },
      borderWidth: 2
    },
    new Map(bodies.map((body) => [body.id, body])),
    [
      { x: 100, y: 50 },
      { x: 600, y: 50 }
    ],
    () => obstacles,
    [
      { x: 200, y: 200 },
      { x: 400, y: 200 }
    ]
  )

  expect(route.blocked).toBe(false)
  expect(reads).toBe(bodies.length)
})
