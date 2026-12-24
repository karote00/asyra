import { expect, it, vi } from 'vitest'
import { runTransaction } from '@asyra/core'
import { createBoardController } from '../../controllers/board'
import { createSession } from '../../init/session'
import { createSelectionUpdate } from '../../render-layers/selection-contours'

it('moves individual elements without rebuilding invariant routes and restores selection on cancel', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { commands, projection, core } = session

  try {
    const ids = Array.from({ length: 300 }, (_, i) =>
      commands.create('rectangle', {
        x: i * 240 + 100,
        y: 200,
        width: 80,
        height: 60
      })
    )
    const [first, second] = ids

    if (!first || !second) {
      throw new Error('Missing endpoints')
    }

    const link = commands.create('arrow', {
      start: { targetId: first, u: 1, v: 0.5 },
      end: { targetId: second, u: 0, v: 0.5 }
    })

    controller.select([...ids, link])
    const draw = createSelectionUpdate(core, projection)
    const canvas = {
      clear: vi.fn(),
      line: vi.fn(),
      polyline: vi.fn(),
      polygon: vi.fn(),
      circle: vi.fn(),
      bezierCurve: vi.fn()
    }

    draw(canvas)
    const before = canvas.polyline.mock.calls.at(-1)?.[0][0]
    const builds = projection.geometryBuilds,
      depth = core.getUndoHistoryDepth()

    controller.hover({ x: 135, y: 230 })
    await controller.begin({ x: 135, y: 230 })
    await controller.move({ x: 155, y: 240 })
    for (const [i, id] of ids.entries()) {
      const position = { x: 120 + i * 240, y: 210 }

      expect(core.getElementComputedData(id, ['x', 'y'])).toEqual(position)
      expect(projection.get(id)).toMatchObject(position)
    }

    draw(canvas)
    expect(projection.geometryBuilds).toBe(builds)
    expect(canvas.bezierCurve).not.toHaveBeenCalled()
    expect(canvas.polyline.mock.calls.at(-1)?.[0][0]).toEqual({
      x: before.x + 20,
      y: before.y + 10
    })
    await controller.cancel()
    draw(canvas)
    expect(canvas.polyline.mock.calls.at(-1)?.[0][0]).toEqual(before)
    expect(core.getUndoHistoryDepth()).toBe(depth)
    expect(core.getElementComputedData(first, ['x', 'y'])).toEqual({
      x: 100,
      y: 200
    })
    controller.select([...ids.slice(0, -1), link])
    controller.hover({ x: 135, y: 230 })
    await controller.begin({ x: 135, y: 230 })
    await controller.move({ x: 155, y: 240 })
    for (const [i, id] of ids.entries()) {
      const moved = i < ids.length - 1
      const position = {
        x: i * 240 + (moved ? 120 : 100),
        y: moved ? 210 : 200
      }

      expect(core.getElementComputedData(id, ['x', 'y'])).toEqual(position)
      expect(projection.get(id)).toMatchObject(position)
    }

    await controller.cancel()
    controller.select([first])
    const work = projection.routingWork.graphBuilds

    controller.hover({ x: 135, y: 230 })
    await controller.begin({ x: 135, y: 230 })
    await controller.move({ x: 155, y: 240 })
    expect(projection.routes.get(link)?.points).toEqual([
      { x: 200, y: 240 },
      { x: 270, y: 240 },
      { x: 270, y: 230 },
      { x: 340, y: 230 }
    ])
    expect(projection.routingWork.graphBuilds).toBe(work)
    await controller.end({ x: 155, y: 240 })
    commands.create('rectangle', { x: 244, y: 195, width: 52, height: 90 })
    expect(projection.routingWork.graphBuilds).toBeGreaterThan(work)
    expect(
      projection.routes.get(link)?.points.some((p) => p.y < 195 || p.y > 285)
    ).toBe(true)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('keeps the visible label set, inspector and history consistent across a whole-board drag', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const c = createBoardController(session)
  const { core, commands, projection } = session

  try {
    core.getCanvasBounds = () => ({ width: 800, height: 600 }) as DOMRect
    // A single setup transaction leaves room to observe the drag's history entry.
    const ids = runTransaction(() =>
      Array.from({ length: 260 }, (_, i) =>
        commands.create('note', { x: 100 + 200 * i, y: 100, text: 'Note' })
      )
    )
    const [first] = ids

    if (!first) {
      throw new Error('Missing first note')
    }

    c.select(ids)
    const depth = core.getUndoHistoryDepth()

    expect(depth).toBe(1)

    const visible = () => {
      projection.labelViewport.update()

      return projection.labelViewport.isVisible(first)
    }

    expect(visible()).toBe(true)
    c.hover({ x: 152, y: 150 })
    await c.begin({ x: 152, y: 150 })
    await c.move({ x: 152, y: 900 })
    expect(visible()).toBe(false)
    expect(core.getUIProperty('y')).toBe(850)
    expect(core.getViewportPosition()).toMatchObject({ x: 0, y: 0 })
    await c.cancel()
    expect(visible()).toBe(true)
    expect(core.getUIProperty('y')).toBe(100)
    expect(core.getUndoHistoryDepth()).toBe(depth)
    c.hover({ x: 152, y: 150 })
    await c.begin({ x: 152, y: 150 })
    await c.move({ x: 172, y: 180 })
    await c.end({ x: 172, y: 180 })
    expect(core.getUndoHistoryDepth()).toBe(depth + 1)
    expect(core.getElementComputedData(first, ['x', 'y'])).toEqual({
      x: 120,
      y: 130
    })
    expect(projection.get(first)).toMatchObject({ x: 120, y: 130 })
    await session.undo()
    expect(projection.get(first)).toMatchObject({ x: 100, y: 100 })
    await session.redo()
    expect(projection.get(first)).toMatchObject({ x: 120, y: 130 })
  } finally {
    await c.dispose()
    await session.dispose()
  }
})

it.each(['group', 'frame'] as const)(
  'moves the selected %s once without selecting or writing its descendants',
  async (kind) => {
    const session = createSession()

    await session.start(document.createElement('div'))
    const { commands, projection, core } = session
    const controller = createBoardController(session)

    try {
      const a = commands.create('rectangle', {
        x: 120,
        y: 120,
        width: 40,
        height: 40
      })
      const b = commands.create('rectangle', {
        x: 220,
        y: 120,
        width: 40,
        height: 40
      })
      const parent =
        kind === 'group'
          ? commands.group([a, b])
          : commands.create('frame', {
              x: 100,
              y: 100,
              width: 200,
              height: 100
            })

      const local = () =>
        [a, b].map((id) => core.getElementComputedData(id, ['x', 'y']))

      const before = local()
      const origin = projection.get(parent)

      if (!origin) {
        throw new Error('Missing selected parent')
      }

      controller.select([a, parent, b])
      expect(controller.get('selected')).toEqual([parent])
      // Grab the frame itself. Clicking a child remains a valid way to select it.
      const x = kind === 'frame' ? 190 : 130

      controller.hover({ x, y: 130 })
      await controller.begin({ x, y: 130 })
      await controller.move({ x: x + 20, y: 140 })
      expect(controller.get('selected')).toEqual([parent])
      expect(local()).toEqual(before)
      expect(projection.get(parent)).toMatchObject({
        x: origin.x + 20,
        y: origin.y + 10
      })
      expect(projection.worldNodes.get(a)).toMatchObject({ x: 140, y: 130 })
      await controller.end({ x: x + 20, y: 140 })
      expect(local()).toEqual(before)
      expect(projection.worldNodes.get(a)).toMatchObject({ x: 140, y: 130 })
      await session.undo()
      expect(projection.worldNodes.get(a)).toMatchObject({ x: 120, y: 120 })
    } finally {
      await controller.dispose()
      await session.dispose()
    }
  }
)
