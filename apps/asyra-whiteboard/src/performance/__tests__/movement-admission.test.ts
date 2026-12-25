import { expect, it, vi } from 'vitest'
import { createBoardController } from '../../controllers/board'
import { createSession } from '../../init/session'

it.each([0.25, 1, 4])(
  'admits in screen pixels at zoom %s and stays admitted on reversal',
  async (zoom) => {
    const session = createSession()

    await session.start(document.createElement('div'))
    const controller = createBoardController(session)
    const { commands, core } = session

    try {
      const ids = [100, 300].map((x) =>
        commands.create('rectangle', { x, y: 100 })
      )

      controller.select(ids)
      controller.zoom(zoom, { x: 0, y: 0 })

      const point = (offset: number) => ({
        x: 140 * zoom + offset,
        y: 140 * zoom
      })

      const origins = vi.spyOn(core, 'readElementPropertyValues')
      const apply = vi.spyOn(core, 'updateLocalComputedData')

      controller.hover(point(0))
      await controller.begin(point(0))
      await controller.move(point(2), false, true)
      expect(origins).not.toHaveBeenCalled()
      await controller.move(point(4), false, true)
      expect(origins).toHaveBeenCalledOnce()
      expect(apply).toHaveBeenCalledOnce()
      await controller.move(point(1), false, true)
      expect(core.getElementComputedData(ids[0], ['x'])).toEqual({
        x: 100 + 1 / zoom
      })
      await controller.move(point(0), false, true)
      await controller.end(point(0))
      expect(controller.get('selected')).toEqual(ids)
      expect(origins).toHaveBeenCalledOnce()
      expect(apply).toHaveBeenCalledTimes(3)
    } finally {
      vi.restoreAllMocks()
      await controller.dispose()
      await session.dispose()
    }
  }
)

it('uses one grid displacement and honors temporary bypass without a release jump', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { commands, core } = session

  try {
    const ids = [100, 303].map((x) =>
      commands.create('rectangle', { x, y: 100 })
    )

    controller.select(ids)
    controller.zoom(2, { x: 0, y: 0 })
    controller.hover({ x: 280, y: 280 })
    await controller.begin({ x: 280, y: 280 })
    const point = { x: 289, y: 291 }

    const positions = () =>
      ids.map((id) => core.getElementComputedData(id, ['x', 'y']))

    await controller.move(point)
    expect(positions()).toEqual([
      { x: 105, y: 105 },
      { x: 308, y: 105 }
    ])
    await controller.move(point, false, true)
    const expected = [
      { x: 104.5, y: 105.5 },
      { x: 307.5, y: 105.5 }
    ]

    expect(positions()).toEqual(expected)
    await controller.end(point)
    expect(positions()).toEqual(expected)
    await session.undo()
    expect(positions()).toEqual([
      { x: 100, y: 100 },
      { x: 303, y: 100 }
    ])
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('consumes a precise current hover once and invalidates it on a scene edit', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { commands, core } = session

  try {
    const id = commands.create('rectangle', { x: 100, y: 100 })

    controller.select([id])
    const point = { x: 140, y: 140 }
    const hit = vi.spyOn(core, 'getElementIdAtClientPos')

    controller.hover(point)
    await controller.begin(point)
    await controller.end(point)
    expect(hit).toHaveBeenCalledOnce()
    controller.hover(point)
    commands.move([{ id, x: 400 }])
    await controller.begin(point)
    await controller.end(point)
    expect(controller.get('selected')).toEqual([])
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})
