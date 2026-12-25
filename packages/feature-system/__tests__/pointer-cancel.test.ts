import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  subscribeToEndTransaction,
  subscribeToStartTransaction
} from '@asyra/reactive-events'
import type { RawInputEvent, SystemContextSnapshot } from '@asyra/utils'
import {
  beginFeatureSystemRuntime,
  defineFeature,
  disposeFeatureSystem,
  getSessionManager,
  setCorePackages
} from '../src'

const bindings = new Map<
  string,
  (input: RawInputEvent) => void | Promise<void>
>()
const snapshot = vi.fn(() => ({}) as SystemContextSnapshot)
const begin = vi.fn()
const end = vi.fn()

beforeEach(() => {
  const opened = subscribeToStartTransaction(begin)
  const closed = subscribeToEndTransaction(end)

  vi.clearAllMocks()
  setCorePackages({
    inputSystem: {
      on: (name, handle) => bindings.set(name, handle),

      off: (name) => bindings.delete(name)
    },
    systemContext: { getSystemContextSnapshot: snapshot }
  })

  return () => {
    opened.unsubscribe()
    closed.unsubscribe()
  }
})

afterEach(async () => {
  vi.useRealTimers()
  await disposeFeatureSystem(snapshot)
  beginFeatureSystemRuntime()
})

function emit(name: string, input: Partial<RawInputEvent> = {}) {
  const handle = bindings.get(name)

  if (!handle) {
    throw new Error('No binding for ' + name)
  }

  return handle(input as RawInputEvent)
}

function press() {
  const release = vi.fn()

  let notify: () => void | Promise<void> = () => undefined

  const started = emit('pan.start', {
    onPointerCancel: (callback) => {
      notify = () => callback('pointercancel')

      return release
    }
  })

  return {
    started,
    release,

    cancel: () => notify()
  }
}

it('serializes interruption after a pending start and update, sharing policy and rollback across participants', async () => {
  const gate = Promise.withResolvers<undefined>()
  const trace: string[] = []
  const onEnd = vi.fn(() => {
    trace.push('commit-current')
  })
  const onCancel = vi.fn(() => {
    trace.push('rollback')

    return undefined
  })

  defineFeature('first', 'pan', {
    priority: 10,
    exclusive: false,
    session: {
      onStart: async () => {
        await gate.promise

        return {}
      },

      onUpdate: () => {
        trace.push('update')
      },

      onEnd
    }
  })
  defineFeature('second', 'pan', {
    cancelPolicy: 'rollback',
    session: {
      onStart: () => ({}),

      onCancel
    }
  })
  const input = press()
  const update = emit('pan.update')
  const cancelled = input.cancel()

  gate.resolve(undefined)
  await Promise.all([input.started, update, cancelled])
  expect(trace).toEqual(['update', 'commit-current', 'rollback'])
  expect(begin).toHaveBeenCalledOnce()
  expect(end).toHaveBeenCalledOnce()
  expect(end.mock.calls[0][0].payload.outcome).toBe('rollback')
  expect(snapshot).toHaveBeenCalledTimes(2)
  expect(getSessionManager().getActiveSession('pan')).toBeUndefined()
  expect(input.release).toHaveBeenCalledOnce()
})

it('ignores a retired press even when another start owns the same name', async () => {
  const onEnd = vi.fn()

  defineFeature('pan', 'pan', {
    session: {
      onStart: () => ({}),

      onEnd
    }
  })
  const previous = press()

  await previous.started
  const next = press()

  await next.started
  expect(previous.release).toHaveBeenCalledOnce()
  const manager = getSessionManager()
  const active = manager.getActiveSession('pan')

  await previous.cancel()
  expect(manager.getActiveSession('pan')).toBe(active)
  expect(active?.abortController?.signal.aborted).toBe(false)
  expect(onEnd).toHaveBeenCalledOnce()
  await next.cancel()
  expect(onEnd).toHaveBeenCalledTimes(2)
  expect(manager.getActiveSession('pan')).toBeUndefined()
})

it('releases a declined start without cancelling a later unrelated session', async () => {
  defineFeature('decline', 'pan', { session: { onStart: () => null } })
  defineFeature('edit', 'edit', { session: { onStart: () => ({}) } })
  const input = press()

  await input.started
  expect(input.release).toHaveBeenCalledOnce()
  const manager = getSessionManager()

  await manager.handleStart('edit', snapshot())
  await input.cancel()
  expect(manager.getActiveSession('edit')).toBeDefined()
  await manager.handleEnd('edit', snapshot())
})

it('leaves a stationary press active, waits for an in-flight update and reports cleanup failure after rollback', async () => {
  vi.useFakeTimers()
  const entered = Promise.withResolvers<undefined>()
  const gate = Promise.withResolvers<undefined>()
  const failed = new Error('finalizer failed')
  const finalize = vi.fn(() => {
    throw failed
  })
  const cleanup = vi.fn(() => 'commit-current' as const)

  defineFeature('first', 'pan', {
    priority: 10,
    exclusive: false,
    session: {
      onStart: () => ({}),

      onUpdate: async () => {
        entered.resolve(undefined)
        await gate.promise
      },

      onEnd: finalize
    }
  })
  defineFeature('other', 'pan', {
    cancelPolicy: 'feature-defined',
    session: {
      onStart: () => ({}),

      onCancel: cleanup
    }
  })
  const input = press()

  await input.started
  await vi.advanceTimersByTimeAsync(6000)
  const active = getSessionManager().getActiveSession('pan')

  expect(active).toBeDefined()
  const update = emit('pan.update')

  await entered.promise
  const cancellation = input.cancel()

  expect(active?.abortController?.signal.aborted).toBe(false)
  expect(end).not.toHaveBeenCalled()
  gate.resolve(undefined)
  await update
  await expect(cancellation).rejects.toBe(failed)
  expect(active?.abortController?.signal.aborted).toBe(true)
  expect(finalize).toHaveBeenCalledOnce()
  expect(cleanup).toHaveBeenCalledOnce()
  expect(end).toHaveBeenCalledOnce()
  expect(end.mock.calls[0][0].payload.outcome).toBe('rollback')
  expect(getSessionManager().getActiveSession('pan')).toBeUndefined()
})

it('drops the press subscription if shutdown closes the queue before admission', async () => {
  defineFeature('pan', 'pan', { session: { onStart: () => ({}) } })
  const input = press()
  const closing = disposeFeatureSystem(snapshot)

  await expect(input.started).rejects.toMatchObject({
    code: 'FEATURE_RUNTIME_CLOSED'
  })
  await closing
  expect(input.release).toHaveBeenCalledOnce()
  expect(begin).not.toHaveBeenCalled()
})
