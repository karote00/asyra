import * as localEvents from './transaction-events.js'
import type {
  HistoryGroupHandle,
  HistoryGroupOptions
} from './history-group.js'
import {
  type AllEvent,
  type CooperativeRenderBatchOptions,
  type TransactionReplayMode,
  type TransactionOwner,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import type {
  EndTransactionOptions,
  TransactionStatus,
  TransactionStatusPayload
} from '@asyra/utils'
import { measureBrowserDragPhase } from '@asyra/utils'
import DataTransact from './data-transact.js'
import {
  LocalSharedDataChannel,
  SharedDataChannelRegistry,
  type SharedDataChannel,
  type SharedDataChannelBatchChangeHandler,
  type SharedDataChannelChangeHandler,
  type SharedDataChannelName
} from './shared-data-channel.js'
import {
  type SharedDeliveryBatch,
  type SharedDeliveryBatchSubscriber,
  type SharedPublication,
  type SharedPublicationSubscriber
} from './shared-delivery.js'
import type { FactoryMutationBatchDeliveryHandle } from './mutation-batch.js'
import type {
  CanonicalEventApply,
  TransactionInverter,
  TransactionReplayHandler,
  TransactionValidator
} from './transaction.js'

export interface FactoryOptions {
  bridgeToReactiveEvents?: boolean
  /** Maximum retained local actions, counting each sealed group once. Defaults to 50. */
  undoHistoryLimit?: number
}

export interface FactoryTransactionOwner extends TransactionOwner {
  updateTransactionBatch(
    events: readonly UpdateTransactionEvent[]
  ): FactoryMutationBatchDeliveryHandle | null
  undoProgressively(
    yieldAfterSlice: () => Promise<void>,
    options?: CooperativeRenderBatchOptions
  ): Promise<void>
  redoProgressively(
    yieldAfterSlice: () => Promise<void>,
    options?: CooperativeRenderBatchOptions
  ): Promise<void>
}

class RemoteAsyncHandlerError extends Error {
  constructor() {
    super('[collaboration] remote canonical apply handler must be synchronous')
    this.name = 'RemoteAsyncHandlerError'
  }
}

class FactoryRegistrations {
  readonly sharedDataChannels = new SharedDataChannelRegistry()

  readonly transactionStatusSubscribers = new Set<
    (payload: TransactionStatusPayload) => void
  >()

  readonly commitCaptureSubscribers = new Set<
    (payload: TransactionStatusPayload) => void
  >()

  readonly sharedDeliveryBatchSubscribers =
    new Set<SharedDeliveryBatchSubscriber>()

  readonly sharedPublicationSubscribers = new Set<SharedPublicationSubscriber>()

  readonly transactionPublicationSubscribers =
    new Set<SharedPublicationSubscriber>()

  transactionReplayHandlers = new Map<string, TransactionReplayHandler>()

  resettingRuntime = false
}

class Factory {
  private registrations = new FactoryRegistrations()

  private readonly bridgeToReactiveEvents: boolean

  private transactionOwner: FactoryTransactionOwner

  transact: DataTransact

  private get events() {
    return this.transact.events
  }

  /** Replay handlers belong to the Core on the receiving event bus. */
  bindTransactionEvents(events: typeof localEvents) {
    if (events !== this.events) {
      // A host can have its own replay handlers before the first mount.
      // A second live workspace has its own Core handlers for the same names.
      if (this.events !== localEvents) {
        this.registrations.transactionReplayHandlers = new Map()
      }

      this.transact.events = events
    }
  }

  /** Stage a document without changing live transactions until the old editor retires. */
  stageRuntime() {
    const previous = this.transact
    const factory = new Factory({
      bridgeToReactiveEvents: this.bridgeToReactiveEvents,
      undoHistoryLimit: previous.undoHistoryLimit
    })

    return {
      factory,

      commit: () => {
        if (
          this.transact !== previous ||
          !this.isTransactionBoundaryIdle() ||
          !factory.isTransactionBoundaryIdle()
        ) {
          throw new Error(
            'Cannot promote an active or superseded transaction runtime'
          )
        }

        this.registrations = factory.registrations
        this.transact = factory.transact
        this.transactionOwner = factory.transactionOwner
      }
    }
  }

  constructor(options: FactoryOptions = {}) {
    this.bridgeToReactiveEvents = options.bridgeToReactiveEvents === true
    this.transact = new DataTransact(this.registrations.sharedDataChannels, {
      undoHistoryLimit: options.undoHistoryLimit,

      canReplayEventBatch: (eventType) =>
        !this.registrations.transactionReplayHandlers.has(eventType),

      onCommitCapture: (payload) => this.emitCommitCapture(payload),

      onStatus: (payload) => this.emitTransactionStatus(payload),

      onUserActionCompleted: (payload) => {
        if (this.bridgeToReactiveEvents || this.events !== localEvents) {
          this.events.userActionCompleted(payload)
        }
      },

      onReplayEvent: (event, mode) => this.handleReplayEvent(event, mode),

      onSharedDeliveryBatch: (batch) => this.emitSharedDeliveryBatch(batch),

      onSharedPublication: (publication) =>
        this.emitSharedPublication(publication),

      onCommittedPublications: (windows) => {
        const subscribers = this.registrations.transactionPublicationSubscribers
        const first = windows[0]

        if (!first || !subscribers.size) {
          return
        }

        // Windows belong to the same outer settlement. Retain the first
        // identity for retry and reuse the original slices without copying
        // payloads or traversing property records.
        this.emitSharedPublication(
          windows.length === 1
            ? first
            : {
                ...first,
                mode: 'progressive',
                slices: windows.flatMap((window) => window.slices)
              },
          subscribers
        )
      }
    })
    this.transactionOwner = {
      startTransaction: () => this.startTransaction(),

      updateTransactionBatch: (events) => this.updateTransactionBatch(events),

      endTransaction: (endOptions) => this.endTransaction(endOptions),

      undo: () => this.undo(),

      redo: () => this.redo(),

      undoProgressively: (yieldAfterSlice, progressiveOptions) =>
        this.transact.undoProgressively(yieldAfterSlice, progressiveOptions),

      redoProgressively: (yieldAfterSlice, progressiveOptions) =>
        this.transact.redoProgressively(yieldAfterSlice, progressiveOptions)
    }
  }

  private emitCommitCapture(payload: TransactionStatusPayload): void {
    ;[...this.registrations.commitCaptureSubscribers].forEach((subscriber) => {
      try {
        subscriber(Object.freeze({ ...payload }))
      } catch {
        // Persistence capture observers cannot alter canonical settlement.
      }
    })
  }

  private emitSharedDeliveryBatch(batch: SharedDeliveryBatch): void {
    ;[...this.registrations.sharedDeliveryBatchSubscribers].forEach(
      (subscriber) => {
        try {
          subscriber(batch)
        } catch {
          // Collaboration observers cannot alter local canonical settlement.
        }
      }
    )
  }

  private emitSharedPublication(
    publication: SharedPublication,
    listeners = this.registrations.sharedPublicationSubscribers
  ): boolean {
    return measureBrowserDragPhase('factory:notify-shared-publication', () => {
      const subscribers = [...listeners]
      let handedOff = false

      subscribers.forEach((subscriber) => {
        try {
          subscriber(publication)
          handedOff = true
        } catch {
          // Collaboration observers cannot alter local canonical settlement.
        }
      })

      return handedOff
    })
  }

  private emitTransactionStatus(payload: TransactionStatusPayload) {
    ;[...this.registrations.transactionStatusSubscribers].forEach(
      (subscriber) => {
        try {
          subscriber(payload)
        } catch {
          // Status observers cannot change or interrupt the canonical outcome.
        }
      }
    )
    if (this.bridgeToReactiveEvents || this.events !== localEvents) {
      try {
        this.events.transactionStatusChanged(payload)
      } catch {
        // The default diagnostic bridge follows the same observer isolation.
      }
    }
  }

  isTransactionBoundaryIdle(): boolean {
    return this.transact.isTransactionBoundaryIdle()
  }

  startHistoryGroup(options?: HistoryGroupOptions) {
    return this.transact.startHistoryGroup(options)
  }

  getHistoryGroupStatus(handle: HistoryGroupHandle) {
    return this.transact.getHistoryGroupStatus(handle)
  }

  updateHistoryGroup<T>(handle: HistoryGroupHandle, mutate: () => T): T {
    return this.transact.withHistoryGroup(handle, () =>
      this.events.runWithTransactionOwner(this.transactionOwner, () =>
        this.events.runTransaction(() => {
          const result = mutate()

          if (
            result &&
            (typeof result === 'object' || typeof result === 'function') &&
            'then' in result &&
            typeof result.then === 'function'
          ) {
            void Promise.resolve(result).catch(() => undefined)
            throw new Error('History group member must be synchronous')
          }

          return result
        })
      )
    )
  }

  endHistoryGroup(handle: HistoryGroupHandle) {
    return this.transact.endHistoryGroup(handle)
  }

  startTransaction() {
    this.transact.start('action')
  }

  updateTransaction(event: UpdateTransactionEvent) {
    return this.updateTransactionBatch([event])
  }

  updateTransactionBatch(events: readonly UpdateTransactionEvent[]) {
    return this.transact.recordAppliedBatch(events)
  }

  endTransaction(options?: EndTransactionOptions) {
    return this.transact.end(options)
  }

  runRemoteTransaction<T>(mutate: () => T): T {
    this.transact.start('remote')
    const owner = this.createRemoteReactiveBoundaryOwner()

    owner.endTransaction = (options) => this.transact.end(options)

    return this.events.runWithTransactionOwner(owner, () =>
      this.events.runTransaction(
        () => this.runSynchronousRemoteMutation(mutate),
        { failureKind: 'handler-error' }
      )
    )
  }

  async runRemoteTransactionProgressively(
    mutateSlices: readonly (() => void)[],
    settleAfterSlice: (completedSliceIndex: number) => Promise<void>
  ): Promise<void> {
    if (mutateSlices.length === 0) {
      return
    }

    this.transact.start('remote')
    const reactiveBoundaryOwner = this.createRemoteReactiveBoundaryOwner()

    try {
      for (
        let completedSliceIndex = 0;
        completedSliceIndex < mutateSlices.length;
        completedSliceIndex += 1
      ) {
        const mutate = mutateSlices[completedSliceIndex]

        if (!mutate) {
          continue
        }

        this.events.runWithTransactionOwner(reactiveBoundaryOwner, () =>
          this.events.runTransaction(
            () => this.runSynchronousRemoteMutation(mutate),
            {
              failureKind: 'handler-error'
            }
          )
        )
        if (completedSliceIndex < mutateSlices.length - 1) {
          await settleAfterSlice(completedSliceIndex)
        }
      }

      const committed = this.transact.end()

      if (committed?.length) {
        this.events.publishCommittedEventsToObservers(committed)
      }
    } catch (error) {
      this.rollbackRemoteTransaction(error)
      throw error
    }
  }

  private createRemoteReactiveBoundaryOwner(): FactoryTransactionOwner {
    return {
      startTransaction: () => undefined,

      updateTransactionBatch: (events) => this.updateTransactionBatch(events),

      endTransaction: () => undefined,

      undo: () => this.undo(),

      redo: () => this.redo(),

      undoProgressively: (yieldAfterSlice, progressiveOptions) =>
        this.transact.undoProgressively(yieldAfterSlice, progressiveOptions),

      redoProgressively: (yieldAfterSlice, progressiveOptions) =>
        this.transact.redoProgressively(yieldAfterSlice, progressiveOptions)
    }
  }

  private runSynchronousRemoteMutation<T>(mutate: () => T): T {
    const result = mutate()

    if (
      result !== null &&
      (typeof result === 'object' || typeof result === 'function') &&
      typeof (result as { then?: unknown }).then === 'function'
    ) {
      void Promise.resolve(result).catch(() => undefined)
      throw new RemoteAsyncHandlerError()
    }

    return result
  }

  private rollbackRemoteTransaction(error: unknown): void {
    this.transact.end({
      outcome: 'rollback',
      failure: {
        kind: 'handler-error',
        message: error instanceof Error ? error.message : undefined,
        cause: error
      }
    })
  }

  applyRemoteEvent(event: AllEvent, apply: CanonicalEventApply): boolean {
    return this.transact.applyForwardEvent(event, apply)
  }

  isRemoteAsyncHandlerError(error: unknown): boolean {
    return error instanceof RemoteAsyncHandlerError
  }

  undo() {
    return this.events.runWithTransactionOwner(this.transactionOwner, () =>
      this.transact.undo()
    )
  }

  redo() {
    return this.events.runWithTransactionOwner(this.transactionOwner, () =>
      this.transact.redo()
    )
  }

  getTransactionOwner(): FactoryTransactionOwner {
    return this.transactionOwner
  }

  getActiveStagedDeliveryController() {
    return this.transact.getActiveStagedDeliveryController()
  }

  getUndoHistoryDepth(): number {
    return this.transact.getUndoHistoryDepth()
  }

  /** Lifecycle owner only, after external work has quiesced. Never canonical load. */
  resetRuntime(): void {
    if (this.registrations.resettingRuntime) {
      throw new Error('Factory runtime reset is already active')
    }

    // The transaction owner rejects before any Factory registration is changed.
    this.registrations.sharedDataChannels.assertRuntimeResetAllowed()
    this.transact.resetRuntime()
    this.registrations.resettingRuntime = true
    try {
      this.registrations.transactionReplayHandlers.clear()
      this.registrations.transactionStatusSubscribers.clear()
      this.registrations.commitCaptureSubscribers.clear()
      this.registrations.sharedDeliveryBatchSubscribers.clear()
      this.registrations.sharedPublicationSubscribers.clear()
      this.registrations.transactionPublicationSubscribers.clear()
      this.registrations.sharedDataChannels.clear()
      this.bindTransactionEvents(localEvents)
    } finally {
      this.registrations.resettingRuntime = false
    }
  }

  isInUndoRedo() {
    return this.transact.isInUndo() || this.transact.isInRedo()
  }

  registerTransactionInverter(
    eventName: string,
    inverter: TransactionInverter
  ) {
    this.transact.registerInverter(eventName, inverter)
  }

  registerTransactionReplayHandler(
    eventName: string,
    handler: TransactionReplayHandler
  ): () => void {
    if (this.registrations.transactionReplayHandlers.has(eventName)) {
      throw new Error(
        `Transaction replay handler is already registered for ${eventName}`
      )
    }

    this.registrations.transactionReplayHandlers.set(eventName, handler)

    return () => {
      if (
        this.registrations.transactionReplayHandlers.get(eventName) === handler
      ) {
        this.registrations.transactionReplayHandlers.delete(eventName)
      }
    }
  }

  private handleReplayEvent(
    event: AllEvent,
    mode: TransactionReplayMode
  ): { handled: boolean; applied: boolean } {
    const handler = this.registrations.transactionReplayHandlers.get(event.type)

    if (!handler) {
      return { handled: false, applied: false }
    }

    const result = handler(event, mode)

    return { handled: true, applied: result !== false }
  }

  registerTransactionValidator(name: string, validator: TransactionValidator) {
    this.transact.registerValidator(name, validator)
  }

  subscribeToTransactionStatus(
    subscriber: (payload: TransactionStatusPayload) => void
  ): () => void {
    this.registrations.transactionStatusSubscribers.add(subscriber)

    return () => {
      this.registrations.transactionStatusSubscribers.delete(subscriber)
    }
  }

  subscribeToCommitCapture(
    subscriber: (payload: TransactionStatusPayload) => void
  ): () => void {
    this.registrations.commitCaptureSubscribers.add(subscriber)

    return () => {
      this.registrations.commitCaptureSubscribers.delete(subscriber)
    }
  }

  reportPersistenceStatus(
    source: TransactionStatusPayload,
    status: Extract<
      TransactionStatus,
      'persistence-skipped' | 'persisted' | 'persistence-failed'
    >,
    providerName?: string,
    error?: unknown
  ) {
    const {
      providerName: _sourceProviderName,
      error: _sourceError,
      ...base
    } = source

    this.emitTransactionStatus({
      ...base,
      status,
      ...(providerName ? { providerName } : {}),
      ...(error !== undefined ? { error } : {}),
      timestamp: Date.now()
    })
  }

  registerSharedDataChannel(
    name: SharedDataChannelName,
    channel: SharedDataChannel
  ): void {
    this.registrations.sharedDataChannels.register(name, channel)
  }

  unregisterSharedDataChannel(name: SharedDataChannelName): boolean {
    return this.registrations.sharedDataChannels.unregister(name)
  }

  hasSharedDataChannel(name: SharedDataChannelName): boolean {
    return this.registrations.sharedDataChannels.has(name)
  }

  createLocalSharedDataChannel(): LocalSharedDataChannel {
    return new LocalSharedDataChannel()
  }

  getSharedDataChannel(
    name: SharedDataChannelName
  ): SharedDataChannel | undefined {
    return this.registrations.sharedDataChannels.get(name)
  }

  getSharedDataChannelStrict(name: SharedDataChannelName): SharedDataChannel {
    return this.registrations.sharedDataChannels.import(name)
  }

  observeSharedDataChannel<TChange = unknown>(
    name: SharedDataChannelName,
    handler: SharedDataChannelChangeHandler<TChange>
  ): () => void {
    return this.registrations.sharedDataChannels.observe(name, handler)
  }

  observeSharedDataChannelBatch<TChange = unknown>(
    name: SharedDataChannelName,
    handler: SharedDataChannelBatchChangeHandler<TChange>
  ): () => void {
    return this.registrations.sharedDataChannels.observeBatch(name, handler)
  }

  subscribeToSharedDeliveryBatch(
    subscriber: SharedDeliveryBatchSubscriber
  ): () => void {
    this.registrations.sharedDeliveryBatchSubscribers.add(subscriber)

    return () => {
      this.registrations.sharedDeliveryBatchSubscribers.delete(subscriber)
    }
  }

  subscribeToSharedPublication(
    subscriber: SharedPublicationSubscriber,
    options?: { readonly scope: 'transaction' | 'window' }
  ): () => void {
    const listeners =
      options?.scope === 'transaction'
        ? this.registrations.transactionPublicationSubscribers
        : this.registrations.sharedPublicationSubscribers

    listeners.add(subscriber)

    return () => {
      listeners.delete(subscriber)
    }
  }
}

type RuntimeMeta = ImportMeta & { editorFactory?: Factory }
const injected = (import.meta as RuntimeMeta).editorFactory
const factory = injected ?? new Factory({ bridgeToReactiveEvents: true })

injected?.bindTransactionEvents(localEvents)

export default factory

export { Factory }
