import {
  Observable,
  Subscription,
  filter,
  share,
  UnaryFunction,
  OperatorFunction,
  ReplaySubject,
  type Observer
} from 'rxjs'
import { EventTypes } from './types.js'
import type { UpdateComputedDataBatchEvent } from './scene-tree/events.js'
import { AllEvent } from './constants.js'
import { acknowledgeTransactionReplayApplied } from './transaction-replay.js'

type ObserverEventBatchHandler = (
  events: readonly AllEvent[],
  source?: object
) => void
interface ObserverEventBatchRegistration {
  readonly type?: string
  readonly borrowed?: boolean
  readonly handler: ObserverEventBatchHandler
  active: boolean
}

const observerEventBatchRegistrations =
  new Set<ObserverEventBatchRegistration>()

const appliedEventBatchRegistrations = new Set<ObserverEventBatchRegistration>()

/** Local derived-state delivery after canonical apply, before the next API read. */
export const publishAppliedEventBatch = (
  events: readonly AllEvent[],
  source?: object
): void => notifyApplied(events, source)

function notifyApplied(
  events: readonly AllEvent[],
  source?: object,
  retain?: () => readonly AllEvent[]
): void {
  for (const registration of [...appliedEventBatchRegistrations]) {
    if (!registration.active) {
      continue
    }

    try {
      if (source) {
        registration.handler(events, source)
      } else {
        registration.handler(
          registration.borrowed ? events : (retain?.() ?? events)
        )
      }
    } catch {
      // A derived observer cannot invalidate already-applied canonical data.
    }
  }
}

const disposeObserverEventBatchRegistrations = (): void => {
  observerEventBatchRegistrations.forEach((registration) => {
    registration.active = false
  })
  observerEventBatchRegistrations.clear()
  appliedEventBatchRegistrations.forEach((registration) => {
    registration.active = false
  })
  appliedEventBatchRegistrations.clear()
}

const notifyObserverEventBatch = (
  events: readonly AllEvent[],
  homogeneousType?: string
): void => {
  const registrations = [...observerEventBatchRegistrations]
  let routes: Map<string, AllEvent[]> | undefined

  registrations.forEach((registration) => {
    if (!registration.active) {
      return
    }

    try {
      const { type } = registration

      if (type === undefined || type === homogeneousType) {
        registration.handler(events)

        return
      }

      if (homogeneousType !== undefined) {
        return
      }

      // Classify a mixed delivery once for all live typed registrations.
      if (!routes) {
        routes = new Map()
        for (const observer of registrations) {
          if (observer.type !== undefined) {
            routes.set(observer.type, [])
          }
        }

        for (const event of events) {
          routes.get(event.type)?.push(event)
        }
      }

      const filtered = routes.get(type)

      if (filtered?.length) {
        registration.handler(filtered)
      }
    } catch {
      // Observer projections cannot invalidate an already-applied batch.
    }
  })
}

// Only sources whose first operator is the built-in type filter are routable.
// A raw subscription or an operator before that filter must see every event.
const observerTypes = new WeakMap<Observer<AllEvent>, EventTypes>()

class OrderedBatchReplaySubject extends ReplaySubject<AllEvent> {
  constructor() {
    super(1)
  }

  override next(event: AllEvent): void {
    this.nextBatch([event])
  }

  nextBatch(
    sourceEvents: readonly AllEvent[],
    delivery: 'local' | 'committed' | 'ordinary' = 'ordinary',
    retain?: () => readonly AllEvent[]
  ): void {
    if (sourceEvents.length === 0) {
      return
    }

    if (this.closed) {
      super.next(sourceEvents[0] as AllEvent)

      return
    }

    if (this.isStopped) {
      return
    }

    const events = sourceEvents

    if (delivery !== 'committed') {
      notifyApplied(events, undefined, retain)
    }

    // Reusable local event objects do not escape the synchronous delivery.
    // Only an actual external recipient needs a durable copy.
    if (retain) {
      const type = events[0].type
      const recipients = this.observers.filter((observer) => {
        const requested = observerTypes.get(observer)

        return requested === undefined || requested === type
      })

      if (
        recipients.length ||
        [...observerEventBatchRegistrations].some(
          (entry) => entry.type === undefined || entry.type === type
        )
      ) {
        const snapshot = retain()

        for (const recipientEvent of snapshot) {
          for (const recipient of recipients) {
            recipient.next(recipientEvent)
          }
        }

        notifyObserverEventBatch(snapshot, type)
      }

      return
    }

    const observerSnapshot = [...this.observers]
    // RxJS 7 caches this snapshot internally for one next(). Resetting the
    // same snapshot before each source event keeps one batch registry boundary
    // while retaining ReplaySubject buffering and public next() semantics.
    const subjectState = this as unknown as {
      currentObservers: Observer<AllEvent>[] | null
    }

    try {
      if (
        delivery !== 'local' &&
        (events.length === 1 || observerSnapshot.length === 0)
      ) {
        // Keep the full batch. Without scalar listeners only the final
        // replay slot can be observed by a later subscriber.
        subjectState.currentObservers = observerSnapshot
        super.next(events[events.length - 1] as AllEvent)
      } else if (observerSnapshot.length) {
        const routes = new Map<AllEvent['type'], Observer<AllEvent>[]>()

        for (let index = 0; index < events.length; index++) {
          const event = events[index] as AllEvent
          const type = event.type
          let recipients = routes.get(type)

          if (!recipients) {
            recipients = observerSnapshot.filter((observer) => {
              const requested = observerTypes.get(observer)

              return requested === undefined || requested === type
            })
            routes.set(type, recipients)
          }

          // An unmatched run has no scalar callbacks. Only its last value
          // can be replayed after the batch. Raw observers always match.
          // Keep the original batch intact for every batch subscriber.
          if (delivery === 'local') {
            // Projection state lives on the owner. A joining subscriber must
            // not receive a sample from the ReplaySubject buffer.
            for (const subscriber of recipients) {
              subscriber.next(event)
            }
          } else if (recipients.length || index === events.length - 1) {
            subjectState.currentObservers = recipients
            super.next(event)
          }
        }
      }
    } finally {
      subjectState.currentObservers = null
    }

    notifyObserverEventBatch(events)
  }

