// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { subscribeToEndTransaction } from '@asyra/reactive-events'
import type { RawInputEvent, SystemContextSnapshot } from '@asyra/utils'
import {
  beginFeatureSystemRuntime,
  defineFeature,
  disposeFeatureSystem,
  getFeatureRegistry,
  getSessionManager,
  setCorePackages
} from '../src'

const listeners = new Map<
  string,
  (raw: RawInputEvent) => void | Promise<void>
>()
const snapshot = vi.fn(() => ({}) as SystemContextSnapshot)
const onEnd = vi.fn()
const onUpdate = vi.fn()
const registry = getFeatureRegistry()

function emit(event: string) {
  const listener = listeners.get(event)

  if (!listener) {
    throw new Error(`Missing input binding for ${event}`)
  }

  return listener({ type: event, detail: {} } as RawInputEvent)
}

beforeEach(async () => {
  vi.clearAllMocks()
  setCorePackages({
    inputSystem: {
      on: (name, callback) => listeners.set(name, callback),

      off: (name) => listeners.delete(name)
    },
    systemContext: { getSystemContextSnapshot: snapshot }
  })
  defineFeature('move', 'drag', {
    session: {
      onStart: () => ({}),

      onUpdate,
      onEnd
    }
  })
  await emit('drag.start')
  snapshot.mockClear()
})

afterEach(async () => {
  await disposeFeatureSystem(snapshot)
  beginFeatureSystemRuntime()
})

const modes = ['queued', 'immediate', 'session'] as const

function register(
  mode: (typeof modes)[number],
  name: string,
  priority: number,
  exclusive = true
) {
  const run = vi.fn(() => ({}))

  defineFeature(name, 'action', {
    priority,
    exclusive,
    ...(mode === 'session'
      ? { session: { onStart: run } }
      : { executionMode: mode, execution: run })
  })

  return run
}

it.each(modes)(
  'ignores an entirely disabled %s input without disturbing a drag or its transaction',
  async (mode) => {
    const event = mode === 'session' ? 'action.start' : 'action'
    const first = register(mode, 'first', 10)
    const second = register(mode, 'second', 1)
    const original = getSessionManager().getActiveSession('drag')
    const binding = listeners.get(event)
    const ended = vi.fn()
    const subscription = subscribeToEndTransaction(ended)

    ended.mockClear()
    try {
      registry.setInteractionEnabled('first', false)
      registry.setInteractionEnabled('second', false)
      await emit(event)
      expect(onEnd).not.toHaveBeenCalled()
      expect(getSessionManager().getActiveSession('drag')).toBe(original)
      expect(ended).not.toHaveBeenCalled()
      expect(snapshot).not.toHaveBeenCalled()
      expect(first).not.toHaveBeenCalled()
      expect(second).not.toHaveBeenCalled()
      await emit('drag.update')
      expect(onUpdate).toHaveBeenCalledOnce()
      registry.setInteractionEnabled('second', true)
      expect(listeners.get(event)).toBe(binding)
      await emit(event)
      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledOnce()
      expect(onEnd).toHaveBeenCalledOnce()
      expect(onEnd.mock.calls[0][0].detail.cancelled).toBe(true)
    } finally {
      subscription.unsubscribe()
    }
  }
)

it.each(modes)(
  'uses enabled participants in priority order for a shared %s input',
  async (mode) => {
    const first = register(mode, 'first', 10)
    const last = register(mode, 'last', 0)
    const second = register(mode, 'second', 7, false)
    const third = register(mode, 'third', 3)

    registry.setInteractionEnabled('first', false)
    await emit(mode === 'session' ? 'action.start' : 'action')
    expect(onEnd).toHaveBeenCalledOnce()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledOnce()
    expect(third).toHaveBeenCalledOnce()
    expect(onEnd).toHaveBeenCalledBefore(second)
    expect(second).toHaveBeenCalledBefore(third)
    expect(last).not.toHaveBeenCalled()
    expect(snapshot).toHaveBeenCalledOnce()
  }
)

it('does not let a disabled immediate input suppress the next command', async () => {
  const disabled = register('immediate', 'disabled', 1)
  const enabled = vi.fn(() => ({}))

  registry.setInteractionEnabled('disabled', false)
  defineFeature('enabled', 'other', {
    executionMode: 'immediate',
    execution: enabled
  })
  await Promise.all([emit('action'), emit('other')])
  expect(disabled).not.toHaveBeenCalled()
  expect(enabled).toHaveBeenCalledOnce()
  expect(onEnd.mock.calls[0][0].detail.cancelledBy).toBe('other')
})

it.each(['queued', 'session'] as const)(
  'rechecks a waiting %s input before cancelling the active session',
  async (mode) => {
    const next = register(mode, 'next', 1)
    const pending = emit(mode === 'session' ? 'action.start' : 'action')

    registry.setInteractionEnabled('next', false)
    await pending
    expect(onEnd).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
    expect(snapshot).not.toHaveBeenCalled()
  }
)

it('ignores a direct start when disabled and lets existing participants finish', async () => {
  const manager = getSessionManager()

  registry.setInteractionEnabled('move', false)
  expect(manager.hasSessionHandlers('drag')).toBe(true)
  expect(await manager.handleStart('drag', snapshot())).toBe(false)
  expect(onEnd).not.toHaveBeenCalled()
  await emit('drag.update')
  await emit('drag.end')
  expect(onUpdate).toHaveBeenCalledOnce()
  expect(onEnd).toHaveBeenCalledOnce()
  expect(onEnd.mock.calls[0][0].detail?.cancelled).not.toBe(true)
})

it.each(['queued', 'session'] as const)(
  'does not replay a disabled %s input after a same-turn re-enable',
  async (mode) => {
    const next = register(mode, 'next', 1)

    registry.setInteractionEnabled('next', false)
    const ignored = emit(mode === 'session' ? 'action.start' : 'action')

    registry.setInteractionEnabled('next', true)
    await ignored
    expect(next).not.toHaveBeenCalled()
    expect(onEnd).not.toHaveBeenCalled()
    expect(snapshot).not.toHaveBeenCalled()
  }
)

it('rechecks an immediate command after a running update settles', async () => {
  const next = register('immediate', 'next', 1)
  const started = Promise.withResolvers<undefined>()
  const release = Promise.withResolvers<undefined>()

  onUpdate.mockImplementationOnce(() => {
    started.resolve(undefined)

    return release.promise
  })
  const update = emit('drag.update')

  await started.promise
  snapshot.mockClear()
  const pending = emit('action')

  registry.setInteractionEnabled('next', false)
  release.resolve(undefined)
  await Promise.all([update, pending])
  expect(snapshot).not.toHaveBeenCalled()
  expect(next).not.toHaveBeenCalled()
  expect(onEnd).not.toHaveBeenCalled()
  await emit('drag.end')
  expect(onEnd).toHaveBeenCalledOnce()
})

it('keeps a disabled direct start from entering the next enabled period', async () => {
  const next = register('session', 'next', 1)

  registry.setInteractionEnabled('next', false)
  const pending = getSessionManager().handleStart('action', snapshot())

  registry.setInteractionEnabled('next', true)
  expect(await pending).toBe(false)
  expect(next).not.toHaveBeenCalled()
  expect(onEnd).not.toHaveBeenCalled()
})
