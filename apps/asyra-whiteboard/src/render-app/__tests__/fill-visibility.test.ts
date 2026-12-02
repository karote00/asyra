import { expect, it, vi } from 'vitest'
import type { RenderGraphics } from '@asyra/core'
import { createValues } from '../../domain/model'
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
  const data = {
    ...createValues('rectangle', { fill: '#f59e0b', fillOpacity: 0.35 }),
    fillVisible: false,
    shapeOutline: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
      { x: 0, y: 80 }
    ]
  }

  strategy(graphic, data as Parameters<typeof strategy>[1])
  expect(fill).not.toHaveBeenCalled()
  expect(stroke).toHaveBeenCalled()
  strategy(graphic, { ...data, fillVisible: true } as Parameters<
    typeof strategy
  >[1])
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
  const data = {
    ...createValues('image', { fill: 'none', fillVisible: false }),
    shapeOutline: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
      { x: 0, y: 80 }
    ]
  }

  strategy(graphic, data as Parameters<typeof strategy>[1])
  expect(fill).not.toHaveBeenCalled()
  expect(() =>
    strategy(graphic, { ...data, fillVisible: true } as Parameters<
      typeof strategy
    >[1])
  ).toThrow('Image provider is missing')
})
