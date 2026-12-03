import { it, expect } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'
import { transformPoint } from '../../domain/geometry'

it('keeps the opposite corner fixed while resizing a rotated object from northwest', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', {
      x: 300,
      y: 220,
      width: 160,
      height: 100,
      rotation: Math.PI / 3
    })
    const controller = createBoardController(session)

    controller.select([id])
    const before = session.projection.worldNodes.get(id)

    if (!before) {
      throw new Error('Missing test object')
    }

    const fixed = transformPoint(before, { x: 160, y: 100 })

    await controller.beginTransform(
      'resize',
      transformPoint(before, { x: 0, y: 0 }),
      'nw'
    )
    await controller.end(transformPoint(before, { x: -40, y: -20 }))
    const after = session.projection.worldNodes.get(id)

    if (!after) {
      throw new Error('Missing test object')
    }

    const corner = transformPoint(after, { x: after.width, y: after.height })

    expect(after.width).toBeCloseTo(200)
    expect(after.height).toBeCloseTo(120)
    expect(corner.x).toBeCloseTo(fixed.x)
    expect(corner.y).toBeCloseTo(fixed.y)
    expect(session.core.getUndoHistoryDepth()).toBe(2)
    await session.undo()
    expect(session.projection.get(id)?.x).toBe(300)
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})

it('rotates around the center and restores the original pose when cancelled', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', {
      x: 300,
      y: 220,
      width: 160,
      height: 100
    })
    const controller = createBoardController(session)

    controller.select([id])
    await controller.beginTransform('rotate', { x: 480, y: 270 })
    await controller.move({ x: 380, y: 370 })
    const node = session.projection.worldNodes.get(id)

    if (!node) {
      throw new Error('Missing test object')
    }

    const center = transformPoint(node, {
      x: node.width / 2,
      y: node.height / 2
    })

    expect(node.rotation).toBeCloseTo(Math.PI / 2)
    expect(center.x).toBeCloseTo(380)
    expect(center.y).toBeCloseTo(270)
    await controller.cancel()
    expect(session.projection.get(id)?.x).toBe(300)
    expect(session.core.getUndoHistoryDepth()).toBe(1)
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})

it.each([
  {
    handle: 'nw',
    start: [0, 0],
    end: [-40, -20],
    size: [140, 100],
    origin: [-40, -20]
  },
  {
    handle: 'n',
    start: [50, 0],
    end: [50, -20],
    size: [100, 100],
    origin: [0, -20]
  },
  {
    handle: 'ne',
    start: [100, 0],
    end: [140, -20],
    size: [140, 100],
    origin: [0, -20]
  },
  {
    handle: 'e',
    start: [100, 40],
    end: [140, 40],
    size: [140, 80],
    origin: [0, 0]
  },
  {
    handle: 'se',
    start: [100, 80],
    end: [140, 100],
    size: [140, 100],
    origin: [0, 0]
  },
  {
    handle: 's',
    start: [50, 80],
    end: [50, 100],
    size: [100, 100],
    origin: [0, 0]
  },
  {
    handle: 'sw',
    start: [0, 80],
    end: [-40, 100],
    size: [140, 100],
    origin: [-40, 0]
  },
  {
    handle: 'w',
    start: [0, 40],
    end: [-40, 40],
    size: [140, 80],
    origin: [-40, 0]
  }
] as const)(
  'resizes $handle in a rotated parent without moving the opposite anchor',
  async ({ handle, start, end, size, origin }) => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('rectangle', {
        x: 140,
        y: 160,
        width: 100,
        height: 80
      })
      const frame = session.commands.create('frame', {
        x: 100,
        y: 100,
        width: 400,
        height: 300
      })

      session.commands.update([frame], { rotation: Math.PI / 3 })
      const before = session.projection.worldNodes.get(id)

      if (!before) {
        throw new Error('Missing test object')
      }

      const controller = createBoardController(session)
      const expectedOrigin = transformPoint(before, {
        x: origin[0],
        y: origin[1]
      })
      const depth = session.core.getUndoHistoryDepth()

      controller.select([id])
      await controller.beginTransform(
        'resize',
        transformPoint(before, { x: start[0], y: start[1] }),
        handle
      )
      await controller.end(transformPoint(before, { x: end[0], y: end[1] }))
      const after = session.projection.worldNodes.get(id)

      expect(after?.parentId).toBe(frame)
      expect(after?.x).toBeCloseTo(expectedOrigin.x)
      expect(after?.y).toBeCloseTo(expectedOrigin.y)
      expect(after?.width).toBeCloseTo(size[0])
      expect(after?.height).toBeCloseTo(size[1])
      expect(after?.rotation).toBeCloseTo(Math.PI / 3)
      expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  }
)

it('keeps proportional resize valid at minimum size and snaps rotation around the center', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.create('rectangle', {
      x: 300,
      y: 220,
      width: 180,
      height: 120
    })
    const controller = createBoardController(session)

    controller.select([id])
    await controller.beginTransform('resize', { x: 480, y: 340 })
    await controller.end({ x: 300, y: 220 }, true)
    expect(session.projection.get(id)?.width).toBeCloseTo(1.5)
    expect(session.projection.get(id)?.height).toBeCloseTo(1)
    await session.undo()
    await controller.beginTransform('rotate', { x: 490, y: 280 })
    await controller.end({ x: 480, y: 320 }, true)
    const node = session.projection.worldNodes.get(id)

    if (!node) {
      throw new Error('Missing test object')
    }

    expect(node.rotation).toBeCloseTo(Math.PI / 6)
    const center = transformPoint(node, {
      x: node.width / 2,
      y: node.height / 2
    })

    expect(center.x).toBeCloseTo(390)
    expect(center.y).toBeCloseTo(280)
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})
