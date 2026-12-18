import { expect, it, vi } from 'vitest'
import { timelineRuler } from '../ruler'

it('retains all sixty ticks across frames and invalidates the scale on either resize axis', () => {
  const render = timelineRuler()
  const canvas = { line: vi.fn(), clear: vi.fn() }

  expect(render(canvas, 600, 40)).toBe(true)
  expect(canvas.line.mock.calls[0][1]).toEqual({ x: 0, y: 4 })
  expect(canvas.line.mock.calls[1][1]).toEqual({ x: 10, y: 11 })
  for (let i = 0; i < 120; i++) {
    expect(render(canvas, 600, 40)).toBe(false)
  }

  expect(canvas.line).toHaveBeenCalledTimes(61)
  expect(render(canvas, 900, 40)).toBe(true)
  expect(canvas.line.mock.calls[62][1]).toEqual({ x: 15, y: 11 })
  expect(render(canvas, 900, 80)).toBe(true)
  expect(canvas.line.mock.calls.at(-1)?.[1]).toEqual({ x: 900, y: 44 })
  expect(canvas.clear).toHaveBeenCalledTimes(3)
  expect(canvas.line).toHaveBeenCalledTimes(183)
})
