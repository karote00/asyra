import { expect, it, vi } from 'vitest'
import { createBoardController } from '../../controllers/board'
import { createSession } from '../../init/session'

it('accepts a precise selected render hit without constructing the marquee index', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const a = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100
    })
    const b = session.commands.create('ellipse', {
      x: 300,
      y: 100,
      width: 100,
      height: 100
    })

    controller.select([a, b])
    session.core.getElementIdAtClientPos = vi.fn(() => a)
    const regions = vi.spyOn(session.core, 'getElementIdsInBounds')

    controller.hover({ x: 125, y: 125 })
    await controller.begin({ x: 125, y: 125 })
    expect(regions).not.toHaveBeenCalled()
    await controller.cancel()
    session.core.getElementIdAtClientPos = vi.fn(() => b)
    controller.hover({ x: 301, y: 101 })
    await controller.begin({ x: 301, y: 101 })
    expect(regions).toHaveBeenCalledTimes(1)
    expect(controller.get('selected')).toEqual([])
    await controller.cancel()
    regions.mockClear()
    await controller.begin({ x: 401, y: 202 })
    expect(regions).not.toHaveBeenCalled()
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it.each([0, 1])(
  'commits the exact last displacement of %i on a nearly returned axis without resetting the selection',
  async (residual) => {
    const session = createSession()

    await session.start(document.createElement('div'))
    const controller = createBoardController(session)
    const { commands, core, projection } = session

    try {
      const source = commands.create('rectangle', {
        x: 100,
        y: 100,
        width: 100,
        height: 100
      })
      const target = commands.create('rectangle', {
        x: 500,
        y: 100,
        width: 100,
        height: 100
      })
      const id = commands.create('arrow', {
        start: { targetId: source, u: 1, v: 0.5 },
        end: { targetId: target, u: 0, v: 0.5 }
      })

      controller.select([source])
      const restore = vi.spyOn(session.interactionCommands, 'restorePreview')
      const depth = core.getUndoHistoryDepth()

      controller.hover({ x: 125, y: 125 })
      await controller.begin({ x: 125, y: 125 })
      const getReader = vi.spyOn(core, 'getElementComputedReader')

      await controller.move({ x: 135, y: 145 })
      expect(getReader.mock.calls.filter(([id]) => id === target)).toHaveLength(
        1
      )
      getReader.mockRestore()
      const routes = projection.geometryBuilds

      await controller.end({ x: 135, y: 145 })
      expect(restore).not.toHaveBeenCalled()
      expect(projection.geometryBuilds).toBe(routes)
      expect(core.getUndoHistoryDepth()).toBe(depth + 1)
      controller.hover({ x: 135, y: 145 })
      await controller.begin({ x: 135, y: 145 })
      await controller.move({ x: 175, y: 165 })
      await controller.end({ x: 135 + residual, y: 155 })
      expect(core.getElementComputedData(source, ['x', 'y'])).toEqual({
        x: 110 + residual,
        y: 130
      })
      expect(projection.routes.get(id)?.points[0]).toEqual({
        x: 210 + residual,
        y: 180
      })
      await session.undo()
      expect(projection.get(source)).toMatchObject({ x: 110, y: 120 })
      await session.undo()
      expect(projection.get(source)).toMatchObject({ x: 100, y: 100 })
    } finally {
      await controller.dispose()
      await session.dispose()
    }
  }
)

it('delivers one geometry field per changed connector and shares the prepared presentation with render consumers', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { commands, projection, core } = session

  try {
    const a = commands.create('rectangle', {
      x: 100,
      y: 200,
      width: 100,
      height: 80
    })
    const b = commands.create('rectangle', {
      x: 600,
      y: 200,
      width: 100,
      height: 80
    })
    const id = commands.create('arrow', {
      text: 'Travel',
      start: { targetId: a, u: 1, v: 0.5 },
      end: { targetId: b, u: 0, v: 0.5 }
    })
    const before = projection.arrowPresentationBuilds
    const local = vi.spyOn(core, 'updateLocalComputedData')

    commands.preview([{ id: a, values: { x: 120, y: 210 } }])
    const rows = local.mock.calls.flatMap(([changes]) =>
      'fields' in changes ? [] : changes.filter((row) => row.elementId === id)
    )

    expect(rows).toHaveLength(1)
    expect(Object.keys(rows[0]?.values ?? {})).toEqual(['resolvedPoints'])
    expect(projection.arrowPresentationBuilds - before).toBe(1)
    expect(projection.arrowPresentations.get(id)?.label?.text).toBe('Travel')
    expect(projection.arrowPresentations.get(id)?.head).toHaveLength(1)
  } finally {
    await session.dispose()
  }
})

it('reuses local routes and spatial membership for a rigid workspace commit, then routes against translated obstacles', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const { commands, projection, core } = session

  try {
    const a = commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100
    })
    const b = commands.create('rectangle', {
      x: 500,
      y: 100,
      width: 100,
      height: 100
    })
    const c = commands.create('rectangle', {
      x: 300,
      y: 300,
      width: 100,
      height: 100
    })
    const link = commands.create('arrow', {
      x: 200,
      y: 150,
      text: 'Route',
      start: { targetId: a, u: 1, v: 0.5 },
      end: { targetId: b, u: 0, v: 0.5 }
    })
    const before = projection.geometryBuilds,
      checks = projection.routingChecks
    const presentation = projection.arrowPresentations.get(link)
    const history = core.getUndoHistoryDepth()
    const moves = [a, b, c, link].map((id) => {
      const n = projection.get(id)

      if (!n) {
        throw new Error('Missing move target')
      }

      return { id, x: n.x + 1500, y: n.y - 500 }
    })

    commands.move(moves)
    expect(projection.routes.get(link)?.points).toEqual([
      { x: 1700, y: -350 },
      { x: 2000, y: -350 }
    ])
    expect(projection.geometry.get(link)).toEqual([
      { x: 1700, y: -350 },
      { x: 2000, y: -350 }
    ])
    expect(projection.routes.get(link)?.midpoint).toEqual({ x: 1850, y: -350 })
    expect(projection.geometryBuilds).toBe(before)
    expect(projection.routingChecks).toBe(checks)
    expect(projection.arrowPresentations.get(link)).toBe(presentation)
    expect(core.getUndoHistoryDepth()).toBe(history + 1)
    commands.move([{ id: c, x: 1800, y: -400 }])
    expect(projection.geometryBuilds).toBeGreaterThan(before)
    expect(
      projection.routes.get(link)?.points.some((p) => p.y < -400 || p.y > -300)
    ).toBe(true)
    await session.undo()
    await session.undo()
    expect(projection.routes.get(link)?.points).toEqual([
      { x: 200, y: 150 },
      { x: 500, y: 150 }
    ])
  } finally {
    await session.dispose()
  }
})
