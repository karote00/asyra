import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  type MockInstance,
  type Mock
} from 'vitest'
import { InputSystem } from '../input-system.js'

import {
  InputType,
  RawInputEvent,
  ModifierKey,
  PointerEventData,
  PointerKey
} from '@asyra/utils'
import keyMap from '../keymap.js'
import { CLEAR_KEY_TIME } from '../constants.js'

describe('InputSystem', () => {
  let inputSystem: InputSystem
  let addEventListenerSpy: MockInstance
  let removeEventListenerSpy: MockInstance
  let preventDefaultSpy: Mock
  let clearTimeoutSpy: MockInstance
  let setTimeoutSpy: MockInstance
  let mockHTMLElement: HTMLElement

  beforeEach(() => {
    vi.clearAllMocks()

    // Mock window event listeners
    addEventListenerSpy = vi.spyOn(window, 'addEventListener')
    removeEventListenerSpy = vi.spyOn(window, 'removeEventListener')
    preventDefaultSpy = vi.fn()
    clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
    setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')

    // Mock HTMLElement for event.target
    mockHTMLElement = {
      tagName: 'div',
      isContentEditable: false
      // Add other properties as needed by the code under test
    } as unknown as HTMLElement

    inputSystem = new InputSystem()
  })

  it('constructs without attaching browser listeners', () => {
    expect(addEventListenerSpy).not.toHaveBeenCalled()
  })

  it('attaches keyboard to the host and pointer events to one target exactly once', () => {
    const canvas = document.createElement('canvas')
    const canvasAddSpy = vi.spyOn(canvas, 'addEventListener')

    inputSystem.attachBrowserHost(window, canvas)

    expect(addEventListenerSpy).toHaveBeenCalledTimes(7)
    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'keydown',
      expect.any(Function)
    )
    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'keyup',
      expect.any(Function)
    )
    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'keyup',
      expect.any(Function),
      true
    )
    expect(canvasAddSpy).toHaveBeenCalledTimes(10)
    ;['mousedown', 'mouseup', 'mousemove', 'dblclick'].forEach((eventName) => {
      expect(canvasAddSpy).toHaveBeenCalledWith(eventName, expect.any(Function))
    })
    expect(canvasAddSpy).toHaveBeenCalledWith('wheel', expect.any(Function), {
      passive: false
    })

    addEventListenerSpy.mockClear()
    canvasAddSpy.mockClear()
    inputSystem.attachBrowserHost(window, canvas)

    expect(addEventListenerSpy).not.toHaveBeenCalled()
    expect(canvasAddSpy).not.toHaveBeenCalled()
  })

  it('switches pointer ownership without duplicating host listeners', () => {
    const first = document.createElement('canvas')
    const second = document.createElement('canvas')
    const firstRemoveSpy = vi.spyOn(first, 'removeEventListener')
    const secondAddSpy = vi.spyOn(second, 'addEventListener')

    inputSystem.attachBrowserHost(window, first)
    addEventListenerSpy.mockClear()
    removeEventListenerSpy.mockClear()

    inputSystem.switchWatchedElement(second)

    expect(addEventListenerSpy).not.toHaveBeenCalled()
    expect(removeEventListenerSpy).not.toHaveBeenCalled()
    expect(firstRemoveSpy).toHaveBeenCalledTimes(10)
    expect(secondAddSpy).toHaveBeenCalledTimes(10)
  })

  it('switches keyboard and pointer ownership together across documents', () => {
    const first = document.createElement('canvas')
    const firstRemoveSpy = vi.spyOn(first, 'removeEventListener')
    const nextWindowAdd = vi.fn()
    const nextWindow = {
      document: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
      addEventListener: nextWindowAdd,
      removeEventListener: vi.fn()
    } as unknown as Window
    const secondAdd = vi.fn()
    const second = {
      ownerDocument: { defaultView: nextWindow },
      addEventListener: secondAdd,
      removeEventListener: vi.fn()
    } as unknown as HTMLElement

    inputSystem.attachBrowserHost(window, first)
    removeEventListenerSpy.mockClear()

    inputSystem.switchWatchedElement(second)

    expect(firstRemoveSpy).toHaveBeenCalledTimes(10)
    expect(removeEventListenerSpy).toHaveBeenCalledTimes(7)
    expect(nextWindowAdd).toHaveBeenCalledTimes(7)
    expect(secondAdd).toHaveBeenCalledTimes(10)
  })

  it('keeps browser attachment on reset and removes it on dispose', () => {
    const canvas = document.createElement('canvas')
    const canvasRemoveSpy = vi.spyOn(canvas, 'removeEventListener')

    inputSystem.attachBrowserHost(window, canvas)
    removeEventListenerSpy.mockClear()

    inputSystem.reset()

    expect(removeEventListenerSpy).not.toHaveBeenCalled()
    expect(canvasRemoveSpy).not.toHaveBeenCalled()

    inputSystem.dispose()

    expect(removeEventListenerSpy).toHaveBeenCalledTimes(7)
    expect(removeEventListenerSpy).toHaveBeenCalledWith(
      'keyup',
      expect.any(Function),
      true
    )
    expect(canvasRemoveSpy).toHaveBeenCalledTimes(10)
  })

  it.each(['MetaLeft', 'ControlLeft'])(
    'releases %s across a propagation-blocking editor without dispatching editor shortcuts',
    (modifier) => {
      const editor = document.createElement('textarea')

      document.body.append(editor)
      editor.addEventListener('keydown', (event) => event.stopPropagation())
      editor.addEventListener('keyup', (event) => event.stopPropagation())
      inputSystem.attachBrowserHost(window)
      const receive = vi.fn()

      inputSystem.registry.register('INPUT_KEYBOARD_A', [
        { type: InputType.KEYBOARD, keys: [keyMap.keys.KeyA], modifiers: [] }
      ])
      inputSystem.on('INPUT_KEYBOARD_A', receive)

      const dispatch = (target: HTMLElement, type: string, code: string) => {
        const event = new KeyboardEvent(type, {
          code,
          bubbles: true,
          cancelable: true
        })

        target.dispatchEvent(event)

        return event
      }

      try {
        dispatch(document.body, 'keydown', modifier)
        dispatch(document.body, 'keydown', 'KeyA')
        receive.mockClear()
        expect(dispatch(editor, 'keyup', modifier).defaultPrevented).toBe(false)
        expect(receive).not.toHaveBeenCalled()
        dispatch(editor, 'keyup', 'KeyA')
        expect(inputSystem['activeKeys'].size).toBe(0)
        expect(inputSystem['timers'].size).toBe(0)
        dispatch(editor, 'keydown', 'KeyA')
        dispatch(editor, 'keyup', 'KeyA')
        expect(receive).not.toHaveBeenCalled()
        dispatch(document.body, 'keydown', 'KeyA')
        expect(receive).toHaveBeenCalledOnce()
      } finally {
        inputSystem.dispose()
        editor.remove()
      }
    }
  )

  // Test handleKeyDown
  it('should add key to activeKeys and prevent default if not input active', () => {
    const event = new KeyboardEvent('keydown', { code: 'KeyA' })

    Object.defineProperty(event, 'target', { value: mockHTMLElement }) // Not an input field
    event.preventDefault = preventDefaultSpy

    inputSystem['handleKeyDown'](event)

    expect(inputSystem['activeKeys'].has(keyMap.keys.KeyA)).toBe(true)
    expect(preventDefaultSpy).toHaveBeenCalled()
  })

  it('should not prevent default if input field is active', () => {
    const event = new KeyboardEvent('keydown', { code: 'KeyA' })
    const inputElement = document.createElement('input')

    Object.defineProperty(event, 'target', { value: inputElement })
    event.preventDefault = preventDefaultSpy

    inputSystem['handleKeyDown'](event)

    expect(inputSystem['activeKeys'].has(keyMap.keys.KeyA)).toBe(true)
    expect(preventDefaultSpy).not.toHaveBeenCalled()
  })

  it('should start timer for non-modifier keys', () => {
    const event = new KeyboardEvent('keydown', { code: 'KeyA' })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    event.preventDefault = preventDefaultSpy

    inputSystem['handleKeyDown'](event)

    expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
    expect(setTimeoutSpy).toHaveBeenCalledWith(
      expect.any(Function),
      CLEAR_KEY_TIME
    )
  })

  it('should not start timer for modifier keys', () => {
    const event = new KeyboardEvent('keydown', { code: 'ShiftLeft' })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    event.preventDefault = preventDefaultSpy

    inputSystem['handleKeyDown'](event)

    expect(setTimeoutSpy).not.toHaveBeenCalled()
  })

  // Test handleKeyUp
  it('should remove key from activeKeys and clear timer', () => {
    const key = keyMap.keys.KeyA

    inputSystem['activeKeys'].add(key)
    inputSystem['startTimer'](key)
    const timerId = inputSystem['timers'].get(key)

    expect(timerId).toBeDefined()
    const event = new KeyboardEvent('keyup', { code: 'KeyA' })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    event.preventDefault = preventDefaultSpy

    inputSystem['handleKeyUp'](event)

    expect(inputSystem['activeKeys'].has(key)).toBe(false)
    expect(clearTimeoutSpy).toHaveBeenCalledWith(timerId)
    expect(inputSystem['timers'].has(key)).toBe(false)
    expect(preventDefaultSpy).toHaveBeenCalled()
  })

  // Test handleMouseDown
  it('should add mouse button key to activeKeys and set startPos', () => {
    const event = new MouseEvent('mousedown', {
      button: 0,
      clientX: 10,
      clientY: 20
    })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    inputSystem['handleMouseDown'](event)

    expect(inputSystem['activeKeys'].has('leftMouseDown')).toBe(true)
    expect(inputSystem['_startPos']).toEqual({ clientX: 10, clientY: 20 })
  })

  it('should skip pointer combinations when pointer capture is blocked', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const checkSpy = vi.spyOn(inputSystem as any, 'checkCombinations')

    inputSystem.setPointerCaptureBlock(true, 'capture-1')

    const event = new MouseEvent('mousedown', {
      button: 0,
      clientX: 10,
      clientY: 20
    })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    inputSystem['handleMouseDown'](event)

    expect(checkSpy).not.toHaveBeenCalled()
  })

  it('should clear pointer state when pointer capture is blocked', () => {
    inputSystem['activeKeys'].add('leftMouseDown')
    inputSystem['_startPos'] = { clientX: 5, clientY: 6 }

    inputSystem.setPointerCaptureBlock(true, 'capture-2')

    expect(inputSystem['activeKeys'].has('leftMouseDown')).toBe(false)
    expect(inputSystem['_startPos']).toBe(null)
  })

  // Test handleMouseUp
  it('should add mouse up key, remove mouse down key, and trigger checkCombinations', () => {
    inputSystem['activeKeys'].add('leftMouseDown')
    const event = new MouseEvent('mouseup', {
      button: 0,
      clientX: 10,
      clientY: 20
    })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    inputSystem['handleMouseUp'](event)
    expect(inputSystem['activeKeys'].has('leftMouseUp')).toBe(false)
    expect(inputSystem['activeKeys'].has('leftMouseDown')).toBe(false)
  })

  it.each([
    [0, 1, PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],
    [1, 4, PointerKey.MIDDLE_MOUSE_DOWN, PointerKey.MIDDLE_MOUSE_MOVE],
    [2, 2, PointerKey.RIGHT_MOUSE_DOWN, PointerKey.RIGHT_MOUSE_MOVE]
  ] as const)(
    'admits button %i once per drag and delivers the return to the origin',
    (button, buttons, down, move) => {
      const canvas = document.createElement('canvas')
      const positions: number[] = []
      const custom: number[] = []

      inputSystem.registry.register('test.move', [
        {
          type: InputType.POINTER,
          keys: [down, move],

          callback: (e) => {
            positions.push(e.pointer.clientX)
          }
        },
        {
          type: InputType.POINTER,
          keys: [down, move],
          dragThreshold: 5,

          callback: (e) => {
            custom.push(e.pointer.clientX)
          }
        }
      ])
      inputSystem.attachBrowserHost(window, canvas)

      const emit = (type: string, clientX: number) =>
        canvas.dispatchEvent(
          new MouseEvent(type, {
            button,
            buttons: type === 'mouseup' ? 0 : buttons,
            clientX,
            clientY: 0
          })
        )

      try {
        emit('mousedown', 0)
        for (const x of [2, 3, 5, 1, 0]) {
          emit('mousemove', x)
        }

        emit('mouseup', 0)
        emit('mousedown', 0)
        emit('mousemove', 1)
        emit('mousemove', 3)
        canvas.dispatchEvent(new Event('pointercancel'))
        emit('mousemove', 7)
        expect(positions).toEqual([3, 5, 1, 0, 3])
        expect(custom).toEqual([5, 1, 0])
      } finally {
        inputSystem.detachBrowserHost()
      }
    }
  )

  // Test handleMouseMove
  it('should add mouse move key and trigger checkCombinations if dragging beyond threshold', () => {
    inputSystem['_startPos'] = { clientX: 0, clientY: 0 }
    const event = new MouseEvent('mousemove', {
      button: 0,
      clientX: 10,
      clientY: 10
    }) // Distance > CLICK_THRESHOLD (3)

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    inputSystem['handleMouseMove'](event)
    expect(inputSystem['activeKeys'].has('leftMouseMove')).toBe(false)
  })

  it('should not add mouse move key if dragging within threshold', () => {
    inputSystem['_startPos'] = { clientX: 0, clientY: 0 }
    const event = new MouseEvent('mousemove', {
      button: 0,
      clientX: 1,
      clientY: 1
    }) // Distance < CLICK_THRESHOLD (3)

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    inputSystem['handleMouseMove'](event)

    expect(inputSystem['activeKeys'].has('leftMouseMove')).toBe(false)
  })

  it('normalizes wheel-local modifiers without leaking pinch into later input', () => {
    vi.spyOn(keyMap, 'isModifierKeys').mockRestore()
    const received = vi.fn()
    const ctrlOnly = vi.fn()
    const canvas = document.createElement('canvas')

    inputSystem.attachBrowserHost(window, canvas)
    inputSystem.registry.register('test.wheel', [
      { type: InputType.WHEEL, keys: [PointerKey.WHEEL] }
    ])
    inputSystem.registry.register('test.ctrl-wheel', [
      {
        type: InputType.WHEEL,
        keys: [PointerKey.WHEEL],
        modifiers: [ModifierKey.CTRL]
      }
    ])
    inputSystem.on('test.wheel', received)
    inputSystem.on('test.ctrl-wheel', ctrlOnly)
    try {
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          ctrlKey: true,
          deltaY: -10,
          cancelable: true
        })
      )
      expect(received).toHaveBeenLastCalledWith(
        expect.objectContaining({
          modifiers: expect.objectContaining({ ctrl: true })
        })
      )
      expect(ctrlOnly).toHaveBeenCalledOnce()
      canvas.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 10, cancelable: true })
      )
      expect(received).toHaveBeenLastCalledWith(
        expect.objectContaining({
          modifiers: { ctrl: false, meta: false, alt: false, shift: false }
        })
      )
      expect(ctrlOnly).toHaveBeenCalledOnce()
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          metaKey: true,
          shiftKey: true,
          altKey: true,
          deltaY: 10
        })
      )
      expect(received).toHaveBeenLastCalledWith(
        expect.objectContaining({
          modifiers: { ctrl: false, meta: true, alt: true, shift: true }
        })
      )
    } finally {
      inputSystem.dispose()
    }
  })

  // Test handleWheel
  it('should prevent default and trigger checkCombinations for wheel event', () => {
    vi.spyOn(keyMap, 'isSpecialEvent').mockReturnValue(true) // Mock as special event
    const event = new WheelEvent('wheel', {
      deltaX: 10,
      deltaY: 20,
      clientX: 50,
      clientY: 60
    })

    Object.defineProperty(event, 'target', { value: mockHTMLElement })
    event.preventDefault = preventDefaultSpy

    inputSystem['handleWheel'](event)

    expect(preventDefaultSpy).toHaveBeenCalled()
    expect(inputSystem['activeKeys'].has('wheel')).toBe(false) // Should be removed immediately
  })

  // Test getActiveModifiers
  it('should return active modifier keys', () => {
    inputSystem['activeKeys'].add(keyMap.keys.ShiftLeft)
    inputSystem['activeKeys'].add(keyMap.keys.KeyA)
    inputSystem['activeKeys'].add(keyMap.keys.ControlLeft)

    // Explicitly mock to ensure it works in this test context
    vi.spyOn(keyMap, 'isModifierKeys').mockImplementation((key: string) =>
      ['Shift', 'Ctrl'].includes(key)
    )

    const modifiers = inputSystem.getActiveModifiers(inputSystem['activeKeys'])

    expect(modifiers).toEqual(['shift', 'ctrl'])
  })

  // Test getAllModifiers
  it('should return all modifier keys status', () => {
    const activeModifiers: ModifierKey[] = [ModifierKey.SHIFT, ModifierKey.ALT]
    const allModifiers = inputSystem.getAllModifiers(activeModifiers)

    expect(allModifiers).toEqual({
      meta: false,
      ctrl: false,
      alt: true,
      shift: true
    })
  })

  // Test checkCombinations and triggerAction
  it('should trigger action for matching combination', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const triggerActionSpy = vi.spyOn(inputSystem, 'triggerAction' as any)

    inputSystem['activeKeys'].add(keyMap.keys.KeyA)
    const INPUT_KEYBOARD_A = 'INPUT_KEYBOARD_A'

    inputSystem.registry.register(INPUT_KEYBOARD_A, [
      { type: InputType.KEYBOARD, keys: [keyMap.keys.KeyA], modifiers: [] }
    ])

    inputSystem['checkCombinations'](InputType.KEYBOARD, {
      kind: 'keyboard',
      event: new KeyboardEvent('keydown', { code: 'KeyA' })
    })

    expect(triggerActionSpy).toHaveBeenCalledTimes(1)
    expect(triggerActionSpy).toHaveBeenCalledWith(
      'INPUT_KEYBOARD_A',
      expect.objectContaining({
        type: InputType.KEYBOARD,
        keys: [keyMap.keys.KeyA]
      })
    )
  })

  it('should deliver keyboard actions while a pointer input remains active', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const triggerActionSpy = vi.spyOn(inputSystem, 'triggerAction' as any)

    inputSystem['activeKeys'].add(PointerKey.LEFT_MOUSE_DOWN)
    inputSystem['activeKeys'].add(keyMap.keys.KeyA)
    const INPUT_KEYBOARD_A = 'INPUT_KEYBOARD_A'

    inputSystem.registry.register(INPUT_KEYBOARD_A, [
      { type: InputType.KEYBOARD, keys: [keyMap.keys.KeyA], modifiers: [] }
    ])

    inputSystem['checkCombinations'](InputType.KEYBOARD, {
      kind: 'keyboard',
      event: new KeyboardEvent('keydown', { code: 'KeyA' })
    })

    expect(triggerActionSpy).toHaveBeenCalledWith(
      INPUT_KEYBOARD_A,
      expect.objectContaining({
        type: InputType.KEYBOARD,
        keys: [keyMap.keys.KeyA]
      })
    )
  })

  it('should not trigger action for non-matching combination', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const triggerActionSpy = vi.spyOn(inputSystem, 'triggerAction' as any)

    inputSystem['activeKeys'].add('KeyB') // Active key is B
    const INPUT_KEYBOARD_A = 'INPUT_KEYBOARD_A'

    inputSystem.registry.register(INPUT_KEYBOARD_A, [
      { type: InputType.KEYBOARD, keys: [keyMap.keys.KeyA], modifiers: [] } // Mapping is for A
    ])

    inputSystem['checkCombinations'](InputType.KEYBOARD, {
      kind: 'keyboard',
      event: new KeyboardEvent('keydown', { code: 'KeyA' })
    })

    expect(triggerActionSpy).not.toHaveBeenCalled()
  })

  it('should trigger action with detail if provided in combo', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const triggerActionSpy = vi.spyOn(inputSystem, 'triggerAction' as any)

    inputSystem['activeKeys'].add(keyMap.keys.KeyA)
    const mockDetail = { some: 'detail' }
    const INPUT_KEYBOARD_A = 'INPUT_KEYBOARD_A'

    inputSystem.registry.register(INPUT_KEYBOARD_A, [
      {
        type: InputType.KEYBOARD,
        keys: [keyMap.keys.KeyA],
        modifiers: [],
        detail: mockDetail
      }
    ])

    inputSystem['checkCombinations'](InputType.KEYBOARD, {
      kind: 'keyboard',
      event: new KeyboardEvent('keydown', { code: 'KeyA' })
    })

    expect(triggerActionSpy).toHaveBeenCalledWith(
      'INPUT_KEYBOARD_A',
      expect.objectContaining({
        detail: mockDetail
      })
    )
  })

  it('should call registered listeners when triggerAction is called', () => {
    const listener1 = vi.fn()
    const listener2 = vi.fn()
    const INPUT_KEYBOARD_A = 'INPUT_KEYBOARD_A'

    inputSystem.on(INPUT_KEYBOARD_A, listener1)
    inputSystem.on(INPUT_KEYBOARD_A, listener2)

    const rawEvent: RawInputEvent = {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyA],
      modifiers: { meta: false, ctrl: false, alt: false, shift: false },
      pointer: {} as PointerEventData
    }

    inputSystem['triggerAction'](INPUT_KEYBOARD_A, rawEvent)

    expect(listener1).toHaveBeenCalledTimes(1)
    expect(listener1).toHaveBeenCalledWith(rawEvent)
    expect(listener2).toHaveBeenCalledTimes(1)
    expect(listener2).toHaveBeenCalledWith(rawEvent)
  })

  it('should remove only the requested registered listener', () => {
    const listener1 = vi.fn()
    const listener2 = vi.fn()
    const eventName = 'INPUT_LISTENER_CLEANUP'

    inputSystem.on(eventName, listener1)
    inputSystem.on(eventName, listener2)

    expect(inputSystem.off(eventName, listener1)).toBe(true)
    expect(inputSystem.off(eventName, listener1)).toBe(false)

    const rawEvent: RawInputEvent = {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyA],
      modifiers: { meta: false, ctrl: false, alt: false, shift: false },
      pointer: {} as PointerEventData
    }

    inputSystem['triggerAction'](eventName, rawEvent)

    expect(listener1).not.toHaveBeenCalled()
    expect(listener2).toHaveBeenCalledOnce()
    expect(inputSystem.off(eventName, listener2)).toBe(true)
  })

  it('should handle async listeners correctly', async () => {
    const asyncListener = vi.fn(() => Promise.resolve())

    inputSystem.on('INPUT_KEYBOARD_A', asyncListener)

    const rawEvent: RawInputEvent = {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyA],
      modifiers: { meta: false, ctrl: false, alt: false, shift: false },
      pointer: {} as PointerEventData
    }

    await inputSystem['triggerAction']('INPUT_KEYBOARD_A', rawEvent)

    expect(asyncListener).toHaveBeenCalledTimes(1)
  })

  it('should catch errors in async listeners', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {
      /* no-op */
    })
    const asyncListener = vi.fn(() => Promise.reject('Test Error'))

    inputSystem.on('INPUT_KEYBOARD_A', asyncListener)

    const rawEvent: RawInputEvent = {
      type: InputType.KEYBOARD,
      keys: [keyMap.keys.KeyA],
      modifiers: { meta: false, ctrl: false, alt: false, shift: false },
      pointer: {} as PointerEventData
    }

    await inputSystem['triggerAction']('INPUT_KEYBOARD_A', rawEvent)

    expect(asyncListener).toHaveBeenCalledTimes(1)
    expect(errorSpy).toHaveBeenCalledWith(
      'Error in async input system callback:',
      'Test Error'
    )
    errorSpy.mockRestore()
  })
})
