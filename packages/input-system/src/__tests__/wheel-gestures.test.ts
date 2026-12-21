import { afterEach, expect, it, vi } from 'vitest'
import { GestureKey, InputType, ModifierKey, PointerKey } from '@asyra/utils'
import {
  InputSystem,
  type InputEventCombo,
  type GestureRule
} from '../index.js'

function swipe(rule: GestureRule = {}): InputEventCombo {
  return {
    type: InputType.GESTURE,
    keys: [GestureKey.SWIPE],
    gesture: { device: 'wheel', direction: 'left', ...rule }
  }
}

const continuous: InputEventCombo = {
  type: InputType.WHEEL,
  keys: [PointerKey.WHEEL]
}
const systems: InputSystem[] = []

function setup(...rules: InputEventCombo[]) {
  const input = new InputSystem()
  const target = document.createElement('div')
  const received = vi.fn()

  systems.push(input)
  document.body.append(target)
  target.style.touchAction = 'pan-y'
  input.switchWatchedElement(target, Symbol())
  input.configureGestures({ wheelDefault: 'handled' })
  input.registry.register('operation', rules)
  input.on('operation', received)

  function send(
    deltaX: number,
    deltaY = 0,
    extra: WheelEventInit = {},
    origin = target
  ) {
    const event = new WheelEvent('wheel', {
      deltaX,
      deltaY,
      clientX: 8,
      clientY: 12,
      bubbles: true,
      cancelable: true,
      ...extra
    })

    origin.dispatchEvent(event)

    return event.defaultPrevented
  }

  return { input, target, received, send }
}

afterEach(() => {
  systems.splice(0).forEach((input) => input.dispose())
  document.body.replaceChildren()
  vi.useRealTimers()
})

it('recognizes one swipe per burst with total content displacement and no inferred contacts', () => {
  vi.useFakeTimers()
  const { received, send, target } = setup(
    swipe(),
    swipe({ direction: 'right' })
  )

  expect(target.style.touchAction).toBe('pan-y')
  expect(send(18, 1)).toBe(true)
  expect(received).not.toHaveBeenCalled()
  expect(send(30, 2)).toBe(true)
  expect(received).toHaveBeenCalledWith(
    expect.objectContaining({
      type: InputType.GESTURE,
      keys: [GestureKey.SWIPE],
      gesture: expect.objectContaining({
        device: 'wheel',
        phase: 'trigger',
        direction: 'left',
        contacts: 0
      }),
      pointer: expect.objectContaining({
        clientX: 8,
        clientY: 12,
        deltaX: -48,
        deltaY: -3
      })
    })
  )
  for (const delta of [65, 40, 5, -60]) {
    vi.advanceTimersByTime(100)
    expect(send(delta)).toBe(true)
  }

  expect(received).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(201)
  send(-50)
  expect(received).toHaveBeenCalledTimes(2)
  expect(received.mock.lastCall?.[0].gesture.direction).toBe('right')
})

it('leaves unbound input, zoom, controls and non-pixel scrolling to the browser', () => {
  const { send, received, target } = setup(swipe())
  const control = document.createElement('input')

  target.append(control)
  expect(send(20, 90)).toBe(false)
  expect(send(60, 58)).toBe(false)
  expect(send(-70)).toBe(false)
  expect(send(75, 0, { ctrlKey: true })).toBe(false)
  expect(send(75, 0, { shiftKey: true })).toBe(false)
  expect(send(75, 0, { deltaMode: 1 })).toBe(false)
  expect(send(75, 0, {}, control)).toBe(false)
  expect(received).not.toHaveBeenCalled()
  expect(setup().send(10, 20)).toBe(false)
  expect(
    setup({ type: InputType.GESTURE, keys: [GestureKey.SWIPE] }).send(70)
  ).toBe(false)
})

it('keeps continuous wheel independent and falls back when a gesture declines', () => {
  const { input, received, send } = setup(continuous)
  const discrete = vi.fn()

  input.on('discrete', discrete)
  input.registry.register('discrete', [swipe()])
  expect(send(1, 65)).toBe(true)
  expect(send(62, 0, { ctrlKey: true })).toBe(true)
  expect(send(60)).toBe(true)
  expect(discrete).toHaveBeenCalledOnce()
  expect(received).toHaveBeenCalledTimes(2)
  input.registry.setGestureBindings('discrete', [
    {
      ...swipe(),

      callback: () => false
    }
  ])
  expect(send(59)).toBe(true)
  expect(received.mock.lastCall?.[0].pointer.deltaX).toBe(59)
  input.registry.unregister('operation')
  expect(send(70)).toBe(false)
})

