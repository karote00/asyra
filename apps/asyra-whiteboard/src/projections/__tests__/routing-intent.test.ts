import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import type { Point } from '../../domain/model'
import { independentRouteCost } from '../../test-support/route-oracle'

const crossesHorizontal = (points: readonly Point[], x: number, y: number) =>
  points.slice(1).some((b, i) => {
    const a = points[i]

    return (
      a &&
      Math.abs(a.y - y) < 1e-6 &&
      Math.abs(b.y - y) < 1e-6 &&
      Math.min(a.x, b.x) < x &&
      Math.max(a.x, b.x) > x
    )
  })

it('rotates local waypoint tangents before the shared route is prepared', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.create('rectangle', {
      x: 0,
      y: 0,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 400,
      y: 200,
      width: 100,
      height: 100
    })
    const id = session.commands.create('arrow', {
      x: 0,
      y: 0,
      rotation: Math.PI / 2,
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 },
      waypoints: [{ x: 150, y: -250, tangent: -Math.PI / 2 }]
    })
    const route = session.projection.routes.get(id)

    expect(route?.blocked).toBe(false)
    expect(crossesHorizontal(route?.points ?? [], 250, 150)).toBe(true)
  } finally {
    await session.dispose()
  }
})

it('shares one graph across preferences and invalidates only changed routing inputs', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.create('rectangle', {
      x: 0,
      y: 0,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 800,
      y: 0,
      width: 100,
      height: 100
    })
    const id = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 },
      waypoints: Array.from({ length: 16 }, (_, i) => ({
        x: 160 + i * 40,
        y: 200
      }))
    })
    const initial = session.projection.routes.get(id)
    const work = session.projection.routingWork

    expect(work.graphBuilds).toBe(1)
    expect(work.obstacleReads).toBe(2)
    expect(work.intervalBuilds).toBeLessThan(50)
    const retained = { ...work }

    session.commands.update([id], {
      text: 'Route',
      border: '#ff0000',
      labelPosition: 0.7
    })
    expect(work).toEqual(retained)
    expect(session.projection.routes.get(id)).toBe(initial)
    const obstacle = session.commands.create('rectangle', {
      x: 350,
      y: 150,
      width: 100,
      height: 100
    })
    const changed = session.projection.routes.get(id)

    expect(work.graphBuilds - retained.graphBuilds).toBe(1)
    expect(changed?.blocked).toBe(false)
    expect(changed?.points).not.toEqual(initial?.points)
    expect(() =>
      independentRouteCost(changed?.points ?? [], [
        {
          bounds: { x: 349, y: 149, width: 102, height: 102 },
          margin: { x: 333, y: 133, width: 134, height: 134 }
        }
      ])
    ).not.toThrow()
    const beforeMove = work.graphBuilds

    session.commands.move([{ id: obstacle, x: 2000, y: 2000 }])
    expect(work.graphBuilds - beforeMove).toBe(1)
    expect(session.projection.routes.get(id)?.points).toEqual(initial?.points)
    await session.undo()
    expect(session.projection.routes.get(id)?.points).toEqual(changed?.points)
    await session.redo()
    expect(session.projection.routes.get(id)?.points).toEqual(initial?.points)
  } finally {
    await session.dispose()
  }
})
