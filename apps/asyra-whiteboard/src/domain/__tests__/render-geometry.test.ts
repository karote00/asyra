// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { dottedPoints } from '../outline'
import { prepareShape } from '../shape-path'

const shapeOutline = (data: Parameters<typeof prepareShape>[0]) =>
  prepareShape(data).shapeOutline

import { prepareLabel } from '../text-layout'
import { createValues } from '../model'

describe('shared shape and label preparation', () => {
  it('keeps rounded corner samples on the intended radius and closes the outline', () => {
    const points = shapeOutline({
      kind: 'rectangle',
      width: 200,
      height: 100,
      radius: 20
    })

    expect(points[0]).toEqual(points.at(-1))
    for (const p of points) {
      if (p.x > 180 && p.y < 20) {
        expect(Math.hypot(p.x - 180, p.y - 20)).toBeCloseTo(20)
      }

      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeGreaterThanOrEqual(0)
    }

    expect(points.some((p) => p.x === 200 && p.y === 0)).toBe(false)
  })
  it('spaces dots continuously across segment boundaries', () => {
    expect(
      dottedPoints(
        [
          { x: 0, y: 0 },
          { x: 8, y: 0 },
          { x: 8, y: 8 }
        ],
        6
      )
    ).toEqual([
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 8, y: 4 }
    ])
  })
  it('uses measured wrapped lines and fits complete lines to the padded height', () => {
    const measure = vi.fn(() => ({
      type: 'text-measurement' as const,
      width: 100,
      height: 90,
      lines: ['First line', 'Second line', 'Third line']
    }))
    const node = createValues('note', {
      width: 120,
      height: 80,
      fontSize: 20,
      text: 'First line Second line Third line'
    })
    const layout = prepareLabel(node, measure)

    expect(layout.text).toBe('First line\nSecond line')
    expect(layout.y).toBe(14)
    expect(layout.height).toBe(52)
    expect(measure).toHaveBeenCalledTimes(1)
  })
})

it('sizes an arrow label to measured text while retaining a note wrapping box', () => {
  const measure = vi.fn((layout: { width?: number }) => ({
    type: 'text-measurement' as const,
    width: layout.width ?? 50,
    height: 26,
    lines: ['Short']
  }))
  const arrow = prepareLabel(
    createValues('arrow', { width: 400, height: 100, text: 'Short' }),
    measure
  )
  const note = prepareLabel(
    createValues('note', { width: 400, height: 100, text: 'Short' }),
    measure
  )

  expect(arrow.width).toBe(50)
  expect(note.width).toBe(384)
  expect(measure).toHaveBeenCalledTimes(2)
})

// An enlarged corner must remain smooth between vertices, not only at vertices.
it('bounds rounded border chord error at maximum supported zoom', () => {
  const points = shapeOutline(
    createValues('rectangle', { width: 200, height: 100, radius: 8 })
  )

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]

    if (a && b && a.x >= 192 && b.x >= 192 && a.y <= 8 && b.y <= 8) {
      const midpoint = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }

      expect(
        Math.abs(8 - Math.hypot(midpoint.x - 192, midpoint.y - 8)) * 8
      ).toBeLessThanOrEqual(0.35)
    }
  }
})

it('keeps labels visible on horizontal and vertical arrows independent of body dimensions', () => {
  const measure = vi.fn(() => ({
    type: 'text-measurement' as const,
    width: 50,
    height: 26,
    lines: ['Label']
  }))

  for (const size of [
    { width: 1, height: 300 },
    { width: 300, height: 1 }
  ]) {
    expect(
      prepareLabel(createValues('arrow', { ...size, text: 'Label' }), measure)
        .text
    ).toBe('Label')
  }
})
