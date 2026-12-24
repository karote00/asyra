import { it, expect, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createBoardController } from '../board'
import { transformPoint } from '../../domain/geometry'

it.each(['start', 'end'] as const)(
  'previews the same arrow %s endpoint with scoped geometry and restores or commits once',
  async (key) => {
    const publications = vi.fn()
    const session = createSession({ onPublication: publications })

    try {
      await session.start(document.createElement('div'))
      const target = session.commands.create('rectangle', { x: 100, y: 100 })
      const other = session.commands.create('note', { x: 700, y: 300 })
      const arrow = session.commands.create('arrow', {
        x: 0,
        y: 0,
        start: { targetId: target, u: 1, v: 0.5 },
        end: { targetId: other, u: 0, v: 0.5 },
        border: '#be123c',
        borderWidth: 5,
        borderStyle: 'dashed'
      })
      const controller = createBoardController(session)

      controller.select([arrow])
      const before = await session.core.save()
      const history = session.core.getUndoHistoryDepth()
      const initial = session.projection.geometry.get(arrow)
      const listener = vi.fn()
      const release = session.projection.subscribe(other, listener)
      const labels = session.projection.labelBuilds
      const geometry = session.projection.geometryBuilds

      publications.mockClear()
      await controller.beginEndpoint(key)
      await controller.move({ x: 520, y: 550 })
      const expected = initial?.map((point, i) =>
        i === (key === 'start' ? 0 : 1) ? { x: 520, y: 550 } : point
      )

      expect(session.projection.geometry.get(arrow)).toEqual(expected)
      expect(controller.get('preview')).toBeNull()
      const rendered = session.core.getElementComputedData(arrow)
        ?.resolvedPoints as { x: number; y: number }[]

      expect([rendered[0], rendered.at(-1)]).toEqual(expected)
      expect(rendered).toEqual(session.projection.routes.get(arrow)?.points)
      expect(session.projection.get(arrow)).toMatchObject({
        border: '#be123c',
        borderWidth: 5,
        borderStyle: 'dashed',
        [key]: null
      })
      expect(session.projection.geometryBuilds - geometry).toBe(1)
      expect(session.projection.labelBuilds).toBe(labels)
      expect(listener).not.toHaveBeenCalled()
      expect(publications).not.toHaveBeenCalled()
      expect(await session.core.save()).toEqual(before)
      expect(session.core.getUndoHistoryDepth()).toBe(history)
      await controller.cancel()
      expect(session.projection.geometry.get(arrow)).toEqual(initial)
      expect(await session.core.save()).toEqual(before)
      await controller.beginEndpoint(key)
      await controller.move({ x: 520, y: 550 })
      const restore = vi.spyOn(
        session.core,
        'projectLocalComputedDataForElements'
      )

      await controller.end({ x: 520, y: 550 })
      expect(restore).not.toHaveBeenCalled()
      restore.mockRestore()
      expect(session.projection.geometry.get(arrow)).toEqual(expected)
      expect(session.core.getUndoHistoryDepth()).toBe(history + 1)
      await session.undo()
      expect(session.projection.geometry.get(arrow)).toEqual(initial)
      await session.redo()
      expect(session.projection.geometry.get(arrow)).toEqual(expected)
      release()
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  }
)

it('keeps endpoint preview coordinates correct inside a rotated parent and zoomed camera', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const frame = session.commands.create('frame', {
      x: 100,
      y: 100,
      width: 500,
      height: 400
    })
    const arrow = session.commands.create('arrow', {
      x: 150,
      y: 150,
      width: 200,
      height: 100,
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 100 }
      ]
    })

    session.commands.update([frame], { rotation: Math.PI / 3 })
    const node = session.projection.worldNodes.get(arrow)

    if (!node) {
      throw new Error('Missing arrow')
    }

    expect(node.parentId).toBe(frame)
    const controller = createBoardController(session)

    controller.zoom(2, { x: 0, y: 0 })
    controller.select([arrow])
    const point = transformPoint(node, { x: 640, y: 460 })

    await controller.beginEndpoint('end')
    await controller.move({ x: point.x * 2, y: point.y * 2 })
    expect(session.projection.geometry.get(arrow)?.[1].x).toBeCloseTo(point.x)
    expect(session.projection.geometry.get(arrow)?.[1].y).toBeCloseTo(point.y)
    await controller.tool('rectangle')
    expect(session.projection.get(arrow)?.points).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 100 }
    ])
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})

