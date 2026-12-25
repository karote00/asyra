import type { OverlayCanvas } from '@asyra/render'
import type { Size } from '../domain/viewport'
import { point } from '../domain/exercises'

export const baseline = (height: number) => height * 0.55

// Retain the scale in its own overlay. Only the cursor and events
// on the overlay above it depend on the clock or the exercise log.
export function timelineRuler() {
  let previous: Size | undefined

  return (
    canvas: Pick<OverlayCanvas, 'line' | 'clear'>,
    width: number,
    height: number
  ) => {
    if (previous?.width === width && previous.height === height) {
      return false
    }

    const mid = baseline(height)

    canvas.clear()
    for (let i = 0; i < 60; i++) {
      const tick = (i / 60) * width

      canvas.line(point(tick, mid - 7), point(tick, mid - (i % 10 ? 11 : 18)), {
        color: 0x4c616a,
        width: 1
      })
    }

    canvas.line(point(0, mid), point(width, mid), { color: 0x374b52, width: 4 })
    previous = { width, height }

    return true
  }
}
