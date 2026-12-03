import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { transformPoint } from '../../domain/geometry'

it('shares scoped waypoint routes through preview, history, parent transforms, copy and load', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  let saved: Awaited<ReturnType<typeof session.core.save>>
  let id = ''

  try {
    id = session.commands.create('arrow', {
      x: 100,
      y: 100,
      width: 400,
      height: 100,
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 0 }
      ],
      waypoints: [
        { x: 100, y: 100 },
        { x: 300, y: 100 }
      ]
    })

    const points = () => required(session.projection.routes.get(id)).points

    expect(points()).toEqual([
      { x: 100, y: 100 },
      { x: 200, y: 200 },
      { x: 400, y: 200 },
      { x: 500, y: 100 }
    ])
    const other = session.commands.create('arrow')
    const untouched = session.projection.routes.get(other)
    const before = session.projection.geometryBuilds
    const measured = session.projection.labelBuilds

    session.commands.preview([
      { id, values: { waypoints: [{ x: 200, y: 200 }] } }
    ])
    expect(points()[1]).toEqual({ x: 300, y: 300 })
    expect(session.projection.geometryBuilds - before).toBe(1)
    expect(session.projection.labelBuilds).toBe(measured)
    expect(session.projection.routes.get(other)).toBe(untouched)
    session.commands.restorePreview([id])
    expect(points()[1]).toEqual({ x: 200, y: 200 })
    const parent = session.commands.group([id])

    session.commands.update([parent], { rotation: Math.PI / 2 })
    const world = required(session.projection.worldNodes.get(id))

    expect(points()[1]).toEqual(transformPoint(world, { x: 100, y: 100 }))
    const local = required(session.projection.get(id))
    const group = required(session.projection.get(parent))

    session.commands.update([parent], {
      width: group.width * 2,
      height: group.height * 2
    })
    expect(required(session.projection.get(id)).waypoints).toEqual(
      local.waypoints.map((p) => ({ x: p.x * 2, y: p.y * 2 }))
    )
    const copied = session.commands.copy([id])

    expect(required(copied[0]).values.waypoints).toEqual(
      required(session.projection.get(id)).waypoints
    )
    const [pasted] = session.commands.paste(copied)

    expect(
      required(session.projection.get(required(pasted))).waypoints
    ).toEqual(required(copied[0]).values.waypoints)
    saved = await session.core.save()
  } finally {
    await session.dispose()
  }

  const reopened = createSession({ document: required(saved) })

  try {
    await reopened.start(document.createElement('div'))
    expect(required(reopened.projection.get(id)).waypoints).toHaveLength(2)
    expect(
      required(reopened.projection.routes.get(id)).points.length
    ).toBeGreaterThan(2)
  } finally {
    await reopened.dispose()
  }
})

function required<T>(value: T | undefined | null): T {
  if (value == null) {
    throw new Error('Missing test fixture')
  }

  return value
}
