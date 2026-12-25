// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  subscribeToStartTransaction,
  subscribeToEndTransaction
} from '@asyra/reactive-events'
import {
  type RawInputEvent,
  type SystemContextSnapshot,
  type SystemContextSnapshotWithDetail,
  MouseButton,
  SessionCancelPolicies
} from '@asyra/utils'
import {
  beginFeatureSystemRuntime,
  defineFeature,
  disposeFeatureSystem,
  getFeatureRegistry,
  getSessionManager,
  setCorePackages
} from '../src'

type Listener = (raw: RawInputEvent) => void | Promise<void>
const listeners = new Map<string, Listener>()
const trace: string[] = []
const registry = getFeatureRegistry()
const snapshot = vi.fn(() => ({}) as SystemContextSnapshot)
const opened = vi.fn()
const closed = vi.fn()

beforeEach(() => {
  trace.length = 0
  const start = subscribeToStartTransaction(opened)
  const end = subscribeToEndTransaction(closed)

  vi.clearAllMocks()
  setCorePackages({
    inputSystem: {
      on(name, callback) {
        if (listeners.has(name)) {
          throw new Error('Duplicate binding')
        }

        listeners.set(name, callback)
      },

      off: (name) => listeners.delete(name)
    },
    systemContext: { getSystemContextSnapshot: snapshot }
  })

  return () => {
    start.unsubscribe()
    end.unsubscribe()
  }
})

afterEach(async () => {
  await disposeFeatureSystem(snapshot)
  beginFeatureSystemRuntime()
  expect(listeners.size).toBe(0)
})

async function emit(phase: string) {
  const type = 'drag.' + phase
  const listener = listeners.get(type)

  if (!listener) {
    throw new Error('Missing binding for ' + type)
  }

  await listener({
    type,
    detail: { phase },
    keys: [],
    modifiers: { meta: false, alt: false, ctrl: false, shift: false },
    pointer: {
      clientX: 0,
      clientY: 0,
      deltaX: 0,
      deltaY: 0,
      deltaZ: 0,
      button: MouseButton.LEFT
    }
  })
}

function command(
  name: string,
  priority: number,
  phase = 'start',
  exclusive = false
) {
  return defineFeature(name, 'drag.' + phase, {
    priority,
    exclusive,

    execution: () => {
      trace.push(name)

      return {}
    }
  })
}

function drag(name: string, priority: number, exclusive = false) {
  return defineFeature(name, 'drag', {
    priority,
    exclusive,
    session: {
      onStart: () => {
        trace.push(name)

        return { name }
      },

      onUpdate: (_, state) => {
        trace.push(state.name + '.update')
      },

      onEnd: (event, state) => {
        const { detail } = event as SystemContextSnapshotWithDetail

        trace.push(state.name + (detail?.cancelled ? '.cancel' : '.end'))
      }
    }
  })
}

it.each(['execution', 'session'])(
  'interleaves both kinds when %s registers first and holds one transaction',
  async (first) => {
    const addSession = () => drag('session', 40)

    const addCommand = () => command('command', 60)

    if (first === 'execution') {
      addCommand()
      addSession()
    } else {
      addSession()
      addCommand()
    }

    command('claim', 20, 'start', true)
    drag('blocked', 10)
    await emit('start')
    expect(trace.splice(0)).toEqual(['command', 'session', 'claim'])
    expect(snapshot).toHaveBeenCalledOnce()
    expect(opened).toHaveBeenCalledOnce()
    expect(closed).not.toHaveBeenCalled()
    await emit('update')
    await emit('end')
    expect(trace).toEqual(['session.update', 'session.end'])
    expect(opened).toHaveBeenCalledOnce()
    expect(closed).toHaveBeenCalledOnce()
    expect(closed.mock.calls[0][0].payload.outcome).toBe('commit')
  }
)

it('keeps a single registration order across ties and changes priority for the next dispatch', async () => {
  command('a', 1)
  drag('b', 1, true)
  command('c', 1)
  await emit('start')
  await emit('end')
  expect(trace.splice(0)).toEqual(['a', 'b', 'b.end'])
  registry.updateInteraction('c', { priority: 10, exclusive: true })
  await emit('start')
  expect(trace.splice(0)).toEqual(['c'])
  expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
  expect(closed).toHaveBeenCalledTimes(2)
  registry.updateInteraction('c', { priority: 1 })
  registry.updateInteraction('b', { exclusive: false })
  await emit('start')
  expect(trace).toEqual(['a', 'b', 'c'])
  await emit('end')
})

