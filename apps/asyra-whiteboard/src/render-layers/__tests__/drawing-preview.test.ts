// @vitest-environment node
import { expect, it, vi } from 'vitest'
import type { OverlayCanvas } from '@asyra/render'
import type { ViewState } from '../../controllers/board'
import * as outline from '../../domain/shape-path'
import { createPreviewUpdate } from '../drawing-preview'

it('prepares once per preview revision, projects only on change and clears cancellation', () => {
  const prepare = vi.spyOn(outline, 'prepareShape')
  const state: ViewState = {
    tool: 'ellipse',
    panning: false,
    selected: [],
    zoom: 2,
    camera: { x: 20, y: 30 },
    status: 'Ready',
    draft: null,
    preview: {
      tool: 'ellipse',
      start: { x: 10, y: 10 },
      end: { x: 110, y: 60 },
      points: []
    }
  }
  const canvas: OverlayCanvas = {
    clear: vi.fn(),
    line: vi.fn(),
    polyline: vi.fn(),
    polygon: vi.fn(),
    circle: vi.fn(),
    bezierCurve: vi.fn()
  }
  const update = createPreviewUpdate({ get: (key) => state[key] })

  expect(update(canvas)).toBe(true)
  expect(prepare).toHaveBeenCalledTimes(1)
  expect(canvas.bezierCurve).toHaveBeenCalledTimes(8)
  expect(vi.mocked(canvas.bezierCurve).mock.calls[0]?.[0]).toEqual({
    x: 240,
    y: 100
  })
  for (let i = 0; i < 1000; i++) {
    expect(update(canvas)).toBe(false)
  }

  expect(canvas.clear).toHaveBeenCalledTimes(1)
  state.camera = { x: 50, y: 60 }
  expect(update(canvas)).toBe(true)
  expect(prepare).toHaveBeenCalledTimes(1)
  expect(canvas.bezierCurve).toHaveBeenCalledTimes(16)
  state.preview = {
    tool: 'select',
    start: { x: 20, y: 40 },
    end: { x: 0, y: 0 },
    points: []
  }
  update(canvas)
  expect(prepare).toHaveBeenCalledOnce()
  expect(canvas.polygon).toHaveBeenCalledWith(
    [
      { x: 50, y: 60 },
      { x: 90, y: 60 },
      { x: 90, y: 140 },
      { x: 50, y: 140 },
      { x: 50, y: 60 }
    ],
    { color: 0x157ae7, alpha: 0.08 },
    expect.objectContaining({ width: 1 })
  )
  state.preview = null
  update(canvas)
  expect(update(canvas)).toBe(false)
  expect(canvas.clear).toHaveBeenCalledTimes(4)
  prepare.mockRestore()
})
