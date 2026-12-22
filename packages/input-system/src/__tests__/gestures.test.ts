import { expect, it, vi } from 'vitest'
import { GestureKey, InputType, ModifierKey } from '@asyra/utils'
import type { InputEventCombo } from '../index.js'
import { dragPhases, rule, setup } from './gesture-fixture.js'

const { TAP, DRAG, PAN, PINCH, ROTATE, SWIPE_LEFT, LONG_PRESS } = GestureKey

it('delivers a tap or the whole drag, retains the press point and samples release', () => {
  const { send, seen } = setup(rule(TAP), ...dragPhases())

  send('pointerdown', 1)
  send('pointermove', 1, 7)
  send('pointerup', 1, 7)
  send('pointerdown', 1)
  send('pointermove', 1, 9)
  send('pointerup', 1, 10)
  expect(
    seen.map(({ keys, gesture, pointer }) => [
      keys[0],
      gesture?.phase,
      pointer.clientX
    ])
  ).toEqual([
    [TAP, 'trigger', 5],
    [GestureKey.DRAG_START, 'start', 5],
    [DRAG, 'update', 9],
    [DRAG, 'update', 10],
    [GestureKey.DRAG_END, 'end', 10]
  ])
})

it('does not admit a tap or drag before a second contact and supports simultaneous transforms', () => {
  const { send, seen } = setup(
    rule(TAP),
    ...dragPhases(),
    rule(PAN, PINCH, ROTATE)
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 10, 0)
  send('pointermove', 2, 0, 20)
  send('pointerup', 2, 0, 20)
  send('pointermove', 1, 80, 80)
  send('pointerup', 1, 80, 80)
  expect(seen.map((raw) => raw.keys)).toEqual([[PAN, PINCH, ROTATE]])
  expect(seen[0].pointer).toMatchObject({
    clientX: 0,
    clientY: 10,
    deltaX: -5,
    deltaY: 10
  })
  expect(seen[0].gesture).toMatchObject({ contacts: 2, scale: 2 })
  expect(seen[0].gesture?.rotation).toBeCloseTo(Math.PI / 2)
})

it('takes the shortest angle through the branch cut and avoids zero-distance ratios', () => {
  const { send, seen } = setup(
    rule(PAN, ROTATE),
    rule(PAN, PINCH),
    rule(PAN, PINCH, ROTATE)
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, -100, 2)
  send('pointermove', 2, -100, -2)
  expect(seen[0].gesture?.rotation).toBeCloseTo(0.04)
  send('pointermove', 2, 0, 0)
  send('pointermove', 2, 5, 0)
  expect(seen).toHaveLength(1)
})

it('uses configured duration and travel, releases timers, and suppresses tap after long press', () => {
  vi.useFakeTimers()
  const { input, send, seen } = setup(
    rule(TAP),
    rule(LONG_PRESS),
    rule(SWIPE_LEFT)
  )

  input.configureGestures({ longPressMs: 250, threshold: 5, swipeDistance: 25 })
  send('pointerdown', 1)
  vi.advanceTimersByTime(249)
  expect(seen).toHaveLength(0)
  vi.advanceTimersByTime(1)
  send('pointerup', 1)
  send('pointerdown', 1)
  send('pointermove', 1, 35)
  send('pointerup', 1, 35)
  send('pointerdown', 1, 60)
  send('pointerup', 1, 35)
  send('pointerdown', 1)
  window.dispatchEvent(new Event('blur'))
  vi.advanceTimersByTime(500)
  expect(seen.map((raw) => raw.keys[0])).toEqual([LONG_PRESS, SWIPE_LEFT])
  expect(seen[1].gesture?.direction).toBe('left')
  expect(vi.getTimerCount()).toBe(0)
})

