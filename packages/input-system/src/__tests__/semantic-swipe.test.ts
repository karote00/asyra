import { afterEach, expect, it, vi } from 'vitest'
import {
  type RawInputEvent,
  GestureKey,
  InputType,
  ModifierKey,
  PointerKey
} from '@asyra/utils'
import {
  InputSystem,
  type InputEventCombo,
  type MotionInput
} from '../index.js'

const left: InputEventCombo = {
  type: InputType.GESTURE,
  keys: [GestureKey.SWIPE_LEFT],
  detail: { command: 'previous' }
}
const stroke = { deltaX: -60, deltaY: 0, durationMs: 130 }
const inputs: InputSystem[] = []

function setup(rule = left) {
  const input = new InputSystem()
  const host = document.createElement('div')
  const receive = vi.fn()

  inputs.push(input)
  document.body.append(host)
  input.switchWatchedElement(host, Symbol())
  input.registry.register('command', [rule])
  input.on('command', receive)

  function wheel(deltaX: number) {
    return !host.dispatchEvent(
      new WheelEvent('wheel', { deltaX, cancelable: true })
    )
  }

  function contact(phase: string, id: number, x: number) {
    host.dispatchEvent(
      new PointerEvent('pointer' + phase, {
        pointerId: id,
        isPrimary: id === 1,
        button: 0,
        pointerType: 'touch',
        clientX: x
      })
    )
  }

  return { input, receive, wheel, contact }
}

function connect(input: InputSystem) {
  let submit!: (sample: MotionInput) => boolean
  const stopped = vi.fn()
  const disconnect = input.connectMotionSource((send, signal) => {
    submit = send
    signal.addEventListener('abort', stopped)
  })

  return { submit, disconnect, stopped }
}

afterEach(() => {
  inputs.splice(0).forEach((input) => input.resetRuntime())
  document.body.replaceChildren()
})

it('recognizes touch, pixel scroll and a later motion source through one unchanged rule', () => {
  const { input, receive, wheel, contact } = setup()
  const original = input.registry.getCombinations('command')

  input.configureGestures({ swipeContacts: 2, wheelSwipe: 'normal' })
  contact('down', 1, 90)
  contact('up', 1, 10)
  expect(receive).not.toHaveBeenCalled()
  contact('down', 1, 90)
  contact('down', 2, 100)
  contact('move', 2, 40)
  contact('up', 1, 30)
  contact('up', 2, 40)
  wheel(24)
  wheel(32)
  wheel(50)
  expect(receive).toHaveBeenCalledTimes(2)
  const { submit } = connect(input)

  expect(submit(stroke)).toBe(true)
  expect(receive.mock.calls.map(([raw]) => raw.gesture.device)).toEqual([
    'touch',
    'wheel',
    'external'
  ])
  for (const [raw] of receive.mock.calls) {
    expect(raw).toMatchObject({
      type: InputType.GESTURE,
      keys: [GestureKey.SWIPE_LEFT],
      gesture: { direction: 'left', phase: 'trigger' },
      detail: left.detail
    })
  }

  expect(input.registry.getCombinations('command')).toBe(original)
  expect(original).toEqual([left])
})

it('keeps continuous zoom and contact-specific bindings independent until the surface opts in', () => {
  const { input, receive, wheel } = setup()
  const continuous = vi.fn()

  input.registry.register('camera', [
    { type: InputType.WHEEL, keys: [PointerKey.WHEEL] }
  ])
  input.on('camera', continuous)
  wheel(60)
  expect(continuous).toHaveBeenCalledOnce()
  expect(receive).not.toHaveBeenCalled()
  input.configureGestures({ wheelSwipe: 'reverse' })
  wheel(-72)
  expect(receive).toHaveBeenCalledOnce()
  expect(receive.mock.calls[0][0].pointer.deltaX).toBe(-72)
  expect(continuous).toHaveBeenCalledOnce()
  const { submit } = connect(input)

  for (const accepts of [
    (raw: RawInputEvent) => raw.gesture?.contacts === 3,
    (raw: RawInputEvent) => raw.gesture?.device === 'touch',
    (raw: RawInputEvent) => raw.gesture?.device === 'wheel'
  ]) {
    input.registry.setGestureBindings('command', [
      { ...left, callback: accepts }
    ])
    expect(submit(stroke)).toBe(false)
  }

  input.registry.setGestureBindings('command', [
    {
      ...left,

      callback: (raw) => raw.gesture?.device === 'touch'
    }
  ])
  wheel(-72)
  input.registry.setGestureBindings('command', [
    {
      ...left,

      callback: (raw) => raw.gesture?.contacts === 3
    }
  ])
  wheel(-72)

  expect(receive).toHaveBeenCalledOnce()
  expect(continuous).toHaveBeenCalledTimes(3)
})

