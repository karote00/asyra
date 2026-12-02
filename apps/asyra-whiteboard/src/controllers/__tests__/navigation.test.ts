import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

it('zooms at the actual viewport center and reveals off-screen objects without document work', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', {
      x: 2500,
      y: 2400,
      width: 180,
      height: 120
    })
    const controller = createBoardController(session)

    session.core.getCanvasBounds = () => new DOMRect(0, 0, 900, 700)
    const scan = vi.fn(session.core.getAllElementData.bind(session.core))

    session.core.getAllElementData = scan
    const builds = session.projection.worldBuilds
    const depth = session.core.getUndoHistoryDepth()

    controller.zoom(2)
    expect(controller.get('camera')).toEqual({ x: -450, y: -350 })
    controller.select([])
    controller.navigate(1)
    expect(controller.get('selected')).toEqual([id])
    const camera = controller.get('camera')

    expect(camera.x + 2590 * 2).toBeCloseTo(450)
    expect(camera.y + 2460 * 2).toBeCloseTo(350)
    expect(scan).not.toHaveBeenCalled()
    expect(session.projection.worldBuilds).toBe(builds)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})