it.each([
  'pointercancel',
  'lostpointercapture',
  'blur',
  'block',
  'detach',
  'reset',
  'dispose',
  'rebind',
  'switch'
])('aborts a started drag on %s and never publishes release', (cause) => {
  const { input, send, seen, target } = setup(...dragPhases())

  send('pointerdown', 1)
  send('pointermove', 1, 30)
  const signal = seen[0].pointer.signal

  send('lostpointercapture', 2)
  expect(signal?.aborted).toBe(false)
  switch (cause) {
    case 'blur':
      window.dispatchEvent(new Event('blur'))
      break
    case 'block':
      input.setPointerCaptureBlock(true)
      break
    case 'detach':
      input.detachBrowserHost()
      break
    case 'reset':
      input.resetRuntime()
      break
    case 'dispose':
      input.dispose()
      break
    case 'switch':
      input.switchWatchedElement(document.createElement('div'))
      break
    case 'rebind':
      input.registry.setGestureBindings('operation', [])
      break
    default:
      send(cause, 1)
  }

  send('pointerup', 1)
  expect(signal?.aborted).toBe(true)
  expect(seen.map((r) => r.gesture?.phase)).toEqual(['start', 'update'])
  if (['dispose', 'detach', 'switch', 'rebind'].includes(cause)) {
    expect(target.style.touchAction).toBe('pan-y')
  }
})

it('preserves keyboard mappings and original ordering across override, disable, restore and removal', () => {
  const keyboard = { type: InputType.KEYBOARD, keys: ['B'] }
  const { input, target, seen, send } = setup(keyboard, rule(TAP))

  const change = (rules?: InputEventCombo[]) =>
    input.registry.setGestureBindings('operation', rules)

  const tap = () => {
    send('pointerdown', 1)
    send('pointerup', 1)
  }

  input.registry.register('second', [rule(TAP)])
  input.on('second', (raw) => {
    seen.push({ ...raw, detail: { second: true } })
  })
  change([rule(SWIPE_LEFT)])
  tap()
  change([])
  tap()
  change()
  tap()
  expect(seen.map((raw) => raw.detail?.second)).toEqual([
    true,
    true,
    undefined,
    true
  ])
  expect(input.registry.getKeyboardBindings()).toMatchObject([
    { eventName: 'operation', keys: ['B'] }
  ])
  input.registry.unregister('operation')
  input.registry.unregister('second')
  expect(target.style.touchAction).toEqual('pan-y')
  expect(() => change()).toThrow('Unknown input event')
  expect(send('pointerdown', 1)).toBe(false)
})

it('runs matching callbacks in registration order and skips only the vetoed mapping', () => {
  const first = vi.fn(() => false)
  const last = vi.fn()
  const { send, seen } = setup(
    { ...rule(TAP), callback: first },
    { ...rule(TAP), detail: { first: true } },
    { ...rule(TAP), callback: last }
  )

  send('pointerdown', 1)
  send('pointerup', 1)
  expect(first).toHaveBeenCalledBefore(last)
  expect(seen.map((raw) => raw.detail)).toEqual([{ first: true }, undefined])
})

it('keeps native controls, other surfaces and unregistered devices out of the gesture owner', () => {
  const { input, send, seen, target } = setup({
    ...rule(TAP),
    modifiers: [ModifierKey.SHIFT]
  })

  input.configureGestures({ pointerDevices: ['pen'] })
  const nested = setup(rule(TAP))
  const button = document.createElement('button')

  target.append(button, nested.target)
  expect(send('pointerdown', 1)).toBe(false)
  expect(send('pointerdown', 1, 0, 0, { pointerType: 'mouse' })).toBe(false)
  expect(send('pointerdown', 1, 0, 0, { pointerType: 'pen' }, button)).toBe(
    false
  )
  nested.send('pointerdown', 1)
  nested.send('pointerup', 1)
  expect(nested.seen).toHaveLength(1)
  for (const shiftKey of [false, true]) {
    const attributes = { pointerType: 'pen', shiftKey }

    send('pointerdown', 1, 0, 0, attributes)
    send('pointerup', 1, 0, 0, attributes)
  }

  expect(seen).toHaveLength(1)
  expect(seen[0].gesture?.device).toBe('pen')
})

