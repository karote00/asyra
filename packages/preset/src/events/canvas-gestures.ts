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
    ['start', PointerKey.LEFT_MOUSE_DOWN],
    ['update', PointerKey.LEFT_MOUSE_MOVE],
    ['end', PointerKey.LEFT_MOUSE_UP]
  ] as const

  for (const [phase, key] of phases) {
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

    result[event] = [
      ...combos,
      { ...common, keys: [GestureKey.DRAG], gesture: { phase } }
    ]
    if (phase !== 'update') {
      // Always deliver tap start before end, regardless of registry insertion order.
      result[event].push({
        ...common,
        keys: [GestureKey.TAP],
        gesture: { priority: phase === 'start' ? 1 : 0 }
      })
    }
  }

  return result
}
