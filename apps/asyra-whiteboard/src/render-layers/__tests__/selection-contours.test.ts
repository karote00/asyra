import { expect, it, vi } from 'vitest'
import type { OverlayCanvas } from '@asyra/core'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { createSelectionUpdate } from '../selection-contours'

it('draws actual selected curves without aggregate boxes, and reuses geometry across camera changes', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)
  const canvas: OverlayCanvas = {
    clear: vi.fn(),
    line: vi.fn(),
    polyline: vi.fn(),
    polygon: vi.fn(),
    circle: vi.fn(),
    bezierCurve: vi.fn()
  }

  try {
    const rectangle = session.commands.create('rectangle', {
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      radius: 8
    })
    const ellipse = session.commands.create('ellipse', {
      x: 500,
      y: 100,
      width: 200,
      height: 120
    })

    view.select([rectangle, ellipse])
    const update = createSelectionUpdate(session.core, session.projection)
    const builds = session.projection.outlineBuilds
    const reads = session.projection.reads

    expect(update(canvas)).toBe(true)
    expect(canvas.bezierCurve).toHaveBeenCalledTimes(16)
    expect(canvas.polyline).not.toHaveBeenCalled()
    // The top-right rounded corner starts on the top edge, not the square corner.
    expect(vi.mocked(canvas.bezierCurve).mock.calls[0]?.[0]).toEqual({
      x: 292,
      y: 100
    })
    for (let i = 0; i < 1000; i++) {
      expect(update(canvas)).toBe(false)
    }

    expect(canvas.clear).toHaveBeenCalledTimes(1)
    view.zoom(2, { x: 0, y: 0 })
    expect(update(canvas)).toBe(true)
    expect(vi.mocked(canvas.bezierCurve).mock.calls[16]?.[0]).toEqual({
      x: 584,
      y: 200
    })
    expect(session.projection.outlineBuilds).toBe(builds)
    expect(session.projection.reads).toBe(reads)
    session.commands.update([rectangle], { radius: 20, rotation: Math.PI / 2 })
    expect(update(canvas)).toBe(true)
    expect(session.projection.outlineBuilds).toBe(builds + 1)
    view.select([])
    expect(update(canvas)).toBe(true)
    expect(update(canvas)).toBe(false)
    // Missing prepared geometry must not invent a rectangular replacement.
    session.projection.paths.delete(rectangle)
    view.select([rectangle])
    expect(update(canvas)).toBe(true)
    expect(canvas.polyline).not.toHaveBeenCalled()
  } finally {
    await view.dispose()
    await session.dispose()
  }
})

it('projects routed and rotated freehand selections from their retained geometry', async () => {
  const session = createSession()

  await session.start(document.createElement('div'))
  const view = createBoardController(session)
  const canvas: OverlayCanvas = {
    clear: vi.fn(),
    line: vi.fn(),
    polyline: vi.fn(),
    polygon: vi.fn(),
    circle: vi.fn(),
    bezierCurve: vi.fn()
  }

  try {
    const arrow = session.commands.create('arrow', {
      x: 100,
      y: 200,
      width: 100,
      height: 40,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 40 }
      ]
    })
    const draw = session.commands.create('draw', {
      x: 400,
      y: 200,
      width: 100,
      height: 40,
      rotation: Math.PI / 2,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 40 }
      ]
    })

    view.select([arrow, draw])
    const update = createSelectionUpdate(session.core, session.projection)

    expect(update(canvas)).toBe(true)
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      1,
      [
        { x: 100, y: 200 },
        { x: 200, y: 240 }
      ],
      expect.objectContaining({ width: 1 })
    )
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      2,
      [
        { x: 400, y: 200 },
        { x: 360, y: 300 }
      ],
      expect.objectContaining({ width: 1 })
    )
    const builds = session.projection.geometryBuilds

    view.zoom(2, { x: 0, y: 0 })
    update(canvas)
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      3,
      [
        { x: 200, y: 400 },
        { x: 400, y: 480 }
      ],
      expect.anything()
    )
    expect(session.projection.geometryBuilds).toBe(builds)
    session.commands.update([arrow], { x: 150 })
    expect(update(canvas)).toBe(true)
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      5,
      [
        { x: 300, y: 400 },
        { x: 500, y: 480 }
      ],
      expect.anything()
    )
  } finally {
    await view.dispose()
    await session.dispose()
  }
})
