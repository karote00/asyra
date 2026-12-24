// @vitest-environment node
import { prepareArrowPresentation } from '../../domain/arrow-label'
import { it, expect, vi } from 'vitest'
import { createBoardStrategy } from '../strategy'
import { prepareShape } from '../../domain/shape-path'
import { BOARD_COMPONENT, createValues } from '../../domain/model'
import type { RenderGraphics } from '@asyra/render'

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
    labelLayout: {
      text: 'Connection',
      x: 8,
      y: 8,
      width: 100,
      height: 26,
      lineHeight: 26
    }
  }

  const arrowPresentation = prepareArrowPresentation(
    data.resolvedPoints,
    data.labelLayout,
    0.5,
    data.borderWidth
  )

  strategy(graphic, { ...data, arrowPresentation } as Parameters<
    typeof strategy
  >[1])
  expect(backing).not.toHaveBeenCalled()
  expect(text.mock.calls[0]?.[0]).toMatchObject({
    x: 150,
    y: 87,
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

it.each(['dashed', 'dotted'] as const)(
  'keeps %s phase continuous on both sides of a transparent label',
  (borderStyle) => {
    const points = [
      { x: 0, y: 0 },
      { x: 300, y: 0 }
    ]
    const moves: number[] = [],
      dots: number[] = []
    const graphic = new Proxy({} as RenderGraphics, {
      get(_target, key) {
        return (...args: number[]) => {
          if (args[0] !== undefined && args[1] === 0 && key === 'moveTo') {
            moves.push(args[0])
          }

          if (args[0] !== undefined && args[1] === 0 && key === 'circle') {
            dots.push(args[0])
          }

          return graphic
        }
      }
    })
    const strategy = createBoardStrategy()
    const data = createValues('arrow', { borderStyle, borderWidth: 2, points })
    const presentation = prepareArrowPresentation(
      points,
      { text: 'Label', x: 0, y: 0, width: 40, height: 20, lineHeight: 20 },
      0.5,
      2
    )

    strategy(graphic, {
      ...data,
      resolvedPoints: points,
      arrowPresentation: presentation
    } as Parameters<typeof strategy>[1])
    if (borderStyle === 'dotted') {
      expect(dots.filter((x) => x > 125 && x < 175)).toEqual([])
      expect(dots.filter((x) => x >= 175).slice(0, 3)).toEqual([180, 186, 192])
    } else {
      expect(moves.filter((x) => x > 125 && x < 175)).toEqual([])
      expect(moves.filter((x) => x >= 175).slice(0, 3)).toEqual([175, 180, 192])
    }
  }
)

it('cuts the arrowhead too when the label is dragged over its tip', () => {
  const lines: number[] = []
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: number[]) => {
        if (key === 'lineTo' && args[0] !== undefined) {
          lines.push(args[0])
        }

        return graphic
      }
    }
  })
  const points = [
    { x: 0, y: 0 },
    { x: 300, y: 0 }
  ]
  const data = createValues('arrow', { points, borderWidth: 2 })
  const presentation = prepareArrowPresentation(
    points,
    { text: 'Label', x: 0, y: 0, width: 40, height: 20, lineHeight: 20 },
    1,
    2
  )
  const strategy = createBoardStrategy()

  strategy(graphic, {
    ...data,
    resolvedPoints: points,
    arrowPresentation: presentation
  } as Parameters<typeof strategy>[1])
  expect(lines.length).toBeGreaterThan(0)
  expect(Math.max(...lines)).toBeLessThanOrEqual(275)
})

it('hides only engine text during native editing and retains shape paint', () => {
  const text = vi.fn(),
    fill = vi.fn(),
    stroke = vi.fn()
  const graphic = new Proxy({} as RenderGraphics, {
    get(_target, key) {
      return (...args: unknown[]) => {
        if (key === 'text') {
          text(...args)
        }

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
  const node = createValues('rectangle', { text: 'Original' })
  const strategy = createBoardStrategy()

  strategy(graphic, {
    ...node,
    shapeOutline: prepareShape(node).shapeOutline,
    labelLayout: {
      text: 'Draft',
      x: 8,
      y: 8,
      width: 100,
      height: 26,
      lineHeight: 26
    },
    editingText: true
  } as Parameters<typeof strategy>[1])
  expect(text).not.toHaveBeenCalled()
  expect(fill).toHaveBeenCalledOnce()
  expect(stroke).toHaveBeenCalledOnce()
})
