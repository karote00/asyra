import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { CAMERA_GESTURE_INPUT } from '../../config/navigation'
import { createBoardController } from '../board'

it('zooms at the actual viewport center without document work', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    session.commands.create('rectangle', {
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
    expect(scan).not.toHaveBeenCalled()
    expect(session.projection.worldBuilds).toBe(builds)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})

it('owns camera gestures until the controller is disposed', async () => {
  const session = createSession()
  const controller = createBoardController(session)

  const restore = () =>
    session.core.setInputGestureBindings(CAMERA_GESTURE_INPUT)

  try {
    await session.start(document.createElement('div'))
    expect(restore).not.toThrow()
    await controller.dispose()
    expect(restore).toThrow(/Unknown input event/)
  } finally {
    await session.dispose()
  }
})
