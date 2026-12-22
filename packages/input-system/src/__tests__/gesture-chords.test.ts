import { expect, it, vi } from 'vitest'
import { GestureKey, InputType, PointerKey } from '@asyra/utils'
import { setup } from './gesture-fixture.js'

const {
  TAP,
  LONG_PRESS,
  DRAG,
  PAN,
  PINCH,
  ROTATE,
  SWIPE_LEFT,
  SWIPE_RIGHT,
  SWIPE_UP,
  SWIPE_DOWN
} = GestureKey

const chord = (...keys: string[]) => ({ type: InputType.GESTURE, keys })

it.each([
  [SWIPE_LEFT, -80, 0],
  [SWIPE_RIGHT, 80, 0],
  [SWIPE_UP, 0, -80],
  [SWIPE_DOWN, 0, 80]
] as const)('publishes only %s for each source', (key, dx, dy) => {
  const { input, target, send, seen } = setup(chord(key))
  const observations: string[][] = []

  input.configureGestures({ wheelSwipe: 'normal' })
  input.on('operation', () => {
    observations.push([...input['activeKeys']])
  })
  send('pointerdown', 1, 100, 100)
  send('pointerup', 1, 100 + dx, 100 + dy)
  target.dispatchEvent(new WheelEvent('wheel', { deltaX: -dx, deltaY: -dy }))
  input.connectMotionSource((submit) => {
    expect(submit({ deltaX: dx, deltaY: dy, durationMs: 100 })).toBe(true)
  })()
  expect(seen.map((raw) => raw.source?.kind)).toEqual([
    'pointer',
    'wheel',
    'motion'
  ])
  expect(observations).toEqual([[key], [key], [key]])
  expect(seen.map((raw) => raw.keys)).toEqual(observations)
  expect(input['activeKeys'].size).toBe(0)
})

it('compares one whole ordered transform and rejects every partial or reordered binding', () => {
  const { input, send, seen } = setup(chord(PAN), chord(PINCH), chord(ROTATE))

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 10, 0)
  send('pointermove', 2, 20, 10)
  expect(seen).toHaveLength(0)
  const keys = [PAN, PINCH, ROTATE]

  input.registry.setGestureBindings('operation', [
    chord(ROTATE, PINCH, PAN),
    chord(PAN, PINCH),
    chord(PAN, ROTATE),
    chord(PINCH, ROTATE),
    chord(...keys)
  ])
  const exact = vi.spyOn(
    input as unknown as {
      isExactMatch: (type: string, keys: string[]) => boolean
    },
    'isExactMatch'
  )
  const delivered: string[][] = []

  input.on('operation', () => {
    delivered.push([...input['activeKeys']])
  })
  send('pointermove', 2, 22, 18)
  expect(seen.map((raw) => raw.keys)).toEqual([keys])
  expect(delivered).toEqual([keys])
  expect(exact.mock.calls.map(([, current]) => current)).toEqual(
    Array(5).fill(keys)
  )
  expect(input['activeKeys'].size).toBe(0)
})

it('reports only the measured key for a tap, a hold and a drag update', () => {
  vi.useFakeTimers()
  const { input, send, seen } = setup(
    chord(TAP),
    chord(LONG_PRESS),
    chord(DRAG)
  )
  const observed: string[][] = []

  input.on('operation', () => {
    observed.push([...input['activeKeys']])
  })
  send('pointerdown', 1)
  send('pointerup', 1)
  send('pointerdown', 1)
  vi.advanceTimersByTime(500)
  send('pointerup', 1)
  send('pointerdown', 1)
  send('pointermove', 1, 14)
  send('pointerup', 1, 14)
  expect(observed).toEqual([[TAP], [LONG_PRESS], [DRAG]])
  expect(seen.map((raw) => raw.keys)).toEqual(observed)
})

