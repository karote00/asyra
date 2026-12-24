import { VECTOR_RENDER_STRATEGY } from '@asyra/preset'
import { expect, it, vi } from 'vitest'
import { createBoardController } from '../../controllers/board'
import { createSession } from '../../init/session'
import { createBoardStrategy } from '../../render-app/strategy'

it('uses the Preset position batch and keeps shape dimensions owned by the board', () => {
  const strategy = createBoardStrategy()

  expect(strategy.directPropertyBatch?.updateMany).toBeTypeOf('function')
  expect(strategy.directPropertyBatch).toBe(
    VECTOR_RENDER_STRATEGY.directPropertyBatch
  )
  expect(strategy.directPropertyKeys).toEqual(
    expect.arrayContaining(['x', 'y'])
  )
  expect(strategy.directPropertyKeys).not.toContain('width')
})

it('moves distinct scene elements without reading whole elements on each preview', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const first = session.commands.create('rectangle', { x: 100, y: 100 })
    const second = session.commands.create('ellipse', { x: 400, y: 100 })

    controller.select([first, second])
    const depth = session.core.getUndoHistoryDepth()

    controller.hover({ x: 128, y: 125 })
    await controller.begin({ x: 128, y: 125 })
    const preview = vi.fn(session.interactionCommands.preview)

    session.interactionCommands.preview = preview
    const reads = session.projection.reads
    const builds = session.projection.worldBuilds

    await controller.move({ x: 148, y: 135 })
    await controller.move({ x: 148, y: 135 })
    expect(preview).toHaveBeenCalledTimes(1)
    expect(session.projection.reads).toBe(reads)
    expect(session.projection.worldBuilds - builds).toBe(0)
    for (const [id, x] of [
      [first, 120],
      [second, 420]
    ] as const) {
      expect(session.projection.worldNodes.get(id)).toMatchObject({ x, y: 110 })
      expect(session.core.getElementComputedData(id, ['x', 'y'])).toEqual({
        x,
        y: 110
      })
    }

    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    await controller.cancel()
    expect(session.projection.get(first)).toMatchObject({ x: 100, y: 100 })
    expect(session.projection.get(second)).toMatchObject({ x: 400, y: 100 })
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    controller.hover({ x: 128, y: 125 })
    await controller.begin({ x: 128, y: 125 })
    await controller.move({ x: 148, y: 135 })
    await controller.end({ x: 148, y: 135 })
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    expect(session.projection.get(first)).toMatchObject({ x: 120, y: 110 })
    await session.undo()
    expect(session.projection.get(first)).toMatchObject({ x: 100, y: 100 })
    await session.redo()
    expect(session.projection.get(second)).toMatchObject({ x: 420, y: 110 })
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})
