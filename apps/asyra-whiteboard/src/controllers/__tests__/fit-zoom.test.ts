import { expect, it, vi } from 'vitest'
import { createSession } from '../../init/session'
import { createValues } from '../../domain/model'
import { createBoardController } from '../board'

it('composes nested bounds once per board revision without changing selection or history', async () => {
  const publication = vi.fn()
  const session = createSession({ onPublication: publication })
  const controller = createBoardController(session, () => ({
    x: 40,
    y: 80,
    width: 800,
    height: 600
  }))

  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 50,
      borderWidth: 0
    })
    const b = session.commands.create('rectangle', {
      x: 400,
      y: 100,
      width: 100,
      height: 50,
      borderWidth: 0
    })
    const group = session.commands.group([a, b])

    session.commands.update([group], { rotation: Math.PI / 2 })
    controller.select([a])
    controller.tool('ellipse')

    const work = () => [
      session.projection.reads,
      session.projection.worldBuilds,
      session.projection.geometryBuilds,
      session.projection.labelBuilds
    ]

    const before = work()
    const depth = session.core.getUndoHistoryDepth()
    const scan = vi.fn(session.core.getAllElementData.bind(session.core))

    session.core.getAllElementData = scan
    publication.mockClear()
    for (let i = 0; i < 3; i++) {
      expect(controller.zoomFit()).toBe(true)
      expect(controller.get('zoom')).toBeCloseTo(1.4)
      expect(controller.get('camera').x).toBeCloseTo(335)
      expect(controller.get('camera').y).toBeCloseTo(-40)
    }

    expect(controller.get('selected')).toEqual([a])
    expect(controller.get('tool')).toBe('ellipse')
    expect(work()).toEqual([
      before[0],
      (before[1] ?? 0) + 2,
      before[2],
      before[3]
    ])
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    expect(publication).not.toHaveBeenCalled()
    expect(scan).not.toHaveBeenCalled()
    session.commands.move([{ id: group, x: 1100, y: 100 }])
    controller.zoomFit()
    expect(controller.get('camera').x).toBeCloseTo(-1065)
    await session.undo()
    controller.zoomFit()
    expect(controller.get('camera').x).toBeCloseTo(335)
    session.setReadOnly(true)
    controller.zoom(0.5)
    controller.zoomFit()
    expect(controller.get('zoom')).toBeCloseTo(1.4)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('fits routed connections and their prepared labels without rerouting or text measurement', async () => {
  const session = createSession()
  const controller = createBoardController(session, () => ({
    x: 0,
    y: 0,
    width: 900,
    height: 700
  }))

  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle', { x: -1000, y: 100 })
    const b = session.commands.create('rectangle', { x: 2000, y: 600 })
    const arrow = session.commands.create('arrow', {
      start: { targetId: a, u: 0.5, v: 0 },
      end: { targetId: b, u: 0, v: 0.5 },
      text: 'A routed connection'
    })
    const measure = vi.fn(session.core.measureText.bind(session.core))

    session.core.measureText = measure
    const geometry = session.projection.geometryBuilds
    const labels = session.projection.labelBuilds

    controller.zoomFit()
    const route = session.projection.routes.get(arrow)

    if (!route) {
      throw new Error('Expected the canonical connection route')
    }

    for (const point of route.points) {
      const x = controller.get('camera').x + point.x * controller.get('zoom')
      const y = controller.get('camera').y + point.y * controller.get('zoom')

      expect(x).toBeGreaterThanOrEqual(20)
      expect(x).toBeLessThanOrEqual(880)
      expect(y).toBeGreaterThanOrEqual(20)
      expect(y).toBeLessThanOrEqual(680)
    }

    expect(session.projection.geometryBuilds).toBe(geometry)
    expect(session.projection.labelBuilds).toBe(labels)
    expect(measure).not.toHaveBeenCalled()
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('fits a large board below manual zoom limits in one pass across unchanged fit commands', async () => {
  const session = createSession()
  const controller = createBoardController(session, () => ({
    x: 0,
    y: 0,
    width: 900,
    height: 700
  }))

  try {
    await session.start(document.createElement('div'))
    session.commands.paste(
      Array.from({ length: 1000 }, (_, i) => ({
        sourceId: `fit-${i}`,
        parentSourceId: null,
        values: createValues('rectangle', {
          x: i * 1000,
          y: 100,
          width: 100,
          height: 100,
          borderWidth: 0
        })
      }))
    )
    const values = vi.fn(
      session.projection.worldNodes.values.bind(session.projection.worldNodes)
    )

    session.projection.worldNodes.values = values
    const reads = session.projection.reads
    const builds = session.projection.worldBuilds

    controller.zoomFit()
    controller.zoomFit()
    expect(values).toHaveBeenCalledTimes(1)
    expect(controller.get('zoom')).toBeCloseTo(860 / 999100, 10)
    expect(
      controller.get('camera').x + 24 * controller.get('zoom')
    ).toBeCloseTo(20)
    expect(session.projection.reads).toBe(reads)
    expect(session.projection.worldBuilds).toBe(builds)
    const fitted = controller.get('zoom')

    controller.zoom(fitted / 1.2, { x: 450, y: 350 })
    expect(controller.get('zoom')).toBeCloseTo(fitted / 1.2, 10)
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('keeps empty boards stable, caps enlargement and ignores unavailable viewports', async () => {
  const session = createSession()
  let viewport = { x: 0, y: 0, width: 900, height: 700 }
  const controller = createBoardController(session, () => viewport)

  try {
    await session.start(document.createElement('div'))
    controller.zoomFit()
    expect(controller.get('zoom')).toBe(1)
    expect(controller.get('camera')).toEqual({ x: 0, y: 0 })
    session.commands.create('rectangle', {
      x: 5000,
      y: 5000,
      width: 1,
      height: 1,
      borderWidth: 0
    })
    controller.zoomFit()
    expect(controller.get('zoom')).toBe(8)
    expect(controller.get('camera')).toEqual({ x: -39554, y: -39654 })
    viewport = { x: 0, y: 0, width: 0, height: 0 }
    controller.zoomFit()
    expect(controller.get('zoom')).toBe(8)
    expect(controller.get('camera')).toEqual({ x: -39554, y: -39654 })
  } finally {
    await controller.dispose()
    await session.dispose()
  }
})

it('fits selected group descendants only and preserves empty/read-only selection without rebuilding projection', async () => {
  const session = createSession()
  const view = createBoardController(session, () => ({
    x: 0,
    y: 0,
    width: 800,
    height: 600
  }))

  try {
    await session.start(document.createElement('div'))
    const a = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 100,
      height: 100,
      borderWidth: 0
    })
    const b = session.commands.create('ellipse', {
      x: 300,
      y: 100,
      width: 100,
      height: 100,
      borderWidth: 0
    })
    const group = session.commands.group([a, b])

    session.commands.create('rectangle', { x: 10000, y: 10000 })
    view.select([group])
    session.setReadOnly(true)
    const work = [
      session.projection.geometryBuilds,
      session.projection.labelBuilds
    ]
    const depth = session.core.getUndoHistoryDepth()

    view.zoomSelection()
    expect(view.get('zoom')).toBeCloseTo(760 / 300)
    expect(view.get('camera').x).toBeCloseTo(400 - (250 * 760) / 300)
    expect(view.get('camera').y).toBeCloseTo(-80)
    expect(view.get('selected')).toEqual([group])
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    expect([
      session.projection.geometryBuilds,
      session.projection.labelBuilds
    ]).toEqual(work)
    view.select([])
    view.zoomSelection()
    expect(view.get('camera').x).toBeCloseTo(400 - (250 * 760) / 300)
    expect(view.get('camera').y).toBeCloseTo(-80)
  } finally {
    await view.dispose()
    await session.dispose()
  }
})
