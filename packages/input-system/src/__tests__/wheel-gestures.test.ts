import { afterEach, expect, it, vi } from 'vitest'
import { GestureKey, InputType, ModifierKey, PointerKey } from '@asyra/utils'
import { InputSystem, type InputEventCombo } from '../index.js'

function swipe(key: GestureKey = GestureKey.SWIPE_LEFT): InputEventCombo {
  return { type: InputType.GESTURE, keys: [key] }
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
  input.configureGestures({
    wheelDefault: 'handled',
    wheelSwipe: 'normal',
    pointerDevices: []
  })
  input.registry.register('operation', rules)
  input.on('operation', received)

  function send(
    deltaX: number,
    deltaY = 0,
    extra: WheelEventInit & { momentum?: boolean } = {},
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

    if ('momentum' in extra) {
      Object.defineProperty(event, 'momentum', { value: extra.momentum })
    }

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
    swipe(GestureKey.SWIPE_RIGHT)
  )

  expect(target.style.touchAction).toBe('pan-y')
  expect(send(18, 1)).toBe(true)
  expect(received).not.toHaveBeenCalled()
  expect(send(30, 2)).toBe(true)
  expect(received).toHaveBeenCalledWith(
    expect.objectContaining({
      type: InputType.GESTURE,
      keys: [GestureKey.SWIPE_LEFT],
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
    setup({ type: InputType.GESTURE, keys: [GestureKey.TAP] }).send(70)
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

it('applies normal modifiers, veto, registration order and detail on vertical mappings', () => {
  const accepted = vi.fn()
  const rule = { ...swipe(GestureKey.SWIPE_DOWN), modifiers: [ModifierKey.ALT] }
  const { input, received, send } = setup({
    ...rule,

    callback: () => false
  })

  input.configureGestures({
    wheelDefault: 'handled',
    wheelSwipe: 'normal',
    wheelSwipeModifiers: [ModifierKey.ALT]
  })
  input.registry.register('second', [{ ...rule, detail: { action: 'next' } }])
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
    swipe(GestureKey.SWIPE_RIGHT)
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
  input.configureGestures({
    wheelDefault: 'handled',
    wheelSwipe: 'normal',
    pointerDevices: []
  })
  send(30)
  expect(received).not.toHaveBeenCalled()
  input.configureGestures({
    wheelSwipe: 'normal',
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

  expect(() =>
    input.configureGestures({ wheelSwipe: 'invalid' as 'normal' })
  ).toThrow(RangeError)
  expect(() =>
    input.configureGestures({ wheelSwipeModifiers: ['unknown' as ModifierKey] })
  ).toThrow(RangeError)
  expect(() =>
    input.configureGestures({ pointerDevices: ['wheel' as 'touch'] })
  ).toThrow(RangeError)
  expect(() => input.configureGestures({ wheelIdleMs: 0 })).toThrow(RangeError)
  expect(send(60)).toBe(true)
})

it('keeps nested surfaces separate and respects prior browser cancellation', () => {
  const outer = setup(swipe(), continuous)
  const inner = setup(swipe(GestureKey.SWIPE_RIGHT))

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

  input.configureGestures({
    wheelSwipe: 'normal',
    wheelDefault: 'handled',
    wheelIdleMs: 80
  })
  send(30)
  expect(send(20, 20)).toBe(false)
  send(30)
  vi.advanceTimersByTime(81)
  send(30)
  expect(received).not.toHaveBeenCalled()
  send(18)
  expect(received).toHaveBeenCalledOnce()
  expect(received.mock.lastCall?.[0].pointer.signal).toBeUndefined()

  input.registry.unregister('operation')
  expect(send(65)).toBe(false)
  expect(received).toHaveBeenCalledOnce()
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
  input.configureGestures({
    wheelDefault: 'handled',
    wheelSwipe: 'normal',
    pointerDevices: []
  })
  expect(send(0, -30, { metaKey: true })).toBe(false)
  input.registry.unregister('zoom')
  input.configureGestures({ swipeDistance: 25 })
  expect(send(0, -30)).toBe(true)
})

it('recognizes repeated strokes at one pointer location before the previous tail becomes idle', () => {
  vi.useFakeTimers()
  const { input, received, send } = setup({
    type: InputType.GESTURE,
    keys: [GestureKey.SWIPE_LEFT]
  })

  input.configureGestures({ wheelSwipe: 'normal', wheelDefault: 'handled' })
  for (let i = 1; i <= 5; i++) {
    for (const delta of [4, 15, 36, 45, 31, 16, 8, 4, 2, 1]) {
      vi.advanceTimersByTime(16)
      expect(send(delta)).toBe(true)
    }

    expect(received).toHaveBeenCalledTimes(i)
    expect(received.mock.lastCall?.[0].pointer.deltaX).toBe(-55)
  }
})

it('counts only fresh travel after a tail, even when the next stroke changes direction', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe(), swipe(GestureKey.SWIPE_RIGHT))

  for (const delta of [70, 40, 12, 6, 3, 2, 1, -3, -15, -24]) {
    vi.advanceTimersByTime(11)
    send(delta)
  }

  expect(received).toHaveBeenCalledOnce()
  send(-6)
  expect(received).toHaveBeenCalledTimes(2)
  expect(received.mock.lastCall?.[0].gesture.direction).toBe('right')
  expect(received.mock.lastCall?.[0].pointer.deltaX).toBe(48)
})

it('keeps continuous motion and uneven momentum together and accepts a fresh impulse', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe())

  for (const delta of [
    60, 58, 48, 60, 38, 40, 21, 19, 22, 16, 15, 14, 13, 12, 10, 7, 5, 4, 4, 5,
    3, 2, 1
  ]) {
    vi.advanceTimersByTime(16)
    send(delta)
  }

  expect(received).toHaveBeenCalledOnce()
  expect(received.mock.lastCall?.[0].pointer.signal).toBeUndefined()

  send(69)
  expect(received).toHaveBeenCalledTimes(2)
  expect(received.mock.lastCall?.[0].pointer.deltaX).toBe(-69)
  expect(received.mock.lastCall?.[0].pointer.signal).toBeUndefined()
})

it('does not turn a long noisy tail into a second swipe', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe())

  for (const delta of [98, 63, 21, 9, 4, 3, 2, 1]) {
    vi.advanceTimersByTime(12)
    send(delta)
  }

  for (let i = 0; i < 42; i++) {
    vi.advanceTimersByTime(10)
    expect(send(i % 2 ? 1 : 2)).toBe(true)
  }

  expect(received).toHaveBeenCalledOnce()
  for (const delta of [90, 63, 45, 20, 102]) {
    vi.advanceTimersByTime(12)
    send(delta)
  }

  expect(received).toHaveBeenCalledTimes(3)
})

