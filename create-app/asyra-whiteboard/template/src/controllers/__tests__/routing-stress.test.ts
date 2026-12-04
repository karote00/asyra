import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'
import { independentRouteCost } from '../../test-support/route-oracle'
import type { Point } from '../../domain/model'

function required<T>(value: T | undefined | null): T {
  if (value == null) {
    throw new Error('Missing route fixture')
  }

  return value
}

it('keeps sequential segment previews, commits and target moves coherent across obstacles', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)

  try {
    const source = session.commands.create('rectangle', {
      x: 100,
      y: 300,
      width: 120,
      height: 140
    })
    const target = session.commands.create('ellipse', {
      x: 850,
      y: 320,
      width: 160,
      height: 140
    })

    session.commands.create('rectangle', {
      x: 420,
      y: 240,
      width: 180,
      height: 260
    })
    const id = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 }
    })

    view.select([id])
    const initial = required(session.projection.routes.get(id)).points
    const depth = session.core.getUndoHistoryDepth()
    const obstacle = {
      bounds: { x: 418, y: 238, width: 184, height: 264 },
      margin: { x: 402, y: 222, width: 216, height: 296 }
    }

    expect(() => independentRouteCost(initial, [obstacle])).not.toThrow()

    let committed = 0

    const validate = (points: readonly Point[]) => {
      expect(points[0]).toEqual({ x: 220, y: 370 })
      expect(points.at(-1)).toEqual({ x: 850, y: 390 })

      for (let i = 1; i < points.length; i++) {
        const a = required(points[i - 1]),
          b = required(points[i])

        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(1e-7)
        if (i > 1) {
          const p = required(points[i - 2])
          const cross = (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x)
          const dot = (a.x - p.x) * (b.x - a.x) + (a.y - p.y) * (b.y - a.y)

          expect(Math.abs(cross) < 1e-7 && dot < 0).toBe(false)
        }
      }
    }

    for (let gesture = 0; gesture < 12; gesture++) {
      const route = required(session.projection.routes.get(id)).points
      const segments = route
        .slice(1)
        .map((b, i) => ({ a: required(route[i]), b, index: i }))
        .filter((_, i) => i > 0 && i < route.length - 2)

      segments.sort(
        (s, t) =>
          Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) -
          Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y)
      )
      const segment = required(segments[gesture % Math.min(2, segments.length)])
      const origin = {
        x: (segment.a.x + segment.b.x) / 2,
        y: (segment.a.y + segment.b.y) / 2
      }
      const horizontal = Math.abs(segment.a.y - segment.b.y) < 1e-7

      const graphBuilds = session.projection.routingWork.graphBuilds

      await view.beginSegment(segment.index, origin)
      let moved = origin

      for (const distance of [60, -50, 120, -100, 40]) {
        moved = {
          x: origin.x + (horizontal ? 0 : distance),
          y: origin.y + (horizontal ? distance : 0)
        }
        await view.move(moved)
        const live = required(session.projection.routes.get(id)).points

        validate(live)
        expect(live).toEqual(
          route.map((p, i) => {
            if (i !== segment.index && i !== segment.index + 1) {
              return p
            }

            return horizontal ? { ...p, y: moved.y } : { ...p, x: moved.x }
          })
        )
        expect(session.projection.routingWork.graphBuilds).toBe(graphBuilds)
        const work = { ...session.projection.routingWork }

        await view.move(moved)
        expect(session.projection.routingWork).toEqual(work)
      }

      if (gesture % 3 === 0) {
        await view.escape()
        expect(required(session.projection.routes.get(id)).points).toEqual(
          route
        )
      } else {
        const preview = required(session.projection.routes.get(id)).points

        await view.end(moved)
        committed++
        expect(required(session.projection.routes.get(id)).points).toEqual(
          preview
        )
      }

      expect(
        required(session.projection.get(id)).waypoints.length
      ).toBeLessThanOrEqual(initial.length - 3)
      expect(session.core.getUndoHistoryDepth()).toBe(depth + committed)
    }

    const edited = required(session.projection.routes.get(id)).points

    for (let i = 0; i < committed; i++) {
      await view.undo()
    }

    expect(required(session.projection.routes.get(id)).points).toEqual(initial)
    for (let i = 0; i < committed; i++) {
      await view.redo()
    }

    expect(required(session.projection.routes.get(id)).points).toEqual(edited)
    session.commands.update([target], { y: 400 })
    expect(required(session.projection.routes.get(id)).points.at(-1)).toEqual({
      x: 850,
      y: 470
    })
    await view.undo()
    expect(required(session.projection.routes.get(id)).points).toEqual(edited)
  } finally {
    await view.dispose()
    await session.dispose()
  }
})
