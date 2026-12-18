import type { AllEvent } from '../constants.js'
import { UNDO } from '@asyra/utils'
import type {
  RenderPointerPayload,
  RenderPointerCapturePayload,
  EndTransactionOptions,
  RunTransactionOptions,
  TransactionFailure,
  TransactionFailureKind,
  TransactionStatusPayload
} from '@asyra/utils'
import {
  publishEvent,
  publishEventsToObservers,
  publishAppliedEventBatch,
  publishCommittedEventsToObservers
} from '../event-bus.js'
import { EventTypes } from '../types.js'
import {
  getTransactionOwner,
  runWithTransactionOwner,
  type TransactionOwner
} from '../transaction-owner.js'
import {
  resolveCooperativeRenderMaxItemsPerSlice,
  resolveCooperativeRenderMode,
  settleCooperativeRenderSlice,
  type CooperativeRenderOptions
} from '../cooperative-render.js'
import type {
  UpdateTransactionEvent,
  UserActionCompletedPayload
} from './events.js'

export const renderIsReady = () => {
  publishEvent({
    type: EventTypes.RENDER_IS_READY
  })
}

export const fileLoadComplete = (projectionOwner?: symbol) => {
  publishEvent({
    projectionOwner,
    type: EventTypes.FILE_LOAD_COMPLETE
  })
}

interface TransactionBoundaryState {
  depth: number
  rollbackOnly: boolean
  rollbackOnlyFailure?: TransactionFailure
  pendingObserverEvents: AllEvent[]
  pendingProjectionEvents: Map<symbol, AllEvent[]>
  deliveredProjectionEvents?: WeakSet<AllEvent>
}

const createTransactionBoundaryState = (): TransactionBoundaryState => ({
  depth: 0,
  rollbackOnly: false,
  pendingObserverEvents: [],
  pendingProjectionEvents: new Map()
})

const ownerBoundaryStates = new WeakMap<
  TransactionOwner,
  TransactionBoundaryState
>()
const unownedBoundaryState = createTransactionBoundaryState()

const getTransactionBoundaryState = (
  owner: TransactionOwner | null
): TransactionBoundaryState => {
  if (!owner) {
    return unownedBoundaryState
  }

  let state = ownerBoundaryStates.get(owner)

  if (!state) {
    state = createTransactionBoundaryState()
    ownerBoundaryStates.set(owner, state)
  }

  return state
}

export const startTransaction = () => {
  const owner = getTransactionOwner()
  const state = getTransactionBoundaryState(owner)

  if (state.depth === 0) {
    state.rollbackOnly = false
    state.rollbackOnlyFailure = undefined
    state.pendingObserverEvents = []
    state.pendingProjectionEvents.clear()
    state.deliveredProjectionEvents = undefined
    owner?.startTransaction()
    publishEvent({
      type: EventTypes.START_TRANSACTION
    })
  }

  state.depth += 1
}

const detachedTransactionValues = new WeakSet<object>()

export const isDetachedTransactionValue = (value: unknown): boolean =>
  value !== null &&
  typeof value === 'object' &&
  detachedTransactionValues.has(value)

const assertFrozenTransactionOwnerValue = (
  value: unknown,
  label: string
): void => {
  if (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    !Object.isFrozen(value)
  ) {
    throw new Error(`Detached transaction owner batch requires frozen ${label}`)
  }
}

export const issueDetachedTransactionOwnerBatch = <
  TEvents extends readonly UpdateTransactionEvent[]
>(
  events: TEvents
): TEvents => {
  if (!Array.isArray(events) || !Object.isFrozen(events)) {
    throw new Error(
      'Detached transaction owner batch requires a frozen event array'
    )
  }

  events.forEach((event, eventIndex) => {
    assertFrozenTransactionOwnerValue(event, `event ${eventIndex}`)
    assertFrozenTransactionOwnerValue(
      event.payload,
      `event ${eventIndex} payload`
    )
    assertFrozenTransactionOwnerValue(
      event.options,
      `event ${eventIndex} options`
    )
    const evidence = event.canonicalEvidence

    if (!evidence) {
      return
    }

    assertFrozenTransactionOwnerValue(
      evidence,
      `event ${eventIndex} canonical evidence`
    )
    assertFrozenTransactionOwnerValue(
      evidence.orderedIds,
      `event ${eventIndex} canonical ordered ids`
    )
    if (!evidence.sharedRecords) {
      return
    }

    assertFrozenTransactionOwnerValue(
      evidence.sharedRecords,
      `event ${eventIndex} shared records`
    )
    evidence.sharedRecords.forEach((record, recordIndex) => {
      assertFrozenTransactionOwnerValue(
        record,
        `event ${eventIndex} shared record ${recordIndex}`
      )
      assertFrozenTransactionOwnerValue(
        record.orderedIds,
        `event ${eventIndex} shared record ${recordIndex} ordered ids`
      )
      assertFrozenTransactionOwnerValue(
        record.payload,
        `event ${eventIndex} shared record ${recordIndex} payload`
      )
    })
  })

  detachedTransactionValues.add(events)

  return events
}

