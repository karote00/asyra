import { setImmediate } from 'node:timers/promises'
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
  getFeatureRegistry,
  getSessionManager,
  setCorePackages
} from '../src'

const inputs = new Map<string, (raw: RawInputEvent) => void | Promise<void>>()
const trace: string[] = []
const snapshot = vi.fn(() => ({}) as SystemContextSnapshot)
const opened = vi.fn()
const closed = vi.fn()

function attach() {
  setCorePackages({
    inputSystem: {
      on(name, fn) {
        if (inputs.has(name)) {
          throw new Error('Duplicate listener ' + name)
        }

        inputs.set(name, fn)
      },

      off: (name) => inputs.delete(name)
    },
    systemContext: { getSystemContextSnapshot: snapshot }
  })
}

beforeEach(() => {
  const start = subscribeToStartTransaction(opened)
  const end = subscribeToEndTransaction(closed)

  trace.length = 0
  vi.clearAllMocks()

  return () => {
    start.unsubscribe()
    end.unsubscribe()
  }
})

afterEach(async () => {
  await disposeFeatureSystem(snapshot)
  beginFeatureSystemRuntime()
  expect(inputs.size).toBe(0)
})

async function emit(key: string) {
  const run = inputs.get(key)

  if (!run) {
    throw new Error('Missing listener ' + key)
  }

  await run({} as RawInputEvent)
}

function command(event = 'drag.start', name = 'fast') {
  return defineFeature(name, event, {
    executionMode: 'immediate',
    priority: 20,
    exclusive: false,

    execution: () => {
      trace.push(name)

      return {}
    }
  })
}

function drag() {
  return defineFeature('drag', 'drag', {
    priority: 5,
    exclusive: false,
    session: {
      onStart: () => {
        trace.push('start')

        return {}
      },

      onUpdate: () => {
        trace.push('move')
      },

      onEnd: () => {
        trace.push('end')
      }
    }
  })
}

it.each(['command', 'session'])(
  'shares a single immediate start and retains the session after disabling or removing the command, %s first',
  async (first) => {
    attach()
    if (first === 'session') {
      drag()
    }

    const fast = command()

    if (first === 'command') {
      drag()
    }

    const start = emit('drag.start')

    expect(trace).toEqual(['fast'])
    await start
    expect(snapshot).toHaveBeenCalledOnce()
    expect(opened).toHaveBeenCalledOnce()
    expect(closed).not.toHaveBeenCalled()
    await emit('drag.update')
    await emit('drag.end')
    expect(trace.splice(0)).toEqual(['fast', 'start', 'move', 'end'])
    expect(closed).toHaveBeenCalledOnce()
    getFeatureRegistry().setInteractionEnabled('fast', false)
    const queued = emit('drag.start')

    expect(snapshot).toHaveBeenCalledTimes(3)
    await queued
    await emit('drag.end')
    expect(trace.splice(0)).toEqual(['start', 'end'])
    expect(fast.dispose()).toBe(true)
    await emit('drag.start')
    await emit('drag.end')
    expect(trace).toEqual(['start', 'end'])
  }
)

it('uses priority and exclusivity for the joint start and retains admitted phases', async () => {
  command()
  drag()
  attach()
  getFeatureRegistry().updateInteraction('drag', {
    priority: 40,
    exclusive: true
  })
  await emit('drag.start')
  getFeatureRegistry().setInteractionEnabled('drag', false)
  await emit('drag.end')
  expect(trace.splice(0)).toEqual(['start', 'end'])
  getFeatureRegistry().setInteractionEnabled('drag', true)
  getFeatureRegistry().updateInteraction('fast', {
    priority: 60,
    exclusive: true
  })
  await emit('drag.start')
  expect(trace).toEqual(['fast'])
  expect(getSessionManager().getActiveSession('drag')).toBeUndefined()
  expect(closed).toHaveBeenCalledTimes(2)
})

it.each([true, false])(
  'validates actual execution event names in both orders, attached=%s',
  async (attached) => {
    if (attached) {
      attach()
    }

    const combined = () =>
      defineFeature('both', 'drag', {
        execution: () => ({}),

        session: { onStart: () => ({}) }
      })

    const base = command('drag')
    const both = combined()

    expect(() => command('drag.update', 'conflict')).toThrow(/cannot mix/)
    expect(getFeatureRegistry().has('conflict')).toBe(false)
    both.dispose()
    base.dispose()
    command('drag.end')
    expect(combined).toThrow(/cannot mix/)
    expect(getFeatureRegistry().has('both')).toBe(false)
    if (!attached) {
      attach()
    }

    expect([...inputs.keys()]).toEqual(['drag.end'])
    await emit('drag.end')
    expect(trace).toEqual(['fast'])
  }
)

it.each(['update', 'end'])(
  'runs an unclaimed immediate %s before waiting commands after a declined start',
  async (phase) => {
    attach()
    const gate = Promise.withResolvers<null>()
    const entered = Promise.withResolvers<undefined>()

    defineFeature('decline', 'drag', {
      session: {
        onStart: () => {
          entered.resolve(undefined)

          return gate.promise
        }
      }
    })
    command('drag.' + phase)
    const ordinaryEntered = Promise.withResolvers<undefined>()
    const ordinaryGate = Promise.withResolvers<Record<string, unknown>>()

    defineFeature('other', 'normal', {
      execution: () => {
        trace.push('normal')
        ordinaryEntered.resolve(undefined)

        return ordinaryGate.promise
      }
    })
    const start = emit('drag.start')

    await entered.promise
    const normal = emit('normal')
    const waiting = emit('drag.' + phase)

    gate.resolve(null)
    const complete = await Promise.race([
      waiting.then(() => true),
      // Flush the input listener while ordinary work is held.
      ordinaryEntered.promise.then(() => setImmediate(false))
    ])

    ordinaryGate.resolve({})
    await Promise.all([start, normal, waiting])
    expect(trace).toEqual(['fast', 'normal'])
    expect(complete).toBe(true)
    expect(opened).toHaveBeenCalledTimes(3)
    expect(closed).toHaveBeenCalledTimes(3)
  }
)

it('keeps an admitted pending session ahead of commands on its phases', async () => {
  attach()
  drag()
  command('drag.update')
  command('drag.end', 'other')
  await Promise.all([emit('drag.start'), emit('drag.update'), emit('drag.end')])
  expect(trace).toEqual(['start', 'move', 'end'])
  expect(opened).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledOnce()
})

it('keeps the first immediate press when another start overlaps', async () => {
  attach()
  command()
  drag()
  const first = emit('drag.start')
  const overlap = emit('drag.start')
  const release = emit('drag.end')

  await Promise.all([first, overlap, release])
  expect(trace).toEqual(['fast', 'start', 'end'])
  expect(opened).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledOnce()
})
