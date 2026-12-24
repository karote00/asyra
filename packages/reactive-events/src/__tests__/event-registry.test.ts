import { beforeEach, describe, expect, it, vi } from 'vitest'
import { userActionCompleted } from '../app/publish.js'
import { EventTypes } from '../types.js'
import {
  createEventRegistry,
  defineEvent,
  eventRegistry,
  registerEventDefinitions
} from '../event-registry.js'

describe('eventRegistry', () => {
  beforeEach(() => {
    eventRegistry.clear()
  })

  it('stores registrations by event name', () => {
    const registration = eventRegistry.register('custom.event')

    expect(eventRegistry.has('custom.event')).toBe(true)
    expect(eventRegistry.get('custom.event')).toBe(registration)
    expect(eventRegistry.getRegisteredEvents()).toEqual(['custom.event'])
  })

  it('throws on duplicate register calls', () => {
    eventRegistry.register('custom.event')

    expect(() => eventRegistry.register('custom.event')).toThrow(
      'Event "custom.event" is already registered'
    )
  })

  it('publishes and subscribes using registration helpers', () => {
    const registration = eventRegistry.register('custom.event')
    const handler = vi.fn()
    const subscription = registration.subscribe(handler)

    registration.publish({ id: '123' }, { source: 'test' })

    expect(handler).toHaveBeenCalledWith({ id: '123' }, { source: 'test' })

    subscription.unsubscribe()
  })

  it('replays only the current registration and isolates same-name publishers', () => {
    const event = defineEvent<number>('custom.reused')
    const first = eventRegistry.register(event)
    const previous = vi.fn()
    const current = vi.fn()

    first.publish(1)
    const before = first.subscribe(previous)

    expect(previous).toHaveBeenCalledExactlyOnceWith(1, undefined)
    expect(eventRegistry.unregister(event)).toBe(true)
    const next = eventRegistry.register(event)
    const after = next.subscribe(current)

    try {
      expect(current).not.toHaveBeenCalled()
      first.publish(2)
      expect(current).not.toHaveBeenCalled()
      previous.mockClear()
      next.publish(3)
      expect(previous).not.toHaveBeenCalled()
      expect(current).toHaveBeenCalledExactlyOnceWith(3, undefined)
    } finally {
      before.unsubscribe()
      after.unsubscribe()
      eventRegistry.unregister(event)
    }
  })

  it('delivers live Framework events only to the current shared registration', () => {
    const name = EventTypes.USER_ACTION_COMPLETED
    const old = vi.fn()
    const current = vi.fn()
    const isolated = vi.fn()
    const first = eventRegistry.register(name).subscribe(old)
    const local = createEventRegistry().register(name).subscribe(isolated)
    const payload = { actionId: 1, changeCount: 1, timestamp: 10 }

    userActionCompleted(payload)
    eventRegistry.unregister(name)
    const next = eventRegistry.register(name).subscribe(current)

    try {
      expect(old).toHaveBeenCalledExactlyOnceWith(payload, undefined)
      expect(current).not.toHaveBeenCalled()
      userActionCompleted({ ...payload, actionId: 2 })
      expect(current).toHaveBeenCalledExactlyOnceWith(
        { ...payload, actionId: 2 },
        undefined
      )
      expect(old).toHaveBeenCalledOnce()
      expect(isolated).not.toHaveBeenCalled()
    } finally {
      first.unsubscribe()
      next.unsubscribe()
      local.unsubscribe()
      eventRegistry.unregister(name)
    }
  })

  it('registers definition maps and returns generated helpers', () => {
    const definitions = {
      CREATED: defineEvent<{ id: string }, { source: string }>('custom.created')
    } as const
    const registrations = registerEventDefinitions(definitions)
    const handler = vi.fn()
    const subscription = registrations.CREATED.subscribe(handler)

    registrations.CREATED.publish({ id: '1' }, { source: 'test' })

    expect(handler).toHaveBeenCalledWith({ id: '1' }, { source: 'test' })

    subscription.unsubscribe()
  })
})