it('honors modifiers, priority, veto, exclusivity, and detail on vertical mappings', () => {
  const accepted = vi.fn()
  const rule = {
    ...swipe({ direction: 'down', priority: 2, exclusive: true }),
    modifiers: [ModifierKey.ALT]
  }
  const { input, received, send } = setup(rule)

  input.registry.register('first', [
    {
      ...rule,
      gesture: { ...rule.gesture, priority: 4 },

      callback: () => false
    }
  ])
  input.registry.register('second', [
    {
      ...rule,
      gesture: { ...rule.gesture, priority: 3 },
      detail: { action: 'next' }
    }
  ])
  input.on('second', accepted)
  expect(send(0, -60)).toBe(false)
  expect(send(0, -60, { altKey: true })).toBe(true)
  expect(received).not.toHaveBeenCalled()
  expect(accepted.mock.lastCall?.[0]).toMatchObject({
    detail: { action: 'next' },
    modifiers: { alt: true },
    gesture: { direction: 'down' }
  })
})

it('resets partial travel on reversal, interruption, rebinding and host changes', () => {
  const { input, received, send, target } = setup(
    swipe(),
    swipe({ direction: 'right' })
  )

  send(30)
  send(-30)
  send(30)
  window.dispatchEvent(new Event('blur'))
  send(30)
  input.setPointerCaptureBlock(true)
  expect(send(70)).toBe(false)
  input.setPointerCaptureBlock(false)
  send(30)
  input.registry.setGestureBindings('operation', [])
  expect(send(70)).toBe(false)
  input.registry.setGestureBindings('operation')
  send(30)
  input.detachBrowserHost()
  input.switchWatchedElement(target, Symbol())
  input.configureGestures({ wheelDefault: 'handled' })
  send(30)
  expect(received).not.toHaveBeenCalled()
  input.configureGestures({
    wheelDefault: 'handled',
    swipeDistance: 60,
    wheelIdleMs: 50
  })
  send(45)
  expect(received).not.toHaveBeenCalled()
  send(15)
  expect(received).toHaveBeenCalledOnce()
})

it('rejects impossible wheel rules atomically', () => {
  const { input, send } = setup(swipe())

  for (const rule of [
    swipe({ contacts: 2 }),
    { ...swipe(), keys: [GestureKey.TAP] }
  ]) {
    expect(() =>
      input.registry.setGestureBindings('operation', [rule])
    ).toThrow(TypeError)
  }

  expect(() => input.configureGestures({ wheelIdleMs: 0 })).toThrow(RangeError)
  expect(send(60)).toBe(true)
})

it('keeps nested surfaces separate and respects prior browser cancellation', () => {
  const outer = setup(swipe(), continuous)
  const inner = setup(swipe({ direction: 'right' }))

  outer.target.append(inner.target)
  expect(inner.send(70)).toBe(false)
  inner.target.addEventListener('wheel', (event) => event.preventDefault(), {
    capture: true,
    once: true
  })
  inner.send(-70)
  expect(inner.received).not.toHaveBeenCalled()
  expect(inner.send(-70)).toBe(true)
  expect(inner.received).toHaveBeenCalledOnce()
  expect(outer.received).not.toHaveBeenCalled()
  expect(outer.send(70)).toBe(true)
  expect(outer.received).toHaveBeenCalledOnce()
})

it('keeps raw deltas on the continuous path and releases scrolling after removal', () => {
  const { input, send, received } = setup(continuous)

  expect(send(2, 3, { deltaMode: 1, ctrlKey: true })).toBe(true)
  expect(received.mock.lastCall?.[0]).toMatchObject({
    type: InputType.WHEEL,
    keys: [PointerKey.WHEEL],
    pointer: { deltaX: 2, deltaY: 3 },
    modifiers: { ctrl: true }
  })
  input.registry.unregister('operation')
  expect(send(2, 3)).toBe(false)
})

it('interrupts pending travel on diagonal scrolling and honors an instance idle interval', () => {
  vi.useFakeTimers()
  const { input, send, received } = setup(swipe())

  input.configureGestures({ wheelDefault: 'handled', wheelIdleMs: 80 })
  send(30)
  expect(send(20, 20)).toBe(false)
  send(30)
  vi.advanceTimersByTime(81)
  send(30)
  expect(received).not.toHaveBeenCalled()
  send(18)
  expect(received).toHaveBeenCalledOnce()
  const signal = received.mock.lastCall?.[0].pointer.signal

  input.registry.unregister('operation')
  expect(signal.aborted).toBe(true)
})

it('captures unmatched and vetoed wheel input by default, including after removal', () => {
  const { input, send, received } = setup()

  input.configureGestures()
  expect(send(70)).toBe(true)
  input.registry.register('zoom', [
    {
      ...continuous,

      callback: () => false
    }
  ])
  input.on('zoom', received)
  expect(send(0, -30, { metaKey: true })).toBe(true)
  expect(received).not.toHaveBeenCalled()
  input.configureGestures({ wheelDefault: 'handled' })
  expect(send(0, -30, { metaKey: true })).toBe(false)
  input.registry.unregister('zoom')
  input.configureGestures({ swipeDistance: 25 })
  expect(send(0, -30)).toBe(true)
})
