import { expect, it, vi } from 'vitest'
import { GestureKey, ModifierKey, InputType, PointerKey } from '@asyra/utils'
import { rule, setup } from './gesture-fixture.js'

it('checks every source through the same exact combination before any callback', () => {
  const callback = vi.fn()
  const { input, target, send, seen } = setup(
    ...[
      { type: InputType.KEYBOARD, keys: ['A'] },
      { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_DOWN] },
      { type: 'controller', keys: ['a', 'b'] },
      rule(GestureKey.SWIPE_LEFT)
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
    rule(GestureKey.PAN, GestureKey.PINCH),
    { ...rule(GestureKey.DRAG), modifiers: [ModifierKey.SHIFT] },
    rule(GestureKey.DRAG_END)
  ])
  send('pointerdown', 1)
  send('pointermove', 1, 25)
  input.registry.unregister('operation')
  expect(seen[0].pointer.signal?.aborted).toBe(true)
  send('pointerup', 1, 25)
})

it('replaces the source settings without rebuilding combinations on each movement', () => {
  const { input, send, seen } = setup(rule(GestureKey.SWIPE_LEFT))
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

  input.registry.register('start', [rule(GestureKey.DRAG_START)])

  send('pointerdown', 1)
  send('pointermove', 1, 35)
  const signal = seen[0].pointer.signal

  input.registry.unregister('start')
  expect(signal?.aborted).toBe(false)
  send('pointermove', 1, 45)
  expect(seen[1].pointer.signal).toBe(signal)
  send('pointerup', 1, 45)
})

it('does not dispatch a removed chord after a callback replaces a binding', () => {
  const { input, send, seen } = setup({
    ...rule(GestureKey.SWIPE_LEFT),

    callback: () =>
      input.registry.setGestureBindings('later', [rule(GestureKey.SWIPE_RIGHT)])
  })
  const later = vi.fn()

  input.registry.register('later', [rule(GestureKey.SWIPE_LEFT)])
  input.on('later', later)
  send('pointerdown', 1, 100)
  send('pointerup', 1, 20)
  expect(seen).toHaveLength(1)
  expect(later).not.toHaveBeenCalled()
})

it('reads touch, wheel, motion and ordinary scroll through the active key set', () => {
  const { input, send, target } = setup(rule(GestureKey.SWIPE_LEFT), {
    type: InputType.WHEEL,
    keys: [PointerKey.WHEEL]
  })
  const active = input['activeKeys']
  const deliveries: [string, boolean][] = []

  input.on('operation', (raw) => {
    deliveries.push([raw.source?.kind ?? 'unknown', active.has(raw.keys[0])])
  })

  const run = () => {
    send('pointerdown', 1, 100)
    send('pointerup', 1, 10)
    target.dispatchEvent(new WheelEvent('wheel', { deltaX: 65 }))
    input.connectMotionSource((submit) => {
      submit({ deltaX: -65, deltaY: 0, durationMs: 100 })
    })()
    target.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, deltaMode: 1 }))
  }

  input.configureGestures({ wheelSwipe: 'normal' })
  active.add('A')
  active.add(PointerKey.LEFT_MOUSE_DOWN)
  run()
  expect(deliveries).toEqual([
    ['pointer', true],
    ['wheel', true],
    ['motion', true],
    ['wheel', true]
  ])
  expect([...active]).toEqual(['A', PointerKey.LEFT_MOUSE_DOWN])
  const reader = vi
    .spyOn(
      input as unknown as { checkCombinations: () => boolean },
      'checkCombinations'
    )
    .mockReturnValue(false)

  try {
    deliveries.length = 0
    window.dispatchEvent(new Event('blur'))
    run()
    expect(reader).toHaveBeenCalled()
    expect(deliveries).toEqual([])
  } finally {
    reader.mockRestore()
  }
})

it('keeps one unexpanded registration for every gesture across source settings', () => {
  const left = rule(GestureKey.SWIPE_LEFT)
  const { input } = setup(left)
  const scan = vi.spyOn(input.registry, 'getEventNames')

  try {
    for (const wheelSwipe of ['normal', 'off', 'reverse'] as const) {
      input.configureGestures({ swipeContacts: 2, wheelSwipe })
      const bindings = input['bindings'].get(InputType.GESTURE)

      expect(bindings).toHaveLength(1)
      expect(bindings?.[0].combo).toBe(left)
      expect(bindings?.[0].combo.keys).toEqual([GestureKey.SWIPE_LEFT])
    }

    expect(scan).not.toHaveBeenCalled()
  } finally {
    scan.mockRestore()
  }
})

it('releases transient keys even when a callback throws, leaving held keys alone', () => {
  const { input } = setup({
    ...rule(GestureKey.SWIPE_LEFT),

    callback() {
      throw new Error('test veto')
    }
  })
  const active = input['activeKeys']

  active.add('A')
  const add = vi.spyOn(active, 'add')

  try {
    expect(() =>
      input.connectMotionSource((submit) => {
        submit({ deltaX: -65, deltaY: 0, durationMs: 100 })
      })
    ).toThrow('test veto')
    expect(add).toHaveBeenCalledWith(GestureKey.SWIPE_LEFT)
    expect([...active]).toEqual(['A'])
  } finally {
    add.mockRestore()
  }
})

