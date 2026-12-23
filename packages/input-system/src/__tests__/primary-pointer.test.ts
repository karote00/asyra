import { afterEach, expect, it, vi } from 'vitest'
import {
  GestureKey,
  InputType,
  MouseButton,
  PointerKey,
  type RawInputEvent
} from '@asyra/utils'
import { InputSystem } from '../input-system.js'

const systems: InputSystem[] = []

afterEach(() => {
  systems.splice(0).forEach((input) => input.dispose())
})

function board(
  target: HTMLElement | Window = document.createElement('canvas')
) {
  const input = new InputSystem()

  systems.push(input)
  const phases: string[] = []
  const samples: RawInputEvent[] = []
  const down = PointerKey.LEFT_MOUSE_DOWN
  const move = PointerKey.LEFT_MOUSE_MOVE
  const up = PointerKey.LEFT_MOUSE_UP

  input.registry.registerKeyCombinations({
    start: [{ type: InputType.POINTER, keys: [down] }],
    update: [{ type: InputType.POINTER, keys: [down, move], dragThreshold: 5 }],
    end: [{ type: InputType.POINTER, keys: [up] }]
  })
  for (const phase of ['start', 'update', 'end']) {
    input.on(phase, (event) => {
      phases.push(phase)
      samples.push(event)
    })
  }

  input.attachBrowserHost(window, target)

  function send(type: string, init: PointerEventInit = {}) {
    const event = new PointerEvent(type, {
      pointerType: 'touch',
      pointerId: 7,
      isPrimary: true,
      button: type === 'pointermove' ? -1 : 0,
      buttons: type === 'pointerup' ? 0 : 1,
      cancelable: true,
      bubbles: true,
      clientX: 20,
      clientY: 30,
      ...init
    })

    target.dispatchEvent(event)

    return event
  }

  return { input, target, phases, samples, send }
}

it.each(['touch', 'pen'])(
  'uses the registered primary mappings and threshold for %s',
  (pointerType) => {
    const { send, phases, samples } = board()
    const down = send('pointerdown', { pointerType, shiftKey: true })

    send('pointermove', { pointerType, clientX: 24 })
    send('pointermove', { pointerType, clientX: 25 })
    send('pointermove', { pointerType, clientX: 20 })
    send('pointerup', { pointerType })
    expect(phases).toEqual(['start', 'update', 'update', 'end'])
    expect(samples.map((event) => event.pointer.clientX)).toEqual([
      20, 25, 20, 20
    ])
    expect(
      samples.every((event) => event.pointer.button === MouseButton.LEFT)
    ).toBe(true)
    expect(samples[0].modifiers.shift).toBe(true)
    expect(samples[1].modifiers.shift).toBe(false)
    expect(down.defaultPrevented).toBe(true)
  }
)

it('routes native mouse counts once and leaves mouse hover and button chords alone', () => {
  const { target, send, phases, samples } = board()

  for (const type of ['down', 'move', 'up']) {
    const options = {
      button: 0,
      buttons: type === 'up' ? 0 : 1,
      clientX: type === 'down' ? 2 : 20
    }

    expect(
      send('pointer' + type, { ...options, pointerType: 'mouse' })
        .defaultPrevented
    ).toBe(false)
    target.dispatchEvent(
      new MouseEvent('mouse' + type, { ...options, detail: 2 })
    )
  }

  expect(phases).toEqual(['start', 'update', 'end'])
  expect(samples[0].pointer.clickCount).toBe(2)
})

it('keeps one owner across secondary contacts, other devices and unrelated capture loss', () => {
  const { send, phases, target } = board()

  send('pointerdown')
  send('pointerdown', { pointerId: 8, isPrimary: false })
  send('pointerdown', { pointerType: 'pen', pointerId: 9 })
  send('pointerup', { pointerId: 8, isPrimary: false })
  send('lostpointercapture', { pointerId: 9 })
  send('pointercancel', { pointerId: 8 })
  target.dispatchEvent(new MouseEvent('mousedown'))
  target.dispatchEvent(new MouseEvent('mouseup'))
  send('pointermove', { clientX: 31 })
  send('pointerup')
  expect(phases).toEqual(['start', 'update', 'end'])
})

it.each([
  'pointercancel',
  'lostpointercapture',
  'blur',
  'reset',
  'detach',
  'capture'
])('retires a contact on %s and ignores late samples', (reason) => {
  const { input, send, phases, target } = board()

  send('pointerdown')
  if (reason === 'blur') {
    window.dispatchEvent(new Event('blur'))
  } else if (reason === 'reset') {
    input.reset()
    input.on('end', () => {
      phases.push('end')
    })
    input.on('start', () => {
      phases.push('start')
    })
  } else if (reason === 'detach') {
    input.detachBrowserHost()
    input.attachBrowserHost(window, target)
  } else if (reason === 'capture') {
    input.setPointerCaptureBlock(true, 'overlay')
    input.setPointerCaptureBlock(false, 'overlay')
  } else {
    send(reason)
  }

  send('pointermove', { clientX: 50 })
  send('pointerup')
  send('pointerdown', { pointerId: 12 })
  send('pointerup', { pointerId: 12 })
  expect(phases).toEqual(['start', 'start', 'end'])
})

