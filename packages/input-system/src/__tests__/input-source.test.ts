import { afterEach, expect, it, vi } from 'vitest'
import {
  GestureKey,
  InputType,
  PointerKey,
  type RawInputEvent
} from '@asyra/utils'
import { InputSystem, type InputEventCombo } from '../index.js'

const inputs: InputSystem[] = []

function watch(...bindings: InputEventCombo[]) {
  const input = new InputSystem()
  const canvas = document.createElement('canvas')
  const seen: RawInputEvent[] = []

  inputs.push(input)
  document.body.append(canvas)
  input.switchWatchedElement(canvas, Symbol())
  input.registry.register('action', bindings)
  input.on('action', (raw) => {
    seen.push(raw)
  })

  return { input, canvas, seen }
}

afterEach(() => {
  inputs.splice(0).forEach((input) => input.resetRuntime())
  document.body.replaceChildren()
  vi.useRealTimers()
})

it('keeps the physical key for both keyboard modes and omits it on synthetic cancellation', () => {
  const { canvas, seen } = watch(
    { type: InputType.KEYBOARD, keys: ['Enter'] },
    { type: InputType.KEYBOARD, keys: ['Enter'], keyboardMode: 'held' }
  )
  const key = new KeyboardEvent('keydown', {
    bubbles: true,
    key: 'Enter',
    code: 'NumpadEnter',
    location: 3
  })

  canvas.dispatchEvent(key)
  expect(seen).toHaveLength(2)
  for (const raw of seen) {
    expect(raw.keys).toEqual(['Enter'])
    expect(raw.source?.kind === 'keyboard' && raw.source.event).toBe(key)
  }

  window.dispatchEvent(new Event('blur'))
  expect(seen[2].keyboard?.phase).toBe('cancel')
  expect(seen[2].source).toBeUndefined()
})

it('keeps line and page units on the sample seen by both callback and listener', () => {
  const sources: unknown[] = []
  const { canvas, seen } = watch({
    type: InputType.WHEEL,
    keys: [PointerKey.WHEEL],

    callback(raw) {
      sources.push(raw.source?.kind === 'wheel' && raw.source.event)
    }
  })

  for (const mode of [0, 1, 2]) {
    const event = new WheelEvent('wheel', { deltaY: 2, deltaMode: mode })

    canvas.dispatchEvent(event)
    const raw = seen[mode]

    expect(sources[mode]).toBe(event)
    expect(raw.source?.kind === 'wheel' && raw.source.event).toBe(event)
    expect(raw.pointer.deltaY).toBe(2)
  }
})

it('reports the trigger sample separately from the accumulated wheel swipe', () => {
  const { input, canvas, seen } = watch({
    type: InputType.GESTURE,
    keys: [GestureKey.SWIPE],
    gesture: { direction: 'left' }
  })

  input.configureGestures({ wheelSwipe: 'normal' })
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 20 }))
  const last = new WheelEvent('wheel', { deltaX: 35 })

  canvas.dispatchEvent(last)
  expect(seen).toHaveLength(1)
  expect(seen[0].pointer.deltaX).toBe(-55)
  const source = seen[0].source

  expect(source?.kind === 'wheel' && source.event).toBe(last)
})

it('preserves pen samples for the original press, threshold crossing and release', () => {
  const { canvas, seen } = watch(
    ...(['start', 'update', 'end'] as const).map((phase) => ({
      type: InputType.GESTURE,
      keys: [GestureKey.DRAG],
      gesture: { phase }
    }))
  )
  const events = ['pointerdown', 'pointermove', 'pointerup'].map(
    (type, index) =>
      new PointerEvent(type, {
        pointerId: 2,
        isPrimary: true,
        pointerType: 'pen',
        pressure: [0.25, 0.75, 0][index],
        tiltX: 27,
        clientX: index ? 15 : 5
      })
  )

  for (const event of events) {
    canvas.dispatchEvent(event)
  }

  expect(seen).toHaveLength(3)
  seen.forEach((raw, index) => {
    expect(raw.source?.kind === 'pointer' && raw.source.event).toBe(
      events[index]
    )
  })
})

it('keeps the exact press for long press without a new device sample', () => {
  vi.useFakeTimers()
  const { canvas, seen } = watch({
    type: InputType.GESTURE,
    keys: [GestureKey.LONG_PRESS]
  })
  const event = new PointerEvent('pointerdown', {
    pointerId: 1,
    isPrimary: true,
    pointerType: 'touch'
  })

  canvas.dispatchEvent(event)
  vi.advanceTimersByTime(500)
  const source = seen[0].source

  expect(source?.kind === 'pointer' && source.event).toBe(event)
})

