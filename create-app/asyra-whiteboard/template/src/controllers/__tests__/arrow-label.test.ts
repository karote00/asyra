import { expect, it } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'

it('previews a label along its route, reuses route/text work, cancels and commits one undoable edit', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const id = session.commands.create('arrow', {
    x: 200,
    y: 200,
    width: 300,
    height: 1,
    text: 'Label',
    points: [
      { x: 0, y: 0 },
      { x: 300, y: 0 }
    ]
  })
  const view = createBoardController(session)

  try {
    view.select([id])
    const depth = session.core.getUndoHistoryDepth()
    const route = session.projection.routes.get(id),
      measured = session.projection.labelBuilds,
      routed = session.projection.geometryBuilds

    await view.beginLabel({ x: 350, y: 200 })
    await view.move({ x: 425, y: 250 })
    expect(session.projection.get(id)?.labelPosition).toBeCloseTo(0.75)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    expect(session.projection.routes.get(id)).toBe(route)
    expect(session.projection.labelBuilds).toBe(measured)
    expect(session.projection.geometryBuilds).toBe(routed)
    await view.escape()
    expect(session.projection.get(id)?.labelPosition).toBe(0.5)
    await view.beginLabel({ x: 350, y: 200 })
    await view.move({ x: 425, y: 200 })
    await view.end({ x: 425, y: 200 })
    expect(session.projection.get(id)?.labelPosition).toBeCloseTo(0.75)
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    await session.undo()
    expect(session.projection.get(id)?.labelPosition).toBe(0.5)
    await session.redo()
    expect(session.projection.get(id)?.labelPosition).toBeCloseTo(0.75)
    const built = session.projection.arrowPresentationBuilds

    view.zoom(2, { x: 0, y: 0 })
    expect(session.projection.arrowPresentationBuilds).toBe(built)
    session.setReadOnly(true)
    await view.beginLabel({ x: 850, y: 400 })
    await view.move({ x: 950, y: 400 })
    await view.end({ x: 950, y: 400 })
    expect(session.projection.get(id)?.labelPosition).toBeCloseTo(0.75)
  } finally {
    await view.dispose()
    await session.dispose()
  }
})
