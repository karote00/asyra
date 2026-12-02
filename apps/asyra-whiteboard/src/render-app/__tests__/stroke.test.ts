import { it, expect, vi } from 'vitest'
import { createBoardStrategy } from '../strategy'
import { prepareShape } from '../../domain/shape-path'
import { BOARD_COMPONENT, createValues } from '../../domain/model'
import type { RenderGraphics } from '@asyra/core'

it('keeps each dash continuous across sampled curve vertices', () => {
  const moves = vi.fn(),
    lines = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
        if (key === 'moveTo') {
          moves(...args)
        }

        if (key === 'lineTo') {
          lines(...args)
        }

        return graphic
      }
    }
  })
  const strategy = createBoardStrategy()
  const data = {
    ...createValues('draw', {
      fill: 'none',
      borderStyle: 'dashed',
      borderWidth: 2,
      points: [
        { x: 0, y: 0 },
        { x: 2, y: 1 },
        { x: 4, y: 2 }
      ]
    })
  }

  strategy(graphic, data as Parameters<typeof strategy>[1])
  expect(moves).toHaveBeenCalledTimes(1)
  expect(lines).toHaveBeenCalledTimes(2)
})

it('centers a readable arrow label on the shared routed midpoint', () => {
  const text = vi.fn(),
    backing = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
        if (key === 'rect') {
          backing(...args)
        }

        if (key === 'text') {
          text(...args)
        }

        return graphic
      }
    }
  })
  const strategy = createBoardStrategy()
  const data = {
    ...createValues('arrow'),
    resolvedPoints: [
      { x: 100, y: 100 },
      { x: 300, y: 100 }
    ],
    resolvedMidpoint: { x: 200, y: 50 },
    labelLayout: {
      text: 'Connection',
      x: 8,
      y: 8,
      width: 100,
      height: 26,
      lineHeight: 26
    }
  }

  strategy(graphic, data as Parameters<typeof strategy>[1])
  expect(backing).toHaveBeenCalledWith(146, 35, 108, 30)
  expect(text.mock.calls[0]?.[0]).toMatchObject({
    x: 150,
    y: 37,
    text: 'Connection'
  })
})

it('reuses the same prepared shape geometry for fill and border without resampling', () => {
  const path = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
        if (key === 'poly') {
          path(...args)
        }

        return graphic
      }
    }
  })
  const data = createValues('rectangle', { radius: 8, width: 200, height: 100 })
  const strategy = createBoardStrategy()
  const prepared = prepareShape(data)

  strategy(graphic, {
    id: 'shape',
    type: BOARD_COMPONENT,
    name: 'Shape',
    visible: true,
    lock: false,
    fills: [],
    strokes: [],
    ...data,
    ...prepared
  })
  expect(path).toHaveBeenCalledTimes(2)
  expect(path).toHaveBeenNthCalledWith(1, prepared.shapeOutline, true)
  expect(path).toHaveBeenNthCalledWith(2, prepared.shapeOutline, true)
})
