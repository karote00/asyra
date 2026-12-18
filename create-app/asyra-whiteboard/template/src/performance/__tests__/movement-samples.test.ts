import { expect, it, vi } from 'vitest'
import { createBoardController } from '../../controllers/board'
import { createSession } from '../../init/session'

it('reuses drag targets, skips identical samples and sends only changed local axes', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { core, commands, projection } = session

  try {
    const a = commands.create('rectangle', { x: 100, y: 100 })
    const b = commands.create('rectangle', { x: 400, y: 100 })

    controller.select([a, b])
    await controller.begin({ x: 140, y: 140 })
    const read = vi.spyOn(projection, 'get')
    const parent = vi.spyOn(projection.worldNodes, 'get')
    const apply = vi.spyOn(core, 'updateLocalComputedData')

    await controller.move({ x: 150, y: 140 })
    expect(apply.mock.calls[0]?.[0]).toEqual([
      { elementId: a, values: { x: 110 } },
      { elementId: b, values: { x: 410 } }
    ])
    expect(parent).not.toHaveBeenCalledWith(core.getCurrentWorkspaceId())
    read.mockClear()
    await controller.move({ x: 150, y: 140 })
    expect(read).not.toHaveBeenCalled()
    expect(apply).toHaveBeenCalledTimes(1)
    await controller.move({ x: 150, y: 160 })
    expect(apply.mock.calls[1]?.[0]).toEqual([
      { elementId: a, values: { y: 120 } },
      { elementId: b, values: { y: 120 } }
    ])
    await controller.end({ x: 150, y: 160 })
    expect(projection.get(a)).toMatchObject({ x: 110, y: 120 })
    expect(projection.get(b)).toMatchObject({ x: 410, y: 120 })
    await session.undo()
    expect(projection.get(a)).toMatchObject({ x: 100, y: 100 })
    await session.redo()
    expect(projection.get(b)).toMatchObject({ x: 410, y: 120 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('rechecks a stationary pointer after independent computed changes and cancels to canonical data', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const id = session.commands.create('rectangle', { x: 100, y: 100 })

    controller.select([id])
    await controller.begin({ x: 130, y: 130 })
    await controller.move({ x: 155, y: 130 })
    session.core.updateLocalComputedData([
      { elementId: id, values: { x: 800 } }
    ])
    expect(session.projection.get(id)?.x).toBe(800)
    await controller.move({ x: 155, y: 130 })
    expect(session.projection.get(id)?.x).toBe(125)
    await controller.cancel()
    expect(session.projection.get(id)).toMatchObject({ x: 100, y: 100 })
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('projects a horizontal pointer displacement onto both axes of a rotated frame and refreshes the basis', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const frame = session.commands.create('frame', {
      x: 300,
      y: 100,
      width: 500,
      height: 400
    })
    const child = session.commands.create('rectangle', {
      x: 400,
      y: 200,
      width: 100,
      height: 100
    })

    session.commands.update([frame], { rotation: Math.PI / 4 })
    controller.select([child])
    const origin = session.projection.get(child)

    if (!origin) {
      throw new Error('Missing child')
    }

    expect(origin.parentId).toBe(frame)
    await controller.begin({ x: 300, y: 312 })
    await controller.move({ x: 320, y: 312 })
    expect(session.projection.get(child)?.x).toBeCloseTo(
      origin.x + Math.SQRT2 * 10
    )
    expect(session.projection.get(child)?.y).toBeCloseTo(
      origin.y - Math.SQRT2 * 10
    )
    session.core.updateLocalComputedData([
      { elementId: frame, values: { rotation: Math.PI / 2 } }
    ])
    await controller.move({ x: 320, y: 312 })
    expect(session.projection.get(child)?.x).toBeCloseTo(origin.x)
    expect(session.projection.get(child)?.y).toBeCloseTo(origin.y - 20)
    await controller.cancel()
    expect(session.projection.get(child)).toMatchObject({
      x: origin.x,
      y: origin.y
    })
    session.commands.restorePreview([frame])
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('uses the authored position for movement and restores the presented pose on cancel without reading targets again', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)
  const { commands, core, projection } = session

  try {
    const id = commands.create('rectangle', { x: 100, y: 100 })

    core.updateLocalComputedData([
      { elementId: id, values: { x: 160, y: 177 } }
    ])
    const targets = vi.spyOn(core, 'readElementPropertyTargets')

    controller.select([id])
    await controller.begin({ x: 188, y: 202 })
    const read = vi.spyOn(projection, 'get')

    await controller.move({ x: 198, y: 202 })
    expect(read).not.toHaveBeenCalled()
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 110,
      y: 177
    })
    await controller.move({ x: 208, y: 222 })
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 120,
      y: 120
    })
    await controller.move({ x: 188, y: 222 })
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 160,
      y: 120
    })
    await controller.cancel()
    expect(core.getElementComputedData(id, ['x', 'y'])).toEqual({
      x: 160,
      y: 177
    })
    expect(targets).toHaveBeenCalledTimes(1)
    await controller.begin({ x: 188, y: 202 })
    await controller.move({ x: 208, y: 222 })
    await controller.end({ x: 208, y: 202 })
    expect(projection.get(id)).toMatchObject({ x: 120, y: 177 })
    expect(targets).toHaveBeenCalledTimes(2)
    const [target] = core.readElementPropertyTargets([
      { elementId: id, propertyName: 'position', path: [] }
    ])

    expect(target.effective).toMatchObject({ x: 120, y: 100 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})

it('finalizes only the changed axis or width without restoring the last sample', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  try {
    const { core, commands, projection } = session
    const id = commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100
    })

    controller.select([id])
    const apply = vi.spyOn(core, 'updateElementProperties')
    const restore = vi.spyOn(core, 'projectLocalComputedDataForElements')

    await controller.begin({ x: 130, y: 130 })
    await controller.move({ x: 150, y: 130 })
    expect(apply).not.toHaveBeenCalled()
    await controller.end({ x: 150, y: 130 })
    expect(apply.mock.calls[0]?.[0]).toEqual([
      { elementId: id, values: { x: 120 } }
    ])
    await controller.beginTransform('resize', { x: 220, y: 200 })
    await controller.move({ x: 250, y: 200 })
    await controller.end({ x: 250, y: 200 })
    expect(apply.mock.calls[1]?.[0]).toEqual([
      { elementId: id, values: { width: 130 } }
    ])
    expect(restore).not.toHaveBeenCalled()
    await session.undo()
    expect(projection.get(id)).toMatchObject({ x: 120, width: 100 })
    await session.redo()
    expect(projection.get(id)).toMatchObject({ x: 120, width: 130 })
  } finally {
    vi.restoreAllMocks()
    await controller.dispose()
    await session.dispose()
  }
})
