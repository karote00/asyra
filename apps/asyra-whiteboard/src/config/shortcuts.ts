import { keyMap, type Core } from '@asyra/core'
import { GestureKey, InputType, type RawInputEvent } from '@asyra/utils'
import type { Tool } from '../controllers/board'

export const SHORTCUT_INPUT = 'board-shortcut-input'
export const SHORTCUT_FEATURE = 'board-shortcuts'
export const PAN_INPUT = 'board-pan-input'
export const PAN_FEATURE = 'board-pan'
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
  | { type: 'pan'; active: boolean }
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
        | 'escape'
        | 'cancel'
        | 'zoomFit'
        | 'zoomSelection'
        | 'zoomIn'
        | 'zoomOut'
        | 'zoomReset'
        | 'editSelected'
        | 'cutToClipboard'
        | 'bringToFront'
        | 'sendToBack'
    }

function commandFor(raw: RawInputEvent): ShortcutCommand | undefined {
  const key = raw.keyboard?.changedKey
  const { ctrl, meta, shift, alt } = raw.modifiers

  if (alt || (ctrl && meta)) {
    return
  }

  if (key === keyMap.keys.Equal) {
    return { type: 'action', action: 'zoomIn' }
  }

  if (key === keyMap.keys.Minus && !shift) {
    return { type: 'action', action: 'zoomOut' }
  }

  if (key === keyMap.keys.Digit0 && !shift) {
    return { type: 'action', action: 'zoomReset' }
  }

  if (ctrl || meta) {
    if (
      shift &&
      ![
        keyMap.keys.KeyZ,
        keyMap.keys.KeyG,
        keyMap.keys.BracketLeft,
        keyMap.keys.BracketRight
      ].includes(key ?? '')
    ) {
      return
    }

    const actions: Record<
      string,
      Extract<ShortcutCommand, { type: 'action' }>['action']
    > = {
      [keyMap.keys.KeyA]: 'selectAll',
      [keyMap.keys.KeyX]: 'cutToClipboard',
      [keyMap.keys.KeyY]: 'redo',
      [keyMap.keys.Digit1]: 'zoomFit',
      [keyMap.keys.KeyZ]: shift ? 'redo' : 'undo',
      [keyMap.keys.KeyC]: 'copyToClipboard',
      [keyMap.keys.KeyV]: 'pasteFromClipboard',
      [keyMap.keys.KeyG]: shift ? 'ungroup' : 'group',
      [keyMap.keys.KeyD]: 'duplicate'
    }

    if (shift && key === keyMap.keys.BracketLeft) {
      return { type: 'action', action: 'sendToBack' }
    }

    if (shift && key === keyMap.keys.BracketRight) {
      return { type: 'action', action: 'bringToFront' }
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

  if (shift && key === keyMap.keys.Digit2) {
    return { type: 'action', action: 'zoomSelection' }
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
    return { type: 'action', action: 'escape' }
  }

  if (key === keyMap.keys.Enter) {
    return { type: 'action', action: 'editSelected' }
  }

  if (key === keyMap.keys.Space && !shift) {
    return { type: 'pan', active: true }
  }

  if (shift) {
    return
  }

  const tool = (Object.keys(TOOL_SHORTCUTS) as Tool[]).find(
    (tool) => TOOL_SHORTCUTS[tool] === key
  )

  if (tool) {
    return { type: 'tool', tool }
  }
}

export function shortcutCombinations(
  scope: HTMLElement,
  interactionActive: () => boolean = () => false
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
            keyMap.keys.Digit1,
            keyMap.keys.Digit2,
            keyMap.keys.Digit0,
            keyMap.keys.Equal,
            keyMap.keys.Minus,
            keyMap.keys.BracketLeft,
            keyMap.keys.BracketRight,
            keyMap.keys.Enter,
            keyMap.keys.Space,
            keyMap.keys.KeyX,
            keyMap.keys.KeyY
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

          if (
            raw.keys.includes(keyMap.keys.Space) &&
            keyboard.changedKey !== keyMap.keys.Space
          ) {
            return false
          }

          const command = commandFor(raw)

          if (
            !command ||
            command.type === 'pan' ||
            (keyboard.repeat && command.type !== 'nudge')
          ) {
            return false
          }

          // Capture cancellation intent before Core settles the pointer Feature.
          raw.detail = {
            command:
              command.type === 'action' &&
              command.action === 'escape' &&
              interactionActive()
                ? { type: 'action', action: 'cancel' }
                : command
          }
        }
      },
      ...(
        [
          ['left', 'undo'],
          ['right', 'redo']
        ] as const
      ).map(([direction, action]) => ({
        type: InputType.GESTURE,
        keys: [
          direction === 'left' ? GestureKey.SWIPE_LEFT : GestureKey.SWIPE_RIGHT
        ],
        detail: {
          command: { type: 'action', action } satisfies ShortcutCommand
        },

        callback: () => scope.isConnected && !interactionActive()
      }))
    ],
    [PAN_INPUT]: [
      {
        type: InputType.KEYBOARD,
        keyboardMode: 'held',
        keys: [keyMap.keys.Space],

        callback(raw) {
          const keyboard = raw.keyboard,
            target = keyboard?.target

          if (!scope.isConnected || !keyboard) {
            return false
          }

          if (
            keyboard.phase === 'cancel' ||
            (keyboard.phase === 'up' &&
              keyboard.changedKey === keyMap.keys.Space)
          ) {
            raw.detail = { command: { type: 'pan', active: false } }

            return
          }

          if (
            keyboard.phase !== 'down' ||
            keyboard.changedKey !== keyMap.keys.Space ||
            keyboard.isComposing ||
            keyboard.repeat ||
            !(target instanceof HTMLElement) ||
            (!scope.contains(target) && target !== scope.ownerDocument.body) ||
            target.isContentEditable ||
            target.closest('input,textarea,select,dialog[open],[role="dialog"]')
          ) {
            return false
          }

          const command = commandFor(raw)

          if (command?.type !== 'pan') {
            return false
          }

          raw.detail = { command }
        }
      }
    ]
  }
}