it('rejects invalid settings before replacing a working rule', () => {
  const { input, send, seen } = setup(rule(TAP))

  expect(() => input.configureGestures({ threshold: NaN })).toThrow()
  for (const invalid of [
    rule(),
    rule(TAP, TAP),
    { ...rule(PINCH), keys: ['invalid'] },
    { ...rule(TAP), gesture: { priority: 1 } },
    { ...rule(TAP), dragThreshold: 1 },
    { ...rule(TAP), keyboardMode: 'held' as const },
    { type: 'external', keys: ['x'] }
  ]) {
    expect(() =>
      input.registry.setGestureBindings('operation', [invalid])
    ).toThrow()
  }

  send('pointerdown', 1)
  send('pointerup', 1)
  expect(seen).toHaveLength(1)
})

it('keeps a batch atomic on validation errors and does not claim an unrelated surface', () => {
  const { input, target, send } = setup()

  expect(() =>
    input.registry.registerKeyCombinations({
      valid: [rule(TAP)],
      invalid: [rule(ROTATE, ROTATE)]
    })
  ).toThrow('Invalid gesture')
  expect(input.registry.hasEvent('valid')).toBe(false)
  expect(target.style.touchAction).toBe('pan-y')
  expect(send('pointerdown', 1)).toBe(false)
})

it('checks live modifiers on each sample of an opted-in mouse drag', () => {
  const { input, send, seen, target } = setup(
    ...dragPhases().map((combo) => ({
      ...combo,
      modifiers: [ModifierKey.SHIFT]
    }))
  )
  const pointerType = 'mouse'

  input.configureGestures({ pointerDevices: [pointerType] })

  expect(target.style.touchAction).toBe('pan-y')
  send('pointerdown', 1, 10, 10, { pointerType })
  send('pointermove', 1, 50, 10, { pointerType, shiftKey: true })
  send('pointermove', 1, 70, 10, { pointerType })
  send('pointermove', 1, 85, 10, { pointerType, shiftKey: true })
  send('pointerup', 1, 85, 10, { pointerType })
  expect(seen.map((value) => value.keys)).toEqual([
    [GestureKey.DRAG_START],
    [GestureKey.DRAG],
    [GestureKey.DRAG]
  ])
  expect(seen.map((value) => value.pointer.clientX)).toEqual([10, 50, 85])
  expect(seen.every((value) => value.modifiers.shift)).toBe(true)
})

it('discards a held candidate when the document is hidden or rules are removed', () => {
  vi.useFakeTimers()
  const { input, send, seen } = setup(rule(LONG_PRESS))
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)

  try {
    send('pointerdown', 1)
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(500)
    hidden.mockReturnValue(false)
    send('pointerdown', 1)
    input.registry.unregister('operation')
    vi.advanceTimersByTime(500)
    expect(vi.getTimerCount()).toBe(0)
    expect(seen).toHaveLength(0)
  } finally {
    hidden.mockRestore()
  }
})

it('applies the swipe time limit and preserves device-specific fallback', () => {
  const { input, send, seen } = setup(rule(GestureKey.SWIPE_UP))

  input.configureGestures({ swipeMs: 40 })
  const time = vi.spyOn(Event.prototype, 'timeStamp', 'get')

  try {
    time.mockReturnValue(50)
    send('pointerdown', 1, 20, 80)
    time.mockReturnValue(91)
    send('pointerup', 1, 20, 10)
    expect(seen).toHaveLength(0)
    send('pointerdown', 1, 20, 80)
    time.mockReturnValue(131)
    send('pointerup', 1, 20, 10)
    expect(seen[0].gesture?.direction).toBe('up')
  } finally {
    time.mockRestore()
  }
})

it('requires a fresh contact session for each swipe, without a cooldown after release', () => {
  const { input, send, seen } = setup(rule(SWIPE_LEFT))

  input.configureGestures({ swipeContacts: 2 })

  for (let i = 1; i <= 5; i++) {
    send('pointerdown', 1, 190)
    send('pointerdown', 2, 200)
    send('pointermove', 1, 130)
    send('pointermove', 2, 140)
    send('pointerup', 2, 140)
    expect(seen).toHaveLength(i)
    // Adding a finger while one stays down is still part of the same motion.
    send('pointerdown', 3, 140)
    send('pointermove', 3, 30)
    send('pointermove', 1, 20)
    send('pointerup', 3, 30)
    send('pointerup', 1, 20)
    expect(seen).toHaveLength(i)
  }
})
