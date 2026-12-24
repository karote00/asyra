import {
  InputType,
  ModifierKey,
  PointerKey,
  type RawInputEvent
} from '@asyra/utils'
import { keyMap } from '@asyra/input-system'
import core from '../contexts'
import { workspaceRoot } from '../workspace/dom'
import {
  FEATURE_MOVEMENT_THRESHOLD,
  InputSystemEvents,
  PrimaryToolType
} from '../constants'
import { groupShortcutInputRegistrations } from './group-command-descriptors'
import {
  startDrag,
  updateDrag,
  endDrag,
  updatePointer,
  updateWheel,
  updateKeyState
} from './pointer-state'

const updateHistoryShortcutState = (raw: RawInputEvent) => {
  updateKeyState(raw)
  if (core.isInUndoRedo()) {
    return false
  }

  raw.detail = {
    ...raw.detail,
    historyDirection: raw.modifiers.shift ? 'redo' : 'undo'
  }
}

export const isEditableShortcutTarget = (target: Element | null): boolean => {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toLowerCase()

  return (
    tagName === 'input' ||
    tagName === 'textarea' ||
    target.isContentEditable ||
    target.contentEditable === 'true'
  )
}

const updateToolShortcutState = (raw: RawInputEvent, key: string) => {
  const keyboard = raw.keyboard

  if (
    !keyboard ||
    keyboard.phase !== 'down' ||
    keyboard.changedKey !== key ||
    keyboard.repeat ||
    keyboard.isComposing
  ) {
    return false
  }

  if (isEditableShortcutTarget(workspaceRoot().activeElement)) {
    return false
  }

  updateKeyState(raw)
}

const updateGroupShortcutState = (raw: RawInputEvent) => {
  updateKeyState(raw)
  raw.detail = {
    ...raw.detail,
    groupShortcut: true,
    editableTarget: isEditableShortcutTarget(workspaceRoot().activeElement)
  }
}

export const keyCombinations = {
  [InputSystemEvents.INPUT_DRAG_START]: [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN],
      callback: startDrag
    }
  ],
  [InputSystemEvents.INPUT_DRAG_UPDATE]: [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],
      dragThreshold: FEATURE_MOVEMENT_THRESHOLD.moveElement,
      callback: updateDrag
    }
  ],
  [InputSystemEvents.INPUT_DRAG_END]: [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_UP],
      callback: endDrag
    }
  ],
  [InputSystemEvents.INPUT_DOUBLE_CLICK]: [
    {
      type: InputType.POINTER,
      keys: [PointerKey.MOUSE_DOUBLE_CLICK],
      callback: updatePointer
    }
  ],
  [InputSystemEvents.INPUT_MOUSE_MOVE]: [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_MOVE],
      callback: updatePointer
    }
  ],
  [InputSystemEvents.INPUT_WHEEL_SCROLL]: [
    {
      type: InputType.WHEEL,
      keys: [PointerKey.WHEEL],
      callback: updateWheel
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_SWITCH_PRIMARY_TOOL]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyT],
      keyboardMode: 'held',
      detail: { primaryTool: PrimaryToolType.TEXT },

      callback: (raw) => updateToolShortcutState(raw, keyMap.keys.KeyT)
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyR],
      keyboardMode: 'held',
      detail: { primaryTool: PrimaryToolType.RECTANGLE },

      callback: (raw) => updateToolShortcutState(raw, keyMap.keys.KeyR)
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyV],
      keyboardMode: 'held',
      detail: { primaryTool: PrimaryToolType.SELECT },

      callback: (raw) => updateToolShortcutState(raw, keyMap.keys.KeyV)
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyO],
      keyboardMode: 'held',
      detail: { primaryTool: PrimaryToolType.OVAL },

      callback: (raw) => updateToolShortcutState(raw, keyMap.keys.KeyO)
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyP],
      keyboardMode: 'held',
      detail: { primaryTool: PrimaryToolType.PEN },

      callback: (raw) => updateToolShortcutState(raw, keyMap.keys.KeyP)
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_CANCEL]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.Escape],
      callback: updateKeyState
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_ENTER]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.Enter],
      callback: updateKeyState
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_DELETE]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.Delete],
      callback: updateKeyState
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.Backspace],
      callback: updateKeyState
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_ARROW]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.ArrowUp],
      callback: updateKeyState
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.ArrowDown],
      callback: updateKeyState
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.ArrowLeft],
      callback: updateKeyState
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.ArrowRight],
      callback: updateKeyState
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_UNDOREDO]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyZ],
      modifiers: [ModifierKey.META],
      callback: updateHistoryShortcutState
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyZ],
      modifiers: [ModifierKey.CTRL],
      callback: updateHistoryShortcutState
    }
  ],
  [InputSystemEvents.INPUT_SHORTCUT_GROUP]: groupShortcutInputRegistrations.map(
    ({ key, modifiers }) => ({
      type: InputType.KEYBOARD,
      keys: [key],
      modifiers: [...modifiers],
      detail: { groupShortcut: true },
      callback: updateGroupShortcutState
    })
  ),
  [InputSystemEvents.INPUT_SHORTCUT_ZOOM_PRESET]: [
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.Digit1],
      modifiers: [ModifierKey.META],
      callback: updateKeyState
    },
    {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.Digit1],
      modifiers: [ModifierKey.CTRL],
      callback: updateKeyState
    }
  ]
} satisfies Parameters<typeof core.registerInputKeyCombinations>[0]
