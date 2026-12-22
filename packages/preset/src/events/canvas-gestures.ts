import type { Core } from '@asyra/core'
import { GestureKey, InputType, PointerKey } from '@asyra/utils'
import { InputSystemEvents } from './input-events.js'

type Combinations = Parameters<Core['registerInputKeyCombinations']>[0]

/**
 * Add contact alternatives to an existing primary pointer session. Reuse the
 * host's coordinate conversion, admission and detail for every phase.
 */
export function withCanvasGestures(
  mappings: Combinations,
  session: string = InputSystemEvents.INPUT_DRAG
): Combinations {
  const result = { ...mappings }
  const phases = [
    ['start', PointerKey.LEFT_MOUSE_DOWN, GestureKey.DRAG_START],
    ['update', PointerKey.LEFT_MOUSE_MOVE, GestureKey.DRAG],
    ['end', PointerKey.LEFT_MOUSE_UP, GestureKey.DRAG_END]
  ] as const

  for (const [phase, key, gestureKey] of phases) {
    const event = session + '.' + phase
    const combos = mappings[event]
    const source = combos?.find(
      (combo) => combo.type === InputType.POINTER && combo.keys.includes(key)
    )

    if (!source) {
      throw new Error('Missing primary pointer binding for ' + event)
    }

    const common = {
      type: InputType.GESTURE,
      callback: source.callback,
      modifiers: source.modifiers,
      detail: source.detail
    }

    result[event] = [...combos, { ...common, keys: [gestureKey] }]
    if (phase !== 'update') {
      result[event].push({ ...common, keys: [GestureKey.TAP] })
    }
  }

  // A tap uses the same key twice. Register its start before its release.
  const start = session + '.start'
  const end = session + '.end'
  const events = Object.keys(result)

  if (events.indexOf(end) < events.indexOf(start)) {
    const { [end]: release, ...others } = result

    return { ...others, [end]: release }
  }

  return result
}

/** Deliver each two-contact camera update once, including simultaneous changes. */
export function cameraGestureCombinations(
  callback: NonNullable<Combinations[string][number]['callback']>
): Combinations[string] {
  const { PAN, PINCH, ROTATE } = GestureKey

  return [
    [PAN],
    [PINCH],
    [ROTATE],
    [PAN, PINCH],
    [PAN, ROTATE],
    [PINCH, ROTATE],
    [PAN, PINCH, ROTATE]
  ].map((keys) => ({ type: InputType.GESTURE, keys, callback }))
}
