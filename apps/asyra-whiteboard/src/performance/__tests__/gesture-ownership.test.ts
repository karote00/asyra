import { expect, it, vi } from 'vitest'
import type { OverlayCanvas } from '@asyra/render'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { createSelectionUpdate } from '../../render-layers/selection-contours'

async function board() {
  const session = createSession()

  await session.start(document.createElement('div'))
  const controller = createBoardController(session)

  return {
    ...session,
    controller,

    async close() {
      vi.restoreAllMocks()
      await controller.dispose()
      await session.dispose()
    }
  }
}

it('preserves the presented displacement and spacing through release and replay', async () => {
  const { controller, close, commands, projection, core, undo, redo } =
    await board()

  try {
    const a = commands.create('rectangle', { x: 320, y: 200 })
    const b = commands.create('rectangle', { x: 562, y: 200 })

    controller.select([a, b])

    const positions = () =>
      [a, b].map((id) => [projection.get(id)?.x, projection.get(id)?.y])

    const depth = core.getUndoHistoryDepth()
    const reads = vi.spyOn(core, 'getElementComputedReader')

    controller.hover({ x: 350, y: 220 })
    await controller.begin({ x: 350, y: 220 })
    reads.mockClear()
    await controller.move({ x: 357, y: 229 })
    expect(reads.mock.calls.filter(([id]) => id === b)).toHaveLength(0)
    const latest = positions()

    expect(latest).toEqual([
      [327, 209],
      [569, 209]
    ])
    const preview = vi.spyOn(core, 'updateLocalComputedData')

    await controller.end({ x: 357, y: 229 })
    expect(positions()).toEqual(latest)
    expect(preview).not.toHaveBeenCalled()
    expect(core.getUndoHistoryDepth()).toBe(depth + 1)
    const roots = vi.spyOn(projection.nodes, 'isRootShape')

    await undo()
    expect(positions()).toEqual([
      [320, 200],
      [562, 200]
    ])
    await redo()
    expect(roots).not.toHaveBeenCalled()
    expect(positions()).toEqual(latest)
  } finally {
    await close()
  }
})

it('does not restore previews or scan the same unrelated frame per member', async () => {
  const { controller, close, commands, core } = await board()

  try {
    const frame = commands.create('frame', { x: -5000, y: -5000 })
    const ids = Array.from({ length: 12 }, (_, i) =>
      commands.create('rectangle', { x: 100 + i * 220, y: 100 })
    )

    controller.select(ids)
    const reads = vi.spyOn(core, 'getElementComputedData')

    controller.hover({ x: 140, y: 140 })
    await controller.begin({ x: 140, y: 140 })
    await controller.move({ x: 156, y: 147 })
    const preview = vi.spyOn(core, 'updateLocalComputedData')

    await controller.end({ x: 156, y: 147 })
    expect(
      reads.mock.calls.filter(([id]) => id === frame).length
    ).toBeLessThanOrEqual(1)
    expect(preview).not.toHaveBeenCalled()
    expect(core.getElementComputedData(ids[0], ['x', 'y'])).toEqual({
      x: 116,
      y: 107
    })
  } finally {
    await close()
  }
})

it('uses current nested content for both the group contour and inspector after edits and undo', async () => {
  const { controller, close, commands, core, projection, undo } = await board()

  try {
    const rect = (x: number) =>
      commands.create('rectangle', { x, y: 100, width: 80, height: 60 })

    const a = rect(100),
      b = rect(340),
      g = commands.group([a, b]),
      parent = commands.group([g, rect(200)])
    const update = createSelectionUpdate(core, projection)
    const canvas = {
      clear: vi.fn(),
      polyline: vi.fn()
    } as unknown as OverlayCanvas

    function check(id: string, width: number) {
      controller.select([id])
      update(canvas)
      expect(core.getUIProperty('width')).toBe(width)
      const points = vi.mocked(canvas.polyline).mock.calls.at(-1)?.[0] ?? []

      expect(points[1].x - points[0].x).toBe(width)
    }

    check(parent, 320)
    controller.select([])
    commands.update([b], { x: 295 })
    commands.update([b], { x: 340 })
    check(parent, 420)
    check(g, 420)
    commands.update([b], { width: 125 })
    check(g, 465)
    await undo()
    check(g, 420)
  } finally {
    await close()
  }
})

it('snaps the shared origin during movement only at a visible two-axis grid intersection', async () => {
  const { controller, close, commands, projection } = await board()

  try {
    const a = commands.create('rectangle', { x: 100, y: 100 })
    const b = commands.create('rectangle', { x: 342, y: 100 })

    controller.select([a, b])
    await controller.zoom(2, { x: 0, y: 0 })
    controller.hover({ x: 260, y: 260 })
    await controller.begin({ x: 260, y: 260 })
    await controller.move({ x: 278, y: 274 })
    expect(projection.get(a)).toMatchObject({ x: 109, y: 107 })
    await controller.move({ x: 278, y: 282 })
    expect(projection.get(a)).toMatchObject({ x: 110, y: 110 })
    expect(projection.get(b)).toMatchObject({ x: 352, y: 110 })
    await controller.end({ x: 278, y: 282 })
    expect(projection.get(b)).toMatchObject({ x: 352, y: 110 })
  } finally {
    await close()
  }
})

