// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  EventTypes,
  renderPointerHover,
  subscribeToEventBatches,
  subscribeToEndTransaction,
  subscribeToStartTransaction
} from '@asyra/reactive-events'
import type { RawInputEvent, SystemContextSnapshot } from '@asyra/utils'
import {
  beginFeatureSystemRuntime,
  defineFeature,
  disposeFeatureSystem,
  getFeatureRegistry,
  getSessionManager,
  interactionQueue,
  setCorePackages
} from '../src'
import { ParticipantGroups } from '../src/core/participant-groups'

const bindings = new Map<
  string,
  (input: RawInputEvent) => void | Promise<void>
>()
const registry = getFeatureRegistry()
const context = vi.fn(() => ({}) as SystemContextSnapshot)
const trace: string[] = []
const begin = vi.fn()
const end = vi.fn()

beforeEach(() => {
  trace.length = 0
  const opened = subscribeToStartTransaction(begin)
  const closed = subscribeToEndTransaction(end)

  vi.clearAllMocks()
  setCorePackages({
    inputSystem: {
      on: (key, callback) => bindings.set(key, callback),

      off: (key) => bindings.delete(key)
    },
    systemContext: { getSystemContextSnapshot: context }
  })

  return () => {
    opened.unsubscribe()
    closed.unsubscribe()
  }
})

afterEach(async () => {
  vi.restoreAllMocks()
  await disposeFeatureSystem(context)
  beginFeatureSystemRuntime()
  expect(bindings.size).toBe(0)
})

async function emit(type: string) {
  const handle = bindings.get(type)

  if (!handle) {
    throw new Error('Missing listener ' + type)
  }

  await handle({ type } as RawInputEvent)
}

function gate() {
  const entered = Promise.withResolvers<undefined>()
  const resume = Promise.withResolvers<undefined>()

  return {
    entered: entered.promise,

    release: () => resume.resolve(undefined),

    wait: async () => {
      entered.resolve(undefined)
      await resume.promise

      return {}
    }
  }
}

function command(
  name: string,
  key: string,
  priority = 5,
  mode: 'queued' | 'immediate' = 'queued',
  label = name
) {
  return defineFeature(name, key, {
    priority,
    exclusive: false,
    executionMode: mode,

    execution: () => {
      trace.push(label)

      return {}
    }
  })
}

function drag(name: string, label = name) {
  return defineFeature(name, 'drag', {
    priority: 10,
    exclusive: false,
    session: {
      onStart: () => {
        trace.push(label)

        return {}
      },

      onUpdate: () => {
        trace.push(label + '.update')
      },

      onEnd: () => {
        trace.push(label + '.end')
      }
    }
  })
}

it('never consults registered candidates during a live session', async () => {
  drag('original')
  command('existing', 'drag.update')
  await emit('drag.start')
  drag('later')
  command('later command', 'drag.end')
  registry.setInteractionEnabled('original', false)
  const lookups = vi.spyOn(ParticipantGroups.prototype, 'get')

  await emit('drag.update')
  await emit('drag.end')
  expect(lookups).not.toHaveBeenCalled()
  expect(trace).toEqual(['original', 'original.update', 'original.end'])
  expect(begin).toHaveBeenCalledOnce()
  expect(end).toHaveBeenCalledOnce()
})

it.each(['session', 'execution', 'direct'])(
  'keeps queued %s identities and order when a listener survives replacement',
  async (kind) => {
    const add = (name: string, label = name) =>
      kind === 'execution'
        ? command(name, 'key', 10, 'queued', label)
        : drag(name, label)

    const block = gate()

    defineFeature('busy', 'busy', { execution: block.wait })
    const busy = emit('busy')

    await block.entered
    add('first')
    const old = add('second')

    add('off')
    add('changed')
    add('disabled')
    registry.setInteractionEnabled('off', false)

    const start = () =>
      kind === 'direct'
        ? getSessionManager().handleStart('drag', context())
        : emit(kind === 'session' ? 'drag.start' : 'key')

    const pending = start()

    old.dispose()
    add('second', 'replacement')
    add('late')
    registry.setInteractionEnabled('off', true)
    registry.setInteractionEnabled('disabled', false)
    registry.updateInteraction('changed', { priority: 100, exclusive: true })
    block.release()
    await Promise.all([busy, pending])
    expect(trace.splice(0)).toEqual(['first', 'changed'])
    if (kind !== 'execution') {
      await emit('drag.end')
    }

    trace.length = 0
    await start()
    expect(trace).toEqual(['changed'])
  }
)

