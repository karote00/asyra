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

  for (const direction of ['left', 'right', 'hold'] as const) {
    const action = preferences[direction]

    if (action === 'off') {
      continue
    }

    const rule =
      direction === 'hold'
        ? { keys: [GestureKey.LONG_PRESS] }
        : { keys: [GestureKey.SWIPE], gesture: { contacts: 3, direction } }

    if (action === 'fit') {
      result[fit].push({ type: InputType.GESTURE, ...rule })
    } else {
      result[history].push({
        type: InputType.GESTURE,
        ...rule,
        detail: { historyDirection: action },
        callback: canReplayHistory
      })
    }
  }

  return result
}