it('keeps each mapping independent if an earlier one changes its coordinates and vetoes', () => {
  const mapping = {
    type: InputType.POINTER,
    keys: [PointerKey.LEFT_MOUSE_DOWN]
  }
  const { canvas, seen } = watch(
    {
      ...mapping,

      callback(raw) {
        raw.pointer.clientX = 1
        raw.keys.pop()

        return false
      }
    },
    mapping
  )
  const event = new MouseEvent('mousedown', { clientX: 35 })

  canvas.dispatchEvent(event)
  expect(seen).toHaveLength(1)
  expect(seen[0].pointer.clientX).toBe(35)
  expect(seen[0].source?.kind === 'mouse' && seen[0].source.event).toBe(event)
})

it('pairs a native pointer exactly once without rounding the press or crossing the threshold early', () => {
  const { canvas, seen } = watch(
    { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_DOWN] },
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE],
      dragThreshold: 4
    },
    { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_UP] }
  )

  const pair = (phase: string, x: number) => {
    const options = {
      pointerType: 'mouse',
      pointerId: 1,
      buttons: phase === 'up' ? 0 : 1,
      clientX: x,
      clientY: 10.25
    }
    const pointer = new PointerEvent('pointer' + phase, options)
    const mouse = new MouseEvent('mouse' + phase, {
      ...options,
      clientX: Math.floor(x),
      clientY: 10
    })

    canvas.dispatchEvent(pointer)
    canvas.dispatchEvent(mouse)

    return { kind: 'pointer', event: pointer, mouseEvent: mouse }
  }

  const down = pair('down', 20.75)

  pair('move', 24.25)
  expect(seen).toHaveLength(1)
  const move = pair('move', 24.75)
  const up = pair('up', 24.75)

  expect(seen.map((raw) => raw.source)).toEqual([down, move, up])
  expect(seen.map((raw) => raw.pointer.clientX)).toEqual([20, 24, 24])
  expect({ ...seen[0] }).not.toHaveProperty('source')
  canvas.dispatchEvent(new MouseEvent('mouseup', { clientX: 24, clientY: 10 }))
  expect(seen[3].source?.kind).toBe('mouse')
})

it.each([
  'phase',
  'position',
  'button',
  'target',
  'cancel',
  'block',
  'touch',
  'detach'
])('rejects a stale or unrelated pointer after %s', (reason) => {
  const { input, canvas, seen } = watch({
    type: InputType.POINTER,
    keys: [PointerKey.LEFT_MOUSE_DOWN]
  })
  const child = document.createElement('span')

  canvas.append(child)
  const target = reason === 'target' ? child : canvas

  target.dispatchEvent(
    new PointerEvent(reason === 'phase' ? 'pointermove' : 'pointerdown', {
      bubbles: true,
      pointerType: reason === 'touch' ? 'touch' : 'mouse',
      button: reason === 'button' ? 2 : 0,
      buttons: 1,
      clientX: reason === 'position' ? 19.5 : 20.5
    })
  )
  if (reason === 'cancel') {
    canvas.dispatchEvent(
      new PointerEvent('pointercancel', { pointerType: 'mouse' })
    )
  }

  if (reason === 'block') {
    input.setPointerCaptureBlock(true)
    input.setPointerCaptureBlock(false)
  }

  if (reason === 'detach') {
    input.detachBrowserHost()
    input.switchWatchedElement(canvas)
  }

  const mouse = new MouseEvent('mousedown', { buttons: 1, clientX: 20 })

  canvas.dispatchEvent(mouse)
  expect(seen).toHaveLength(1)
  expect(seen[0].source?.kind === 'mouse' && seen[0].source.event).toBe(mouse)
})

it('delivers a paired mouse press only to the nearest watched element', () => {
  const down = { type: InputType.POINTER, keys: [PointerKey.LEFT_MOUSE_DOWN] }
  const outer = watch(down)
  const inner = watch(down)

  outer.canvas.append(inner.canvas)
  const init = { bubbles: true, buttons: 1, button: 0 }

  inner.canvas.dispatchEvent(
    new PointerEvent('pointerdown', {
      ...init,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      clientX: 20.75
    })
  )
  inner.canvas.dispatchEvent(
    new MouseEvent('mousedown', { ...init, clientX: 20 })
  )
  expect(inner.seen).toHaveLength(1)
  const source = inner.seen[0].source

  expect(source?.kind === 'pointer' && source.event.clientX).toBe(20.75)
  expect(outer.seen).toHaveLength(0)
})
