import { it, expect, vi } from 'vitest'
import { createBoardStrategy } from '../strategy'
import { createValues } from '../../domain/model'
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

it('centers the arrow label on resolved bindings rather than its original drawing box', () => {
  const text = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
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
  expect(text.mock.calls[0]?.[0]).toMatchObject({
    x: 150,
    y: 87,
    text: 'Connection'
  })
})
