import { expect, it, vi } from 'vitest'
import { GestureKey, InputType } from '@asyra/utils'
import { dragPhases, rule, setup } from './gesture-fixture.js'

const { TAP, DRAG, PAN, PINCH, ROTATE, SWIPE_LEFT, LONG_PRESS } = GestureKey

it('keeps the same contact and pointer stream when another gesture is installed', () => {
  const { input, target, send, seen } = setup(...dragPhases())
  const add = vi.spyOn(target, 'addEventListener')

  send('pointerdown', 1)
  send('pointermove', 1, 30)
  expect(seen[0].pointer.signal?.aborted).toBe(false)
  input.registry.register('next', [rule(SWIPE_LEFT)])
  expect(seen[0].pointer.signal?.aborted).toBe(false)
  send('pointerup', 1, 50)
  expect(seen.at(-1)?.gesture?.phase).toBe('end')
  send('pointerdown', 1)
  send('pointermove', 1, 30)
  send('pointerup', 1, 50)
  expect(seen.at(-1)?.gesture?.phase).toBe('end')
  expect(add.mock.calls.map(([name]) => name)).not.toContain('pointerdown')
})

it('keeps following a contact through unmapped input and independent commands', () => {
  const { input, target, send, seen } = setup(...dragPhases())
  const order: string[] = []

  input.registry.register('next', [{ type: InputType.KEYBOARD, keys: ['B'] }])
  input.on('next', () => {
    order.push('next')
  })
  send('pointerdown', 1)
  send('pointermove', 1, 30)
  seen[0].pointer.signal?.addEventListener('abort', () => order.push('cancel'))
  target.dispatchEvent(
    new KeyboardEvent('keydown', { code: 'KeyX', bubbles: true })
  )
  target.dispatchEvent(
    new KeyboardEvent('keyup', { code: 'KeyX', bubbles: true })
  )
  send('pointermove', 1, 40, 5, { shiftKey: true })
  expect(seen.at(-1)?.modifiers.shift).toBe(true)
  expect(order).toEqual([])
  target.dispatchEvent(
    new KeyboardEvent('keydown', { code: 'KeyB', bubbles: true })
  )
  expect(order).toEqual(['next'])
  send('pointerup', 1, 50)
  expect(seen.at(-1)?.gesture?.phase).toBe('end')
})

it('tracks pen and touch independently and releases only the lost contact', () => {
  const { send, seen } = setup(...dragPhases())
  const pen = { pointerType: 'pen', isPrimary: true }

  send('pointerdown', 1)
  send('pointermove', 1, 20)
  send('pointerdown', 7, 20, 10, pen)
  send('pointermove', 7, 40, 10, pen)
  send('pointercancel', 1)
  send('pointerup', 7, 40, 10, pen)
  expect(seen.map((raw) => raw.gesture?.device)).toEqual([
    'touch',
    'touch',
    'pen',
    'pen',
    'pen'
  ])
  expect(seen[0].pointer.signal?.aborted).toBe(true)
  expect(seen[2].pointer.signal?.aborted).toBe(false)
  expect(seen.at(-1)?.gesture?.phase).toBe('end')
})

it('keeps unrelated rules live when the last drag binding is removed', () => {
  const { input, send, seen } = setup(...dragPhases())
  const tap = vi.fn()

  input.registry.register('other', [rule(TAP)])
  input.on('other', tap)
  send('pointerdown', 1)
  send('pointermove', 1, 25)
  input.registry.unregister('operation')
  send('pointerup', 1, 30)
  expect(seen.map((raw) => raw.gesture?.phase)).toEqual(['start', 'update'])
  expect(seen[0].pointer.signal?.aborted).toBe(true)
  send('pointerdown', 1)
  send('pointerup', 1)
  expect(tap).toHaveBeenCalledOnce()
})

it('tracks hold duration even when its mapping is removed', () => {
  vi.useFakeTimers()
  const { input, send, seen } = setup(rule(TAP))

  input.registry.register('hold', [rule(LONG_PRESS)])
  send('pointerdown', 1)
  input.registry.unregister('hold')
  vi.advanceTimersByTime(600)
  send('pointerup', 1)
  expect(seen).toEqual([])
})

it.each([false, true])(
  'matches a release swipe independently of drag callbacks (accepted=%s)',
  (accepted) => {
    const { send, seen } = setup(
      ...dragPhases().map((combo) => ({
        ...combo,

        callback: () => accepted
      })),
      rule(SWIPE_LEFT)
    )

    send('pointerdown', 1, 90)
    send('pointermove', 1, 25)
    send('pointerup', 1, 25)
    expect(seen.map((raw) => raw.keys[0])).toEqual(
      accepted
        ? [GestureKey.DRAG_START, DRAG, GestureKey.DRAG_END, SWIPE_LEFT]
        : [SWIPE_LEFT]
    )
  }
)