it.each(['queued', 'immediate'] as const)(
  'keeps the original %s participants through asynchronous settlement',
  async (mode) => {
    const block = gate()

    defineFeature('old', 'drag', {
      session: {
        onStart: () => ({}),

        onEnd: async () => {
          await block.wait()
        }
      }
    })
    command('keep', 'action', 5, mode)
    const old = command('second', 'action', 5, mode)

    await emit('drag.start')
    const next = emit('action')

    await block.entered
    old.dispose()
    command('second', 'action', 5, mode, 'replacement')
    command('added', 'action', 10, mode)
    block.release()
    await next
    expect(trace).toEqual(['keep'])
  }
)

it('does not start a replacement session after its predecessor finishes', async () => {
  const block = gate()

  defineFeature('old', 'other', {
    session: {
      onStart: () => ({}),

      onEnd: async () => {
        await block.wait()
      }
    }
  })
  const original = drag('next')

  await emit('other.start')
  const next = emit('drag.start')

  await block.entered
  original.dispose()
  drag('next', 'replacement')
  block.release()
  await next
  expect(trace).toEqual([])
  expect(begin).toHaveBeenCalledOnce()
  expect(end).toHaveBeenCalledOnce()
})

it('retains the registration that received a render event while dispatch waits', async () => {
  const block = gate()
  const observer = Promise.withResolvers<undefined>()
  const type = EventTypes.POINTER_HOVER

  defineFeature('busy', 'busy', { execution: block.wait })
  const old = command('hover', type)
  const waiting = emit('busy')

  await block.entered
  const subscription = subscribeToEventBatches((events) => {
    if (events.some((event) => event.type === type)) {
      observer.resolve(undefined)
    }
  })

  try {
    renderPointerHover('item')
    await observer.promise
    old.dispose()
    command('hover', type)
  } finally {
    subscription.unsubscribe()
    block.release()
    await waiting
  }

  await interactionQueue.run(() => undefined)
  expect(trace).toEqual([])
  expect(begin).toHaveBeenCalledOnce()
})

it.each([false, true])(
  'retire queued phases across interruption or failed update, failure=%s',
  async (fail) => {
    const block = gate()

    defineFeature('live', 'drag', {
      session: {
        onStart: () => ({}),

        onUpdate: async () => {
          await block.wait()
          if (fail) {
            throw new Error('broken')
          }
        },

        onCancel: () => {
          trace.push('cancel')

          return undefined
        },

        onEnd: () => {
          trace.push('end')
        }
      }
    })
    command('history', 'history', 10, 'immediate')
    command('move', 'drag.update')
    command('release', 'drag.end')
    await emit('drag.start')
    const updating = emit('drag.update')

    await block.entered
    const waiting = emit('drag.update')
    const release = emit('drag.end')
    const interrupt = emit('history')

    block.release()
    const results = await Promise.allSettled([
      updating,
      interrupt,
      waiting,
      release
    ])

    expect(results.map((r) => r.status)).toEqual(
      fail
        ? ['rejected', 'rejected', 'fulfilled', 'fulfilled']
        : ['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled']
    )
    expect(trace).toEqual(fail ? ['cancel'] : ['end', 'history'])
    expect(begin).toHaveBeenCalledTimes(fail ? 1 : 2)
    expect(end).toHaveBeenCalledTimes(fail ? 1 : 2)
    expect(end.mock.calls[0][0].payload.outcome).toBe(
      fail ? 'rollback' : 'commit'
    )
  }
)

it('ignores a late release after interruption instead of cancelling another session', async () => {
  drag('live')
  command('tail', 'drag.end')
  defineFeature('second', 'other', { session: { onStart: () => ({}) } })
  await emit('drag.start')
  await emit('other.start')
  await emit('drag.end')
  expect(getSessionManager().getActiveSession('other')).toBeDefined()
  expect(trace).toEqual(['live', 'live.end'])
  expect(begin).toHaveBeenCalledTimes(2)
})

it.each(['queued', 'immediate'] as const)(
  'keeps interrupted phases from running a retained %s command after session removal',
  async (mode) => {
    const first = drag('first')
    const update = command('update', 'drag.update', 5, mode)
    const release = command('release', 'drag.end', 5, mode)

    defineFeature('second', 'other', { session: { onStart: () => ({}) } })
    await emit('drag.start')
    await emit('other.start')
    expect(first.dispose()).toBe(true)
    await emit('drag.update')
    expect(update.dispose()).toBe(true)
    await emit('drag.end')
    expect(trace).toEqual(['first', 'first.end'])
    expect(getSessionManager().getActiveSession('other')).toBeDefined()
    expect(begin).toHaveBeenCalledTimes(2)
    await emit('other.end')

    // The retained stream must accept an independent command on a fresh press.
    await emit('drag.start')
    await emit('drag.end')
    expect(trace).toEqual(['first', 'first.end', 'release'])
    expect(release.dispose()).toBe(true)
  }
)

