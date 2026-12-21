import { GestureKey, type GestureInput } from '@asyra/utils'
import type { GestureOptions, GestureSample } from './gesture-recognizer.js'

/** One completed motion in surface coordinates (CSS pixels, positive right/down). */
export interface MotionInput {
  deltaX: number
  deltaY: number
  durationMs: number
}

/** Subscribe to one source. Stop listening when the connection is aborted. */
export type MotionSource = (
  submit: (motion: MotionInput) => boolean,
  signal: AbortSignal
) => void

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
  options: Required<GestureOptions>,
  signal: AbortSignal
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
    signal,
    gesture: {
      key: GestureKey.SWIPE,
      phase: 'trigger',
      device: 'external',
      contacts: 0,
      direction,
      scale: 1,
      rotation: 0
    }
  }
}