  override complete(): void {
    super.complete()
    disposeObserverEventBatchRegistrations()
  }

  override error(error: unknown): void {
    super.error(error)
    disposeObserverEventBatchRegistrations()
  }

  override unsubscribe(): void {
    super.unsubscribe()
    disposeObserverEventBatchRegistrations()
  }
}

const eventBus = new OrderedBatchReplaySubject()

const typedSource = (type: EventTypes) =>
  new Observable<AllEvent>((subscriber) => {
    observerTypes.set(subscriber, type)

    return eventBus.subscribe(subscriber)
  })

type SynchronousEventHandler = (event: AllEvent) => unknown
type SynchronousEventBatchHandler = (events: readonly AllEvent[]) => unknown
const synchronousEventHandlers = new Map<
  AllEvent['type'],
  Set<SynchronousEventHandler>
>()
const synchronousEventBatchHandlers = new Map<
  AllEvent['type'],
  Set<SynchronousEventBatchHandler>
>()

type ReplayBatchScope = 'window' | 'atomic'
const atomicEventBatchHandlers = new Map<
  AllEvent['type'],
  Set<SynchronousEventBatchHandler>
>()

export function publishLocalProjectionEvents(events: readonly AllEvent[]): void
// Only this homogeneous source may route by the first event type.
export function publishLocalProjectionEvents(
  events: readonly (UpdateComputedDataBatchEvent & {
    type: typeof EventTypes.UPDATE_COMPUTED_DATA
  })[],
  retain: () => readonly UpdateComputedDataBatchEvent[]
): void
export function publishLocalProjectionEvents(
  events: readonly AllEvent[],
  retain?: () => readonly AllEvent[]
): void {
  eventBus.nextBatch(events, 'local', retain)
}

export const publishEventsToObservers = (events: readonly AllEvent[]): void => {
  eventBus.nextBatch(events)
}

/** Deliver committed evidence whose local projection already ran at owner acceptance. */
export const publishCommittedEventsToObservers = (
  events: readonly AllEvent[]
): void => {
  eventBus.nextBatch(events, 'committed')
}

export const publishEventToObservers = (event: AllEvent): void =>
  publishEventsToObservers([event])

export const applyEventToSynchronousOwners = (event: AllEvent): boolean => {
  const handlers = synchronousEventHandlers.get(event.type)
  let applied = false

  if (handlers) {
    ;[...handlers].forEach((handler) => {
      const result = handler(event)

      if (result !== false) {
        applied = true
        acknowledgeTransactionReplayApplied()
      }
    })
  }

  return applied
}

export const hasSynchronousEventBatchHandler = (
  type: AllEvent['type'],
  scope: ReplayBatchScope = 'window'
): boolean => {
  if (scope === 'atomic') {
    // Only an exclusive owner can replace scalar dispatch for the entire
    // source. Existing window handlers retain their original boundaries.
    return (
      atomicEventBatchHandlers.get(type)?.size === 1 &&
      synchronousEventHandlers.get(type)?.size === 1 &&
      !synchronousEventBatchHandlers.has(type)
    )
  }

  return synchronousEventBatchHandlers.has(type)
}

export const applyEventBatchToSynchronousOwners = (
  events: readonly AllEvent[],
  scope: ReplayBatchScope = 'window'
): boolean => {
  const firstEvent = events[0]

  if (!firstEvent || events.some((event) => event.type !== firstEvent.type)) {
    return false
  }

  const registry =
    scope === 'atomic'
      ? atomicEventBatchHandlers
      : synchronousEventBatchHandlers
  const handlers = registry.get(firstEvent.type)
  let applied = false

  if (handlers) {
    ;[...handlers].forEach((handler) => {
      const result = handler(events)

      if (result !== false) {
        applied = true
        acknowledgeTransactionReplayApplied()
      }
    })
  }

  return applied
}