export const updateTransactionBatch = (
  events: readonly UpdateTransactionEvent[]
) => {
  if (events.length === 0) {
    return
  }

  const owner = getTransactionOwner()

  owner?.updateTransactionBatch(events)
  const state = getTransactionBoundaryState(owner)

  if (state.depth > 0) {
    publishAppliedEventBatch(events)
    state.pendingObserverEvents.push(...events)

    return
  }

  publishEventsToObservers(events)
}

/** Optional scoped preview delivery; ordinary local projections remain deferred. */
export interface LocalProjectionOptions {
  readonly scope: symbol
  readonly immediate?: boolean
}

/** Local derived values are already applied; each preview/commit observes them once. */
export const publishLocalProjectionEvents = (
  events: readonly AllEvent[],
  options?: LocalProjectionOptions
): void => {
  const state = getTransactionBoundaryState(getTransactionOwner())

  if (state.depth > 0) {
    publishAppliedEventBatch(events)
    state.pendingObserverEvents.push(...events)
    if (options) {
      const pending = state.pendingProjectionEvents.get(options.scope) ?? []

      pending.push(...events)
      if (options.immediate) {
        state.pendingProjectionEvents.delete(options.scope)
        const delivered = (state.deliveredProjectionEvents ??= new WeakSet())

        pending.forEach((event) => delivered.add(event))
        publishCommittedEventsToObservers(pending)
      } else {
        state.pendingProjectionEvents.set(options.scope, pending)
      }
    }
  } else {
    publishEventsToObservers(events)
  }
}

export const updateTransaction = (event: UpdateTransactionEvent) => {
  updateTransactionBatch([event])
}

export const endTransaction = (options: EndTransactionOptions = {}) => {
  const owner = getTransactionOwner()
  const state = getTransactionBoundaryState(owner)

  if (state.depth <= 0) {
    return
  }

  if (options.outcome === 'rollback') {
    state.rollbackOnly = true
    state.rollbackOnlyFailure ??= options.failure
  }

  state.depth -= 1
  if (state.depth === 0) {
    const outcome = state.rollbackOnly
      ? 'rollback'
      : (options.outcome ?? 'commit')
    const failure = state.rollbackOnlyFailure ?? options.failure
    const payload = failure ? { outcome, failure } : { outcome }
    const { pendingObserverEvents, deliveredProjectionEvents } = state

    state.rollbackOnly = false
    state.rollbackOnlyFailure = undefined
    state.pendingObserverEvents = []
    state.pendingProjectionEvents.clear()
    state.deliveredProjectionEvents = undefined

    let ownerFailed = false
    let ownerError: unknown

    try {
      owner?.endTransaction(payload)
    } catch (error) {
      ownerFailed = true
      ownerError = error
    } finally {
      if (
        !ownerFailed &&
        outcome === 'commit' &&
        pendingObserverEvents.length > 0
      ) {
        publishCommittedEventsToObservers(
          deliveredProjectionEvents
            ? pendingObserverEvents.filter(
                (event) => !deliveredProjectionEvents.has(event)
              )
            : pendingObserverEvents
        )
      }

      publishEvent({
        type: EventTypes.END_TRANSACTION,
        payload
      })
    }

    if (ownerFailed) {
      throw ownerError
    }
  }
}

export const rollbackTransaction = (failure?: TransactionFailure) => {
  endTransaction({ outcome: 'rollback', failure })
}

const toTransactionFailure = (
  cause: unknown,
  kind: TransactionFailureKind = 'explicit'
): TransactionFailure => ({
  kind,
  ...(cause instanceof Error && cause.message
    ? { message: cause.message }
    : {}),
  cause
})

const isPromiseLike = <T>(value: T | Promise<T>): value is Promise<T> =>
  typeof (value as Promise<T> | undefined)?.then === 'function'