it('uses reported inertia as a release and admits the very next direct sample', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe(), swipe(GestureKey.SWIPE_RIGHT))

  const direct = (x: number) => send(x, 0, { momentum: false })

  const inertia = (x: number) => send(x, 0, { momentum: true })

  expect(inertia(80)).toBe(false)
  for (let i = 1; i <= 5; i++) {
    const sign = i % 2 ? 1 : -1

    direct(3 * sign)
    expect(received).toHaveBeenCalledTimes(i - 1)
    direct(45 * sign)
    expect(received.mock.lastCall?.[0].pointer.deltaX).toBe(-48 * sign)
    // A change in speed alone is not a release on a source reporting inertia.
    for (const dx of [36, 14, 3, 1, 65]) {
      direct(dx * sign)
    }

    expect(inertia(80 * sign)).toBe(true)
    expect(inertia(120 * sign)).toBe(true)
    expect(received).toHaveBeenCalledTimes(i)
  }
})

it('never uses an inertial sample to complete partial travel or start a new action', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe())

  send(36, 0, { momentum: false })
  expect(send(84, 0, { momentum: true })).toBe(true)
  send(20, 0, { momentum: false })
  expect(received).not.toHaveBeenCalled()
  send(28, 0, { momentum: false })
  expect(received).toHaveBeenCalledOnce()
  vi.advanceTimersByTime(201)
  send(100, 0, { momentum: true })
  expect(received).toHaveBeenCalledOnce()
})

it('separates direct scroll packets with no inertia when the stream stops briefly', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe())

  for (let i = 1; i <= 5; i++) {
    for (const x of [8, 44, 35, 35, 25]) {
      vi.advanceTimersByTime(14)
      send(x, 0, { momentum: false })
    }

    expect(received).toHaveBeenCalledTimes(i)
    vi.advanceTimersByTime(90)
  }
})

it('does not repeat an action on slower direct samples separated by a short pause', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe())

  for (const [gap, delta] of [
    [0, 73],
    [83, 54],
    [105, 49],
    [96, 39],
    [86, 24],
    [96, 8],
    [15, 6],
    [16, 4]
  ]) {
    vi.advanceTimersByTime(gap)
    expect(send(delta, 0, { momentum: false })).toBe(true)
  }

  expect(received).toHaveBeenCalledOnce()
})

it('does not count a large drop followed by further decay as a new stroke', () => {
  vi.useFakeTimers()
  const { received, send } = setup(swipe())

  send(92, 0, { momentum: false })
  vi.advanceTimersByTime(95)
  for (const delta of [36, 28, 22, 14, 6, 3, 1]) {
    vi.advanceTimersByTime(12)
    send(delta, 0, { momentum: false })
  }

  expect(received).toHaveBeenCalledOnce()
})

it('keeps pending wheel travel through unrelated registrations', () => {
  const { input, send, received } = setup(swipe())

  send(30)
  input.registry.register('tap', [
    { type: InputType.GESTURE, keys: [GestureKey.TAP] }
  ])
  send(20)
  expect(received).toHaveBeenCalledOnce()
  expect(received.mock.lastCall?.[0].pointer.deltaX).toBe(-50)
})
