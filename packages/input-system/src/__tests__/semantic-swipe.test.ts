import { afterEach, expect, it, vi } from 'vitest'
import { GestureKey, InputType, ModifierKey, PointerKey } from '@asyra/utils'
import {
  InputSystem,
  type InputEventCombo,
  type MotionInput
} from '../index.js'

const left: InputEventCombo = {
  type: InputType.GESTURE,
  keys: [GestureKey.SWIPE],
  gesture: { direction: 'left' },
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
      keys: [GestureKey.SWIPE],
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

  for (const filter of [
    { contacts: 3 },
    { device: 'touch' as const },
    { device: 'wheel' as const }
  ]) {
    input.registry.setGestureBindings('command', [
      { ...left, gesture: { direction: 'left', ...filter } }
    ])
    expect(submit(stroke)).toBe(false)
    if (filter.device !== 'wheel') {
      wheel(-72)
    }
  }

  expect(receive).toHaveBeenCalledOnce()
  expect(continuous).toHaveBeenCalledTimes(3)
})

it('checks motion at the input boundary and honors removal, veto, ordering, and isolation', () => {
  const { input, receive } = setup()
  const other = setup()
  const { submit, disconnect, stopped } = connect(input)
  const reject = vi.fn(() => false)
  const first = vi.fn()

  input.registry.register('veto', [
    { ...left, callback: reject, gesture: { priority: 3, exclusive: true } }
  ])
  input.registry.register('onlyModified', [
    { ...left, modifiers: [ModifierKey.SHIFT], callback: first }
  ])
  input.registry.register('first', [
    { ...left, gesture: { priority: 2, exclusive: true } }
  ])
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

it('blocks input during a press and invalidates the old source on detach and runtime reset', () => {
  const { input, receive, contact } = setup()
  const first = connect(input)

  contact('down', 1, 90)
  expect(first.submit(stroke)).toBe(false)
  contact('cancel', 1, 90)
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

  input.registry.register('change', [
    {
      ...left,
      gesture: { priority: 10 },

      callback: () => {
        input.registry.unregister('command')

        return false
      }
    }
  ])
  expect(submit(stroke)).toBe(false)
  expect(receive).toHaveBeenCalledOnce()
})