it('creates a bound connector directly from a custom node and preserves one Undo and target movement', async () => {
  const session = createSession({
    nodes: [{ id: 'ticket', name: 'Ticket', fields: { status: 'open' } }]
  })

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.createNode('ticket', {
      x: 100,
      y: 100,
      width: 180,
      height: 120
    })
    const target = session.commands.create('ellipse', {
      x: 500,
      y: 100,
      width: 180,
      height: 120
    })
    const controller = createBoardController(session)

    controller.select([source])
    const depth = session.core.getUndoHistoryDepth()

    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.move({ x: 500, y: 160 })
    expect(session.core.getCanonicalElementCount()).toBe(2)
    expect(controller.get('preview')).toMatchObject({
      tool: 'arrow',
      start: { x: 280, y: 160 },
      end: { x: 500, y: 160 }
    })
    const hits = vi.spyOn(session.core, 'getElementIdsInBounds')

    await controller.end({ x: 500, y: 160 })
    expect(hits).not.toHaveBeenCalled()
    const id = controller.get('selected')[0] ?? ''

    expect(controller.get('tool')).toBe('select')
    expect(controller.get('preview')).toBeNull()
    expect(session.projection.get(id)).toMatchObject({
      kind: 'arrow',
      start: { targetId: source, u: 1, v: 0.5 },
      end: { targetId: target, u: 0, v: 0.5 }
    })
    expect(session.core.getUndoHistoryDepth()).toBe(depth + 1)
    await session.undo()
    expect(session.projection.get(id)).toBeUndefined()
    await session.redo()
    session.commands.move([{ id: target, x: 600, y: 200 }])
    expect(session.projection.geometry.get(id)?.[1]).toEqual({ x: 600, y: 260 })
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})

it('cancels direct connections without edits and never starts them from read-only or line objects', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const source = session.commands.create('note', { x: 100, y: 100 })
    const line = session.commands.create('draw')
    const controller = createBoardController(session)
    const depth = session.core.getUndoHistoryDepth()

    controller.select([source])
    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.end({ x: 300, y: 160 })
    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.move({ x: 500, y: 160 })
    await controller.cancel()
    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.end({ x: 180, y: 160 })
    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.move({ x: 500, y: 160 })
    await controller.tool('rectangle')
    await controller.end({ x: 500, y: 160 })
    expect(controller.get('preview')).toBeNull()
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    expect(session.core.getCanonicalElementCount()).toBe(2)
    await controller.tool('select')
    session.setReadOnly(true)
    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.move({ x: 500, y: 160 })
    await controller.end({ x: 500, y: 160 })
    expect(session.core.getCanonicalElementCount()).toBe(2)
    session.setReadOnly(false)
    controller.select([line])
    await controller.beginConnection('right', { x: 300, y: 160 })
    await controller.move({ x: 500, y: 160 })
    await controller.end({ x: 500, y: 160 })
    expect(session.core.getCanonicalElementCount()).toBe(2)
    await controller.dispose()
  } finally {
    await session.dispose()
  }
})

