import { tap } from 'rxjs'
import { expect, it, vi } from 'vitest'
import {
  createEventStream,
  createSubscribeEvent,
  publishEventsToObservers,
  publishLocalProjectionEvents,
  subscribeToEventBatches,
  subscribeToEvents
} from '../event-bus.js'
import { EventTypes } from '../types.js'
import { runTransaction } from '../app/publish.js'
import {
  subscribeToUpdateComputedData,
  updateComputedData
} from '../scene-tree/index.js'

it('routes a batch once regardless of unrelated typed subscriptions and keeps the last event', () => {
  let reads = 0
  const events = Array.from({ length: 20 }, (_, index) => ({
    get type() {
      reads++

      return EventTypes.ADD_ELEMENT
    },

    payload: { message: String(index) }
  }))
  const unrelated = vi.fn()
  const batch = vi.fn()
  const subscriptions = [
    subscribeToEventBatches(batch),
    createEventStream(EventTypes.REMOVE_ELEMENT).subscribe(unrelated),
    ...Array.from({ length: 8 }, () =>
      createSubscribeEvent(EventTypes.REMOVE_ELEMENT)(unrelated)
    )
  ]

  try {
    unrelated.mockClear()
    publishEventsToObservers(events)
    expect(unrelated).not.toHaveBeenCalled()
    expect(batch.mock.calls[0]?.[0]).toBe(events)
    expect(reads).toBeLessThanOrEqual(events.length)
    const late = vi.fn()

    subscriptions.push(createSubscribeEvent(EventTypes.ADD_ELEMENT)(late))
    expect(late.mock.calls[0]?.[0]).toBe(events[events.length - 1])
  } finally {
    subscriptions.forEach((subscription) => subscription.unsubscribe())
  }
})

it('preserves mixed raw and typed order including operators before the type filter', () => {
  const order: string[] = []
  const events = [
    EventTypes.ADD_ELEMENT,
    EventTypes.REMOVE_ELEMENT,
    EventTypes.ADD_ELEMENT
  ].map((type, index) => ({
    type,
    payload: { message: String(index) }
  }))
  const subscriptions = [
    createSubscribeEvent(EventTypes.ADD_ELEMENT)(() => order.push('typed')),
    subscribeToEvents(() => order.push('raw')),
    createSubscribeEvent(
      EventTypes.REMOVE_ELEMENT,
      [tap(() => order.push('before'))],
      1
    )(() => order.push('remove')),
    createEventStream(EventTypes.ADD_ELEMENT).subscribe(() =>
      order.push('stream')
    )
  ]

  try {
    order.length = 0
    publishEventsToObservers(events)
    expect(order).toEqual([
      'typed',
      'raw',
      'before',
      'stream',
      'raw',
      'before',
      'remove',
      'typed',
      'raw',
      'before',
      'stream'
    ])
  } finally {
    subscriptions.forEach((subscription) => subscription.unsubscribe())
  }
})

it('delivers every applied movement in order to a typed consumer, including repeated fields', () => {
  const values: unknown[] = []
  const subscriber = subscribeToUpdateComputedData((event) => {
    values.push(event.payload.after)
  })

  values.length = 0
  try {
    updateComputedData('shape', 'x', 0, 1)
    expect(values).toEqual([1])
    runTransaction(() => {
      updateComputedData('shape', 'x', 1, 2)
      runTransaction(() => updateComputedData('shape', 'x', 2, 3))
      updateComputedData('shape', 'x', 3, 1)
      expect(values).toEqual([1, 2, 3, 1])
    })
    expect(values).toEqual([1, 2, 3, 1])
    expect(() =>
      runTransaction(() => {
        updateComputedData('shape', 'x', 1, 4)
        throw new Error('cancel')
      })
    ).toThrow('cancel')
    expect(values).toEqual([1, 2, 3, 1, 4])
  } finally {
    subscriber.unsubscribe()
  }
})

it('rebuilds routes between batches and preserves replay during nested dispatch', () => {
  const add = createSubscribeEvent(EventTypes.ADD_ELEMENT)
  const remove = createSubscribeEvent(EventTypes.REMOVE_ELEMENT)
  const events = [
    EventTypes.ADD_ELEMENT,
    EventTypes.REMOVE_ELEMENT,
    EventTypes.ADD_ELEMENT
  ].map((type, index) => ({
    type,
    payload: { message: String(index) }
  }))
  const nested = {
    type: EventTypes.REMOVE_ELEMENT,
    payload: { message: 'nested' }
  }
  const late = vi.fn()
  const removed = vi.fn()
  const subscriptions = [remove(removed)]

  subscriptions.push(
    add((event) => {
      if (event === events[0]) {
        subscriptions.push(add(late))
        publishEventsToObservers([nested])
      }
    })
  )
  removed.mockClear()
  try {
    publishEventsToObservers(events)
    expect(removed.mock.calls.map(([event]) => event)).toEqual([
      nested,
      events[1]
    ])
    expect(late.mock.calls.map(([event]) => event)).toEqual([events[0]])
    subscriptions[1]?.unsubscribe()
    publishEventsToObservers(events)
    expect(late.mock.calls.map(([event]) => event)).toEqual([
      events[0],
      events[0],
      events[2]
    ])
  } finally {
    subscriptions.forEach((subscription) => subscription.unsubscribe())
  }
})

