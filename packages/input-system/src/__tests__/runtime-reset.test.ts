import { afterEach, describe, expect, it, vi } from 'vitest'
import { InputType } from '@asyra/utils'
import { InputSystem } from '../input-system.js'
import keyMap from '../keymap.js'

const bind = (input: InputSystem) =>
  input.registry.register('command', [
    { type: InputType.KEYBOARD, keys: [keyMap.keys.KeyA], modifiers: [] }
  ])

const keyboardEvent = () =>
  ({
    code: 'KeyA',
    target: document.createElement('div'),
    preventDefault: vi.fn()
  }) as unknown as KeyboardEvent

const host = () => ({
  document: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
  addEventListener: vi.fn(),
  removeEventListener: vi.fn()
})

const expectPointerCleanup = (target: ReturnType<typeof host>) => {
  const added = target.addEventListener.mock.calls
  const removed = target.removeEventListener.mock.calls

  expect(added.map(([name]) => name).sort()).toEqual([
    'dblclick',
    'lostpointercapture',
    'mousedown',
    'mousemove',
    'mouseup',
    'pointercancel',
    'pointerdown',
    'pointermove',
    'pointerup',
    'wheel'
  ])
  expect(removed).toHaveLength(added.length)
  for (const [name, listener, options] of added) {
    const removal = removed.find(([key]) => key === name)

    expect(removal?.[1]).toBe(listener)
    expect(removal?.[2]).toEqual(options)
  }
}

describe('Input full runtime reset', () => {
  afterEach(() => vi.useRealTimers())

  it('suppresses explicit false before dispatch without blocking later or other input', () => {
    const input = new InputSystem(),
      browser = host()
    let accept = false

    input.registry.register('command', [
      {
        type: InputType.KEYBOARD,
        keys: [keyMap.keys.KeyA],
        modifiers: [],

        callback: () => (accept ? undefined : false)
      }
    ])
    const receive = vi.fn(),
      other = vi.fn()

    input.on('command', receive)
    input.registry.register('other', [
      { type: InputType.KEYBOARD, keys: [keyMap.keys.KeyA], modifiers: [] }
    ])
    input.on('other', other)
    input.attachBrowserHost(browser as unknown as Window)
    const keydown = browser.addEventListener.mock.calls.find(
      ([name]) => name === 'keydown'
    )?.[1] as EventListener

    try {
      keydown(keyboardEvent())
      expect(receive).not.toHaveBeenCalled()
      expect(other).toHaveBeenCalledOnce()
      accept = true
      keydown(keyboardEvent())
      expect(receive).toHaveBeenCalledOnce()
      expect(other).toHaveBeenCalledTimes(2)
    } finally {
      input.resetRuntime()
    }
  })

  it('removes all owned listeners, mappings and pending timers', () => {
    vi.useFakeTimers()
    const input = new InputSystem(),
      browser = host(),
      target = host()

    input.attachBrowserHost(
      browser as unknown as Window,
      target as unknown as HTMLElement
    )
    bind(input)
    const callback = browser.addEventListener.mock.calls.find(
      ([name]) => name === 'keydown'
    )?.[1] as EventListener

    callback(keyboardEvent())
    expect(vi.getTimerCount()).toBe(1)
    input.resetRuntime()
    expect(browser.removeEventListener).toHaveBeenCalledTimes(7)
    expectPointerCleanup(target)
    expect(input.registry.getEventNames()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    input.resetRuntime()
    expect(browser.removeEventListener).toHaveBeenCalledTimes(7)
    expectPointerCleanup(target)
  })

  it('ignores retained old browser callbacks after new mappings and listeners exist', () => {
    vi.useFakeTimers()
    const input = new InputSystem(),
      browser = host()

    input.attachBrowserHost(browser as unknown as Window)
    const old = browser.addEventListener.mock.calls.find(
      ([name]) => name === 'keydown'
    )?.[1] as EventListener

    input.resetRuntime()
    bind(input)
    const receive = vi.fn()

    input.on('command', receive)
    input.attachBrowserHost(browser as unknown as Window)
    old(keyboardEvent())
    expect(receive).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    const current = browser.addEventListener.mock.calls
      .filter(([name]) => name === 'keydown')
      .at(-1)?.[1] as EventListener

    current(keyboardEvent())
    expect(receive).toHaveBeenCalledOnce()
    input.resetRuntime()
  })

  it('attempts every listener removal and clears mappings even when removal fails', () => {
    const input = new InputSystem(),
      browser = host(),
      target = host()

    input.attachBrowserHost(
      browser as unknown as Window,
      target as unknown as HTMLElement
    )
    bind(input)
    target.removeEventListener.mockImplementationOnce(() => {
      throw new Error('detach failed')
    })
    expect(() => input.resetRuntime()).toThrow('detach failed')
    expectPointerCleanup(target)
    expect(browser.removeEventListener).toHaveBeenCalledTimes(7)
    expect(input.registry.getEventNames()).toEqual([])
  })

  it('does not clear another instance mappings', () => {
    const input = new InputSystem(),
      other = new InputSystem()

    bind(other)
    input.resetRuntime()
    expect(other.registry.hasEvent('command')).toBe(true)
    other.resetRuntime()
  })
})
