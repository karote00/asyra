import { GestureKey, type GestureInput, type MotionInput } from '@asyra/utils'
import type { GestureOptions, GestureSample } from './gesture-recognizer.js'

/** Subscribe to one source. Stop listening when the connection is aborted. */
export type MotionSource = (
  submit: (motion: MotionInput) => boolean,
  signal: AbortSignal
) => void

export class MotionSources {
  private readonly connections = new Set<AbortController>()

  private closing = false

  connect(source: MotionSource, receive: (motion: MotionInput) => boolean) {
    if (this.closing) {
      return () => undefined
    }

    const controller = new AbortController()
    const { signal } = controller

    const disconnect = () => {
      this.connections.delete(controller)
      controller.abort()
    }

    this.connections.add(controller)
    try {
      source(
        (motion) => this.connections.has(controller) && receive(motion),
        signal
      )
    } catch (error) {
      disconnect()
      throw error
    }

    return disconnect
  }

  disconnectAll() {
    if (this.closing) {
      return
    }

    this.closing = true
    const sources = [...this.connections]

    // Abort listeners can call another sender synchronously.
    this.connections.clear()
    try {
      for (const source of sources) {
        source.abort()
      }
    } finally {
      this.closing = false
    }
  }
}

export const swipeKeys = {
  left: GestureKey.SWIPE_LEFT,
  right: GestureKey.SWIPE_RIGHT,
  up: GestureKey.SWIPE_UP,
  down: GestureKey.SWIPE_DOWN
} as const

export function swipeDirection(
  { deltaX, deltaY, durationMs }: MotionInput,
  options: Required<GestureOptions>
): GestureInput['direction'] {
  if (
    !Number.isFinite(deltaX) ||
    !Number.isFinite(deltaY) ||
    !Number.isFinite(durationMs) ||
    durationMs < 0 ||
    durationMs > options.swipeMs ||
    Math.hypot(deltaX, deltaY) < options.swipeDistance
  ) {
    return
  }

  const horizontal = deltaX < 0 ? 'left' : 'right'
  const vertical = deltaY < 0 ? 'up' : 'down'

  return Math.abs(deltaX) >= Math.abs(deltaY) ? horizontal : vertical
}

export function motionSample(
  motion: MotionInput,
  options: Required<GestureOptions>
): GestureSample | undefined {
  if (!motion) {
    return
  }

  const direction = swipeDirection(motion, options)

  if (!direction) {
    return
  }

  return {
    x: 0,
    y: 0,
    dx: motion.deltaX,
    dy: motion.deltaY,
    source: { kind: 'motion', input: motion },
    keys: [swipeKeys[direction]],
    gesture: {
      phase: 'trigger',
      device: 'external',
      contacts: 0,
      durationMs: motion.durationMs,
      direction,
      scale: 1,
      rotation: 0
    }
  }
}