export function runTransaction<T>(
  callback: () => Promise<T>,
  options?: RunTransactionOptions
): Promise<T>
export function runTransaction<T>(
  callback: () => T,
  options?: RunTransactionOptions
): T
export function runTransaction<T>(
  callback: () => T | Promise<T>,
  options: RunTransactionOptions = {}
) {
  const owner = getTransactionOwner()

  startTransaction()
  try {
    const result = callback()

    if (isPromiseLike(result)) {
      const settle = (complete: () => void) =>
        owner ? runWithTransactionOwner(owner, complete) : complete()

      return result.then(
        (value) => {
          settle(() => endTransaction())

          return value
        },
        (error: unknown) => {
          settle(() =>
            rollbackTransaction(
              toTransactionFailure(error, options.failureKind)
            )
          )
          throw error
        }
      )
    }

    endTransaction()

    return result
  } catch (error) {
    rollbackTransaction(toTransactionFailure(error, options.failureKind))
    throw error
  }
}

export const transactionStatusChanged = (payload: TransactionStatusPayload) => {
  publishEvent({
    type: EventTypes.TRANSACTION_STATUS_CHANGED,
    payload
  })
}

export const userActionCompleted = (payload: UserActionCompletedPayload) => {
  publishEvent({
    type: EventTypes.USER_ACTION_COMPLETED,
    payload
  })
}

export const updateUndoRedoStatus = (status: UNDO) => {
  publishEvent({
    type: EventTypes.UPDATE_UNDOREDO_STATUS,
    payload: {
      status
    }
  })
}

export const undo = () => {
  getTransactionOwner()?.undo()
  publishEvent({
    type: EventTypes.UNDO
  })
}

export const redo = () => {
  getTransactionOwner()?.redo()
  publishEvent({
    type: EventTypes.REDO
  })
}

const runHistoryWithRenderPolicy = async (
  direction: 'undo' | 'redo',
  options: CooperativeRenderOptions
): Promise<void> => {
  const owner = getTransactionOwner()

  if (resolveCooperativeRenderMode(options) === 'atomic') {
    owner?.[direction]()
  } else if (owner) {
    const progressiveReplay =
      direction === 'undo' ? owner.undoProgressively : owner.redoProgressively

    if (!progressiveReplay) {
      throw new Error(
        `The registered TransactionOwner does not support progressive ${direction}.`
      )
    }

    const maxItemsPerSlice = resolveCooperativeRenderMaxItemsPerSlice(options)

    await runTransaction(() =>
      progressiveReplay.call(
        owner,
        () => settleCooperativeRenderSlice(options),
        { maxItemsPerSlice }
      )
    )
  }

  publishEvent({
    type: direction === 'undo' ? EventTypes.UNDO : EventTypes.REDO
  })
}

export const undoWithRenderPolicy = (
  options: CooperativeRenderOptions = {}
): Promise<void> => runHistoryWithRenderPolicy('undo', options)

export const redoWithRenderPolicy = (
  options: CooperativeRenderOptions = {}
): Promise<void> => runHistoryWithRenderPolicy('redo', options)

// Renderer events - published by render engine adapter
export const renderPointerHover = (
  payload: string | RenderPointerPayload,
  interactionOwner?: symbol
) => {
  const resolved: RenderPointerPayload =
    typeof payload === 'string'
      ? {
          targetId: payload,
          targetType: 'element',
          targetKind: 'element',
          elementId: payload
        }
      : payload

  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_HOVER,
    payload: resolved
  })
}

export const renderPointerLeave = (
  payload: string | RenderPointerPayload,
  interactionOwner?: symbol
) => {
  const resolved: RenderPointerPayload =
    typeof payload === 'string'
      ? {
          targetId: payload,
          targetType: 'element',
          targetKind: 'element',
          elementId: payload
        }
      : payload

  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_LEAVE,
    payload: resolved
  })
}

export const renderPointerDown = (
  payload: RenderPointerPayload,
  interactionOwner?: symbol
) => {
  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_DOWN,
    payload
  })
}

export const renderPointerMove = (
  payload: RenderPointerPayload,
  interactionOwner?: symbol
) => {
  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_MOVE,
    payload
  })
}

export const renderPointerUp = (
  payload: RenderPointerPayload,
  interactionOwner?: symbol
) => {
  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_UP,
    payload
  })
}

export const renderPointerCaptureStart = (
  payload: RenderPointerCapturePayload,
  interactionOwner?: symbol
) => {
  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_CAPTURE_START,
    payload
  })
}

export const renderPointerCaptureEnd = (
  payload: RenderPointerCapturePayload,
  interactionOwner?: symbol
) => {
  publishEvent({
    interactionOwner,
    type: EventTypes.POINTER_CAPTURE_END,
    payload
  })
}
