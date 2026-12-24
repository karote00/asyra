import { describe, it, expect, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createValues } from '../../domain/model'
import { arrowEndpoints } from '../../domain/geometry'
import { routeConnection } from '../../domain/routing'
import { blocksConnection } from '../../domain/connections'
import { worldBounds } from '../../domain/bounds'
import { expandBounds, intersects } from '../../domain/bounds-index'

describe('bounded board work', () => {
  it('inserts a flat clipboard batch through one plural owner operation', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const plural = session.core.createElementsInParent.bind(session.core)

      session.core.createElementsInParent = vi.fn(plural)
      const rows = Array.from({ length: 100 }, (_, i) => ({
        sourceId: `fixture-${i}`,
        parentSourceId: null,
        values: createValues('rectangle', { x: i * 200, y: 0 })
      }))
      const start = performance.now()

      session.commands.paste(rows)
      process.stdout.write(
        JSON.stringify({
          case: 'flat-insert',
          count: 100,
          elapsedMs: Math.round(performance.now() - start)
        })
      )
      expect(session.core.getCanonicalElementCount()).toBe(100)
      expect(session.core.createElementsInParent).toHaveBeenCalledTimes(1)
    } finally {
      await session.dispose()
    }
  }, 0)
})

describe('mixed document budgets', () => {
  it.each([100, 1000, 10000])(
    'keeps derived work scoped at %i objects',
    async (count) => {
      const session = createSession()

      try {
        await session.start(document.createElement('div'))
        const rows = Array.from({ length: count }, (_, i) => {
          const kind = (
            ['rectangle', 'ellipse', 'note', 'draw', 'arrow'] as const
          )[i % 5]
          const values = createValues(kind, {
            x: (i % 50) * 220,
            y: Math.floor(i / 50) * 180,
            width: 160,
            height: 120,
            text: kind === 'note' ? `Note ${i}` : '',
            points:
              kind === 'draw' || kind === 'arrow'
                ? [
                    { x: 0, y: 0 },
                    { x: 160, y: 120 }
                  ]
                : [],
            start:
              kind === 'arrow'
                ? { targetId: `fixture-${i - 4}`, u: 1, v: 0.5 }
                : null
          })

          return { sourceId: `fixture-${i}`, parentSourceId: null, values }
        })
        const started = performance.now()
        const ids = session.commands.paste(rows)

        expect(session.projection.getIds()).toHaveLength(count)
        const insertMs = performance.now() - started

        expect(session.core.getCanonicalElementCount()).toBe(count)
        const id = ids[0]

        if (!id) {
          throw new Error('Missing fixture')
        }

        expect(session.core.getElementComputedData(ids[4])?.start).toEqual({
          targetId: id,
          u: 1,
          v: 0.5
        })
        expect(session.projection.get(ids[4])).toMatchObject({
          kind: 'arrow',
          start: { targetId: id }
        })
        const before = {
          reads: session.projection.reads,
          poses: session.projection.worldBuilds,
          labels: session.projection.labelBuilds,
          outlines: session.projection.outlineBuilds,
          bindings: session.projection.geometryBuilds
        }

        session.commands.update([id], { fill: '#abcdef' })
        expect(session.projection.reads - before.reads).toBe(1)
        expect(session.projection.worldBuilds).toBe(before.poses)
        expect(session.projection.labelBuilds).toBe(before.labels)
        expect(session.projection.outlineBuilds).toBe(before.outlines)
        expect(session.projection.geometryBuilds).toBe(before.bindings)
        const routes = new Map(session.projection.routes)
        const moveStart = performance.now()

        session.commands.move([{ id, x: 100, y: 100 }])
        const moveMs = performance.now() - moveStart

        const adjacentId = ids[54]
        const adjacent = session.projection.worldNodes.get(adjacentId)

        if (!adjacent) {
          throw new Error('Missing neighboring connection')
        }

        const obstacles = [...session.projection.worldNodes.values()]
          .filter(blocksConnection)
          .map((node) => ({
            id: node.id,
            bounds: expandBounds(worldBounds(node), node.borderWidth / 2)
          }))
        const fresh = routeConnection(
          adjacent,
          session.projection.worldNodes,
          arrowEndpoints(adjacent, session.projection.worldNodes),
          (bounds) =>
            obstacles.filter((obstacle) => intersects(bounds, obstacle.bounds))
        )

        expect(session.projection.routes.get(adjacentId)?.points).toEqual(
          fresh.points
        )
        // The adjacent route stays outside the moved body's influence. Prove
        // retained geometry equals a fresh solve instead of requiring extra work.
        expect(session.projection.geometryBuilds - before.bindings).toBe(1)
        expect(
          [...session.projection.routes]
            .filter(([id, route]) => route !== routes.get(id))
            .map(([id]) => id)
            .sort()
        ).toEqual([ids[4]])
        expect(session.projection.worldBuilds - before.poses).toBe(0)
        process.stdout.write(
          JSON.stringify({
            case: 'mixed-board',
            count,
            insertMs: Math.round(insertMs),
            moveMs: Math.round(moveMs)
          })
        )
        expect(insertMs).toBeLessThan(20000)
        expect(moveMs).toBeLessThan(1000)
      } finally {
        await session.dispose()
      }
    },
    30000
  )
})

it('bounds marquee work to indexed candidates across a large unrelated scene', async () => {
  const { createBoardController } = await import('../../controllers/board')
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const ids = session.commands.paste(
      Array.from({ length: 2000 }, (_, index) => ({
        sourceId: `marquee-${index}`,
        parentSourceId: null,
        values: createValues('rectangle', {
          x: index * 250 + 100,
          y: 100,
          width: 50,
          height: 50
        })
      }))
    )
    const query = vi.spyOn(session.core, 'getElementIdsInBounds')
    const read = vi.spyOn(session.projection.worldNodes, 'get')
    const scan = vi.spyOn(session.projection.worldNodes, 'values')
    const builds = session.projection.worldBuilds

    controller.hover({ x: 50, y: 50 })
    await controller.begin({ x: 50, y: 50 })
    query.mockClear()
    const snapshots = vi.spyOn(session.core, 'getElementComputedData')

    await controller.move({ x: 210, y: 210 })
    snapshots.mockClear()
    const outlines = vi.spyOn(session.projection, 'outline')

    await controller.move({ x: 211, y: 210 })
    expect(snapshots).not.toHaveBeenCalled()
    expect(outlines).not.toHaveBeenCalled()
    await controller.end({ x: 410, y: 210 })
    expect(controller.get('selected')).toEqual([ids[0]])
    expect(query).toHaveBeenCalledTimes(2)
    expect(read.mock.calls.length).toBeLessThan(10)
    expect(scan).not.toHaveBeenCalled()
    expect(session.projection.worldBuilds).toBe(builds)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})