it('uses the original handle pose across samples and commits its prepared edits once', async () => {
  const { controller, close, commands, core, projection, undo } = await board()

  try {
    const a = commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 80,
      height: 60
    })

    controller.select([a])
    await controller.beginTransform('resize', { x: 180, y: 160 })
    await controller.move({ x: 200, y: 180 })
    await controller.move({ x: 230, y: 180 })
    expect(projection.get(a)).toMatchObject({ width: 130, height: 80 })
    await controller.end({ x: 230, y: 180 })
    await undo()
    const b = commands.create('rectangle', {
      x: 340,
      y: 100,
      width: 80,
      height: 60
    })
    const g = commands.group([a, b])

    commands.update([a], { x: -100 })
    controller.select([g])
    expect(projection.selectionNode(g)).toMatchObject({
      x: 0,
      y: 100,
      width: 420,
      height: 60
    })
    await controller.beginTransform('resize', { x: 420, y: 160 })
    await controller.move({ x: 630, y: 190 })
    await controller.move({ x: 840, y: 220 })
    expect(projection.worldNodes.get(a)).toMatchObject({ x: 0, width: 160 })
    expect(projection.worldNodes.get(b)).toMatchObject({ x: 680, width: 160 })
    const scan = vi.spyOn(core, 'getElementChildren')
    const read = vi.spyOn(projection, 'get')

    await controller.end({ x: 840, y: 220 })
    expect(scan).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(projection.selectionNode(g)).toMatchObject({
      x: 0,
      width: 840,
      height: 120
    })
    await undo()
    expect(projection.selectionNode(g)).toMatchObject({ x: 0, width: 420 })
  } finally {
    await close()
  }
})

it('transforms the local content offset when the selected group rotates', async () => {
  const { controller, close, commands, projection } = await board()

  try {
    const a = commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 80,
      height: 60
    })
    const b = commands.create('rectangle', {
      x: 340,
      y: 100,
      width: 80,
      height: 60
    })
    const g = commands.group([a, b])

    commands.update([a], { x: -70 })
    commands.update([g], { rotation: Math.PI / 2 })
    controller.select([g])
    const origin = projection.worldNodes.get(a)
    const pose = projection.selectionNode(g)

    if (!origin || !pose) {
      throw new Error('Missing test geometry')
    }

    expect(pose.x).toBeCloseTo(origin.x)
    expect(pose.y).toBeCloseTo(origin.y)
  } finally {
    await close()
  }
})

it('reuses a moved endpoint within a sample and keeps rigid bounds when only an unselected arrow reroutes', async () => {
  const { controller, close, commands, projection, core } = await board()

  try {
    const create = (x: number) =>
      commands.create('rectangle', { x, y: 120, width: 100, height: 60 })

    const a = create(100),
      b = create(500),
      c = create(900)
    const arrow = commands.create('arrow', {
      start: { targetId: a, u: 1, v: 0.5 },
      end: { targetId: c, u: 0, v: 0.5 }
    })

    controller.select([a, b])
    controller.hover({ x: 135, y: 140 })
    await controller.begin({ x: 135, y: 140 })
    const read = vi.spyOn(projection.worldNodes, 'read')

    await controller.move({ x: 147, y: 168 })
    expect(read.mock.calls.filter(([id]) => id === a)).toHaveLength(1)
    expect(projection.routes.get(arrow)?.points[0]).toEqual({ x: 212, y: 178 })
    read.mockClear()

    await controller.move({ x: 176, y: 180 })
    expect(projection.routes.get(arrow)?.points[0]).toEqual({ x: 241, y: 190 })
    expect(projection.selectionShift?.dx).toBe(29)
    expect(read.mock.calls.filter(([id]) => id === a)).toHaveLength(0)
    await controller.end({ x: 176, y: 180 })
    controller.select([a, arrow])
    controller.hover({ x: 175, y: 184 })
    await controller.begin({ x: 175, y: 184 })
    await controller.move({ x: 206, y: 198 })
    expect(projection.selectionShift).toBeUndefined()
    await controller.cancel()
    expect(core.getElementComputedData(a, ['x', 'y'])).toEqual({
      x: 141,
      y: 160
    })
  } finally {
    await close()
  }
})

it('reads live connection fields across consecutive samples without reacquiring readers or reacting to its own route', async () => {
  const { commands, controller, projection, core, close } = await board()

  try {
    const a = commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100
    })
    const b = commands.create('rectangle', {
      x: 500,
      y: 100,
      width: 100,
      height: 100
    })
    const arrow = commands.create('arrow', {
      start: { targetId: a, u: 1, v: 0.5 },
      end: { targetId: b, u: 0, v: 0.5 }
    })

    controller.select([a])
    const reads = vi.spyOn(core, 'getElementComputedReader')
    const has = vi.spyOn(projection.nodes, 'has')

    controller.hover({ x: 125, y: 125 })
    await controller.begin({ x: 125, y: 125 })
    await controller.move({ x: 135, y: 135 })
    const initial = projection.geometryBuilds

    reads.mockClear()
    has.mockClear()
    await controller.move({ x: 155, y: 165 })
    expect(projection.routes.get(arrow)?.points[0]).toEqual({ x: 230, y: 190 })
    expect(projection.geometryBuilds).toBe(initial + 1)
    expect(reads.mock.calls.filter(([id]) => id === b || id === arrow)).toEqual(
      []
    )
    expect(has).not.toHaveBeenCalledWith(arrow)
    await controller.end({ x: 155, y: 165 })
    commands.update([b], { width: 150 })
    reads.mockClear()
    controller.select([a])
    controller.hover({ x: 155, y: 165 })
    await controller.begin({ x: 155, y: 165 })
    await controller.move({ x: 165, y: 175 })
    expect(reads.mock.calls.some(([id]) => id === b)).toBe(true)
    expect(projection.routes.get(arrow)?.points[0]).toEqual({ x: 240, y: 200 })
    await controller.end({ x: 165, y: 175 })
  } finally {
    await close()
  }
})