it('lets a declined exclusive command and a declined start fall through to the next participant', async () => {
  defineFeature('command', 'drag.start', {
    priority: 90,

    execution: () => null
  })
  defineFeature('session', 'drag', {
    priority: 80,
    session: { onStart: () => null }
  })
  command('last', 1)
  drag('active', 2)
  await emit('start')
  expect(trace).toEqual(['active', 'last'])
  await emit('end')
})

it.each(['execution', 'session'])(
  'keeps the other binding after disabling and removing the first %s',
  async (kind) => {
    const first = kind === 'execution' ? command('first', 5) : drag('first', 5)
    const second =
      kind === 'execution' ? drag('second', 3) : command('second', 3)
    const listener = listeners.get('drag.start')

    registry.setInteractionEnabled('first', false)
    await emit('start')
    expect(trace.splice(0)).toEqual(['second'])
    if (kind === 'execution') {
      await emit('end')
    }

    trace.length = 0
    expect(first.dispose()).toBe(true)
    expect(listeners.get('drag.start')).toBe(listener)
    await emit('start')
    expect(trace.splice(0)).toEqual(['second'])
    if (kind === 'execution') {
      await emit('end')
    }

    expect(second.dispose()).toBe(true)
    expect(listeners.size).toBe(0)
  }
)

it.each(['queued', 'immediate'] as const)(
  'releases retired phases on a fresh disabled start for %s commands',
  async (executionMode) => {
    drag('session', 10)
    for (const phase of ['update', 'end']) {
      defineFeature(phase, 'drag.' + phase, {
        executionMode,

        execution: () => {
          trace.push(phase)

          return {}
        }
      })
    }

    for (const interrupted of [false, true]) {
      registry.setInteractionEnabled('session', true)
      await emit('start')
      if (interrupted) {
        await getSessionManager().cancelActiveSessions(snapshot())
      } else {
        await emit('end')
      }

      expect(trace.splice(0)).toEqual([
        'session',
        interrupted ? 'session.cancel' : 'session.end'
      ])
      registry.setInteractionEnabled('session', false)
      await emit('end')
      const starts = opened.mock.calls.length
      const reads = snapshot.mock.calls.length

      await emit('start')
      expect(trace).toEqual([])
      expect(opened).toHaveBeenCalledTimes(starts)
      expect(snapshot).toHaveBeenCalledTimes(reads)
      await emit('update')
      await emit('end')
      expect(trace.splice(0)).toEqual(['update', 'end'])
    }
  }
)

it.each(['execution', 'session'])(
  'retains the complete stream until its last phase listener leaves with %s first',
  async (first) => {
    const early = first === 'execution' ? command('end', 5, 'end') : undefined
    const active = drag('session', 10)
    const release = early ?? command('end', 5, 'end')
    const move = command('move', 5, 'update')
    const original = new Map(listeners)

    expect(original.size).toBe(3)
    await emit('start')
    expect(() => active.dispose()).toThrow()
    expect(listeners).toEqual(original)
    await emit('end')
    expect(active.dispose()).toBe(true)
    expect(listeners).toEqual(original)
    expect(move.dispose()).toBe(true)
    expect(listeners).toEqual(original)
    await emit('start')
    await emit('update')
    await emit('end')
    expect(trace.splice(0)).toEqual(['session', 'session.end', 'end'])
    const next = drag('next', 1)

    expect(listeners).toEqual(original)
    expect(release.dispose()).toBe(true)
    expect(listeners).toEqual(original)
    await emit('start')
    await emit('end')
    expect(trace).toEqual(['next', 'next.end'])
    expect(next.dispose()).toBe(true)
    expect(listeners.size).toBe(0)
  }
)

it('leaves an existing standalone listener intact after a partial stream binding fails', async () => {
  const release = command('release', 1, 'end')
  const original = new Map(listeners)
  const insert = listeners.set.bind(listeners)
  const attach = vi.spyOn(listeners, 'set').mockImplementation((key, fn) => {
    insert(key, fn)
    if (key === 'drag.update') {
      throw new Error('binding failed')
    }

    return listeners
  })

  try {
    expect(() => drag('retry', 1)).toThrow('binding failed')
    expect(listeners).toEqual(original)
    expect(registry.has('retry')).toBe(false)
    await emit('end')
    expect(trace).toEqual(['release'])
  } finally {
    attach.mockRestore()
  }

  const retry = drag('retry', 1)

  expect(listeners.size).toBe(3)
  expect(release.dispose()).toBe(true)
  expect(retry.dispose()).toBe(true)
  expect(listeners.size).toBe(0)
})

