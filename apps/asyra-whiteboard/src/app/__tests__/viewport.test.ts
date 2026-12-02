import { expect, it } from 'vitest'
import { fitViewport, formatZoom } from '../viewport'

it('shows sub-percent camera values without changing ordinary zoom labels', () => {
  expect(formatZoom(1)).toBe('100%')
  expect(formatZoom(1.728)).toBe('173%')
  expect(formatZoom(0.000861)).toBe('0.086%')
})

it('measures current visible controls in embedded canvas coordinates on demand', () => {
  const scope = document.createElement('div')

  document.body.append(scope)
  scope.getBoundingClientRect = () => new DOMRect(100, 200, 900, 700)
  try {
    expect(fitViewport(scope)).toEqual({ x: 0, y: 0, width: 900, height: 700 })
    for (const [edge, bounds] of [
      ['top', new DOMRect(112, 220, 500, 60)],
      ['bottom', new DOMRect(112, 820, 700, 60)],
      ['right', new DOMRect(740, 284, 240, 400)]
    ] as const) {
      const control = document.createElement('div')

      control.dataset.viewportInset = edge
      control.getBoundingClientRect = () => bounds
      scope.append(control)
    }

    expect(fitViewport(scope)).toEqual({
      x: 260,
      y: 80,
      width: 380,
      height: 540
    })
    const panel = scope.lastElementChild as HTMLElement

    panel.getBoundingClientRect = () => new DOMRect()
    expect(fitViewport(scope)).toEqual({ x: 0, y: 80, width: 900, height: 540 })
    scope.remove()
    expect(fitViewport(scope)).toBeNull()
  } finally {
    scope.remove()
  }
})
