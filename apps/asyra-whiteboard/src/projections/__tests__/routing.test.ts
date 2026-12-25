import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { transformPoint } from '../../domain/geometry'
import { createValues, type Point } from '../../domain/model'

function crosses(
  points: readonly Point[],
  box: { x: number; y: number; width: number; height: number }
) {
  return points.slice(1).some((b, i) => {
    const a = points[i]

    if (!a) {
      return false
    }

    // Sample the segment interior; the route may touch its own binding endpoint.
    for (let t = 0.01; t < 1; t += 0.01) {
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t

      if (
        x > box.x + 0.01 &&
        x < box.x + box.width - 0.01 &&
        y > box.y + 0.01 &&
        y < box.y + box.height - 0.01
      ) {
        return true
      }
    }

    return false
  })
}

function route(session: ReturnType<typeof createSession>, id: string) {
  const node = session.projection.worldNodes.get(id)
  const points = session.core.getElementComputedData(id)
    ?.resolvedPoints as Point[]

  if (!node || !points) {
    throw new Error('Missing shared route')
  }

  return points.map((p) => transformPoint(node, p))
}

it('routes around obstacles pasted in the same transaction as the first bound arrow', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const boxes = ['left', 'wall', 'right'].map((sourceId, index) => ({
      sourceId,
      parentSourceId: null,
      values: createValues('rectangle', {
        x: 200 * index,
        y: 100,
        width: 100,
        height: 100
      })
    }))
    const [, wall, , arrow] = session.commands.paste([
      ...boxes,
      {
        sourceId: 'link',
        parentSourceId: null,
        values: createValues('arrow', {
          start: { targetId: 'left', u: 1, v: 0.5 },
          end: { targetId: 'right', u: 0, v: 0.5 }
        })
      }
    ])
    const obstacle = session.projection.worldNodes.get(wall)

    if (!obstacle) {
      throw new Error('Missing pasted obstacle')
    }

    const initial = route(session, arrow)
    const scan = vi.spyOn(session.projection.worldNodes, 'sceneValues')

    expect(initial.length).toBeGreaterThan(2)
    expect(crosses(initial, obstacle)).toBe(false)
    session.commands.move([{ id: wall, x: obstacle.x, y: obstacle.y + 300 }])
    expect(route(session, arrow)).toHaveLength(2)
    session.commands.move([{ id: wall, x: obstacle.x, y: obstacle.y }])
    expect(route(session, arrow)).toEqual(initial)
    expect(scan).not.toHaveBeenCalled()
  } finally {
    await session.dispose()
  }
})

it('leaves a top anchor outward and avoids its source body before approaching the target', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.create('rectangle', {
      x: 80,
      y: 150,
      width: 740,
      height: 1000
    })
    const target = session.commands.create('rectangle', {
      x: 1230,
      y: 310,
      width: 600,
      height: 500
    })
    const arrow = session.commands.create('arrow', {
      start: { targetId: source, u: 0.5, v: 0 },
      end: { targetId: target, u: 0, v: 0.5 }
    })
    const points = route(session, arrow)

    expect(crosses(points, { x: 80, y: 150, width: 740, height: 1000 })).toBe(
      false
    )
    expect(crosses(points, { x: 1230, y: 310, width: 600, height: 500 })).toBe(
      false
    )
    expect(points[0]).toEqual({ x: 450, y: 150 })
    expect(points[1]?.y).toBeLessThan(150)
    expect(points.at(-1)).toEqual({ x: 1230, y: 560 })
    expect(points.at(-2)?.x).toBeLessThan(1230)
  } finally {
    await session.dispose()
  }
})

it('reroutes immediately for moving obstacles, restores cancellation and survives undo and reload', async () => {
  const published = vi.fn()
  const session = createSession({ onPublication: published })
  let saved: Awaited<ReturnType<typeof session.core.save>> | undefined

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 700,
      y: 200,
      width: 100,
      height: 100
    })
    const obstacle = session.commands.create('rectangle', {
      x: 350,
      y: 500,
      width: 200,
      height: 140
    })
    const arrow = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 }
    })
    const before = route(session, arrow)
    const history = session.core.getUndoHistoryDepth()

    published.mockClear()
    session.commands.preview([{ id: obstacle, values: { y: 180 } }])
    const during = route(session, arrow)

    expect(during).not.toEqual(before)
    expect(crosses(during, { x: 350, y: 180, width: 200, height: 140 })).toBe(
      false
    )
    expect(published).not.toHaveBeenCalled()
    expect(session.core.getUndoHistoryDepth()).toBe(history)
    session.commands.restorePreview([obstacle])
    expect(route(session, arrow)).toEqual(before)
    session.commands.update([obstacle], { y: 180 })
    expect(route(session, arrow)).toEqual(during)
    saved = await session.core.save()
    await session.undo()
    expect(route(session, arrow)).toEqual(before)
    await session.redo()
    expect(route(session, arrow)).toEqual(during)
  } finally {
    await session.dispose()
  }

  const reopened = createSession({ document: saved })

  try {
    await reopened.start(document.createElement('div'))
    const arrow = [...reopened.projection.nodes.values()].find(
      (node) => node.kind === 'arrow'
    )

    if (!arrow) {
      throw new Error('Missing saved arrow')
    }

    expect(
      crosses(route(reopened, arrow.id), {
        x: 350,
        y: 180,
        width: 200,
        height: 140
      })
    ).toBe(false)
  } finally {
    await reopened.dispose()
  }
})

