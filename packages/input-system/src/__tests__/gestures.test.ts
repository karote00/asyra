import { afterEach, expect, it, vi } from 'vitest'
import {
  GestureKey,
  InputType,
  ModifierKey,
  type RawInputEvent
} from '@asyra/utils'
import {
  InputSystem,
  type GestureRule,
  type InputEventCombo
} from '../index.js'

const { TAP, DRAG, PAN, PINCH, ROTATE, SWIPE, LONG_PRESS } = GestureKey
const instances: InputSystem[] = []

function rule(key: GestureKey, gesture: GestureRule = {}): InputEventCombo {
  return { type: InputType.GESTURE, keys: [key], gesture }
}

function setup(...mappings: InputEventCombo[]) {
  const input = new InputSystem()
  const target = document.createElement('div')

  instances.push(input)
  document.body.append(target)
  target.style.touchAction = 'pan-y'
  input.switchWatchedElement(target, Symbol())
  const seen: RawInputEvent[] = []

  input.registry.register('operation', mappings)
  input.on('operation', (raw) => {
    seen.push(raw)
  })

  function send(
    phase: string,
    id: number,
    x = 5,
    y = 5,
    extra: PointerEventInit = {},
    origin: HTMLElement = target
  ) {
    const event = new PointerEvent(phase, {
      pointerType: 'touch',
      pointerId: id,
      isPrimary: id === 1,
      button: 0,
      clientX: x,
      clientY: y,
      cancelable: true,
      bubbles: true,
      composed: true,
      ...extra
    })

    origin.dispatchEvent(event)

    return event.defaultPrevented
  }

  return { input, target, seen, send }
}

afterEach(() => {
  instances.splice(0).forEach((input) => input.resetRuntime())
  document.body.replaceChildren()
  vi.useRealTimers()
})

const phases = (key: GestureKey) =>
  (['start', 'update', 'end'] as const).map((phase) => rule(key, { phase }))

it('delivers a tap or the whole drag, retains the press point and samples release', () => {
  const { send, seen } = setup(rule(TAP), ...phases(DRAG))

  send('pointerdown', 1)
  send('pointermove', 1, 7)
  send('pointerup', 1, 7)
  send('pointerdown', 1)
  send('pointermove', 1, 9)
  send('pointerup', 1, 10)
  expect(
    seen.map(({ gesture, pointer }) => [
      gesture?.key,
      gesture?.phase,
      pointer.clientX
    ])
  ).toEqual([
    [TAP, 'trigger', 5],
    [DRAG, 'start', 5],
    [DRAG, 'update', 9],
    [DRAG, 'update', 10],
    [DRAG, 'end', 10]
  ])
})

it('does not admit a tap or drag before a second contact and supports simultaneous transforms', () => {
  const { send, seen } = setup(
    rule(TAP),
    ...phases(DRAG),
    rule(PAN),
    rule(PINCH),
    rule(ROTATE)
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 10, 0)
  send('pointermove', 2, 0, 20)
  send('pointerup', 2, 0, 20)
  send('pointermove', 1, 80, 80)
  send('pointerup', 1, 80, 80)
  expect(seen.map((raw) => raw.gesture?.key)).toEqual([PAN, PINCH, ROTATE])
  expect(seen[0].pointer).toMatchObject({
    clientX: 0,
    clientY: 10,
    deltaX: -5,
    deltaY: 10
  })
  expect(seen[1].gesture).toMatchObject({ contacts: 2, scale: 2 })
  expect(seen[2].gesture?.rotation).toBeCloseTo(Math.PI / 2)
})

it('takes the shortest angle through the branch cut and avoids zero-distance ratios', () => {
  const { send, seen } = setup(rule(ROTATE), rule(PINCH))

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
    rule(SWIPE, { direction: 'left' })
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
  expect(seen.map((raw) => raw.gesture?.key)).toEqual([LONG_PRESS, SWIPE])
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
  'switch',
  'extra'
])('aborts a started drag on %s and never publishes release', (cause) => {
  const { input, send, seen, target } = setup(...phases(DRAG))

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
    case 'extra':
      send('pointerdown', 2)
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
  change([rule(SWIPE)])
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

it('supports explicit priority, callback veto and exclusive alternatives within one phase', () => {
  const first = vi.fn(() => false)
  const last = vi.fn()
  const { send, seen } = setup(
    { ...rule(TAP), callback: last },
    {
      ...rule(TAP, { priority: 1, exclusive: true }),
      detail: { winner: true }
    },
    { ...rule(TAP, { priority: 2, exclusive: true }), callback: first }
  )

  send('pointerdown', 1)
  send('pointerup', 1)
  expect(first).toHaveBeenCalledOnce()
  expect(seen.map((raw) => raw.detail)).toEqual([{ winner: true }])
  expect(last).not.toHaveBeenCalled()
})

it('keeps native controls, other surfaces and unregistered devices out of the gesture owner', () => {
  const { send, seen, target } = setup({
    ...rule(TAP, { device: 'pen' }),
    modifiers: [ModifierKey.SHIFT]
  })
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
    rule(PINCH, { contacts: 1 }),
    rule(LONG_PRESS, { phase: 'start' }),
    rule(TAP, { direction: 'left' }),
    rule(SWIPE, { contacts: 0 }),
    rule(PAN, { device: 'pen' }),
    rule(TAP, { priority: Infinity }),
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
      invalid: [rule(ROTATE, { contacts: 1 })]
    })
  ).toThrow('Invalid gesture')
  expect(input.registry.hasEvent('valid')).toBe(false)
  expect(target.style.touchAction).toBe('pan-y')
  expect(send('pointerdown', 1)).toBe(false)
})

it('lets an explicit mouse rule handle a drag and locks modifier admission at the press', () => {
  const { send, seen, target } = setup(
    ...phases(DRAG).map((combo) => ({
      ...combo,
      modifiers: [ModifierKey.SHIFT],
      gesture: { ...combo.gesture, device: 'mouse' as const }
    }))
  )
  const pointerType = 'mouse'

  expect(target.style.touchAction).toBe('pan-y')
  expect(send('pointerdown', 1, 10, 10, { pointerType })).toBe(false)
  expect(send('pointerdown', 1, 10, 10, { pointerType, shiftKey: true })).toBe(
    true
  )
  send('pointermove', 1, 50, 10, { pointerType })
  send('pointerup', 1, 50, 10, { pointerType })
  expect(seen.map((value) => value.gesture?.phase)).toEqual([
    'start',
    'update',
    'end'
  ])
  expect(seen[2].modifiers.shift).toBe(false)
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
  const { input, send, seen } = setup(rule(SWIPE, { direction: 'up' }))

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
  const { send, seen } = setup(rule(SWIPE, { contacts: 2, direction: 'left' }))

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