it.each([TAP, LONG_PRESS, DRAG, PAN, PINCH, ROTATE, SWIPE_LEFT] as const)(
  'keeps another active gesture in the comparison for %s',
  (key) => {
    vi.useFakeTimers()
    const { input, send, seen } = setup(chord(key))
    const active = input['activeKeys']

    active.add('A')
    active.add(PointerKey.LEFT_MOUSE_DOWN)
    active.add(SWIPE_RIGHT)
    send('pointerdown', 1, 100, 100)
    if (key === LONG_PRESS) {
      vi.advanceTimersByTime(500)
    }

    if (key === PAN || key === PINCH || key === ROTATE) {
      send('pointerdown', 2, 110, 100)
      send('pointermove', 2, 120, 110)
      send('pointerup', 2, 120, 110)
    }

    let x = 100

    if (key === SWIPE_LEFT) {
      x = 10
    }

    if (key === DRAG) {
      x = 115
    }

    send('pointerup', 1, x, 100)
    expect(seen).toHaveLength(0)
    expect([...active]).toEqual(['A', PointerKey.LEFT_MOUSE_DOWN, SWIPE_RIGHT])
  }
)

it('keeps both axes together from start through release', () => {
  const start = [GestureKey.PAN_START, GestureKey.PINCH_START]
  const update = [PAN, PINCH]
  const end = [GestureKey.PAN_END, GestureKey.PINCH_END]
  const { send, seen } = setup(
    ...[start, update, end].flatMap(([a, b]) => [
      chord(a),
      chord(b),
      chord(b, a),
      chord(a, b)
    ])
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 10, 0)
  send('pointermove', 2, 25, 0)
  send('pointerup', 2, 25, 0)
  expect(seen.map((raw) => raw.keys)).toEqual([start, update, end])
})

it('keeps a pen swipe out of three-contact history shortcuts', () => {
  const { input, send, seen } = setup(chord(SWIPE_LEFT))

  input.configureGestures({ swipeContacts: 3 })
  send('pointerdown', 1, 100, 10, { pointerType: 'pen' })
  send('pointerup', 1, 20, 10, { pointerType: 'pen' })
  expect(seen).toHaveLength(0)
  for (const id of [1, 2, 3]) {
    send('pointerdown', id, 100)
  }

  for (const id of [1, 2, 3]) {
    send('pointermove', id, 20)
  }

  for (const id of [1, 2, 3]) {
    send('pointerup', id, 20)
  }

  expect(seen.map((raw) => raw.keys)).toEqual([[SWIPE_LEFT]])
})

it('reserves partial scroll only for a full active chord', () => {
  const { input, target, seen } = setup(chord(SWIPE_LEFT))

  input.configureGestures({ wheelSwipe: 'normal', wheelDefault: 'handled' })
  const active = input['activeKeys']

  const scroll = (deltaX: number) =>
    target.dispatchEvent(new WheelEvent('wheel', { deltaX, cancelable: true }))

  active.add(SWIPE_RIGHT)
  expect(scroll(24)).toBe(true)
  input.registry.setGestureBindings('operation', [
    chord(SWIPE_RIGHT, SWIPE_LEFT)
  ])
  expect(scroll(24)).toBe(false)
  expect(scroll(32)).toBe(false)
  expect(seen.map((raw) => raw.keys)).toEqual([[SWIPE_RIGHT, SWIPE_LEFT]])
  expect([...active]).toEqual([SWIPE_RIGHT])
})

it('ends in measurement order even when rotation started before scaling', () => {
  const {
    PAN_START,
    ROTATE_START,
    PINCH_START,
    PAN_END,
    PINCH_END,
    ROTATE_END
  } = GestureKey
  const expected = [
    [PAN_START, ROTATE_START],
    [PAN, ROTATE],
    [PINCH_START],
    [PAN, PINCH],
    [PAN_END, PINCH_END, ROTATE_END]
  ]
  const { send, seen } = setup(
    ...expected.map((keys) => chord(...keys)),
    chord(PAN_END, ROTATE_END, PINCH_END)
  )

  send('pointerdown', 1, 0, 0)
  send('pointerdown', 2, 20, 0)
  send('pointermove', 2, 0, 20)
  send('pointermove', 2, 0, 40)
  send('pointerup', 2, 0, 40)
  expect(seen.map((raw) => raw.keys)).toEqual(expected)
})
