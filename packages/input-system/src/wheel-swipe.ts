import { GestureKey, type ModifierKey } from '@asyra/utils'
import type { GestureOptions, GestureSample } from './gesture-recognizer.js'
import type { GestureBindings } from './gesture-rules.js'

/** A wheel stream has no contact IDs, release event or reliable momentum flag. */
export class WheelSwipe {
  private last = -Infinity

  private dx = 0

  private dy = 0

  private direction?: GestureSample['gesture']['direction']

  private modifiers = ''

  private fired = false

  private accepted = false

  private controller?: AbortController

  cancel() {
    const controller = this.controller

    this.controller = undefined
    this.last = -Infinity
    this.fired = false
    this.accepted = false
    this.direction = undefined
    controller?.abort()
  }

  consume(
    event: WheelEvent,
    modifiers: ModifierKey[],
    bindings: GestureBindings,
    options: Required<GestureOptions>,
    dispatch: (sample: GestureSample, relevant: GestureBindings) => boolean
  ): boolean {
    const now = performance.now()
    const chord = modifiers.join()

    if (
      event.deltaMode !== 0 ||
      now - this.last >= options.wheelIdleMs ||
      chord !== this.modifiers
    ) {
      this.cancel()
    }

    if (event.deltaMode !== 0) {
      return false
    }

    // Scroll deltas and on-screen content movement have opposite signs.
    const sign = options.wheelSwipe === 'reverse' ? 1 : -1
    const dx = sign * event.deltaX
    const dy = sign * event.deltaY
    const horizontal = Math.abs(dx) > Math.abs(dy) * 1.5
    const vertical = Math.abs(dy) > Math.abs(dx) * 1.5

    if (!horizontal && !vertical) {
      if (!this.fired) {
        this.cancel()
      }

      return false
    }

    const alongX = dx < 0 ? 'left' : 'right'
    const alongY = dy < 0 ? 'up' : 'down'
    const direction = horizontal ? alongX : alongY

    if (this.fired) {
      // A short reversal on the same axis is often the momentum tail.
      if (
        horizontal !== (this.direction === 'left' || this.direction === 'right')
      ) {
        return false
      }

      this.last = now

      return this.accepted
    }

    const relevant = bindings.filter(({ combo }) => {
      const rule = combo.gesture
      const required = combo.modifiers ?? []

      return (
        (!rule?.direction || direction === rule.direction) &&
        modifiers.length === required.length &&
        required.every((key) => modifiers.includes(key))
      )
    })

    if (!relevant.length) {
      this.cancel()

      return false
    }

    if (direction !== this.direction) {
      this.dx = 0
      this.dy = 0
    }

    this.last = now
    this.modifiers = chord
    this.direction = direction
    this.dx += dx
    this.dy += dy

    // Claim a matching stream early, while the browser can still cancel it.
    if (Math.abs(horizontal ? this.dx : this.dy) < options.swipeDistance) {
      return true
    }

    this.fired = true
    this.controller = new AbortController()
    this.accepted = dispatch(
      {
        x: event.clientX,
        y: event.clientY,
        dx: this.dx,
        dy: this.dy,
        event,
        signal: this.controller.signal,
        gesture: {
          key: GestureKey.SWIPE,
          phase: 'trigger',
          device: 'wheel',
          contacts: 0,
          direction,
          scale: 1,
          rotation: 0
        }
      },
      relevant
    )

    return this.accepted
  }
}
