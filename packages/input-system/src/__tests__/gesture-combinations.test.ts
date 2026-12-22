import { expect, it, vi } from 'vitest'
import { GestureKey, InputType } from '@asyra/utils'
import { phases, rule, setup } from './gesture-fixture.js'

const { TAP, DRAG, PAN, PINCH, ROTATE, SWIPE, LONG_PRESS } = GestureKey

it('keeps the same contact and pointer stream when another gesture is installed', () => {
  const { input, target, send, seen } = setup(...phases(DRAG))
  const add = vi.spyOn(target, 'addEventListener')

  send('pointerdown', 1)
  send('pointermove', 1, 30)
  expect(seen[0].pointer.signal?.aborted).toBe(false)
  input.registry.register('next', [rule(SWIPE, { device: 'wheel' })])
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
  const { input, target, send, seen } = setup(...phases(DRAG))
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
  const { send, seen } = setup(...phases(DRAG))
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
  const { input, send, seen } = setup(...phases(DRAG))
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
      ...phases(DRAG).map((combo) => ({
        ...combo,

        callback: () => accepted
      })),
      rule(SWIPE, { direction: 'left' })
    )

    send('pointerdown', 1, 90)
    send('pointermove', 1, 25)
    send('pointerup', 1, 25)
    expect(seen.map((raw) => raw.gesture?.key)).toEqual(
      accepted ? [DRAG, DRAG, DRAG, SWIPE] : [SWIPE]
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
    const { send, seen } = setup(...phases(DRAG), ...(pan ? [rule(PAN)] : []))

    send('pointerdown', 1)
    send('pointermove', 1, 30)
    send('pointerdown', 2, 160)
    send('pointermove', 2, 240)
    send('pointerup', 2, 240)
    send('pointermove', 1, 45)
    send('pointerup', 1, 45)
    expect(seen[0].pointer.signal?.aborted).toBe(false)
    expect(
      seen.map((raw) => [
        raw.gesture?.key,
        raw.gesture?.phase,
        raw.pointer.clientX
      ])
    ).toEqual([
      [DRAG, 'start', 5],
      [DRAG, 'update', 30],
      ...(pan ? [[PAN, 'update', 135]] : []),
      [DRAG, 'update', 45],
      [DRAG, 'end', 45]
    ])
  }
)
it('matches the actual contact count before a drag starts', () => {
  const { send, seen } = setup(...phases(DRAG))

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
      ...phases(DRAG).map((combo) => ({
        ...combo,

        callback: () => accepted
      })),
      ...phases(PAN),
      rule(PINCH),
      rule(ROTATE)
    )

    send('pointerdown', 1, 5, 5)
    send('pointermove', 1, 20, 5)
    send('pointerdown', 2, 40, 5)
    send('pointermove', 2, 52, 13)
    send('pointermove', 2, 58, 13)
    send('pointerup', 1, 20, 5)
    send('pointerup', 2, 58, 13)

    const pan = seen.filter((raw) => raw.gesture?.key === PAN)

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
    expect(
      seen.find((raw) => raw.gesture?.key === PINCH)?.gesture?.scale
    ).toBeCloseTo(Math.hypot(32, 8) / 20)
    expect(
      seen.find((raw) => raw.gesture?.key === ROTATE)?.gesture?.rotation
    ).toBeCloseTo(Math.atan2(8, 32))
    expect(
      seen
        .filter((raw) => raw.gesture?.key === DRAG)
        .map((raw) => raw.gesture?.phase)
    ).toEqual(accepted ? ['start', 'update', 'end'] : [])
  }
)

it('measures the second contact before its combination is registered', () => {
  const { input, send, seen } = setup(...phases(DRAG))

  send('pointerdown', 1, 10)
  send('pointermove', 1, 25)
  send('pointerdown', 2, 70)
  send('pointermove', 2, 80)
  input.registry.register('pan', [rule(PAN)])
  input.on('pan', (raw) => {
    seen.push(raw)
  })
  send('pointermove', 2, 90)
  expect(seen.at(-1)).toMatchObject({
    gesture: { key: PAN, contacts: 2 },
    pointer: { clientX: 57.5, deltaX: 5 }
  })
  send('pointerup', 2, 90)
  send('pointerup', 1, 25)
})

it('recognizes a two-finger swipe after a one-finger drag', () => {
  const { send, seen } = setup(
    ...phases(DRAG),
    rule(SWIPE, { contacts: 2, direction: 'left' })
  )

  send('pointerdown', 1, 130)
  send('pointermove', 1, 120)
  send('pointerdown', 2, 150)
  send('pointermove', 2, 40)
  send('pointerup', 2, 40)
  send('pointerup', 1, 120)
  expect(seen.map((raw) => raw.gesture?.key)).toEqual([DRAG, DRAG, SWIPE, DRAG])
  expect(seen[2].pointer.deltaX).toBe(-55)
})

it('releases a removed combination without dropping the other contact measurements', () => {
  const { input, seen, send } = setup(...phases(DRAG))
  const pan = vi.fn()

  input.registry.register('viewport', [rule(PAN)])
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
  const { send, seen } = setup(rule(PAN), rule(PAN, { phase: 'end' }))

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

it('checks simultaneous changes in combination priority order with exclusivity per key', () => {
  const skipped = vi.fn()
  const { send, seen } = setup(
    rule(PAN),
    { ...rule(PINCH), callback: skipped },
    rule(PINCH, { priority: 2, exclusive: true }),
    rule(ROTATE, { priority: 1 })
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 10, 0)
  send('pointermove', 2, 20, 10)
  expect(seen.map((raw) => raw.keys)).toEqual([[PINCH], [ROTATE], [PAN]])
  expect(seen.map((raw) => raw.gesture?.key)).toEqual([PINCH, ROTATE, PAN])
  expect(skipped).not.toHaveBeenCalled()
  expect(seen[1].gesture?.points).toBe(seen[0].gesture?.points)
  expect(Object.isFrozen(seen[0].gesture?.points)).toBe(true)
  expect(Object.isFrozen(seen[0].gesture?.points?.[0])).toBe(true)
})

it('keeps an unbound direction from consuming the next mapped wheel stroke', () => {
  const { target, seen, input } = setup(
    rule(SWIPE, { device: 'wheel', direction: 'left' })
  )

  input.configureGestures({ wheelDefault: 'handled' })

  const wheel = (deltaX: number) =>
    !target.dispatchEvent(new WheelEvent('wheel', { deltaX, cancelable: true }))

  expect(wheel(-80)).toBe(false)
  expect(wheel(60)).toBe(true)
  expect(seen.map((raw) => raw.gesture?.direction)).toEqual(['left'])
})

it('preserves a completed hold when another contact joins', () => {
  vi.useFakeTimers()
  const { send, seen } = setup(rule(LONG_PRESS), rule(PAN))

  send('pointerdown', 1)
  vi.advanceTimersByTime(500)
  send('pointerdown', 2, 40)
  send('pointermove', 2, 52)
  send('pointerup', 2, 52)
  send('pointerup', 1)
  expect(seen.map((raw) => raw.gesture?.key)).toEqual([LONG_PRESS, PAN])
  expect(seen[0].pointer.signal?.aborted).toBe(false)
  expect(seen[0].gesture?.durationMs).toBe(500)
})
