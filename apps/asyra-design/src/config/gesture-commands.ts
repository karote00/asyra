import type { Core } from '@asyra/core'
import { InputSystemEvents } from '@asyra/preset'
import { GestureKey, InputType } from '@asyra/utils'
import { canReplayHistory } from './history-admission'

export const gestureActions = {
  undo: 'Undo',
  redo: 'Redo',
  fit: 'Zoom to fit',
  off: 'Off'
}
export const gestureLabels = {
  left: 'Three-finger swipe left',
  right: 'Three-finger swipe right',
  hold: 'Long press'
}

export type GesturePreferences = Record<
  keyof typeof gestureLabels,
  keyof typeof gestureActions
>
export const defaultGestures: GesturePreferences = {
  left: 'undo',
  right: 'redo',
  hold: 'off'
}

type Bindings = Parameters<Core['registerInputKeyCombinations']>[0]

export function commandBindings(preferences: GesturePreferences): Bindings {
  const history = InputSystemEvents.INPUT_SHORTCUT_UNDOREDO
  const fit = InputSystemEvents.INPUT_SHORTCUT_ZOOM_PRESET
  const result: Bindings = { [history]: [], [fit]: [] }

  const keys = {
    left: GestureKey.SWIPE_LEFT,
    right: GestureKey.SWIPE_RIGHT,
    hold: GestureKey.LONG_PRESS
  }

  for (const direction of ['left', 'right', 'hold'] as const) {
    const action = preferences[direction]

    if (action === 'off') {
      continue
    }

    const rule = { type: InputType.GESTURE, keys: [keys[direction]] }

    if (action === 'fit') {
      result[fit].push(rule)
    } else {
      result[history].push({
        ...rule,
        detail: { historyDirection: action },
        callback: canReplayHistory
      })
    }
  }

  return result
}
