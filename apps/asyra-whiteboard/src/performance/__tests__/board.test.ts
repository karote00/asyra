import { describe, it, expect, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createValues } from '../../domain/model'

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
  }, 30000)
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

        // The moved body also enters the next row connection's influence region.
        expect(session.projection.geometryBuilds - before.bindings).toBe(2)
        expect(
          [...session.projection.routes]
            .filter(([id, route]) => route !== routes.get(id))
            .map(([id]) => id)
            .sort()
        ).toEqual([ids[4], ids[54]].sort())
        expect(session.projection.worldBuilds - before.poses).toBe(1)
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
