import { expect, it } from 'vitest'
import {
  InputType,
  DefaultPointerEventData,
  type RawInputEvent
} from '@asyra/utils'
import { SHORTCUT_INPUT, PAN_INPUT, shortcutCombinations } from '../shortcuts'

function admit(
  key: string,
  modifiers = {},
  phase: 'down' | 'up' | 'cancel' = 'down',
  tag = 'div',
  active = false
) {
  const scope = document.createElement('div'),
    target = document.createElement(tag)

  scope.append(target)
  document.body.append(scope)
  const raw: RawInputEvent = {
    type: InputType.KEYBOARD,
    keys: [key],
    modifiers: {
      meta: false,
      ctrl: false,
      shift: false,
      alt: false,
      ...modifiers
    },
    pointer: DefaultPointerEventData,
    keyboard: {
      changedKey: key,
      phase,
      target,
      repeat: false,
      isComposing: false
    }
  }
  const combo = shortcutCombinations(scope, () => active)[
    key === 'Space' ? PAN_INPUT : SHORTCUT_INPUT
  ]?.[0]
  const accepted = combo?.keys.includes(key) && combo.callback?.(raw) !== false

  scope.remove()

  return accepted ? raw.detail?.command : undefined
}

it.each([
  ['Enter', {}, 'editSelected'],
  ['Escape', {}, 'escape'],
  ['0', {}, 'zoomReset'],
  ['=', {}, 'zoomIn'],
  ['-', {}, 'zoomOut'],
  ['1', { meta: true }, 'zoomFit'],
  ['1', { ctrl: true }, 'zoomFit'],
  ['1', { shift: true }, 'zoomFit'],
  ['2', { shift: true }, 'zoomSelection'],
  ['Y', { ctrl: true }, 'redo'],
  ['X', { meta: true }, 'cutToClipboard'],
  ['[', { meta: true, shift: true }, 'sendToBack'],
  [']', { ctrl: true, shift: true }, 'bringToFront']
] as const)(
  'admits %s %s as the matching action %s',
  (key, modifiers, action) => {
    expect(admit(key, modifiers)).toEqual({ type: 'action', action })
  }
)
it('delivers Space release/cancel and preserves text controls', () => {
  expect(admit('Space')).toEqual({ type: 'pan', active: true })
  expect(admit('Space', {}, 'up')).toEqual({ type: 'pan', active: false })
  expect(admit('Space', {}, 'cancel')).toEqual({ type: 'pan', active: false })
  for (const tag of ['input', 'textarea', 'select']) {
    expect(admit('Enter', {}, 'down', tag)).toBeUndefined()
  }
})
it('does not mistake unrelated modifier chords for drawing tools', () => {
  expect(admit('R', { shift: true })).toBeUndefined()
  expect(admit('R', { alt: true })).toBeUndefined()
})

it('captures active gesture cancellation before the shortcut Feature settles it', () => {
  expect(admit('Escape', {}, 'down', 'div', true)).toEqual({
    type: 'action',
    action: 'cancel'
  })
})

it('rejects extra modifiers on canvas zoom presets', () => {
  expect(admit('1', { ctrl: true, shift: true })).toBeUndefined()
  expect(admit('1', { meta: true, shift: true })).toBeUndefined()
  expect(admit('0', { shift: true })).toBeUndefined()
})