it.each([
  ['top', 0.5, 0, 0.5],
  ['right', 1, 0.5, 2],
  ['bottom', 0.5, 1, 0.5],
  ['left', 0, 0.5, 2]
] as const)(
  'creates from the %s side in rotated parent space with a scaled camera',
  async (side, u, v, zoom) => {
    const session = createSession()

    try {
      await session.start(document.createElement('div'))
      const source = session.commands.create('rectangle', {
        x: 150,
        y: 150,
        width: 180,
        height: 120
      })
      const parent = session.commands.create('frame', {
        x: 100,
        y: 100,
        width: 500,
        height: 400
      })

      session.commands.update([parent], { rotation: Math.PI / 3 })
      const node = session.projection.worldNodes.get(source)

      if (!node) {
        throw new Error('Missing source')
      }

      const expected = transformPoint(node, {
        x: node.width * u,
        y: node.height * v
      })
      const controller = createBoardController(session)

      controller.zoom(zoom, { x: 0, y: 0 })
      controller.select([source])
      await controller.beginConnection(side, {
        x: expected.x * zoom,
        y: expected.y * zoom
      })
      await controller.move({ x: -1000 * zoom, y: -1000 * zoom })
      await controller.end({ x: -1000 * zoom, y: -1000 * zoom })
      const arrow = controller.get('selected')[0] ?? ''

      expect(session.projection.geometry.get(arrow)?.[0].x).toBeCloseTo(
        expected.x
      )
      expect(session.projection.geometry.get(arrow)?.[0].y).toBeCloseTo(
        expected.y
      )
      expect(session.projection.get(arrow)?.start).toEqual({
        targetId: source,
        u,
        v
      })
      expect(session.projection.get(arrow)?.end).toBeNull()
      expect(session.projection.geometry.get(arrow)?.[1]).toEqual({
        x: -1000,
        y: -1000
      })
      await controller.dispose()
    } finally {
      await session.dispose()
    }
  }
)

it('restores an endpoint preview on disposal and rebinds through the ordinary projection', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const target = session.commands.create('note', {
      x: 400,
      y: 100,
      width: 180,
      height: 120
    })
    const arrow = session.commands.create('arrow', {
      x: 100,
      y: 100,
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 0 }
      ]
    })
    const before = session.projection.geometry.get(arrow)
    const controller = createBoardController(session)

    controller.select([arrow])
    await controller.beginEndpoint('end')
    await controller.move({ x: 400, y: 160 })
    expect(session.projection.get(arrow)?.end).toEqual({
      targetId: target,
      u: 0,
      v: 0.5
    })
    expect(session.projection.geometry.get(arrow)?.[1]).toEqual({
      x: 400,
      y: 160
    })
    await controller.dispose()
    expect(session.projection.geometry.get(arrow)).toEqual(before)
    expect(session.projection.get(arrow)?.end).toBeNull()
    expect(session.core.getUndoHistoryDepth()).toBe(2)
  } finally {
    await session.dispose()
  }
})

it('invalidates bound perimeter geometry when corner radius changes and restores it through Undo', async () => {
  const session = createSession()

  try {
    await session.start(document.createElement('div'))
    const target = session.commands.create('rectangle', {
      x: 300,
      y: 300,
      width: 100,
      height: 100,
      radius: 0
    })
    const arrow = session.commands.create('arrow', {
      points: [
        { x: 500, y: 100 },
        { x: 400, y: 300 }
      ],
      end: { targetId: target, u: 1, v: 0 }
    })
    const original = session.projection.geometry.get(arrow)?.[1]
    const built = session.projection.geometryBuilds

    session.commands.update([target], { radius: 20 })
    const end = session.projection.geometry.get(arrow)?.[1]

    if (!end) {
      throw new Error('Missing bound endpoint')
    }

    expect(Math.hypot(end.x - 380, end.y - 320)).toBeCloseTo(20, 8)
    expect(end).not.toEqual(original)
    expect(session.projection.geometryBuilds).toBe(built + 1)
    await session.undo()
    expect(session.projection.geometry.get(arrow)?.[1]).toEqual(original)
  } finally {
    await session.dispose()
  }
})