it('does not release a retained command when its queued start loses its only participant', async () => {
  const block = gate()
  const first = drag('first')

  command('release', 'drag.end')
  defineFeature('busy', 'busy', { execution: block.wait })
  const busy = emit('busy')

  await block.entered
  const pending = emit('drag.start')

  first.dispose()
  block.release()
  await Promise.all([busy, pending])
  await emit('drag.end')
  expect(trace).toEqual([])
  await emit('drag.start')
  await emit('drag.end')
  expect(trace).toEqual(['release'])
})

it('forgets completed input only when the last phase listener detaches', async () => {
  const first = drag('first')
  const release = command('release', 'drag.end')

  await emit('drag.start')
  await emit('drag.end')
  first.dispose()
  await emit('drag.end')
  expect(trace).toEqual(['first', 'first.end'])
  release.dispose()
  expect(bindings.size).toBe(0)
  drag('second')
  command('fresh', 'drag.end')
  await emit('drag.end')
  expect(trace).toEqual(['first', 'first.end', 'fresh'])
})

it('rejects duplicate names in one direct session before states can collide', async () => {
  const manager = getSessionManager()

  manager.registerSession('drag', 'same', 10, false, { onStart: () => ({}) })
  expect(() =>
    manager.registerSession('drag', 'same', 5, false, { onStart: () => ({}) })
  ).toThrow()
  await manager.handleStart('drag', context())
  expect(manager.getActiveSession('drag')?.participants).toHaveLength(1)
  await manager.handleEnd('drag', context())
  manager.unregisterSession('drag', 'same')
})

it.each(['active', 'disabled', 'removed'])(
  'keeps the end listener for the session when the earlier Immediate command is %s',
  async (state) => {
    const early = command('early', 'drag.end', 100, 'immediate')

    drag('drag')
    await emit('drag.start')
    if (state === 'disabled') {
      registry.setInteractionEnabled('early', false)
    }

    if (state === 'removed') {
      early.dispose()
    }

    await emit('drag.end')
    expect(trace).toEqual(['drag', 'drag.end'])
    expect(begin).toHaveBeenCalledOnce()
    expect(end).toHaveBeenCalledOnce()
    expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
  }
)

it('does not carry an old input into the next enabled period of one participant', async () => {
  command('stay', 'key')
  command('toggle', 'key')
  const input = emit('key')

  registry.setInteractionEnabled('toggle', false)
  registry.setInteractionEnabled('toggle', true)
  await input
  expect(trace.splice(0)).toEqual(['stay'])
  await emit('key')
  expect(trace).toEqual(['stay', 'toggle'])
})

it('lets new starts use a fresh set of participants after interrupted and completed operations', async () => {
  drag('A')
  command('tail', 'drag.end')
  await emit('drag.start')
  await getSessionManager().cancelActiveSessions(context())
  drag('B')
  await emit('drag.end')
  await Promise.all([
    emit('drag.start'),
    emit('drag.update'),
    emit('drag.end'),
    emit('drag.end')
  ])
  await emit('drag.start')
  await emit('drag.end')
  expect(trace).toEqual([
    'A',
    'A.end',
    'A',
    'B',
    'A.update',
    'B.update',
    'A.end',
    'B.end',
    'A',
    'B',
    'A.end',
    'B.end'
  ])
  expect(begin).toHaveBeenCalledTimes(3)
  expect(end).toHaveBeenCalledTimes(3)
})

it('keeps a pending release independent only if the start declines', async () => {
  const block = gate()

  defineFeature('decline', 'drag', {
    session: {
      onStart: async () => {
        await block.wait()

        return null
      }
    }
  })
  command('release', 'drag.end')
  const start = emit('drag.start')

  await block.entered
  const endInput = emit('drag.end')

  command('late', 'drag.end')
  block.release()
  await Promise.all([start, endInput])
  expect(trace).toEqual(['release'])
  expect(begin).toHaveBeenCalledTimes(2)
})

it('keeps a retired name from leaking across removal and a new binding', async () => {
  const first = drag('old')

  await emit('drag.start')
  await emit('drag.end')
  first.dispose()
  drag('new')
  command('standalone', 'drag.end')
  await emit('drag.end')
  expect(trace).toEqual(['old', 'old.end', 'standalone'])
})

it('does not turn phases waiting on a failed start into standalone commands', async () => {
  const block = gate()

  defineFeature('fail', 'drag', {
    session: {
      onStart: async () => {
        await block.wait()
        throw new Error('failed')
      }
    }
  })
  command('tail', 'drag.end')
  const start = emit('drag.start')

  await block.entered
  const finish = emit('drag.end')

  block.release()
  await expect(start).rejects.toThrow('failed')
  await finish
  await emit('drag.end')
  expect(trace).toEqual([])
  expect(begin).toHaveBeenCalledOnce()
  expect(end.mock.calls[0][0].payload.outcome).toBe('rollback')
})