it('does not classify individual events when only batch observers are present', () => {
  let reads = 0
  const events = Array.from({ length: 32 }, (_, i) => ({
    get type() {
      reads++

      return EventTypes.ADD_ELEMENT
    },

    payload: { message: String(i) }
  }))
  const batch = vi.fn()
  const subscription = subscribeToEventBatches(batch)

  try {
    publishEventsToObservers(events)
    expect(reads).toBe(0)
    expect(batch.mock.calls[0]?.[0]).toBe(events)
    const late = vi.fn()

    subscribeToEvents(late).unsubscribe()
    expect(late.mock.calls[0]?.[0]).toBe(events[31])
  } finally {
    subscription.unsubscribe()
  }
})

it('does not replay earlier previews to a joining listener', () => {
  const preview = { undoable: false, projectionApplied: true }
  const received: unknown[] = []
  let subscription: ReturnType<typeof subscribeToUpdateComputedData> | undefined

  try {
    runTransaction(() => {
      updateComputedData('shape', 'x', 0, 12, preview)
      subscription = subscribeToUpdateComputedData(({ payload, options }) => {
        received.push([payload.key, payload.after, options])
      })
      expect(received).toEqual([])
      runTransaction(() => updateComputedData('shape', 'width', 20, 30))
      updateComputedData('shape', 'x', 12, 15)
      expect(received).toHaveLength(2)
    })
    expect(received).toEqual([
      ['width', 30, undefined],
      ['x', 15, undefined]
    ])
  } finally {
    subscription?.unsubscribe()
  }
})

it.each([10, 100, 1000])(
  'consumes %i samples once at application and none at settlement',
  (count) => {
    let inside = false
    let live = 0
    let deferred = 0
    const subscription = subscribeToEventBatches((events) => {
      for (const event of events) {
        if (event.type === EventTypes.UPDATE_COMPUTED_DATA) {
          if (inside) {
            live++
          } else {
            deferred++
          }
        }
      }
    })

    try {
      runTransaction(() => {
        inside = true
        for (let i = 0; i < count; i++) {
          updateComputedData('item', 'x', i, i + 1)
        }

        inside = false
      })
      expect({ live, deferred }).toEqual({ live: count, deferred: 0 })
    } finally {
      subscription.unsubscribe()
    }
  }
)

it('delivers only requested future events without retaining unrelated projected rows', () => {
  const listener = vi.fn()
  const remove = {
    type: EventTypes.REMOVE_ELEMENT,
    payload: { message: 'removed' }
  }

  publishEventsToObservers([remove])
  const subscription = subscribeToEventBatches(listener, {
    type: EventTypes.REMOVE_ELEMENT
  })

  try {
    expect(listener).not.toHaveBeenCalled()
    const rows = [{ type: EventTypes.UPDATE_COMPUTED_DATA }] as never
    const retain = vi.fn(() => rows)

    publishLocalProjectionEvents(rows, retain)
    expect(retain).not.toHaveBeenCalled()
    publishEventsToObservers([
      remove,
      { type: EventTypes.ADD_ELEMENT, payload: { message: 'added' } },
      remove
    ])
    expect(listener).toHaveBeenCalledExactlyOnceWith([remove, remove])
  } finally {
    subscription.unsubscribe()
  }
})

it('shares one retained local delivery without rescanning it for typed observers', () => {
  const raw = vi.fn()
  const unrelated = vi.fn()
  const observers = [
    subscribeToEventBatches(raw),
    subscribeToEventBatches(unrelated, { type: EventTypes.ADD_ELEMENT })
  ]
  const source = [{ type: EventTypes.UPDATE_COMPUTED_DATA }] as never
  const snapshot = [{ type: EventTypes.UPDATE_COMPUTED_DATA }]
  const filter = vi.spyOn(snapshot, 'filter')

  try {
    publishLocalProjectionEvents(source, () => snapshot as never)
    expect(raw).toHaveBeenCalledExactlyOnceWith(snapshot)
    expect(unrelated).not.toHaveBeenCalled()
    expect(filter).not.toHaveBeenCalled()
  } finally {
    filter.mockRestore()
    observers.forEach((observer) => observer.unsubscribe())
  }
})
