import { GestureKey, type ModifierKey } from '@asyra/utils'
import type { GestureOptions, GestureSample } from './gesture-recognizer.js'
import type { GestureBindings } from './gesture-rules.js'

// Without reported inertia, infer a new stroke only after a sustained decay.
// A single smaller sample or a one-pixel fluctuation is common during a flick.
const decaySamples = 3
const directGapMs = 80

/** A wheel stream has no contact IDs. Some browsers also omit momentum. */
export class WheelSwipe {
  private last = -Infinity

  private dx = 0

  private dy = 0

  private direction?: GestureSample['gesture']['direction']

  private modifiers = ''

  private fired = false

  private accepted = false

  private inertia = false

  private magnitude = 0

  private decay = 0

  private controller?: AbortController

  cancel() {
    const controller = this.controller

    this.controller = undefined
    this.last = -Infinity
    this.fired = false
    this.inertia = false
    this.magnitude = 0
    this.decay = 0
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
    const { momentum } = event as WheelEvent & { momentum?: boolean }
    // Direct input can also end without a fling. Allow a shorter gap
    // between completed strokes only on platforms that separate inertia.
    const idle =
      this.fired && momentum === false
        ? Math.min(options.wheelIdleMs, directGapMs)
        : options.wheelIdleMs

    if (
      event.deltaMode !== 0 ||
      now - this.last >= idle ||
      (this.inertia && !momentum) ||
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

    const sameAxis =
      horizontal === (this.direction === 'left' || this.direction === 'right')

    if (momentum) {
      // Never accumulate simulated travel. Keep ownership of a claimed
      // stream, including a partial stroke, until direct input resumes.
      this.inertia = true
      this.last = now

      return (
        !!this.direction &&
        sameAxis &&
        (horizontal || vertical) &&
        (!this.fired || this.accepted)
      )
    }

    if (!horizontal && !vertical) {
      if (!this.fired) {
        this.cancel()
      }

      return false
    }

    const alongX = dx < 0 ? 'left' : 'right'
    const alongY = dy < 0 ? 'up' : 'down'
    const direction = horizontal ? alongX : alongY
    const magnitude = Math.abs(horizontal ? dx : dy)

    if (this.fired) {
      if (!sameAxis) {
        return false
      }

      const renewed =
        this.decay >= decaySamples &&
        (momentum === undefined || now - this.last >= directGapMs / 2) &&
        magnitude >= this.magnitude * 2 &&
        magnitude >= this.magnitude + 2

      if (!renewed) {
        if (magnitude < this.magnitude) {
          this.decay = Math.min(this.decay + 1, decaySamples)
        } else if (magnitude > this.magnitude + 1) {
          this.decay = 0
        }

        this.magnitude = magnitude
        this.last = now

        return this.accepted
      }

      this.cancel()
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
    this.magnitude = magnitude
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
