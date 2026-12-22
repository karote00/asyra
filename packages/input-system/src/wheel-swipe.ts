import { swipeKeys } from './motion-source.js'
import { type ModifierKeys, ModifierKeyList } from '@asyra/utils'
import type { GestureOptions, GestureSample } from './gesture-recognizer.js'

// Without reported inertia, infer a new stroke only after a sustained decay.
// A single smaller sample or a one-pixel fluctuation is common during a flick.
const decaySamples = 3
const sampleGapMs = 40

/** A wheel stream has no contact IDs. Some browsers also omit momentum. */
export class WheelSwipe {
  private last = -Infinity

  private dx = 0

  private dy = 0

  private direction?: GestureSample['gesture']['direction']

  private modifiers = ''

  private fired = false

  private started = 0

  private inertia = false

  private magnitude = 0

  private decay = 0

  private candidate?: GestureSample['gesture']['direction']

  reset() {
    this.last = -Infinity
    this.fired = false
    this.inertia = false
    this.magnitude = 0
    this.decay = 0
    this.candidate = undefined
    this.direction = undefined
  }

  consume(
    event: WheelEvent,
    modifiers: ModifierKeys,
    options: Required<GestureOptions>
  ): GestureSample | 'tail' | GestureSample['gesture']['direction'] {
    const now = performance.now()
    const chord = ModifierKeyList.filter((key) => modifiers[key]).join()
    const { momentum } = event as WheelEvent & { momentum?: boolean }
    const elapsed = now - this.last

    if (
      event.deltaMode !== 0 ||
      elapsed >= options.wheelIdleMs ||
      (this.inertia && !momentum) ||
      chord !== this.modifiers
    ) {
      this.reset()
    }

    if (
      event.deltaMode !== 0 ||
      ModifierKeyList.some(
        (key) => modifiers[key] && !options.wheelSwipeModifiers.includes(key)
      )
    ) {
      this.reset()

      return
    }

    // Scroll deltas and on-screen content movement have opposite signs.
    const sign = options.wheelSwipe === 'reverse' ? 1 : -1
    const dx = sign * event.deltaX
    const dy = sign * event.deltaY
    const horizontal = Math.abs(dx) > Math.abs(dy) * 1.5
    const vertical = Math.abs(dy) > Math.abs(dx) * 1.5

    const sameAxis =
      horizontal === (this.direction === 'left' || this.direction === 'right')

    if (!sameAxis || (!horizontal && !vertical)) {
      this.candidate = undefined
    }

    if (momentum) {
      // Inertial samples never contribute to the measured distance.
      this.inertia = true
      this.last = now

      if (sameAxis && (horizontal || vertical)) {
        return this.fired ? 'tail' : this.direction
      }

      return
    }

    if (!horizontal && !vertical) {
      if (!this.fired) {
        this.reset()
      }

      return
    }

    const alongX = dx < 0 ? 'left' : 'right'
    const alongY = dy < 0 ? 'up' : 'down'
    const direction = horizontal ? alongX : alongY
    const magnitude = Math.abs(horizontal ? dx : dy)
    let startX = 0
    let startY = 0
    let freshStart = now

    if (this.fired) {
      if (!sameAxis) {
        return
      }

      // A gap alone is ambiguous. A new accelerating stroke can start
      // with a small sample following a gap, or interrupt a decaying tail.
      const interrupted = elapsed >= sampleGapMs
      const rising =
        magnitude >= this.magnitude * 2 && magnitude >= this.magnitude + 2
      const fresh = this.candidate === direction && rising
      const surge =
        this.decay >= decaySamples &&
        (momentum === undefined || interrupted) &&
        rising

      if (!fresh && !surge) {
        this.candidate = undefined
        if (
          interrupted &&
          momentum === false &&
          magnitude * 2 < this.magnitude
        ) {
          // The previous displacement has already been delivered. Hold
          // one possible first sample until an upswing confirms it.
          this.candidate = direction
          this.dx = dx
          this.dy = dy
        }

        if (magnitude < this.magnitude) {
          this.decay = Math.min(this.decay + 1, decaySamples)
        } else if (magnitude > this.magnitude + 1) {
          this.decay = 0
        }

        this.magnitude = magnitude
        this.last = now

        return 'tail'
      }

      if (fresh) {
        freshStart = this.last
        startX = this.dx
        startY = this.dy
      }

      this.reset()
    }

    if (direction !== this.direction) {
      this.started = freshStart
      this.dx = startX
      this.dy = startY
    }

    this.last = now
    this.modifiers = chord
    this.direction = direction
    this.dx += dx
    this.dy += dy

    if (Math.abs(horizontal ? this.dx : this.dy) < options.swipeDistance) {
      return direction
    }

    this.fired = true
    this.magnitude = magnitude

    return {
      x: event.clientX,
      y: event.clientY,
      dx: this.dx,
      dy: this.dy,
      event,
      source: { kind: 'wheel', event },
      keys: [swipeKeys[direction]],
      gesture: {
        phase: 'trigger',
        device: 'wheel',
        contacts: 0,
        durationMs: now - this.started,
        direction,
        scale: 1,
        rotation: 0
      }
    }
  }
}
