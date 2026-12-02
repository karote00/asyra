import { expect, type Page } from '@playwright/test'

export interface RoutePoint {
  x: number
  y: number
}

/** Read the real prepared route through its public segment interaction targets. */
export async function readRoute(page: Page): Promise<RoutePoint[]> {
  const segments = await page
    .locator('[data-connection-segment]')
    .evaluateAll((elements) =>
      elements.map((element) => {
        const button = element as HTMLElement
        const parent = button.offsetParent?.getBoundingClientRect()
        const matrix = new DOMMatrix(getComputedStyle(button).transform)
        const length = parseFloat(button.style.width)
        const x = (parent?.left ?? 0) + parseFloat(button.style.left)
        const y = (parent?.top ?? 0) + parseFloat(button.style.top)

        return {
          a: { x: x - (matrix.a * length) / 2, y: y - (matrix.b * length) / 2 },
          b: { x: x + (matrix.a * length) / 2, y: y + (matrix.b * length) / 2 }
        }
      })
    )

  expect(segments.length).toBeGreaterThan(0)
  const result: RoutePoint[] = []

  for (const { a, b } of segments) {
    const previous = result.at(-1)

    if (previous) {
      expect(Math.hypot(previous.x - a.x, previous.y - a.y)).toBeLessThan(0.002)
    } else {
      result.push(a)
    }

    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(0.001)
    result.push(b)
  }

  return result
}

export function assertNoRetraces(points: readonly RoutePoint[]) {
  for (let i = 2; i < points.length; i++) {
    const a = points[i - 2] as RoutePoint,
      b = points[i - 1] as RoutePoint,
      c = points[i] as RoutePoint
    const dx = b.x - a.x,
      dy = b.y - a.y
    const ex = c.x - b.x,
      ey = c.y - b.y
    const collinear = Math.abs(dx * ey - dy * ex) < 0.01

    expect(collinear && dx * ex + dy * ey < 0, JSON.stringify([a, b, c])).toBe(
      false
    )
  }
}