it('does not turn a long press into a tap when its callback declines', () => {
  vi.useFakeTimers()
  const { send, seen } = setup(
    {
      ...rule(LONG_PRESS),

      callback: () => false
    },
    rule(TAP)
  )

  send('pointerdown', 1)
  vi.advanceTimersByTime(600)
  send('pointerup', 1)
  expect(seen).toEqual([])
})

it.each([false, true])(
  'keeps the original drag through an extra contact (pan configured=%s)',
  (pan) => {
    const { send, seen } = setup(
      ...dragPhases(),
      ...(pan ? [rule(PAN, PINCH)] : [])
    )

    send('pointerdown', 1)
    send('pointermove', 1, 30)
    send('pointerdown', 2, 160)
    send('pointermove', 2, 240)
    send('pointerup', 2, 240)
    send('pointermove', 1, 45)
    send('pointerup', 1, 45)
    expect(seen[0].pointer.signal?.aborted).toBe(false)
    expect(
      seen.map((raw) => [raw.keys, raw.gesture?.phase, raw.pointer.clientX])
    ).toEqual([
      [[GestureKey.DRAG_START], 'start', 5],
      [[DRAG], 'update', 30],
      ...(pan ? [[[PAN, PINCH], 'update', 135]] : []),
      [[DRAG], 'update', 45],
      [[GestureKey.DRAG_END], 'end', 45]
    ])
  }
)
it('matches the actual contact count before a drag starts', () => {
  const { send, seen } = setup(...dragPhases())

  send('pointerdown', 1)
  send('pointerdown', 2, 160)
  send('pointermove', 1, 30)
  send('pointerup', 1, 30)
  send('pointerup', 2, 160)
  expect(seen).toEqual([])
})

it.each([true, false])(
  'keeps live geometry when the drag callback returns %s',
  (accepted) => {
    const { send, seen } = setup(
      ...dragPhases().map((combo) => ({
        ...combo,

        callback: () => accepted
      })),
      rule(
        GestureKey.PAN_START,
        GestureKey.PINCH_START,
        GestureKey.ROTATE_START
      ),
      rule(PAN, PINCH, ROTATE),
      rule(GestureKey.PAN_END, GestureKey.PINCH_END, GestureKey.ROTATE_END)
    )

    send('pointerdown', 1, 5, 5)
    send('pointermove', 1, 20, 5)
    send('pointerdown', 2, 40, 5)
    send('pointermove', 2, 52, 13)
    send('pointermove', 2, 58, 13)
    send('pointerup', 1, 20, 5)
    send('pointerup', 2, 58, 13)

    const pan = seen.filter((raw) => raw.gesture?.contacts === 2)

    expect(pan.map((raw) => raw.gesture?.phase)).toEqual([
      'start',
      'update',
      'update',
      'end'
    ])
    expect(pan[1].gesture).toMatchObject({
      contacts: 2,
      durationMs: expect.any(Number),
      points: [
        { pointerId: 1, clientX: 20, clientY: 5, deltaX: 0, deltaY: 0 },
        { pointerId: 2, clientX: 52, clientY: 13, deltaX: 12, deltaY: 8 }
      ]
    })
    expect(pan[1].pointer).toMatchObject({
      clientX: 36,
      clientY: 9,
      deltaX: 6,
      deltaY: 4
    })
    expect(pan[2].pointer.deltaX).toBe(3)
    expect(pan[1].gesture?.scale).toBeCloseTo(Math.hypot(32, 8) / 20)
    expect(pan[1].gesture?.rotation).toBeCloseTo(Math.atan2(8, 32))
    expect(
      seen
        .filter((raw) => raw.gesture?.contacts === 1)
        .map((raw) => raw.gesture?.phase)
    ).toEqual(accepted ? ['start', 'update', 'end'] : [])
  }
)

it('measures the second contact before its combination is registered', () => {
  const { input, send, seen } = setup(...dragPhases())

  send('pointerdown', 1, 10)
  send('pointermove', 1, 25)
  send('pointerdown', 2, 70)
  send('pointermove', 2, 80)
  input.registry.register('pan', [rule(PAN, PINCH)])
  input.on('pan', (raw) => {
    seen.push(raw)
  })
  send('pointermove', 2, 90)
  expect(seen.at(-1)).toMatchObject({
    keys: [PAN, PINCH],
    gesture: { contacts: 2 },
    pointer: { clientX: 57.5, deltaX: 5 }
  })
  send('pointerup', 2, 90)
  send('pointerup', 1, 25)
})

