import type { Core } from '@asyra/core'
import {
  InputType,
  MouseButton,
  PointerKey,
  type RawInputEvent
} from '@asyra/utils'
import {
  DRAG_THRESHOLD_PX,
  INTERACTION_INPUT,
  type PointerIntent
} from '../features/interaction'

import { RESIZE_HANDLES } from '../domain/transform'

export const HOVER_INPUT = 'board-hover-input'
export const HOVER_FEATURE = 'board-hover'
export const EDIT_INPUT = 'board-edit-input'
export const EDIT_FEATURE = 'board-edit'

export function pointerCombinations(
  scope: HTMLElement,
  panning: () => boolean = () => false
): Parameters<Core['registerInputKeyCombinations']>[0] {
  function admit(
    raw: RawInputEvent,
    source?: EventTarget | null,
    dragAdmitted = false
  ) {
    if (!scope.isConnected) {
      return false
    }

    const canvas = scope.querySelector<HTMLElement>(
      '[data-board-pointer="canvas"]'
    )

    if (!canvas) {
      return false
    }

    const rect = canvas.getBoundingClientRect()
    const screen = {
      x: raw.pointer.clientX - rect.left,
      y: raw.pointer.clientY - rect.top
    }
    const intent: PointerIntent = {
      kind: 'canvas',
      screen,
      clickCount: raw.pointer.clickCount,
      shift: raw.modifiers.shift,
      bypassGrid: raw.modifiers.alt,
      dragAdmitted,
      pan: raw.pointer.button === MouseButton.MIDDLE || panning()
    }

    if (source) {
      const target =
        source instanceof Element
          ? source.closest<HTMLElement>('[data-board-pointer]')
          : null

      if (!target || !scope.contains(target)) {
        return false
      }

      const kind = target.dataset.boardPointer

      if (kind === 'connect') {
        const side = target.dataset.connectionSide

        if (!side) {
          return false
        }

        intent.kind = kind
        intent.side = side as PointerIntent['side']
      } else if (kind === 'segment') {
        const segment = Number(target.dataset.connectionSegment)

        if (!Number.isInteger(segment) || segment < 0) {
          return false
        }

        intent.kind = intent.pan ? 'canvas' : kind
        intent.segment = segment
      } else if (kind === 'resize' || kind === 'rotate') {
        const handle = target.dataset.transformHandle

        if (!handle || !(handle in RESIZE_HANDLES)) {
          return false
        }

        intent.kind = kind
        intent.handle = handle as PointerIntent['handle']
      } else if (kind === 'start' || kind === 'end' || kind === 'label') {
        intent.kind = kind
      } else if (kind !== 'canvas') {
        return false
      }
    }

    raw.detail = { pointerIntent: intent }
  }

  const combinations: Parameters<Core['registerInputKeyCombinations']>[0] = {
    [HOVER_INPUT]: [
      {
        type: InputType.POINTER,
        keys: [PointerKey.LEFT_MOUSE_MOVE],

        callback: (raw) => admit(raw)
      }
    ],
    [INTERACTION_INPUT + '.start']: [],
    [INTERACTION_INPUT + '.update']: [],
    [INTERACTION_INPUT + '.end']: [],
    [EDIT_INPUT]: [
      {
        type: InputType.POINTER,
        keys: [PointerKey.MOUSE_DOUBLE_CLICK],

        callback: (raw, source) => !!source && admit(raw, source)
      }
    ]
  }

  for (const [down, move, up] of [
    [
      PointerKey.LEFT_MOUSE_DOWN,
      PointerKey.LEFT_MOUSE_MOVE,
      PointerKey.LEFT_MOUSE_UP
    ],
    [
      PointerKey.MIDDLE_MOUSE_DOWN,
      PointerKey.MIDDLE_MOUSE_MOVE,
      PointerKey.MIDDLE_MOUSE_UP
    ]
  ]) {
    combinations[INTERACTION_INPUT + '.start']?.push({
      type: InputType.POINTER,
      keys: [down],

      callback: (raw, source) => !!source && admit(raw, source)
    })
    combinations[INTERACTION_INPUT + '.update']?.push({
      type: InputType.POINTER,
      keys: [down, move],
      dragThreshold: DRAG_THRESHOLD_PX,

      callback: (raw) => admit(raw, undefined, true)
    })
    combinations[INTERACTION_INPUT + '.end']?.push({
      type: InputType.POINTER,
      keys: [up],

      callback: (raw) => admit(raw)
    })
  }

  return combinations
}
