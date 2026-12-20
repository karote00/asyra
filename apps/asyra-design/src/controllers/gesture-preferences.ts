import core from '../contexts'
import {
  commandBindings,
  defaultGestures,
  gestureActions,
  type GesturePreferences
} from '../config/gesture-commands'

const storageKey = 'design.canvas.gestures.v1'

export function readGestures(): GesturePreferences {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null')

    if (
      value &&
      ['left', 'right', 'hold'].every(
        (key) =>
          typeof value[key] === 'string' &&
          Object.hasOwn(gestureActions, value[key])
      )
    ) {
      return { left: value.left, right: value.right, hold: value.hold }
    }
  } catch {
    // Storage can be unavailable in private browsing.
  }

  return defaultGestures
}

export function applyGestures(preferences?: GesturePreferences) {
  for (const [event, rules] of Object.entries(
    commandBindings(preferences ?? defaultGestures)
  )) {
    core.setInputGestureBindings(event, preferences ? rules : undefined)
  }
}

export function saveGestures(preferences?: GesturePreferences) {
  applyGestures(preferences)
  try {
    if (preferences) {
      localStorage.setItem(storageKey, JSON.stringify(preferences))
    } else {
      localStorage.removeItem(storageKey)
    }

    return true
  } catch {
    return false
  }
}
