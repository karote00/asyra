import { expect, it, vi } from 'vitest'
import type { OverlayCanvas } from '@asyra/core'
import { createSession } from '../../init/session'
import { createBoardController } from '../../controllers/board'
import { createSelectionUpdate } from '../selection-contours'
import * as bounds from '../../domain/bounds'

it('keeps real contours and a collective multi-selection range without rebuilding bounds for camera changes', async () => {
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
    const worldBounds = vi.spyOn(bounds, 'worldBounds')
    const builds = session.projection.outlineBuilds
    const reads = session.projection.reads

    expect(update(canvas)).toBe(true)
    expect(canvas.bezierCurve).toHaveBeenCalledTimes(16)
    expect(canvas.polyline).toHaveBeenCalledExactlyOnceWith(
      [
        { x: 100, y: 100 },
        { x: 700, y: 100 },
        { x: 700, y: 220 },
        { x: 100, y: 220 },
        { x: 100, y: 100 }
      ],
      expect.objectContaining({ width: 2 })
    )
    expect(worldBounds).toHaveBeenCalledTimes(2)
    expect(vi.mocked(canvas.bezierCurve).mock.calls[0]?.[4]).toMatchObject({
      width: 2
    })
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
    expect(worldBounds).toHaveBeenCalledTimes(2)
    expect(canvas.polyline).toHaveBeenLastCalledWith(
      [
        { x: 200, y: 200 },
        { x: 1400, y: 200 },
        { x: 1400, y: 440 },
        { x: 200, y: 440 },
        { x: 200, y: 200 }
      ],
      expect.objectContaining({ width: 2 })
    )
    worldBounds.mockRestore()
    expect(session.projection.outlineBuilds).toBe(builds)
    expect(session.projection.reads).toBe(reads)
    session.commands.update([rectangle], { radius: 20, rotation: Math.PI / 2 })
    expect(update(canvas)).toBe(true)
    expect(session.projection.outlineBuilds).toBe(builds + 1)
    view.select([])
    expect(update(canvas)).toBe(true)
    expect(update(canvas)).toBe(false)
    // Missing contours still retain the independently requested selection bounds.
    vi.mocked(canvas.polyline).mockClear()
    session.projection.paths.delete(rectangle)
    view.select([rectangle])
    expect(update(canvas)).toBe(true)
    expect(canvas.polyline).toHaveBeenCalledTimes(1)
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
      expect.objectContaining({ width: 2 })
    )
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      2,
      [
        { x: 400, y: 200 },
        { x: 360, y: 300 }
      ],
      expect.objectContaining({ width: 2 })
    )
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      3,
      [
        { x: 100, y: 200 },
        { x: 400, y: 200 },
        { x: 400, y: 300 },
        { x: 100, y: 300 },
        { x: 100, y: 200 }
      ],
      expect.objectContaining({ width: 2 })
    )
    const builds = session.projection.geometryBuilds

    view.zoom(2, { x: 0, y: 0 })
    update(canvas)
    expect(canvas.polyline).toHaveBeenNthCalledWith(
      4,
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
      7,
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

it('shows the transformed bounds of one ellipse as well as its real contour', async () => {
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
    const id = session.commands.create('ellipse', {
      x: 300,
      y: 200,
      width: 200,
      height: 100,
      rotation: Math.PI / 2
    })

    view.select([id])
    createSelectionUpdate(session.core, session.projection)(canvas)
    expect(canvas.bezierCurve).toHaveBeenCalled()
    expect(canvas.polyline).toHaveBeenCalledWith(
      [
        { x: 300, y: 200 },
        { x: 300, y: 400 },
        { x: 200, y: 400 },
        { x: 200, y: 200 },
        { x: 300, y: 200 }
      ],
      expect.objectContaining({ width: 2 })
    )
  } finally {
    await view.dispose()
    await session.dispose()
  }
})