export const publishEvent = (event: AllEvent) => {
  const applied = applyEventToSynchronousOwners(event)

  publishEventToObservers(event)

  return applied
}

export const subscribeToSynchronousEvent = <T extends AllEvent>(
  type: T['type'],
  subscriber: (event: T) => unknown
): Subscription => {
  const handler = subscriber as SynchronousEventHandler
  const handlers = synchronousEventHandlers.get(type) ?? new Set()

  handlers.add(handler)
  synchronousEventHandlers.set(type, handlers)

  return new Subscription(() => {
    handlers.delete(handler)
    if (handlers.size === 0) {
      synchronousEventHandlers.delete(type)
    }
  })
}

export const subscribeToSynchronousEventBatch = <T extends AllEvent>(
  type: T['type'],
  subscriber: (events: readonly T[]) => unknown,
  scope: ReplayBatchScope = 'window'
): Subscription => {
  const handler = subscriber as SynchronousEventBatchHandler
  const registry =
    scope === 'atomic'
      ? atomicEventBatchHandlers
      : synchronousEventBatchHandlers
  const handlers = registry.get(type) ?? new Set()

  handlers.add(handler)
  registry.set(type, handlers)

  return new Subscription(() => {
    handlers.delete(handler)
    if (handlers.size === 0) {
      registry.delete(type)
    }
  })
}

const DefaultOperator = <T extends AllEvent>(
  type: EventTypes
): UnaryFunction<Observable<T>, Observable<AllEvent>> => {
  return filter((event: AllEvent): event is T => event.type === type)
}

type AppOperatorFunction<T extends AllEvent> = UnaryFunction<
  Observable<T>,
  Observable<AllEvent>
>

export const createSubscribeEvent = <T extends AllEvent>(
  type: EventTypes,
  operators: [...AppOperatorFunction<T>[]] = [],
  defaultIndex = 0
) => {
  return (subscriber: (event: T) => void): Subscription => {
    const pipeline = [...operators]

    pipeline.splice(defaultIndex, 0, DefaultOperator<T>(type))

    // RxJS pipe chain has varying generic types (AllEvent -> T -> AllEvent); reduce cannot infer.
    // Isolated internal boundary: minimal any for accumulator compatibility.
    const initial$ =
      defaultIndex === 0 ? typedSource(type) : getEventBusObserve()
    const final$ = pipeline.reduce(
      (observer, op) =>
        observer.pipe(op as OperatorFunction<AllEvent, AllEvent>),
      initial$
    ) as Observable<T>

    return final$.subscribe(subscriber)
  }
}

export const subscribeToEvents = (
  subscriber: (event: AllEvent) => void
): Subscription => {
  return getEventBusObserve().subscribe(subscriber)
}

export const subscribeToEventBatches = (
  subscriber: ObserverEventBatchHandler,
  options?: { readonly type: string }
): Subscription => {
  if (eventBus.closed || eventBus.isStopped) {
    return new Subscription()
  }

  const registration: ObserverEventBatchRegistration = {
    handler: subscriber,
    type: options?.type,
    active: true
  }

  observerEventBatchRegistrations.add(registration)

  return new Subscription(() => {
    registration.active = false
    observerEventBatchRegistrations.delete(registration)
  })
}

/** For local derived state only; committed UI/effect observers use subscribeToEventBatches. */
export const subscribeToAppliedEventBatches = (
  subscriber: ObserverEventBatchHandler,
  /** Borrow only for the duration of a synchronous derived-state callback. */
  options?: { readonly synchronous: true }
) => registerApplied(subscriber, options?.synchronous === true)

function registerApplied(
  subscriber: ObserverEventBatchHandler,
  borrowed: boolean
): Subscription {
  if (eventBus.closed || eventBus.isStopped) {
    return new Subscription()
  }

  const registration: ObserverEventBatchRegistration = {
    handler: subscriber,
    borrowed,
    active: true
  }

  appliedEventBatchRegistrations.add(registration)

  return new Subscription(() => {
    registration.active = false
    appliedEventBatchRegistrations.delete(registration)
  })
}

export const getEventBus = (): ReplaySubject<AllEvent> => eventBus

export const getEventBusObserve = (): Observable<AllEvent> =>
  eventBus.asObservable()

export const createEventStream = <T extends AllEvent>(
  eventType: EventTypes,
  reloadAction?: () => void
) => {
  const eventStream = typedSource(eventType).pipe(
    filter((event): event is T => event.type === eventType),
    share()
  )

  if (reloadAction) {
    eventStream.subscribe(() => reloadAction())
  }

  return eventStream
}

export const disposeEventBus = (): void => {
  eventBus.complete()
}

export const resetEventBus = (): void => {
  disposeEventBus()
}