it('checks motion at the input boundary and honors removal, veto, ordering, and isolation', () => {
  const { input, receive } = setup()
  const other = setup()
  const { submit, disconnect, stopped } = connect(input)
  const reject = vi.fn(() => false)
  const first = vi.fn()

  input.registry.setGestureBindings('command', [])
  input.registry.register('veto', [{ ...left, callback: reject }])
  input.registry.register('onlyModified', [
    { ...left, modifiers: [ModifierKey.SHIFT], callback: first }
  ])
  input.registry.register('first', [{ ...left }])
  input.on('first', first)
  input.configureGestures({ swipeDistance: 54, swipeMs: 200 })
  for (const invalid of [
    { deltaX: NaN },
    { deltaX: -53 },
    { deltaY: Infinity },
    { durationMs: -1 },
    { durationMs: 201 },
    { durationMs: NaN }
  ]) {
    expect(submit({ ...stroke, ...invalid })).toBe(false)
  }

  expect(reject).not.toHaveBeenCalled()
  expect(submit(stroke)).toBe(true)
  expect(first).toHaveBeenCalledOnce()
  expect(reject).toHaveBeenCalledOnce()
  expect(receive).not.toHaveBeenCalled()
  input.registry.unregister('first')
  input.registry.setGestureBindings('command', [])
  expect(submit(stroke)).toBe(false)
  input.registry.setGestureBindings('command')
  expect(submit(stroke)).toBe(true)
  expect(receive).toHaveBeenCalledOnce()
  expect(other.receive).not.toHaveBeenCalled()
  disconnect()
  disconnect()
  expect(stopped).toHaveBeenCalledOnce()
  expect(submit(stroke)).toBe(false)
})

it('routes independent motion during a press and invalidates the old source on detach and runtime reset', () => {
  const { input, receive, contact } = setup()
  const first = connect(input)

  contact('down', 1, 90)
  expect(first.submit(stroke)).toBe(true)
  contact('up', 1, 10)
  expect(receive.mock.calls.map(([raw]) => raw.gesture.device)).toEqual([
    'external',
    'touch'
  ])
  receive.mockClear()
  input.setPointerCaptureBlock(true)
  expect(first.submit(stroke)).toBe(false)
  input.setPointerCaptureBlock(false)
  expect(first.submit(stroke)).toBe(true)
  input.detachBrowserHost()
  expect(first.stopped).toHaveBeenCalledOnce()
  input.switchWatchedElement(document.createElement('div'), Symbol())
  expect(first.submit(stroke)).toBe(false)
  const other = connect(input)

  input.resetRuntime()
  expect(other.stopped).toHaveBeenCalledOnce()
  expect(other.submit(stroke)).toBe(false)
  expect(receive).toHaveBeenCalledOnce()
})

it('keeps an invalid policy atomic and cancels stale mappings inside dispatch', () => {
  const { input, receive, wheel } = setup()

  input.configureGestures({ wheelSwipe: 'normal' })
  for (const swipeContacts of [0, 1.5, 6]) {
    expect(() => input.configureGestures({ swipeContacts })).toThrow(RangeError)
  }

  wheel(55)
  expect(receive).toHaveBeenCalledOnce()
  const { submit } = connect(input)

  input.registry.unregister('command')
  input.registry.register('change', [
    {
      ...left,

      callback: () => {
        input.registry.unregister('command')

        return false
      }
    }
  ])
  input.registry.register('command', [left])
  expect(submit(stroke)).toBe(false)
  expect(receive).toHaveBeenCalledOnce()
})

it.each(['touch', 'wheel', 'external'])(
  'delivers an admitted %s action by name after a listener replacement',
  (device) => {
    const current = vi.fn()
    const { input, receive, wheel, contact } = setup({
      ...left,

      callback() {
        input.registry.unregister('command')
        input.off('command', receive)
        input.registry.register('command', [{ ...left }])
        input.on('command', current)
      }
    })

    input.configureGestures({ wheelSwipe: 'normal' })
    if (device === 'touch') {
      contact('down', 1, 90)
      contact('up', 1, 10)
    } else if (device === 'wheel') {
      wheel(60)
    } else {
      expect(connect(input).submit(stroke)).toBe(true)
    }

    expect(receive).not.toHaveBeenCalled()
    expect(current).toHaveBeenCalledOnce()
    expect(current.mock.calls[0][0].gesture.device).toBe(device)
  }
)

it('keeps an unchanged alternative after a motion callback updates another rule', () => {
  const { input, receive } = setup()

  input.registry.unregister('command')

  input.registry.register('first', [
    {
      ...left,

      callback() {
        input.registry.register('right', [
          { ...left, keys: [GestureKey.SWIPE_RIGHT] }
        ])

        return false
      }
    }
  ])
  input.registry.register('command', [left])
  expect(connect(input).submit(stroke)).toBe(true)
  expect(receive).toHaveBeenCalledOnce()
})

it.each(['detachBrowserHost', 'resetRuntime'] as const)(
  'revokes all senders before running %s cleanup callbacks',
  (method) => {
    const { input, receive } = setup()
    const during: boolean[] = []
    const reconnect = vi.fn()

    input.connectMotionSource((_, signal) => {
      signal.addEventListener('abort', () => {
        during.push(second.submit(stroke))
        input.connectMotionSource(reconnect)
      })
    })
    const second = connect(input)

    input[method]()
    expect(during).toEqual([false])
    expect(reconnect).not.toHaveBeenCalled()
    expect(receive).not.toHaveBeenCalled()
    expect(second.stopped).toHaveBeenCalledOnce()
    expect(second.submit(stroke)).toBe(false)
    if (method === 'resetRuntime') {
      input.registry.register('command', [left])
    }

    expect(connect(input).submit(stroke)).toBe(true)
  }
)