it('leaves already claimed pointers, secondary contacts and blocked input alone', () => {
  const { input, send, phases, target } = board()

  target.addEventListener('pointerdown', (event) => event.preventDefault(), {
    once: true,
    capture: true
  })
  send('pointerdown')
  send('pointerup')
  send('pointerdown', { isPrimary: false })
  send('pointerdown', { pointerType: 'pen', button: 2, buttons: 2 })
  input.setPointerCaptureBlock(true)
  send('pointerdown')
  input.setPointerCaptureBlock(false)
  send('pointerup')
  expect(phases).toEqual([])
})

it('scopes browser panning and capture to the attached surface and restores it on a switch', () => {
  const surface = document.createElement('canvas')

  document.body.append(surface)
  surface.style.touchAction = 'pan-y'
  surface.setPointerCapture = vi.fn()
  surface.hasPointerCapture = () => true
  surface.releasePointerCapture = vi.fn()
  const { input, send, phases } = board(surface)

  expect(surface.style.touchAction).toBe('none')
  send('pointerdown')
  expect(surface.setPointerCapture).toHaveBeenCalledWith(7)
  input.switchWatchedElement(document.createElement('canvas'))
  expect(surface.releasePointerCapture).toHaveBeenCalledWith(7)
  surface.remove()
  expect(surface.style.touchAction).toBe('pan-y')
  send('pointerup')
  expect(phases).toEqual(['start'])
})

it('leaves native controls and the page scrollable when no surface claims input', () => {
  const canvas = document.createElement('canvas')
  const input = new InputSystem()

  systems.push(input)
  canvas.style.touchAction = 'pan-y'
  input.attachBrowserHost(window, canvas)
  expect(canvas.style.touchAction).toBe('pan-y')

  const down = () =>
    new PointerEvent('pointerdown', {
      pointerType: 'touch',
      pointerId: 3,
      isPrimary: true,
      button: 0,
      bubbles: true,
      cancelable: true
    })

  expect(canvas.dispatchEvent(down())).toBe(true)
  input.registry.register('drag', [
    {
      type: InputType.POINTER,
      keys: [PointerKey.LEFT_MOUSE_DOWN, PointerKey.LEFT_MOUSE_MOVE]
    }
  ])
  expect(canvas.style.touchAction).toBe('none')
  input.registry.unregister('drag')
  expect(canvas.style.touchAction).toBe('pan-y')
  const { phases } = board(window)
  const field = document.createElement('input')

  document.body.append(field)
  try {
    expect(field.dispatchEvent(down())).toBe(true)
    expect(phases).toEqual([])
  } finally {
    field.remove()
  }
})

it('keeps a mouse press intact when another contact arrives and releases', () => {
  const { target, send, phases } = board()

  target.dispatchEvent(new MouseEvent('mousedown'))
  send('pointerdown')
  send('pointercancel')
  target.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 17 }))
  target.dispatchEvent(new MouseEvent('mouseup'))
  expect(phases).toEqual(['start', 'update', 'end'])
})

it('uses one contact path when gestures are added and removed at runtime', () => {
  const canvas = document.createElement('canvas')

  canvas.style.touchAction = 'pan-y'
  const { input, send, phases, samples } = board(canvas)
  const tap = { type: InputType.GESTURE, keys: [GestureKey.TAP] }

  input.registry.setGestureBindings('start', [tap])
  send('pointerdown')
  expect(phases).toEqual([])
  send('pointerup')
  expect(phases).toEqual(['start'])
  expect(samples[0].gesture?.key).toBe(GestureKey.TAP)
  input.registry.setGestureBindings('start', [])
  expect(canvas.style.touchAction).toBe('none')
  send('pointerdown')
  send('pointerup')
  expect(phases).toEqual(['start', 'start', 'end'])
  expect(samples[1].gesture).toBeUndefined()
  input.registry.clear()
  expect(canvas.style.touchAction).toBe('pan-y')
  expect(send('pointerdown').defaultPrevented).toBe(false)
})

it('keeps the direct press on devices outside a gesture binding', () => {
  const { input, send, samples } = board()

  input.registry.register('pen', [
    {
      type: InputType.GESTURE,
      keys: [GestureKey.TAP],
      gesture: { device: 'pen' }
    }
  ])
  const pen = vi.fn()

  input.on('pen', pen)
  send('pointerdown')
  send('pointerup')
  send('pointerdown', { pointerType: 'pen' })
  send('pointerup', { pointerType: 'pen' })
  expect(samples).toHaveLength(2)
  expect(pen).toHaveBeenCalledOnce()
})

it('leaves nested controls and a scoped child editor with their own owner', () => {
  const parent = document.createElement('div')
  const button = document.createElement('button')
  const inner = document.createElement('canvas')

  parent.append(button, inner)
  const outer = board(parent)
  const child = board(inner)

  child.input.switchWatchedElement(inner, Symbol())
  const press = new PointerEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerType: 'touch',
    button: 0
  })

  expect(button.dispatchEvent(press)).toBe(true)
  child.send('pointerdown')
  child.send('pointermove', { clientX: 40 })
  child.send('pointerup')
  expect(child.phases).toEqual(['start', 'update', 'end'])
  expect(outer.phases).toEqual([])
})

it('aborts a contact when its last primary mapping goes away', () => {
  const { input, send, phases, samples } = board()

  send('pointerdown')
  input.registry.unregister('start')
  input.registry.unregister('end')
  expect(samples[0].pointer.signal?.aborted).toBe(false)
  input.registry.unregister('update')
  expect(samples[0].pointer.signal?.aborted).toBe(true)
  send('pointerup')
  expect(phases).toEqual(['start'])
})
