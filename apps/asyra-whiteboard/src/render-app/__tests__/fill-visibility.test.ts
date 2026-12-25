// @vitest-environment node
import { expect, it, vi } from 'vitest'
import type { RenderGraphics } from '@asyra/render'
import { prepareShape } from '../../domain/shape-path'
import { BOARD_COMPONENT, createValues } from '../../domain/model'
import { createBoardStrategy } from '../strategy'

it('omits a hidden fill from the shared canvas/export strategy while retaining its stroke', () => {
  const fill = vi.fn(),
    stroke = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
        if (key === 'fill') {
          fill(...args)
        }

        if (key === 'stroke') {
          stroke(...args)
        }

        return graphic
      }
    }
  })
  const strategy = createBoardStrategy()
  const data: Parameters<typeof strategy>[1] = {
    id: 'shape',
    type: BOARD_COMPONENT,
    name: 'Shape',
    visible: true,
    lock: false,
    fills: [],
    strokes: [],
    ...createValues('rectangle', { fill: '#f59e0b', fillOpacity: 0.35 }),
    fillVisible: false,
    ...prepareShape(createValues('rectangle', { width: 100, height: 80 }))
  }

  strategy(graphic, data)
  expect(fill).not.toHaveBeenCalled()
  expect(stroke).toHaveBeenCalled()
  strategy(graphic, { ...data, fillVisible: true })
  expect(fill).toHaveBeenCalledExactlyOnceWith({
    color: '#f59e0b',
    alpha: 0.35
  })
})

it('does not draw an image fill while hidden even when its color is none', () => {
  const fill = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
        if (key === 'fill') {
          fill(...args)
        }

        return graphic
      }
    }
  })
  const strategy = createBoardStrategy()
  const data: Parameters<typeof strategy>[1] = {
    id: 'shape',
    type: BOARD_COMPONENT,
    name: 'Shape',
    visible: true,
    lock: false,
    fills: [],
    strokes: [],
    ...createValues('image', { fill: 'none', fillVisible: false }),
    ...prepareShape(createValues('rectangle', { width: 100, height: 80 }))
  }

  strategy(graphic, data)
  expect(fill).not.toHaveBeenCalled()
  expect(() => strategy(graphic, { ...data, fillVisible: true })).toThrow(
    'Image provider is missing'
  )
})
