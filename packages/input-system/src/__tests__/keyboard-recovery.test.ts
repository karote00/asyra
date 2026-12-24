import { afterEach, expect, it, vi } from 'vitest'
import { InputType, PointerKey } from '@asyra/utils'
import { InputSystem } from '../input-system'

const systems: InputSystem[] = []

afterEach(() => {
  systems.splice(0).forEach((system) => system.dispose())
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function setup() {
  const system = new InputSystem()

  systems.push(system)
  const keyboard = vi.fn()
  const pointer = vi.fn()

  system.registry.registerKeyCombinations({
    tool: [{ type: InputType.KEYBOARD, keys: ['R'], callback: keyboard }],
    select: [
      {
        type: InputType.POINTER,
        keys: [PointerKey.LEFT_MOUSE_DOWN],
        callback: pointer
      }
    ]
  })
  system.attachBrowserHost(window)

  return { system, keyboard, pointer }
}

function key(type: string, code: string, options: KeyboardEventInit = {}) {
  window.dispatchEvent(new KeyboardEvent(type, { code, ...options }))
}

it.each(['blur', 'focus', 'focusin', 'compositionstart', 'hidden', 'detach'])(
  'clears interrupted ordinary chords and their timers on %s',
  (transition) => {
    vi.useFakeTimers()
    const { system, keyboard, pointer } = setup()

    key('keydown', 'ShiftLeft', { shiftKey: true })
    key('keydown', 'Digit4', { shiftKey: true })
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    if (transition === 'hidden') {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
    } else if (transition === 'detach') {
      system.detachBrowserHost()
      system.attachBrowserHost(window)
    } else {
      window.dispatchEvent(new Event(transition))
    }

    expect(vi.getTimerCount()).toBe(0)
    key('keydown', 'KeyR')
    expect(keyboard).toHaveBeenCalledTimes(1)
    const down = new MouseEvent('mousedown')

    window.dispatchEvent(down)
    expect(pointer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        modifiers: { shift: false, ctrl: false, alt: false, meta: false }
      }),
      down.target
    )
  }
)

it('reconciles modifier state from native pointer flags after an intercepted release', () => {
  const { pointer } = setup()

  for (const [code, flag] of [
    ['ShiftLeft', 'shiftKey'],
    ['ControlLeft', 'ctrlKey'],
    ['AltLeft', 'altKey'],
    ['MetaLeft', 'metaKey']
  ]) {
    key('keydown', code, { [flag]: true })
    const down = new MouseEvent('mousedown')

    window.dispatchEvent(down)
    expect(pointer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        modifiers: { shift: false, ctrl: false, alt: false, meta: false }
      }),
      down.target
    )
    window.dispatchEvent(new MouseEvent('mouseup'))
  }

  const down = new MouseEvent('mousedown', { shiftKey: true, detail: 2 })

  window.dispatchEvent(down)
  expect(pointer).toHaveBeenLastCalledWith(
    expect.objectContaining({
      modifiers: expect.objectContaining({ shift: true }),
      pointer: expect.objectContaining({ clickCount: 2 })
    }),
    down.target
  )
})

it.each(['keyboard', 'pointer'])(
  'recovers swallowed Command chord keyups on the next %s event',
  (input) => {
    const { keyboard } = setup()

    key('keydown', 'MetaLeft', { metaKey: true })
    key('keydown', 'ShiftLeft', { metaKey: true, shiftKey: true })
    key('keydown', 'Digit4', { metaKey: true, shiftKey: true })
    if (input === 'pointer') {
      window.dispatchEvent(new MouseEvent('mousemove'))
    }

    key('keydown', 'KeyR')
    expect(keyboard).toHaveBeenCalledTimes(1)
    expect(keyboard).toHaveBeenLastCalledWith(
      expect.objectContaining({
        modifiers: { shift: false, ctrl: false, alt: false, meta: false }
      })
    )
  }
)

it('does not carry interrupted modifiers into wheel navigation or latch pinch Control', () => {
  const { system, pointer } = setup()
  const wheel = vi.fn()

  system.registry.register('wheel', [
    { type: InputType.WHEEL, keys: [PointerKey.WHEEL], callback: wheel }
  ])
  key('keydown', 'ShiftLeft', { shiftKey: true })
  window.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -10 }))
  expect(wheel).toHaveBeenLastCalledWith(
    expect.objectContaining({
      modifiers: { shift: false, ctrl: true, alt: false, meta: false }
    })
  )
  const down = new MouseEvent('mousedown')

  window.dispatchEvent(down)
  expect(pointer).toHaveBeenLastCalledWith(
    expect.objectContaining({
      modifiers: { shift: false, ctrl: false, alt: false, meta: false }
    }),
    down.target
  )
})

it('routes keys only to the watched shadow workspace and leaves host input alone', () => {
  const a = setup(),
    b = setup()
  const hosts = [a, b].map(({ system }) => {
    const host = document.body.appendChild(document.createElement('div'))
    const root = host.attachShadow({ mode: 'open' })
    const canvas = root.appendChild(document.createElement('canvas'))

    system.switchWatchedElement(canvas)

    return { host, canvas }
  })

  try {
    const press = (target: Element) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', {
          code: 'KeyR',
          bubbles: true,
          composed: true
        })
      )

    press(document.body)
    expect(a.keyboard).not.toHaveBeenCalled()
    press(hosts[0].canvas)
    expect(a.keyboard).toHaveBeenCalledTimes(1)
    expect(b.keyboard).not.toHaveBeenCalled()
  } finally {
    hosts.forEach(({ host }) => host.remove())
  }
})