it('only updates and ends the participants admitted at start', async () => {
  command('update', 100, 'update', true)
  command('end', 100, 'end', true)
  drag('a', 20)
  drag('b', 10)
  command('ignored', 1, 'end')
  await emit('start')
  registry.setInteractionEnabled('a', false)
  await emit('update')
  await emit('end')
  expect(trace).toEqual(['a', 'b', 'a.update', 'b.update', 'a.end', 'b.end'])
  expect(snapshot).toHaveBeenCalledTimes(3)
  expect(opened).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledOnce()
  expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
})

it('delivers the end when the first registered end command is disabled', async () => {
  command('disabled', 100, 'end')
  drag('active', 10)
  registry.setInteractionEnabled('disabled', false)
  await emit('start')
  await emit('end')
  expect(trace).toEqual(['active', 'active.end'])
  expect(closed).toHaveBeenCalledOnce()
})

it.each(['start', 'update', 'end'])(
  'rolls back the shared transaction on %s failure and cleans up once',
  async (phase) => {
    const cleanup = vi.fn()
    const complete = vi.fn()

    const fail = async (): Promise<never> => {
      throw new Error('broken')
    }

    defineFeature('session', 'drag', {
      priority: 5,
      exclusive: false,
      session: {
        onStart: () => ({}),

        onUpdate: phase === 'update' ? fail : undefined,
        onCancel: cleanup,
        onEnd: complete
      }
    })
    if (phase === 'start') {
      defineFeature('failure', 'drag.start', { priority: 3, execution: fail })
    } else {
      command('start', 10)
      defineFeature('finalizer', 'drag', {
        priority: 7,
        exclusive: false,
        session: {
          onStart: () => ({}),

          onEnd: phase === 'end' ? fail : undefined
        }
      })
    }

    if (phase !== 'start') {
      await emit('start')
    }

    await expect(emit(phase)).rejects.toThrow('broken')
    expect(cleanup).toHaveBeenCalledTimes(phase === 'end' ? 0 : 1)
    expect(complete).toHaveBeenCalledTimes(phase === 'end' ? 1 : 0)
    expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
    expect(opened).toHaveBeenCalledOnce()
    expect(closed).toHaveBeenCalledOnce()
    expect(closed.mock.calls[0][0].payload.outcome).toBe('rollback')
  }
)

it('uses the session cancellation policy for the shared transaction', async () => {
  const cleanup = vi.fn()

  command('first', 10)
  defineFeature('session', 'drag', {
    cancelPolicy: SessionCancelPolicies.ROLLBACK,
    session: {
      onStart: () => ({}),

      onCancel: cleanup
    }
  })
  await emit('start')
  await getSessionManager().cancelActiveSessions({ ...snapshot(), detail: {} })
  expect(cleanup).toHaveBeenCalledOnce()
  expect(opened).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledOnce()
  expect(closed.mock.calls[0][0].payload.outcome).toBe('rollback')
})

it('retains the admitted session and its start priority while queued updates and end wait', async () => {
  const active = drag('a', 30)
  const entered = Promise.withResolvers<undefined>()
  const resume = Promise.withResolvers<undefined>()

  defineFeature('pending', 'drag.start', {
    priority: 20,
    exclusive: false,

    execution: async () => {
      entered.resolve(undefined)
      await resume.promise

      return {}
    }
  })
  drag('b', 10)
  command('between', 20, 'update')
  command('last', 1, 'end')
  const start = emit('start')

  await entered.promise
  const update = emit('update')
  const end = emit('end')

  try {
    expect(() => active.dispose()).toThrow(/while active/)
    registry.updateInteraction('a', { priority: 0 })
    registry.updateInteraction('b', { priority: 100 })
    expect(opened).toHaveBeenCalledOnce()
    expect(closed).not.toHaveBeenCalled()
  } finally {
    resume.resolve(undefined)
    await Promise.all([start, update, end])
  }

  expect(trace).toEqual(['a', 'b', 'a.update', 'b.update', 'a.end', 'b.end'])
  expect(opened).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledOnce()
  expect(active.dispose()).toBe(true)
})

