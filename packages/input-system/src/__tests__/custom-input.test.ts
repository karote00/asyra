// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import {
  GestureKey,
  InputType,
  ModifierKey,
  type RawInputEvent
} from '@asyra/utils'
import { InputSystem, type MotionInput, type MotionSource } from '../index.js'

const button = { type: 'controller.button', keys: ['top', 'left'] }

describe('custom input', () => {
  it('matches the registered type and ordered keys without a browser or held keys', () => {
    const input = new InputSystem()
    const listener = vi.fn()

    input.registry.register('edit', [button])
    input.registry.register('modified', [
      { ...button, modifiers: [ModifierKey.SHIFT] }
    ])
    input.on('edit', listener).on('modified', listener)
    expect(input.dispatchInput({ ...button, type: 'another.device' })).toBe(
      false
    )
    expect(input.dispatchInput({ ...button, keys: ['left', 'top'] })).toBe(
      false
    )
    expect(input.dispatchInput({ ...button, keys: ['top'] })).toBe(false)
    expect(input.dispatchInput(button)).toBe(true)
    expect(listener).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        ...button,
        modifiers: { shift: false, alt: false, ctrl: false, meta: false }
      })
    )
    expect(listener.mock.calls[0][0]).not.toHaveProperty('keyboard')
  })

  it('runs admission before listeners and isolates each matching mapping', () => {
    const input = new InputSystem()
    const detail = { action: 'default' }

    const veto = (raw: RawInputEvent) => {
      raw.keys.pop()
      raw.modifiers.shift = true
      raw.pointer.clientX = 100
      if (raw.detail) {
        raw.detail.action = 'changed'
      }

      return false
    }

    const listener = vi.fn()

    input.registry.register('blocked', [{ ...button, callback: veto, detail }])
    input.on('blocked', listener)
    expect(input.dispatchInput(button)).toBe(false)
    input.registry.register('allowed', [{ ...button, detail }])
    input.on('allowed', listener)
    expect(input.dispatchInput(button)).toBe(true)
    expect(listener).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        keys: ['top', 'left'],
        detail: { action: 'default' },
        pointer: expect.objectContaining({ clientX: 0 }),
        modifiers: expect.objectContaining({ shift: false })
      })
    )
    expect(detail.action).toBe('default')
    expect(button.keys).toHaveLength(2)
  })

  it('routes only on the addressed instance and honors removal and runtime reset', () => {
    const input = new InputSystem()
    const other = new InputSystem()
    const listener = vi.fn()

    other.registry.register('edit', [button])
    other.on('edit', listener)
    expect(input.dispatchInput(button)).toBe(false)
    input.registry.register('edit', [button])
    input.on('edit', listener)
    expect(input.dispatchInput(button)).toBe(true)
    input.registry.unregister('edit')
    expect(input.dispatchInput(button)).toBe(false)
    input.registry.register('edit', [button])
    input.resetRuntime()
    expect(input.dispatchInput(button)).toBe(false)
    expect(listener).toHaveBeenCalledOnce()
    expect(other.dispatchInput(button)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it.each([
    ...Object.values(InputType).map((type) => ({ type, keys: ['tap'] })),
    { type: '  ', keys: ['a'] },
    { type: button.type, keys: [] },
    { type: button.type, keys: [' '] }
  ])(
    'rejects reserved or blank inputs even when registered ($type, $keys)',
    (sample) => {
      const input = new InputSystem()
      const callback = vi.fn()

      input.registry.register('native', [{ ...sample, callback }])
      expect(input.dispatchInput(sample)).toBe(false)
      expect(callback).not.toHaveBeenCalled()
    }
  )
})

it('connects headless motion independently and rolls back a failed connection', () => {
  const input = new InputSystem()
  const stopped = vi.fn()
  const submitters: ((motion: MotionInput) => boolean)[] = []
  const stroke = { deltaX: 0, deltaY: -60, durationMs: 100 }

  const source: MotionSource = (send, signal) => {
    submitters.push(send)
    signal.addEventListener('abort', stopped)
  }

  input.registry.register('next', [
    {
      type: InputType.GESTURE,
      keys: [GestureKey.SWIPE],
      gesture: { direction: 'up' }
    }
  ])
  expect(() =>
    input.connectMotionSource((send, signal) => {
      source(send, signal)
      throw new Error('cannot start')
    })
  ).toThrow('cannot start')
  const release = input.connectMotionSource(source)

  input.connectMotionSource(source)
  expect(submitters.map((run) => run(stroke))).toEqual([false, true, true])
  release()
  expect(submitters.map((run) => run(stroke))).toEqual([false, false, true])
  input.dispose()
  expect(submitters.map((run) => run(stroke))).toEqual([false, false, false])
  expect(stopped).toHaveBeenCalledTimes(3)
})
