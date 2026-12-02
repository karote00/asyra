import { keyMap, type Core } from '@asyra/core'
import { InputType, type RawInputEvent } from '@asyra/utils'
import type { Tool } from '../controllers/board'

export const SHORTCUT_INPUT = 'board-shortcut-input'
export const SHORTCUT_FEATURE = 'board-shortcuts'
export const TOOL_SHORTCUTS: Record<Tool, string> = {
  select: keyMap.keys.KeyV,
  hand: keyMap.keys.KeyH,
  rectangle: keyMap.keys.KeyR,
  ellipse: keyMap.keys.KeyO,
  note: keyMap.keys.KeyN,
  text: keyMap.keys.KeyT,
  draw: keyMap.keys.KeyD,
  arrow: keyMap.keys.KeyA,
  frame: keyMap.keys.KeyF
}

export type ShortcutCommand =
  | { type: 'tool'; tool: Tool }
  | { type: 'nudge'; dx: number; dy: number }
  | {
      type: 'action'
      action:
        | 'selectAll'
        | 'undo'
        | 'redo'
        | 'copyToClipboard'
        | 'pasteFromClipboard'
        | 'group'
        | 'ungroup'
        | 'duplicate'
        | 'remove'
        | 'cancel'
        | 'zoomFit'
    }

function commandFor(raw: RawInputEvent): ShortcutCommand | undefined {
  const key = raw.keyboard?.changedKey
  const { ctrl, meta, shift, alt } = raw.modifiers

  if (alt) {
    return
  }

  if (ctrl || meta) {
    const actions: Record<
      string,
      Extract<ShortcutCommand, { type: 'action' }>['action']
    > = {
      [keyMap.keys.KeyA]: 'selectAll',
      [keyMap.keys.KeyZ]: shift ? 'redo' : 'undo',
      [keyMap.keys.KeyC]: 'copyToClipboard',
      [keyMap.keys.KeyV]: 'pasteFromClipboard',
      [keyMap.keys.KeyG]: shift ? 'ungroup' : 'group',
      [keyMap.keys.KeyD]: 'duplicate'
    }
    const action = key && actions[key]

    if (action) {
      return { type: 'action', action }
    }

    return
  }

  if (shift && key === keyMap.keys.Digit1) {
    return { type: 'action', action: 'zoomFit' }
  }

  const step = shift ? 10 : 1
  const directions: Record<string, [number, number]> = {
    [keyMap.keys.ArrowLeft]: [-step, 0],
    [keyMap.keys.ArrowRight]: [step, 0],
    [keyMap.keys.ArrowUp]: [0, -step],
    [keyMap.keys.ArrowDown]: [0, step]
  }
  const direction = key && directions[key]

  if (direction) {
    return { type: 'nudge', dx: direction[0], dy: direction[1] }
  }

  if (key === keyMap.keys.Delete || key === keyMap.keys.Backspace) {
    return { type: 'action', action: 'remove' }
  }

  if (key === keyMap.keys.Escape) {
    return { type: 'action', action: 'cancel' }
  }

  const tool = (Object.keys(TOOL_SHORTCUTS) as Tool[]).find(
    (tool) => TOOL_SHORTCUTS[tool] === key
  )

  if (tool) {
    return { type: 'tool', tool }
  }
}

export function shortcutCombinations(
  scope: HTMLElement
): Parameters<Core['registerInputKeyCombinations']>[0] {
  return {
    [SHORTCUT_INPUT]: [
      {
        type: InputType.KEYBOARD,
        keyboardMode: 'held',
        keys: [
          ...new Set([
            ...Object.values(TOOL_SHORTCUTS),
            keyMap.keys.KeyZ,
            keyMap.keys.KeyC,
            keyMap.keys.KeyG,
            keyMap.keys.ArrowLeft,
            keyMap.keys.ArrowRight,
            keyMap.keys.ArrowUp,
            keyMap.keys.ArrowDown,
            keyMap.keys.Delete,
            keyMap.keys.Backspace,
            keyMap.keys.Escape,
            keyMap.keys.Digit1
          ])
        ],

        callback(raw) {
          const keyboard = raw.keyboard
          const target = keyboard?.target

          if (
            !scope.isConnected ||
            !keyboard ||
            keyboard.phase !== 'down' ||
            keyboard.isComposing ||
            !(target instanceof HTMLElement) ||
            (!scope.contains(target) && target !== scope.ownerDocument.body) ||
            target.isContentEditable ||
            target.closest('input,textarea,select,dialog[open],[role="dialog"]')
          ) {
            return false
          }

          const command = commandFor(raw)

          if (!command || (keyboard.repeat && command.type !== 'nudge')) {
            return false
          }

          raw.detail = { command }
        }
      }
    ]
  }
}
