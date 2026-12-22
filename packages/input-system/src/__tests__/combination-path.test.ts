import { expect, it, vi } from 'vitest'
import { GestureKey, InputType, PointerKey } from '@asyra/utils'
import { rule, setup } from './gesture-fixture.js'

it('checks every source through the same exact combination before any callback', () => {
  const callback = vi.fn()
  const { input, target, send, seen } = setup(
    ...[
      { type: InputType.KEYBOARD, keys: ['A'] },
      { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_DOWN] },
      { type: 'controller', keys: ['a', 'b'] },
      rule(GestureKey.SWIPE, { direction: 'left' })
    ].map((combo) => ({ ...combo, callback }))
  )

  input.configureGestures({ wheelSwipe: 'normal' })

  const exercise = () => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true })
    )
    target.dispatchEvent(
      new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true })
    )
    target.dispatchEvent(
      new MouseEvent('mousedown', { button: 0, bubbles: true })
    )
    target.dispatchEvent(
      new MouseEvent('mouseup', { button: 0, bubbles: true })
    )
    input.dispatchInput({ type: 'controller', keys: ['a', 'b'] })
    send('pointerdown', 1, 100)
    send('pointerup', 1, 10)
    target.dispatchEvent(
      new WheelEvent('wheel', { deltaX: 65, cancelable: true })
    )
    input.connectMotionSource((submit) => {
      submit({ deltaX: -65, deltaY: 0, durationMs: 100 })
    })()
  }

  exercise()
  expect(seen.map((raw) => raw.source?.kind)).toEqual([
    'keyboard',
    'mouse',
    'custom',
    'pointer',
    'wheel',
    'motion'
  ])
  window.dispatchEvent(new Event('blur'))
  callback.mockClear()
  seen.length = 0
  // A second matcher would still deliver an event when exact matching declines.
  const matcher = input as unknown as { isExactMatch: () => boolean }
  const exact = vi.spyOn(matcher, 'isExactMatch').mockReturnValue(false)

  try {
    exercise()
    expect(exact).toHaveBeenCalled()
    expect(callback).not.toHaveBeenCalled()
    expect(seen).toHaveLength(0)
  } finally {
    exact.mockRestore()
  }
})

it('keeps a continuous operation live until the last matching combination is removed', () => {
  const { input, send, seen } = setup(rule(GestureKey.DRAG))
  const other = vi.fn()

  input.registry.register('also', [rule(GestureKey.DRAG)])
  input.registry.register('unrelated', [rule(GestureKey.TAP)])
  input.on('also', other)
  send('pointerdown', 1)
  send('pointermove', 1, 20)
  const signal = seen[0].pointer.signal

  input.registry.unregister('operation')
  expect(signal?.aborted).toBe(false)
  send('pointermove', 1, 30)
  expect(other.mock.lastCall?.[0].pointer.signal).toBe(signal)
  input.registry.unregister('also')
  expect(signal?.aborted).toBe(true)
  send('pointerup', 1, 30)
})

it('does not keep a drag alive through a different chord with the same operation', () => {
  const { input, send, seen } = setup(rule(GestureKey.DRAG))

  input.registry.register('other', [
    rule(GestureKey.DRAG, { contacts: 2 }),
    rule(GestureKey.DRAG, { device: 'pen' }),
    rule(GestureKey.DRAG, { phase: 'end' })
  ])
  send('pointerdown', 1)
  send('pointermove', 1, 25)
  input.registry.unregister('operation')
  expect(seen[0].pointer.signal?.aborted).toBe(true)
  send('pointerup', 1, 25)
})

it('replaces the source settings without rebuilding combinations on each movement', () => {
  const { input, send, seen } = setup(
    rule(GestureKey.SWIPE, { direction: 'left' })
  )
  const registered = input.registry.getCombinations('operation')

  input.configureGestures({ swipeContacts: 2 })
  const scan = vi.spyOn(input.registry, 'getEventNames')

  send('pointerdown', 1, 100)
  send('pointerup', 1, 5)
  send('pointerdown', 1, 100)
  send('pointerdown', 2, 110)
  send('pointermove', 1, 30)
  send('pointermove', 2, 40)
  send('pointerup', 1, 30)
  send('pointerup', 2, 40)
  expect(scan).not.toHaveBeenCalled()
  scan.mockRestore()
  expect(seen.map((raw) => raw.gesture?.contacts)).toEqual([2])
  input.configureGestures()
  send('pointerdown', 1, 100)
  send('pointerup', 1, 5)
  expect(seen.map((raw) => raw.gesture?.contacts)).toEqual([2, 1])
  expect(input.registry.getCombinations('operation')).toBe(registered)
})

it('keeps an update subscribed after removing the start binding', () => {
  const { input, seen, send } = setup(rule(GestureKey.DRAG))

  input.registry.register('start', [rule(GestureKey.DRAG, { phase: 'start' })])

  send('pointerdown', 1)
  send('pointermove', 1, 35)
  const signal = seen[0].pointer.signal

  input.registry.unregister('start')
  expect(signal?.aborted).toBe(false)
  send('pointermove', 1, 45)
  expect(seen[1].pointer.signal).toBe(signal)
  send('pointerup', 1, 45)
})

it('does not dispatch a removed chord after a callback changes the source settings', () => {
  const { input, send, seen } = setup({
    ...rule(GestureKey.SWIPE),

    callback: () => input.configureGestures({ swipeContacts: 2 })
  })
  const later = vi.fn()

  input.registry.register('later', [rule(GestureKey.SWIPE)])
  input.on('later', later)
  send('pointerdown', 1, 100)
  send('pointerup', 1, 20)
  expect(seen).toHaveLength(1)
  expect(later).not.toHaveBeenCalled()
})