it('uses a single directional key from touch, wheel and an external source', () => {
  const { input, target, send, seen } = setup({
    type: InputType.GESTURE,
    keys: [GestureKey.SWIPE_LEFT]
  })
  const active = input['activeKeys']
  const delivered: string[][] = []

  input.on('operation', () => {
    delivered.push([...active])
  })

  input.configureGestures({ wheelSwipe: 'normal', swipeContacts: 2 })
  send('pointerdown', 1, 100)
  send('pointerdown', 2, 110)
  send('pointermove', 2, 45)
  send('pointerup', 1, 35)
  send('pointerup', 2, 45)
  target.dispatchEvent(new WheelEvent('wheel', { deltaX: 65 }))
  input.connectMotionSource((submit) => {
    expect(submit({ deltaX: 65, deltaY: 0, durationMs: 100 })).toBe(false)
    expect(submit({ deltaX: -65, deltaY: 0, durationMs: 100 })).toBe(true)
  })()

  expect(seen.map((raw) => raw.source?.kind)).toEqual([
    'pointer',
    'wheel',
    'motion'
  ])
  for (const raw of seen) {
    expect(raw.keys).toEqual([GestureKey.SWIPE_LEFT])
    expect(raw.gesture).toMatchObject({
      direction: 'left'
    })
  }

  expect(delivered).toEqual(Array(3).fill([GestureKey.SWIPE_LEFT]))
  expect(active.size).toBe(0)
})

it('compares the full nested chord and restores the outer active key', () => {
  const { input, target, seen } = setup(
    rule(GestureKey.SWIPE_LEFT),
    rule(GestureKey.SWIPE_RIGHT),
    rule(GestureKey.SWIPE_LEFT, GestureKey.SWIPE_RIGHT),
    { type: InputType.KEYBOARD, keys: ['A'] }
  )
  let submit!: (motion: {
    deltaX: number
    deltaY: number
    durationMs: number
  }) => boolean
  const disconnect = input.connectMotionSource((push) => {
    submit = push
  })
  const active = input['activeKeys']
  const outer: string[][] = []

  input.on('operation', (raw) => {
    if (raw.keys.length === 1 && raw.keys[0] === GestureKey.SWIPE_LEFT) {
      outer.push([...active])
      target.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true })
      )
      target.dispatchEvent(
        new KeyboardEvent('keyup', { code: 'KeyA', bubbles: true })
      )
      submit({ deltaX: 60, deltaY: 0, durationMs: 50 })
      outer.push([...active])
    }
  })
  submit({ deltaX: -60, deltaY: 0, durationMs: 50 })
  expect(seen.map((raw) => raw.keys)).toEqual([
    [GestureKey.SWIPE_LEFT],
    ['A'],
    [GestureKey.SWIPE_LEFT, GestureKey.SWIPE_RIGHT]
  ])
  expect(outer).toEqual(Array(2).fill([GestureKey.SWIPE_LEFT]))
  expect(active.size).toBe(0)
  disconnect()
})

it('cannot deliver a measured key that is absent from activeKeys', () => {
  const { input, seen } = setup(rule(GestureKey.SWIPE_LEFT))
  const active = input['activeKeys']
  const add = active.add.bind(active)
  const omit = vi
    .spyOn(active, 'add')
    .mockImplementation((key) =>
      key === GestureKey.SWIPE_LEFT ? active : add(key)
    )

  try {
    input.connectMotionSource((submit) => {
      const left = { deltaX: -60, deltaY: 0, durationMs: 50 }

      expect(submit(left)).toBe(false)
      expect(seen).toHaveLength(0)
      omit.mockRestore()
      expect(submit(left)).toBe(true)
      expect(seen).toHaveLength(1)
    })()
    expect(active.size).toBe(0)
  } finally {
    omit.mockRestore()
  }
})

it.each([
  [GestureKey.SWIPE_LEFT, 60, 0],
  [GestureKey.SWIPE_RIGHT, -60, 0],
  [GestureKey.SWIPE_UP, 0, 60],
  [GestureKey.SWIPE_DOWN, 0, -60]
] as const)(
  'reserves only the mapped direction for %s and dispatches once at the threshold',
  (key, dx, dy) => {
    const { input, target, seen } = setup({
      type: InputType.GESTURE,
      keys: [key]
    })

    input.configureGestures({ wheelSwipe: 'normal', wheelDefault: 'handled' })

    const scroll = (part: number) =>
      !target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaX: dx * part,
          deltaY: dy * part,
          cancelable: true
        })
      )

    expect(scroll(-0.5)).toBe(false)
    expect(scroll(0.5)).toBe(true)
    expect(seen).toHaveLength(0)
    expect(input['activeKeys'].size).toBe(0)
    expect(scroll(0.5)).toBe(true)
    expect(seen.map((raw) => raw.keys)).toEqual([[key]])
    expect(input['activeKeys'].size).toBe(0)
  }
)
