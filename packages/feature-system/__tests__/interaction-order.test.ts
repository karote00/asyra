// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RawInputEvent, SystemContextSnapshot } from '@asyra/utils'
import {
  defineFeature,
  getFeatureRegistry,
  getSessionManager,
  setCorePackages,
  unregisterFeature
} from '../src'

const registry = getFeatureRegistry()
const snapshot = {} as SystemContextSnapshot

const on = vi.fn()
const off = vi.fn(() => true)

beforeEach(() => {
  on.mockClear()
  off.mockClear()
  setCorePackages({
    inputSystem: { on, off },
    systemContext: { getSystemContextSnapshot: () => snapshot }
  })
})

afterEach(() => {
  for (const name of registry.getFeatureNames()) {
    unregisterFeature(name)
  }
})

it('applies a single patch to the next execution without rebinding or changing registration identity', async () => {
  const order: string[] = []
  const definition = {
    exclusive: false,

    execution: () => {
      order.push('second')

      return {}
    }
  }
  let change = true

  defineFeature('first', 'input.tap', {
    exclusive: false,

    execution: () => {
      order.push('first')
      if (change) {
        change = false
        registry.updateInteraction('second', { priority: 10, exclusive: true })
      }

      return {}
    }
  })
  const handle = defineFeature('second', 'input.tap', definition)
  const registration = registry.getRegistration('second')

  const emit = () => on.mock.calls[0][1]({ type: 'input.tap', detail: {} })

  await emit()
  expect(order.splice(0)).toEqual(['first', 'second'])
  await emit()
  expect(order.splice(0)).toEqual(['second'])
  registry.updateInteraction('second', { priority: 0 })
  await emit()
  expect(order.splice(0)).toEqual(['first', 'second'])
  expect(registry.getInteraction('second')).toEqual({
    priority: 0,
    exclusive: true
  })
  expect(registry.getRegistration('second')).toBe(registration)
  expect(getSessionManager()).not.toHaveProperty('updateInteraction')
  expect(definition).toEqual({
    exclusive: false,
    execution: expect.any(Function)
  })
  expect(on).toHaveBeenCalledOnce()
  expect(off).not.toHaveBeenCalled()
  expect(handle.dispose()).toBe(true)
  expect(registry.getInteraction('second')).toBeUndefined()
  defineFeature('second', 'input.tap', definition)
  expect(registry.getInteraction('second')).toEqual({
    priority: 0,
    exclusive: false
  })
  expect(handle.dispose()).toBe(false)
})

it('keeps disabling live and skips removed participants even after changing their order', async () => {
  const later = vi.fn(() => ({}))
  const replacement = vi.fn(() => ({}))
  const disabled = vi.fn(() => ({}))

  defineFeature('first', 'tap', {
    exclusive: false,

    execution: () => {
      registry.setInteractionEnabled('disabled', false)
      registry.updateInteraction('later', { priority: 2 })
      unregisterFeature('later')
      defineFeature('later', 'tap', { execution: replacement })

      return {}
    }
  })
  defineFeature('later', 'tap', { execution: later })
  defineFeature('disabled', 'tap', { execution: disabled })
  await on.mock.calls[0][1]({ type: 'tap', detail: {} } as RawInputEvent)
  expect(later).not.toHaveBeenCalled()
  expect(replacement).not.toHaveBeenCalled()
  expect(disabled).not.toHaveBeenCalled()
})

it('changes the next session while the current participants finish in their original order', async () => {
  const order: string[] = []
  const manager = getSessionManager()

  for (const name of ['a', 'b']) {
    defineFeature(name, 'drag', {
      exclusive: false,
      session: {
        onStart: () => {
          order.push(name)
          if (name === 'a') {
            registry.updateInteraction('b', { priority: 4, exclusive: true })
          }

          return {}
        },

        onEnd: () => {
          order.push('end ' + name)
        }
      }
    })
  }

  await manager.handleStart('drag', snapshot)
  registry.setInteractionEnabled('b', false)
  await manager.handleEnd('drag', snapshot)
  expect(order.splice(0)).toEqual(['a', 'b', 'end a', 'end b'])
  registry.setInteractionEnabled('b', true)
  await manager.handleStart('drag', snapshot)
  await manager.handleEnd('drag', snapshot)
  expect(order).toEqual(['b', 'end b'])
})

it('validates the whole patch before changing a bound interaction', () => {
  defineFeature('bound', 'tap', { execution: () => null })
  defineFeature('commands', undefined, { api: {} })
  const before = registry.getInteraction('bound')

  expect(before).toEqual({ priority: 0, exclusive: true })
  expect(Object.isFrozen(before)).toBe(true)
  expect(registry.updateInteraction('bound', { priority: 0 })).toBe(before)
  expect(() =>
    registry.updateInteraction('bound', {
      priority: Infinity,
      exclusive: false
    })
  ).toThrow(TypeError)
  expect(() =>
    registry.updateInteraction('bound', { priority: 1, exclusive: undefined })
  ).toThrow(TypeError)
  expect(registry.getInteraction('bound')).toBe(before)
  for (const name of ['commands', 'missing']) {
    expect(registry.getInteraction(name)).toBeUndefined()
    expect(() => registry.updateInteraction(name, { priority: 2 })).toThrow()
  }
})

it('lets a declined exclusive participant yield and applies new exclusivity on the next input', async () => {
  const last = vi.fn(() => ({}))
  const first = vi
    .fn((): Record<string, unknown> | null => {
      registry.updateInteraction('yield', { exclusive: false })

      return {}
    })
    .mockReturnValueOnce(null)

  defineFeature('yield', 'tap', { priority: 3, execution: first })
  defineFeature('last', 'tap', { execution: last })

  const emit = () => on.mock.calls[0][1]({ type: 'tap', detail: {} })

  await emit()
  expect(last).toHaveBeenCalledOnce()
  await emit()
  expect(last).toHaveBeenCalledOnce()
  await emit()
  expect(last).toHaveBeenCalledTimes(2)
})

it('keeps runtime interaction settings out of public registration entries', () => {
  const definition = { execution: () => ({}) }

  defineFeature('tap', 'input.tap', definition)
  const entry = registry.getRegistration('tap')

  expect(entry).toStrictEqual({
    definition,
    api: {},
    registeredAt: expect.any(Number)
  })
  registry.updateInteraction('tap', { priority: 7, exclusive: false })
  expect(registry.getAll().get('tap')).toBe(entry)
  expect(entry).not.toHaveProperty('interaction')
  expect(registry.getInteraction('tap')).toEqual({
    priority: 7,
    exclusive: false
  })
})