it('recognizes a two-finger swipe after a one-finger drag', () => {
  const { input, send, seen } = setup(...dragPhases(), rule(SWIPE_LEFT))

  input.configureGestures({ swipeContacts: 2 })

  send('pointerdown', 1, 130)
  send('pointermove', 1, 120)
  send('pointerdown', 2, 150)
  send('pointermove', 2, 40)
  send('pointerup', 2, 40)
  send('pointerup', 1, 120)
  expect(seen.map((raw) => raw.keys[0])).toEqual([
    GestureKey.DRAG_START,
    DRAG,
    SWIPE_LEFT,
    GestureKey.DRAG_END
  ])
  expect(seen[2].pointer.deltaX).toBe(-55)
})

it('releases a removed combination without dropping the other contact measurements', () => {
  const { input, seen, send } = setup(...dragPhases())
  const pan = vi.fn()

  input.registry.register('viewport', [rule(PAN, PINCH)])
  input.on('viewport', pan)
  send('pointerdown', 1, 5)
  send('pointermove', 1, 20)
  send('pointerdown', 2, 80)
  send('pointermove', 2, 100)
  input.registry.unregister('operation')
  expect(seen[0].pointer.signal?.aborted).toBe(true)
  send('pointermove', 2, 110)
  expect(pan).toHaveBeenCalledTimes(2)
  expect(pan.mock.lastCall?.[0].pointer.deltaX).toBe(5)
  expect(pan.mock.lastCall?.[0].pointer.signal.aborted).toBe(false)
})

it('measures every position below threshold and supplies a stable release snapshot', () => {
  const { send, seen } = setup(
    rule(PAN, PINCH),
    rule(GestureKey.PAN_END, GestureKey.PINCH_END)
  )

  send('pointerdown', 1, 5)
  send('pointerdown', 2, 25)
  send('pointermove', 1, 7)
  send('pointermove', 2, 31)
  send('pointerup', 2, 31)
  expect(seen[0].pointer).toMatchObject({ clientX: 19, deltaX: 4 })
  expect(seen[0].gesture?.points?.map((p) => p.deltaX)).toEqual([2, 6])
  expect(seen[1].gesture?.points?.map((p) => p.deltaX)).toEqual([0, 0])
  expect(seen[0].gesture?.points?.map((p) => p.clientX)).toEqual([7, 31])
})

it('delivers the entire transform in registration order with one immutable geometry sample', () => {
  const skipped = vi.fn()
  const { send, seen } = setup(
    { ...rule(PINCH), callback: skipped },
    rule(PAN, PINCH, ROTATE),
    rule(PAN, PINCH, ROTATE)
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 10, 0)
  send('pointermove', 2, 20, 10)
  expect(seen.map((raw) => raw.keys)).toEqual([
    [PAN, PINCH, ROTATE],
    [PAN, PINCH, ROTATE]
  ])
  expect(skipped).not.toHaveBeenCalled()
  expect(seen[1].gesture?.points).toBe(seen[0].gesture?.points)
  expect(Object.isFrozen(seen[0].gesture?.points)).toBe(true)
  expect(Object.isFrozen(seen[0].gesture?.points?.[0])).toBe(true)
})

it('keeps an unbound direction from consuming the next mapped wheel stroke', () => {
  const { target, seen, input } = setup(rule(SWIPE_LEFT))

  input.configureGestures({ wheelDefault: 'handled', wheelSwipe: 'normal' })

  const wheel = (deltaX: number) =>
    !target.dispatchEvent(new WheelEvent('wheel', { deltaX, cancelable: true }))

  expect(wheel(-80)).toBe(false)
  expect(wheel(60)).toBe(true)
  expect(seen.map((raw) => raw.gesture?.direction)).toEqual(['left'])
})

it('preserves a completed hold when another contact joins', () => {
  vi.useFakeTimers()
  const { send, seen } = setup(rule(LONG_PRESS), rule(PAN, PINCH))

  send('pointerdown', 1)
  vi.advanceTimersByTime(500)
  send('pointerdown', 2, 40)
  send('pointermove', 2, 52)
  send('pointerup', 2, 52)
  send('pointerup', 1)
  expect(seen.map((raw) => raw.keys)).toEqual([[LONG_PRESS], [PAN, PINCH]])
  expect(seen[0].pointer.signal?.aborted).toBe(false)
  expect(seen[0].gesture?.durationMs).toBe(500)
})
