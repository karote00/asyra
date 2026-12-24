import { describe, it, expect } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'
describe('board gesture settlement', () => {
  it('previews motion without history and restores canonical position on cancellation', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('rectangle', { x: 100, y: 100 })
      const controller = createBoardController(session)

      controller.hover({ x: 140, y: 140 })
      await controller.begin({ x: 140, y: 140 })
      await controller.move({ x: 240, y: 240 })
      expect(session.core.getElementComputedData(id)?.x).toBe(200)
      expect(session.core.getUndoHistoryDepth()).toBe(1)
      await controller.cancel()
      expect(session.core.getElementComputedData(id)?.x).toBe(100)
      controller.hover({ x: 140, y: 140 })
      await controller.begin({ x: 140, y: 140 })
      await controller.move({ x: 240, y: 240 })
      await controller.end({ x: 240, y: 240 })
      expect(session.core.getUndoHistoryDepth()).toBe(2)
      await session.undo()
      expect(session.core.getElementComputedData(id)?.x).toBe(100)
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  })
  it('duplicates a selected connected pair in one transaction with remapped bindings', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const target = session.commands.create('note', { x: 100, y: 100 })
      const arrow = session.commands.create('arrow', {
        start: { targetId: target, u: 1, v: 0.5 },
        points: [
          { x: 0, y: 0 },
          { x: 600, y: 190 }
        ]
      })
      const controller = createBoardController(session)

      controller.select([target, arrow])
      controller.duplicate()
      const [newTarget, newArrow] = controller.get('selected')

      expect(session.core.getUndoHistoryDepth()).toBe(3)
      expect(newTarget).not.toBe(target)
      expect(newArrow).toBeDefined()
      expect(
        session.core.getElementComputedData(newArrow ?? '')?.start
      ).toEqual({ targetId: newTarget, u: 1, v: 0.5 })
      await session.undo()
      expect(session.core.getCanonicalElementCount()).toBe(2)
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  })
})

describe('transform handles', () => {
  it('resizes in rotated local space, cancels, then commits one history entry', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('rectangle', {
        x: 200,
        y: 100,
        width: 100,
        height: 50,
        rotation: Math.PI / 2
      })
      const controller = createBoardController(session)

      controller.select([id])
      await controller.beginTransform('resize', { x: 150, y: 200 })
      await controller.move({ x: 120, y: 250 })
      expect(session.projection.get(id)?.width).toBeCloseTo(150)
      expect(session.projection.get(id)?.height).toBeCloseTo(80)
      expect(session.core.getUndoHistoryDepth()).toBe(1)
      await controller.cancel()
      expect(session.projection.get(id)?.width).toBe(100)
      await controller.beginTransform('resize', { x: 150, y: 200 })
      await controller.end({ x: 120, y: 250 })
      expect(session.projection.get(id)?.width).toBeCloseTo(150)
      expect(session.core.getUndoHistoryDepth()).toBe(2)
      await session.undo()
      expect(session.projection.get(id)?.height).toBe(50)
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  })
  it('rotates around the center and can cancel without an edit', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('note', {
        x: 200,
        y: 200,
        width: 180,
        height: 120
      })
      const controller = createBoardController(session)

      controller.select([id])
      await controller.beginTransform('rotate', { x: 390, y: 260 })
      await controller.move({ x: 290, y: 360 })
      expect(session.projection.get(id)?.rotation).toBeCloseTo(Math.PI / 2)
      await controller.cancel()
      expect(session.projection.get(id)?.rotation).toBe(0)
      await controller.beginTransform('rotate', { x: 390, y: 260 })
      await controller.end({ x: 290, y: 360 })
      expect(session.projection.get(id)?.rotation).toBeCloseTo(Math.PI / 2)
      expect(session.core.getUndoHistoryDepth()).toBe(2)
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  })
})

describe('gestures inside rotated frames', () => {
  it('converts screen translation to the parent basis and rotates a child relative to that basis', async () => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('note', {
        x: 120,
        y: 120,
        width: 100,
        height: 100
      })
      const frame = session.commands.create('frame', {
        x: 100,
        y: 100,
        width: 400,
        height: 300
      })

      session.commands.update([frame], { rotation: Math.PI / 2 })
      const c = createBoardController(session)

      c.hover({ x: 50, y: 150 })
      await c.begin({ x: 50, y: 150 })
      await c.move({ x: 150, y: 150 })
      expect(session.projection.worldNodes.get(id)?.x).toBeCloseTo(180)
      await c.end({ x: 150, y: 150 })
      expect(session.projection.worldNodes.get(id)?.x).toBeCloseTo(180)
      expect(session.projection.get(id)?.parentId).toBe(
        session.core.getCurrentWorkspaceId()
      )
      expect(session.projection.get(id)?.rotation).toBeCloseTo(Math.PI / 2)
      c.select([id])
      await c.beginTransform('rotate', { x: 230, y: 170 })
      await c.end({ x: 130, y: 270 })
      expect(session.projection.worldNodes.get(id)?.rotation).toBeCloseTo(
        Math.PI
      )
      await c.dispose()
    } finally {
      await session.dispose()
    }
  })
})

it('edits arrow endpoints with cancel and one Undo while notifying moved bindings', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const target = session.commands.create('rectangle', { x: 100, y: 100 })
    const arrow = session.commands.create('arrow', {
      x: 0,
      y: 0,
      points: [
        { x: 0, y: 0 },
        { x: 180, y: 120 }
      ]
    })
    const controller = createBoardController(session)

    controller.select([arrow])
    const history = session.core.getUndoHistoryDepth()

    await controller.beginEndpoint('end')
    await controller.move({ x: 150, y: 150 })
    await controller.cancel()
    expect(session.projection.get(arrow)?.end).toBeNull()
    await controller.beginEndpoint('end')
    await controller.move({ x: 150, y: 150 })
    await controller.end({ x: 150, y: 150 })
    expect(session.projection.get(arrow)?.end?.targetId).toBe(target)
    expect(session.core.getUndoHistoryDepth()).toBe(history + 1)
    await session.undo()
    expect(session.projection.get(arrow)?.end).toBeNull()
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})
