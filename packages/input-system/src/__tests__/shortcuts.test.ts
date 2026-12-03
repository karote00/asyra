import { expect, it, vi } from 'vitest'
import { InputSystem } from '../input-system.js'
import { InputType } from '@asyra/utils'

function setup() {
  const input = new InputSystem()
  const target = document.createElement('canvas')

  document.body.append(target)
  input.switchWatchedElement(target, Symbol())
  const original = vi.fn()

  input.registry.register('tool', [
    { type: InputType.KEYBOARD, keys: ['R'], callback: original }
  ])

  function press(
    options: KeyboardEventInit = {},
    element: HTMLElement = target
  ) {
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      code: 'KeyR',
      ...options
    })

    element.dispatchEvent(event)
    element.dispatchEvent(
      new KeyboardEvent('keyup', { bubbles: true, code: event.code })
    )

    return event.defaultPrevented
  }

  return {
    input,
    keys: input.shortcuts.api,
    original,
    press,
    target,

    close() {
      input.resetRuntime()
      target.remove()
    }
  }
}

it('layers reversible shortcuts and isolates physical bindings by input owner', () => {
  const a = setup(),
    b = setup()

  try {
    const one = vi.fn(),
      two = vi.fn()
    const release = a.keys.unregisterShortcut('r')
    const remove = a.keys.registerShortcut('KeyR', one)

    expect(a.keys.hasShortcut('R')).toBe(true)
    expect(a.keys.getShortcut('r')).toBe(one)
    const restore = a.keys.overrideShortcut('r', two)

    a.press()
    b.press()
    expect(two).toHaveBeenCalledTimes(1)
    expect(one).not.toHaveBeenCalled()
    expect(a.original).not.toHaveBeenCalled()
    expect(b.original).toHaveBeenCalledTimes(1)
    remove()
    restore()
    expect(a.press()).toBe(false)
    release()
    a.press()
    expect(a.original).toHaveBeenCalledTimes(1)
    expect(
      a.keys.getShortcutBindings().some((entry) => entry.eventName === 'tool')
    ).toBe(true)
  } finally {
    a.close()
    b.close()
  }
})

it('handles batch conflicts atomically and ignores composition, repeat and text input', () => {
  const a = setup()
  const field = document.createElement('input')

  a.target.append(field)
  const run = vi.fn()

  try {
    a.keys.registerShortcuts({ 'Mod+KeyR': run, 'Shift+1': run })
    expect(() =>
      a.keys.registerShortcuts({ KeyB: run, 'Ctrl+R': run })
    ).toThrow()
    expect(a.keys.hasShortcut('KeyB')).toBe(false)
    a.press({ ctrlKey: true, isComposing: true })
    a.press({ ctrlKey: true, repeat: true })
    a.press({ ctrlKey: true }, field)
    expect(run).not.toHaveBeenCalled()
    expect(a.press({ ctrlKey: true })).toBe(true)
    a.press({ metaKey: true })
    a.press({ shiftKey: true, code: 'Digit1' })
    expect(run).toHaveBeenCalledTimes(3)
    const restore = a.keys.unregisterShortcuts(['Mod+R', 'Shift+1'])

    expect(a.press({ ctrlKey: true })).toBe(false)
    restore()
    expect(a.keys.getShortcuts().length).toBeGreaterThan(1)
    a.keys.clearShortcuts()
    expect(a.keys.getShortcuts()).toEqual([])
  } finally {
    a.close()
  }
})

it('releases only the original listener and drops retained commands on disposal', () => {
  const a = setup()
  const run = vi.fn(),
    watch = vi.fn(),
    other = vi.fn()

  try {
    const release = a.keys.onShortcut('R', watch)

    a.keys.onShortcut('R', other)
    expect(a.keys.offShortcut('KeyR', watch)).toBe(true)
    a.keys.onShortcut('KeyR', watch)
    release()
    a.keys.overrideShortcuts({ KeyR: run })
    a.press()
    expect(watch).toHaveBeenCalledTimes(1)
    expect(other).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledTimes(1)
    a.input.dispose()
    expect(a.keys.hasShortcut('KeyR')).toBe(false)
    expect(a.keys.offShortcut('KeyR', other)).toBe(false)
  } finally {
    a.close()
  }
})

it('uses the dispatch normalizer for semantic shortcut conflicts', () => {
  const input = new InputSystem()

  try {
    expect(input.shortcuts.chordKeys('Shift+Mod+Z')).toEqual(
      input.shortcuts.chordKeys('Mod+Shift+KeyZ')
    )
    expect(input.shortcuts.chordKeys('P')).toEqual(
      input.shortcuts.chordKeys('KeyP')
    )
    expect(() => input.shortcuts.chordKeys('Mod+Ctrl+Q')).toThrow()
  } finally {
    input.reset()
  }
})