it('keeps live routing scoped among unrelated objects and reacts to resize, rotation and removal', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 100
    })
    const target = session.commands.create('rectangle', {
      x: 700,
      y: 200,
      width: 100,
      height: 100
    })
    const obstacle = session.commands.create('rectangle', {
      x: 350,
      y: 500,
      width: 200,
      height: 140
    })
    const arrow = session.commands.create('arrow', {
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 }
    })
    const unrelated = session.commands.paste(
      Array.from({ length: 2000 }, (_, i) => ({
        sourceId: `far-${i}`,
        parentSourceId: null,
        values: createValues('rectangle', {
          x: 10000 + (i % 50) * 300,
          y: 10000 + Math.floor(i / 50) * 300
        })
      }))
    )
    const row = vi.fn()
    const release = session.projection.subscribe(unrelated[0] ?? '', row)
    const before = route(session, arrow)
    const work = {
      reads: session.projection.reads,
      geometry: session.projection.geometryBuilds,
      labels: session.projection.labelBuilds,
      checks: session.projection.routingChecks
    }

    session.commands.preview([{ id: obstacle, values: { y: 180 } }])
    // The applied position delta already contains the effective coordinate.
    expect(session.projection.reads).toBe(work.reads)
    expect(session.projection.geometryBuilds - work.geometry).toBe(1)
    expect(session.projection.labelBuilds).toBe(work.labels)
    expect(session.projection.routingChecks - work.checks).toBeLessThan(30)
    expect(row).not.toHaveBeenCalled()
    expect(route(session, arrow)).not.toEqual(before)
    session.commands.restorePreview([obstacle])
    expect(route(session, arrow)).toEqual(before)
    const geometry = session.projection.geometryBuilds

    session.commands.update([source], { fill: '#abcdef' })
    expect(session.projection.geometryBuilds).toBe(geometry)
    session.commands.preview([{ id: source, values: { width: 200 } }])
    expect(route(session, arrow)[0]).toEqual({ x: 300, y: 250 })
    session.commands.restorePreview([source])
    session.commands.preview([
      { id: source, values: { rotation: Math.PI / 2 } }
    ])
    expect(route(session, arrow)[0]?.x).toBeCloseTo(50)
    expect(route(session, arrow)[0]?.y).toBeCloseTo(300)
    session.commands.restorePreview([source])
    session.commands.update([obstacle], { y: 180 })
    const blocked = route(session, arrow)

    session.commands.remove([obstacle])
    expect(route(session, arrow)).toEqual(before)
    await session.undo()
    expect(route(session, arrow)).toEqual(blocked)
    release()
  } finally {
    await session.dispose()
  }

  expect(session.projection.routes.size).toBe(0)
}, 0)

it('projects an accepted remote obstacle move into the same route as the sender', async () => {
  const records: import('@asyra/factory').SharedPublication[] = []
  const sender = createSession({
    onPublication: (value) => records.push(value)
  })
  let baseline: Awaited<ReturnType<typeof sender.core.save>> | undefined
  let expected: Point[] = []
  let arrow = ''

  try {
    await sender.start(document.createElement('div'))
    const a = sender.commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 100
    })
    const b = sender.commands.create('rectangle', {
      x: 700,
      y: 200,
      width: 100,
      height: 100
    })
    const obstacle = sender.commands.create('rectangle', {
      x: 350,
      y: 500,
      width: 200,
      height: 140
    })

    arrow = sender.commands.create('arrow', {
      start: { targetId: a, u: 1, v: 0.5 },
      end: { targetId: b, u: 0, v: 0.5 }
    })
    baseline = await sender.core.save()
    records.length = 0
    sender.commands.update([obstacle], { y: 180 })
    expected = route(sender, arrow)
    expect(records).toHaveLength(1)
  } finally {
    await sender.dispose()
  }

  const receiver = createSession({ document: baseline })

  try {
    await receiver.start(document.createElement('div'))
    const before = receiver.projection.geometryBuilds
    const publication = records[0]

    if (!publication) {
      throw new Error('Missing remote change')
    }

    await receiver.applyPublication(publication)
    expect(route(receiver, arrow)).toEqual(expected)
    expect(receiver.projection.geometryBuilds - before).toBe(1)
  } finally {
    await receiver.dispose()
  }
})