it('checks registration identity and active state across the two lists during dispatch', async () => {
  const removedCommand = command('later', 5)
  const removedSession = drag('next', 4)

  drag('disabled', 3, true)
  defineFeature('first', 'drag.start', {
    priority: 10,
    exclusive: false,

    execution: async () => {
      removedCommand.dispose()
      removedSession.dispose()
      command('later', 5)
      drag('next', 4)
      registry.setInteractionEnabled('disabled', false)

      return {}
    }
  })
  drag('remaining', 2)
  await emit('start')
  expect(trace).toEqual(['remaining'])
  await emit('end')
})

it('leaves the current transaction open when all start candidates become disabled in the queue', async () => {
  drag('a', 10)
  command('b', 2)
  await emit('start')
  const second = emit('start')

  registry.setInteractionEnabled('a', false)
  registry.setInteractionEnabled('b', false)
  await second
  await emit('start')
  expect(trace).toEqual(['a', 'b'])
  expect(snapshot).toHaveBeenCalledOnce()
  expect(opened).toHaveBeenCalledOnce()
  expect(closed).not.toHaveBeenCalled()
  await emit('end')
  expect(trace.at(-1)).toBe('a.end')
  expect(closed).toHaveBeenCalledOnce()
})

it('runs a standalone phase command when no session accepted the start', async () => {
  drag('a', 10)
  command('claim', 30, 'start', true)
  command('release', 1, 'end')
  await emit('start')
  expect(closed).toHaveBeenCalledOnce()
  await emit('update')
  await emit('end')
  expect(trace).toEqual(['claim', 'release'])
  expect(opened).toHaveBeenCalledTimes(2)
  expect(closed).toHaveBeenCalledTimes(2)
})

it('aborts the shared start during a pending command and drains it before cleanup', async () => {
  const entered = Promise.withResolvers<AbortSignal>()
  const resume = Promise.withResolvers<undefined>()
  const cleanup = vi.fn()

  defineFeature('active', 'drag', {
    priority: 20,
    exclusive: false,
    session: {
      onStart: () => ({}),

      onCancel: cleanup
    }
  })
  defineFeature('waiting', 'drag.start', {
    priority: 10,

    execution: async (context) => {
      const { detail } = context as SystemContextSnapshotWithDetail

      entered.resolve(detail?.signal as AbortSignal)
      await resume.promise

      return {}
    }
  })

  const start = emit('start')
  const signal = await entered.promise
  const closing = disposeFeatureSystem(snapshot)

  try {
    expect(signal.aborted).toBe(true)
    expect(cleanup).not.toHaveBeenCalled()
    expect(closed).not.toHaveBeenCalled()
  } finally {
    resume.resolve(undefined)
    await start
    await closing
  }

  expect(cleanup).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledOnce()
  expect(closed.mock.calls[0][0].payload.outcome).toBe('rollback')
})

it('does not deliver a queued shared input to a replacement binding', async () => {
  const first = command('command', 10)
  const second = drag('session', 5)
  const pending = emit('start')

  first.dispose()
  second.dispose()
  drag('session', 5)
  command('command', 10)
  await expect(pending).rejects.toMatchObject({
    code: 'FEATURE_RUNTIME_CLOSED'
  })
  expect(trace).toEqual([])
  expect(opened).not.toHaveBeenCalled()
  await emit('start')
  await emit('end')
  expect(trace).toEqual(['command', 'session', 'session.end'])
})

it.each(['update', 'end'])(
  'ignores a disabled %s command even if re-enabled before dispatch',
  async (phase) => {
    defineFeature('other', 'other', { session: { onStart: () => ({}) } })
    drag('drag', 20)
    command('action', 10, phase)
    const manager = getSessionManager()

    await manager.handleStart('other', snapshot())
    registry.setInteractionEnabled('action', false)
    const pending = emit(phase)

    registry.setInteractionEnabled('action', true)
    await pending
    expect(trace).toEqual([])
    expect(closed).not.toHaveBeenCalled()
    expect(manager.getActiveSession('other')).toBeDefined()
    await manager.handleEnd('other', snapshot())
  }
)
