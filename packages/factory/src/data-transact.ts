import {
  StagedFieldEntry,
  createStagedFieldBatch,
  expandFieldInverse,
  stagedPublications,
  type TransactionPayload,
  type EffectiveMutationOptions,
  type JournalSharedRecord,
  type TransactionJournalEntry,
  type JournalSharedRecordRef
} from './transaction-journal.js'
import * as localEvents from './transaction-events.js'
import type {
  HistoryGroupHandle,
  HistoryGroupOptions,
  HistoryGroupStatus
} from './history-group.js'
import type {
  EndTransactionOptions,
  SharedDeliveryMode,
  MoveElementsChange,
  TransactionFailure,
  TransactionOrigin,
  TransactionStatus,
  TransactionStatusPayload
} from '@asyra/utils'
import {
  UNDO,
  measureBrowserDragPhase,
  MutationRecoveryError
} from '@asyra/utils'

interface PendingHistoryGroup {
  members: FactoryHistoryEntry[]
  status: HistoryGroupStatus
  options: HistoryGroupOptions
}

interface FactoryHistoryEntry {
  readonly entries: readonly TransactionJournalEntry[]
  readonly progressiveDeliverySequence?: FactoryMutationDeliverySequence
  readonly sourceBatches?: readonly SharedDeliveryBatch[]
  readonly sourceSliceIds?: ReadonlyMap<string, string>
}
interface ReplaceLatestHistoryStage {
  readonly eventOrder: string[]
  readonly firstEventsByKey: Map<string, UpdateTransactionEvent>
  readonly latestEventsByKey: Map<string, UpdateTransactionEvent>
  entryCount: number
}
interface PreparedHistoryTransition {
  complete: () => void
  rollback: () => void
}
interface HistorySharedReplay {
  name: string
  sharedDelivery: SharedDeliveryMode
  orderedIds: readonly string[]
  records: readonly {
    readinessKey: string
    orderedIds: readonly string[]
    payload: TransactionPayload
  }[]
}
interface SuppressedHistorySharedReplay {
  suppress: true
}
type HistorySharedReplayDirective =
  HistorySharedReplay | SuppressedHistorySharedReplay
type HistorySharedReplayOutputs = readonly (
  HistorySharedReplayDirective | undefined
)[]
interface HistoryReplaySharedBatchState {
  readonly batch: SharedDeliveryBatch
  readonly requiredReadinessKeys: ReadonlySet<string>
  readonly readyReadinessKeys: Set<string>
  delivered: boolean
  publicationId?: string
  compensationPublicationId?: string
  acknowledgedPublicationId?: string
}
interface HistoryReplaySharedState {
  readonly direction: 'forward' | 'inverse'
  readonly ownsReplayEvidence: boolean
  readonly batchStates: readonly HistoryReplaySharedBatchState[]
  readonly batchStateById: ReadonlyMap<string, HistoryReplaySharedBatchState>
  readonly batchStatesByReadinessKey: ReadonlyMap<
    string,
    readonly HistoryReplaySharedBatchState[]
  >
}
interface HistoryReplaySliceSettlement {
  readonly explicitBoundary: boolean
  readonly workItemKeys: readonly string[]
}
interface PreparedReplayStep {
  readonly replayEvent: AllEvent
  readonly restorationEvents?: AllEvent[]
  readonly shared?: HistorySharedReplayDirective
}
interface DataTransactCallbacks {
  canReplayEventBatch?: (eventType: string) => boolean
  onCommitCapture?: (payload: TransactionStatusPayload) => void
  onStatus?: (payload: TransactionStatusPayload) => void
  onUserActionCompleted?: (payload: UserActionCompletedPayload) => void
  onReplayEvent?: (
    event: AllEvent,
    mode: TransactionReplayMode
  ) => boolean | { handled: boolean; applied: boolean }
  onSharedDeliveryBatch?: (batch: SharedDeliveryBatch) => void
  onSharedPublication?: (publication: SharedPublication) => boolean
}
import type {
  AllEvent,
  CooperativeRenderBatchOptions,
  TransactionCanonicalEvidence,
  TransactionReplayMode,
  UpdateTransactionEvent,
  UserActionCompletedPayload
} from '@asyra/reactive-events'
import {
  EventTypes,
  resolveCooperativeRenderMaxItemsPerSlice
} from '@asyra/reactive-events'
import {
  pushFactoryOwnedBatchToSharedChannel,
  SharedDataChannelRegistry
} from './shared-data-channel.js'
import {
  TransactionRollbackError,
  TransactionValidationError,
  type TransactionInverter,
  type CanonicalEventApply,
  type TransactionValidationContext,
  type TransactionValidator
} from './transaction.js'
import type {
  FactoryMutationDeliverySequence,
  SharedDelivery,
  SharedDeliveryBatch,
  SharedDeliveryOrigin,
  SharedPublication,
  SharedPublicationBatch,
  SharedPublicationDelivery,
  SharedPublicationSlice
} from './shared-delivery.js'
import {
  FactoryMutationBatchAcceptanceError,
  type FactoryMutationBatchDeliveryHandle,
  type FactoryMutationSharedRecordEvidence,
  type FactoryStagedDeliveryController
} from './mutation-batch.js'

const BUILT_IN_INVERTIBLE_EVENT_TYPES = new Set<string>([
  EventTypes.ADD_ELEMENT,
  EventTypes.ADD_ELEMENTS,
  EventTypes.REMOVE_ELEMENT,
  EventTypes.REMOVE_ELEMENTS,
  EventTypes.MOVE_ELEMENTS,
  EventTypes.CHANGE_SUBTREE,
  EventTypes.UPDATE_ELEMENT_DATA,
  EventTypes.UPDATE_ELEMENT_PROPERTY_BINDINGS,
  EventTypes.ADD_PROPERTY,
  EventTypes.REMOVE_PROPERTY,
  EventTypes.UPDATE_PROPERTY,
  EventTypes.SELECT_ELEMENTS,
  EventTypes.SELECT_VECTOR_POINTS,
  EventTypes.SELECT_VECTOR_SEGMENTS
])

const LOCAL_ONLY_COMPUTED_EVENT_TYPES = new Set<string>([
  EventTypes.UPDATE_COMPUTED_DATA,
  EventTypes.UPDATE_COMPUTED_DATA_PATCH
])

const MAX_CANONICAL_REPLAY_OWNER_BATCH_ITEMS = 32
const DEFAULT_SHARED_PUBLICATION_MAX_WORK_ITEMS = 512

type TransactionPayloadOptions = NonNullable<TransactionPayload['options']>
type SharedOptionProjections = Map<
  NonNullable<UpdateTransactionEvent['options']>,
  TransactionPayloadOptions | undefined
>

const toDefinedMutationOptions = (
  options: TransactionPayload['options']
): TransactionPayloadOptions | undefined => {
  if (!options) {
    return
  }

  const definedOptions: TransactionPayloadOptions = {}

  if (options.undoable !== undefined) {
    definedOptions.undoable = options.undoable
  }

  if (options.rollbackable !== undefined) {
    definedOptions.rollbackable = options.rollbackable
  }

  if (options.shared !== undefined) {
    definedOptions.shared = options.shared
  }

  if (options.sharedDelivery !== undefined) {
    definedOptions.sharedDelivery = options.sharedDelivery
  }

  if (Object.keys(definedOptions).length === 0) {
    return
  }

  return definedOptions
}

const toSharedChannelPayload = (
  payload: TransactionPayload,
  options: UpdateTransactionEvent['options'],
  projections?: SharedOptionProjections
): TransactionPayload => {
  let payloadOptions: TransactionPayloadOptions | undefined

  if (options) {
    if (projections?.has(options)) {
      payloadOptions = projections.get(options)
    } else {
      const { undoable, rollbackable, sharedDelivery } = options
      const projected: TransactionPayloadOptions = {}

      if (undoable !== undefined) {
        projected.undoable = undoable
      }

      if (rollbackable !== undefined) {
        projected.rollbackable = rollbackable
      }

      if (sharedDelivery !== undefined) {
        projected.sharedDelivery = sharedDelivery
      }

      payloadOptions = Object.keys(projected).length ? projected : undefined
      projections?.set(options, payloadOptions)
    }
  }

  const existingPayloadOptions = toDefinedMutationOptions(payload.options)

  if (existingPayloadOptions) {
    return {
      ...payload,
      options: payloadOptions
        ? { ...existingPayloadOptions, ...payloadOptions }
        : existingPayloadOptions
    } as TransactionPayload
  }

  if (payloadOptions) {
    return { ...payload, options: payloadOptions } as TransactionPayload
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'options')) {
    const { options: _options, ...withoutOptions } = payload

    return withoutOptions as TransactionPayload
  }

  return payload
}

const isReplayEvent = (value: unknown): value is AllEvent =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { type?: unknown }).type === 'string'

const isPlainRecord = (value: unknown): value is object => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const prototype = Object.getPrototypeOf(value)

  return prototype === Object.prototype || prototype === null
}

const areHistoryValuesEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) {
    return true
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => areHistoryValuesEqual(value, right[index]))
    )
  }

  if (!isPlainRecord(left) || !isPlainRecord(right)) {
    return false
  }

  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Reflect.ownKeys(leftRecord)
  const rightKeys = Reflect.ownKeys(rightRecord)

  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(rightRecord, key) &&
        areHistoryValuesEqual(
          Reflect.get(leftRecord, key),
          Reflect.get(rightRecord, key)
        )
    )
  )
}

const toReplayFailure = (cause: unknown): TransactionFailure => ({
  kind: 'explicit',
  message: cause instanceof Error ? cause.message : undefined,
  cause
})

class DataTransact {
  events = localEvents

  private journal: TransactionJournalEntry[] = []

  private readonly replaceLatestHistoryStages = new Map<
    string,
    ReplaceLatestHistoryStage
  >()

  private preparedActionHistoryEntries:
    readonly TransactionJournalEntry[] | null = null

  private historyGroups = new WeakMap<HistoryGroupHandle, PendingHistoryGroup>()

  private enrollingHistoryGroup: PendingHistoryGroup | undefined

  private notifyingHistoryGroup = false

  private undoStack: FactoryHistoryEntry[] = []

  private redoStack: FactoryHistoryEntry[] = []

  private isTransacting = 0

  private inUndo = false

  private inRedo = false

  private applyingReplayEvent = false

  private restoringNestedReplay = false

  private nestedReplaySourceEvents: AllEvent[] | null = null

  private nestedReplaySourceHistory: FactoryHistoryEntry | null = null

  private nestedReplayRestorationBatches: AllEvent[][] = []

  private actionId = 0

  private transactionId = 0

  private currentTransactionId = 0

  private currentArtifactId = ''

  private publicationNamespace: string | undefined

  private activeOrigin: TransactionOrigin = 'action'

  private rollbackOnly = false

  private rollbackFailure: TransactionFailure | undefined

  private transactionSettlementDepth = 0

  private readonly pendingSharedPublications: SharedPublication[] = []

  private readonly publicationAcknowledgements = new Map<
    SharedPublication,
    () => void
  >()

  private readonly unacknowledgedSharedPublications: SharedPublication[] = []

  private emittingSharedPublications = false

  private pendingImmediateDeliveries: JournalSharedRecordRef[] = []

  private pendingImmediatePublicationRecords: JournalSharedRecordRef[] = []

  private readonly pendingImmediatePublicationWorkItemKeys = new Set<string>()

  private nextImmediateDeliveryJournalIndex = 0

  private immediatePublicationToken = 0

  private scheduledImmediatePublicationToken: number | null = null

  private publicationSequence = 0

  private deliveryBatchSequence = 0

  private currentSharedDeliveryBatches: SharedDeliveryBatch[] = []

  private readonly preparedSharedBatchRecords = new Map<
    string,
    JournalSharedRecordRef[]
  >()

  private transactionEndDeliveryBatches: readonly SharedDeliveryBatch[] | null =
    null

  private readonly transactionEndBatchesBySlice = new Map<
    string,
    readonly SharedDeliveryBatch[]
  >()

  private readonly transactionEndRecordsBySlice = new Map<
    string,
    readonly JournalSharedRecordRef[]
  >()

  private readonly pendingProgressivePublicationRecords: JournalSharedRecordRef[] =
    []

  private readonly pendingProgressivePublicationWorkItemKeys = new Set<string>()

  private readonly pendingHistoryReplayPublicationBatches: SharedDeliveryBatch[] =
    []

  private readonly pendingHistoryReplayPublicationWorkItemKeys =
    new Set<string>()

  private historyReplaySharedState: HistoryReplaySharedState | undefined

  private retainingHistoryReplaySharedEvidence = false

  private activeDeliverySequence: FactoryMutationDeliverySequence | undefined

  private readonly activeDeliverySliceByOrderedId = new Map<string, string>()

  private readonly activeDeliverySliceOrder = new Map<string, number>()

  private readonly activeDeliveryBoundaryBySliceId = new Map<
    string,
    FactoryMutationDeliverySequence['slices'][number]
  >()

  private readonly activeDeliveryOrderedIdOrder = new Map<string, number>()

  private activeDeliverySequenceValidated = false

  private nextDeliverySliceIndex = 0

  private activeStagedDeliveryController:
    FactoryStagedDeliveryController | undefined

  private activeDeliveryHandle: FactoryMutationBatchDeliveryHandle | undefined

  private activeDeliveryHandleToken: symbol | undefined

  private readonly pendingTransactionStatuses: TransactionStatusPayload[] = []

  private emittingTransactionStatuses = false

  private sharedEvidenceNotificationDepth = 0

  private readonly inverters = new Map<string, TransactionInverter>()

  private readonly validators = new Map<string, TransactionValidator>()

  private readonly onCommitCapture?: (payload: TransactionStatusPayload) => void

  private readonly onStatus?: (payload: TransactionStatusPayload) => void

  private readonly onUserActionCompleted?: (
    payload: UserActionCompletedPayload
  ) => void

  private readonly onReplayEvent?: (
    event: AllEvent,
    mode: TransactionReplayMode
  ) => boolean | { handled: boolean; applied: boolean }

  private readonly canReplayEventBatch?: (eventType: string) => boolean

  private readonly onSharedDeliveryBatch?: (batch: SharedDeliveryBatch) => void

  private readonly onSharedPublication?: (
    publication: SharedPublication
  ) => boolean

  private readonly sharedDataChannelRegistry: Pick<
    SharedDataChannelRegistry,
    'pushBatchToSharedChannel'
  >

  constructor(
    sharedDataChannelRegistry?: Pick<
      SharedDataChannelRegistry,
      'pushBatchToSharedChannel'
    >,
    callbacks?: DataTransactCallbacks
  ) {
    this.sharedDataChannelRegistry =
      sharedDataChannelRegistry ?? new SharedDataChannelRegistry()
    this.onCommitCapture = callbacks?.onCommitCapture
    this.onStatus = callbacks?.onStatus
    this.onUserActionCompleted = callbacks
      ? callbacks.onUserActionCompleted
      : localEvents.userActionCompleted
    this.onReplayEvent = callbacks?.onReplayEvent
    this.canReplayEventBatch = callbacks?.canReplayEventBatch
    this.onSharedDeliveryBatch = callbacks?.onSharedDeliveryBatch
    this.onSharedPublication = callbacks?.onSharedPublication
  }

  isTransactionBoundaryIdle(): boolean {
    return (
      this.isTransacting === 0 &&
      this.transactionSettlementDepth === 0 &&
      !this.inUndo &&
      !this.inRedo &&
      !this.enrollingHistoryGroup &&
      !this.notifyingHistoryGroup
    )
  }

  private assertHistoryGroupBoundaryIdle(): void {
    if (!this.isTransactionBoundaryIdle()) {
      throw new Error(
        'History group lifecycle requires an idle transaction owner'
      )
    }

    this.assertSharedEvidenceCanonicalControlAllowed()
  }

  private requireHistoryGroup(
    handle: HistoryGroupHandle,
    open = true
  ): PendingHistoryGroup {
    const group = this.historyGroups.get(handle)

    if (!group || (open && group.status.state !== 'open')) {
      throw new Error('History group handle is foreign, closed or retired')
    }

    return group
  }

  startHistoryGroup(options: HistoryGroupOptions = {}): HistoryGroupHandle {
    this.assertHistoryGroupBoundaryIdle()
    const threshold = options.warningChangeCount

    if (
      threshold !== undefined &&
      (!Number.isSafeInteger(threshold) || threshold <= 0)
    ) {
      throw new Error(
        'History group warningChangeCount must be a positive safe integer'
      )
    }

    const handle = {} as HistoryGroupHandle

    this.historyGroups.set(handle, {
      members: [],
      options: { ...options },
      status: {
        state: 'open',
        memberCount: 0,
        changeCount: 0,
        warningReached: false
      }
    })

    return handle
  }

  getHistoryGroupStatus(handle: HistoryGroupHandle): HistoryGroupStatus {
    return this.requireHistoryGroup(handle, false).status
  }

  private notifyHistoryGroup(group: PendingHistoryGroup): void {
    this.notifyingHistoryGroup = true
    try {
      group.options.onChange?.(group.status)
    } catch {
      // Advisory observers cannot change a committed outcome.
    } finally {
      this.notifyingHistoryGroup = false
    }
  }

  withHistoryGroup<T>(handle: HistoryGroupHandle, runMember: () => T): T {
    this.assertHistoryGroupBoundaryIdle()
    const group = this.requireHistoryGroup(handle)
    const before = group.status

    this.enrollingHistoryGroup = group
    try {
      return runMember()
    } finally {
      this.enrollingHistoryGroup = undefined
      if (group.status !== before) {
        this.notifyHistoryGroup(group)
      }
    }
  }

  private createGroupedHistory(
    members: readonly FactoryHistoryEntry[]
  ): FactoryHistoryEntry {
    const sourceBatches: SharedDeliveryBatch[] = []
    const sourceSliceIds = new Map<string, string>()
    const slices: { sliceId: string; orderedIds: string[] }[] = []

    members.forEach((member, memberIndex) => {
      const batches = this.orderHistorySourceBatchesByDeliverySequence(
        member,
        this.historySourceBatches(this.deliveredHistoryRecords(member))
      )
      const memberSlices = new Map<string, string[]>()
      let atomicSliceId: string | undefined

      batches.forEach((batch) => {
        const sourceSliceId = `${memberIndex}:${batch.sliceId}`
        const isAtomicMemberBatch =
          !member.progressiveDeliverySequence &&
          batch.sharedDelivery === 'transaction-end'

        if (isAtomicMemberBatch) {
          atomicSliceId ??= sourceSliceId
        } else {
          atomicSliceId = undefined
        }

        const sliceId = atomicSliceId ?? sourceSliceId

        sourceSliceIds.set(batch.batchId, sliceId)
        const ids = memberSlices.get(sliceId) ?? []

        ids.push(...batch.deliveries.map(({ deliveryId }) => deliveryId))
        memberSlices.set(sliceId, ids)
        sourceBatches.push(batch)
      })
      memberSlices.forEach((orderedIds, sliceId) =>
        slices.push({ sliceId, orderedIds })
      )
    })

    return {
      // Reuse owner evidence. Only the index of references is joined.
      entries: members.flatMap((member) => member.entries),
      sourceBatches: sourceBatches,
      sourceSliceIds,
      ...(slices.length > 0
        ? {
            progressiveDeliverySequence: {
              mode: 'progressive' as const,
              ...(members.some(
                (member) =>
                  member.progressiveDeliverySequence?.batchPublications ===
                  false
              )
                ? { batchPublications: false }
                : {}),
              slices
            }
          }
        : {})
    }
  }

  endHistoryGroup(handle: HistoryGroupHandle): HistoryGroupStatus {
    this.assertHistoryGroupBoundaryIdle()
    const group = this.requireHistoryGroup(handle)
    const history = this.createGroupedHistory(group.members)

    group.members = []
    group.status = { ...group.status, state: 'closed' }
    if (group.status.memberCount > 0) {
      this.undoStack.push(history)
      this.redoStack = []
      this.actionId += 1
      this.onUserActionCompleted?.({
        actionId: this.actionId,
        changeCount: group.status.changeCount,
        timestamp: Date.now()
      })
    }

    this.notifyHistoryGroup(group)
    group.options = {}

    return group.status
  }

  start(origin?: TransactionOrigin) {
    if (this.sharedEvidenceNotificationDepth > 0) {
      throw new Error(
        'Factory shared evidence observers cannot start a canonical transaction'
      )
    }

    if (
      this.isTransacting > 0 &&
      origin !== undefined &&
      origin !== this.activeOrigin
    ) {
      throw new Error(
        `Nested transaction origin ${origin} cannot join ${this.activeOrigin}`
      )
    }

    this.isTransacting++
    if (this.isTransacting > 1) {
      return
    }

    this.activeOrigin = origin ?? 'action'
    this.journal = []
    this.nextImmediateDeliveryJournalIndex = 0
    this.replaceLatestHistoryStages.clear()
    this.preparedActionHistoryEntries = null
    this.pendingImmediateDeliveries.length = 0
    this.pendingImmediatePublicationRecords.length = 0
    this.pendingImmediatePublicationWorkItemKeys.clear()
    this.immediatePublicationToken += 1
    this.scheduledImmediatePublicationToken = null
    this.publicationSequence = 0
    this.deliveryBatchSequence = 0
    this.currentSharedDeliveryBatches = []
    this.preparedSharedBatchRecords.clear()
    this.transactionEndDeliveryBatches = null
    this.transactionEndBatchesBySlice.clear()
    this.transactionEndRecordsBySlice.clear()
    this.pendingProgressivePublicationRecords.length = 0
    this.pendingProgressivePublicationWorkItemKeys.clear()
    this.pendingHistoryReplayPublicationBatches.length = 0
    this.pendingHistoryReplayPublicationWorkItemKeys.clear()
    this.historyReplaySharedState = undefined
    this.retainingHistoryReplaySharedEvidence = false
    this.activeDeliverySequence = undefined
    this.activeDeliverySliceByOrderedId.clear()
    this.activeDeliverySliceOrder.clear()
    this.activeDeliveryBoundaryBySliceId.clear()
    this.activeDeliveryOrderedIdOrder.clear()
    this.activeDeliverySequenceValidated = false
    this.nextDeliverySliceIndex = 0
    this.nestedReplayRestorationBatches = []
    this.rollbackOnly = false
    this.rollbackFailure = undefined
    this.transactionId += 1
    this.currentTransactionId = this.transactionId
    this.currentArtifactId = `${this.currentTransactionId}:artifact`
    const transactionId = this.currentTransactionId
    const artifactId = this.currentArtifactId
    const handleToken = Symbol(artifactId)

    this.activeDeliveryHandleToken = handleToken

    const assertControllerActive = () => {
      if (
        this.isTransacting <= 0 ||
        this.activeDeliveryHandleToken !== handleToken ||
        this.currentTransactionId !== transactionId ||
        this.currentArtifactId !== artifactId
      ) {
        throw new Error(
          'Factory staged delivery controller is no longer active'
        )
      }

      this.assertSharedEvidenceCanonicalControlAllowed()
    }

    const setDeliverySequence = (sequence: FactoryMutationDeliverySequence) => {
      assertControllerActive()
      if (this.activeDeliverySequence) {
        throw new Error(
          'Factory mutation batch delivery sequence is already configured'
        )
      }

      try {
        this.configureActiveDeliverySequence(sequence)
      } catch (error) {
        this.rollbackOnly = true
        this.rollbackFailure ??= toReplayFailure(error)
        throw error
      }
    }

    const stageSlice = (sliceId: string) => {
      assertControllerActive()
      this.deliverActiveSlice(sliceId)
    }

    this.activeStagedDeliveryController = {
      artifactId,
      transactionId,
      setDeliverySequence,
      stageSlice
    }
    this.activeDeliveryHandle = {
      artifactId,
      transactionId,
      setDeliverySequence,
      deliverSlice: stageSlice
    }
  }

  getActiveStagedDeliveryController(): FactoryStagedDeliveryController | null {
    return this.activeStagedDeliveryController ?? null
  }

  private assertSharedEvidenceCanonicalControlAllowed(): void {
    if (this.sharedEvidenceNotificationDepth > 0) {
      throw new Error(
        'Factory shared evidence observers cannot mutate canonical transaction controls'
      )
    }
  }

  registerInverter(eventName: string, inverter: TransactionInverter) {
    if (this.inverters.has(eventName)) {
      throw new Error(
        `Transaction inverter is already registered for ${eventName}`
      )
    }

    this.inverters.set(eventName, inverter)
  }

  registerValidator(name: string, validator: TransactionValidator) {
    if (this.validators.has(name)) {
      throw new Error(`Transaction validator is already registered: ${name}`)
    }

    this.validators.set(name, validator)
  }

  private hasInverseContract(eventName: string, payload: unknown) {
    if (this.inverters.has(eventName)) {
      return true
    }

    if (!BUILT_IN_INVERTIBLE_EVENT_TYPES.has(eventName)) {
      return false
    }

    if (!payload || typeof payload !== 'object') {
      return false
    }

    return (
      'undoType' in payload ||
      'undoAction' in payload ||
      'after' in payload ||
      'patch' in payload ||
      ('moves' in payload && Array.isArray(payload.moves)) ||
      ('changes' in payload && Array.isArray(payload.changes))
    )
  }

  update(
    event: UpdateTransactionEvent
  ): FactoryMutationBatchDeliveryHandle | null {
    try {
      return this.updateBatch([event])
    } catch (error) {
      if (error instanceof FactoryMutationBatchAcceptanceError) {
        throw error.batchCause
      }

      throw error
    }
  }

  updateBatch(
    events: readonly UpdateTransactionEvent[]
  ): FactoryMutationBatchDeliveryHandle | null {
    this.assertSharedEvidenceCanonicalControlAllowed()
    if (this.isTransacting <= 0 || this.restoringNestedReplay) {
      return null
    }

    const deliveryHandle = this.activeDeliveryHandle ?? null
    const journalStart = this.journal.length
    let batchAccepted = false

    try {
      const localComputedEvent = events.find((event) =>
        LOCAL_ONLY_COMPUTED_EVENT_TYPES.has(event.eventName)
      )

      if (localComputedEvent) {
        throw new Error(
          `Factory canonical mutation batch cannot contain local-only computed event: ${localComputedEvent.eventName}`
        )
      }

      if (
        this.transactionEndDeliveryBatches !== null &&
        events.some(
          (event) =>
            event.options?.shared !== undefined &&
            (event.options.sharedDelivery ?? 'transaction-end') ===
              'transaction-end'
        )
      ) {
        throw new Error(
          'Factory mutation batch cannot change after progressive delivery preparation'
        )
      }

      if (
        !(
          this.applyingReplayEvent && this.retainingHistoryReplaySharedEvidence
        ) &&
        this.activeDeliverySequence?.mode === 'progressive' &&
        this.nextDeliverySliceIndex <
          this.activeDeliverySequence.slices.length &&
        events.some(
          (event) =>
            event.options?.shared !== undefined &&
            event.options.sharedDelivery === 'immediate'
        )
      ) {
        throw new Error(
          'Factory mutation immediate delivery requires every progressive slice to be delivered first'
        )
      }

      const sharedOptions: SharedOptionProjections = new Map()
      const recordedEntries: TransactionJournalEntry[] = []
      let lastImmediateEntry: TransactionJournalEntry | undefined
      let previousOptions: EffectiveMutationOptions | undefined

      const origin = this.transactionOrigin()
      const stagedKey =
        events[0]?.historyCandidate && events[0].options?.history?.key

      // An uninterrupted immediate frontier has exactly one policy and slice.
      // Reuse journal admission and history, without rebuilding record groups.
      const staged =
        stagedKey &&
        origin === 'action' &&
        !this.applyingReplayEvent &&
        !this.nestedReplaySourceEvents &&
        this.activeDeliverySequence?.mode !== 'progressive' &&
        this.nextImmediateDeliveryJournalIndex === journalStart &&
        this.prepareImmediateFields(events, stagedKey, sharedOptions)

      if (staged) {
        for (const ref of staged.refs) {
          this.journal.push(ref.entry)
          recordedEntries.push(ref.entry)
        }

        this.stageReplaceLatestHistory(events, recordedEntries)
        batchAccepted = true
        this.nextImmediateDeliveryJournalIndex = this.journal.length
        const batch = this.prepareFieldDelivery(
          staged.refs,
          staged.channel,
          this.deliverySliceIdForRecord(staged.refs[0])
        )

        this.deliverPreparedSharedBatch(batch)
        this.queueImmediateDeliveries(staged.refs)

        return deliveryHandle
      }

      for (const event of events) {
        const entry = this.createJournalEntry(
          event,
          this.journal.length,
          this.applyingReplayEvent ? 'replay' : 'action',
          sharedOptions,
          previousOptions,
          stagedKey,
          origin
        )

        this.journal.push(entry)
        recordedEntries.push(entry)
        previousOptions = entry.options
        if (entry.shared && entry.options.sharedDelivery === 'immediate') {
          lastImmediateEntry = entry
        }
      }

      this.stageReplaceLatestHistory(events, recordedEntries)
      batchAccepted = true
      if (
        this.nestedReplaySourceEvents &&
        recordedEntries.some((entry) => entry.source === 'action')
      ) {
        throw new Error(
          'Nested undo or redo cannot accept a new action mutation'
        )
      }

      const immediateEntries: TransactionJournalEntry[] = []

      if (
        lastImmediateEntry &&
        !(this.applyingReplayEvent && this.retainingHistoryReplaySharedEvidence)
      ) {
        // Immediate delivery is an ordered journal frontier, not a priority lane.
        // Earlier deferred writes may be prerequisites of this completed mutation.
        for (
          let index = this.nextImmediateDeliveryJournalIndex;
          index <= lastImmediateEntry.index;
          index += 1
        ) {
          const entry = this.journal[index]

          if (!entry?.shared) {
            continue
          }

          if (entry.shared.records.some((record) => !record.delivered)) {
            if (entry.options.sharedDelivery !== 'immediate') {
              entry.options = { ...entry.options, sharedDelivery: 'immediate' }
            }

            immediateEntries.push(entry)
          }
        }

        this.nextImmediateDeliveryJournalIndex = lastImmediateEntry.index + 1
      }

      if (immediateEntries.length) {
        this.queueImmediateDeliveries(
          this.deliverSharedEntries(immediateEntries)
        )
      }

      return recordedEntries.length > 0 ? deliveryHandle : null
    } catch (error) {
      if (!batchAccepted) {
        this.journal.splice(journalStart)
      }

      this.rollbackOnly = true
      this.rollbackFailure ??= toReplayFailure(error)
      throw new FactoryMutationBatchAcceptanceError(batchAccepted, error)
    }
  }

  private prepareImmediateFields(
    events: readonly UpdateTransactionEvent[],
    key: string,
    projections: SharedOptionProjections
  ): { refs: JournalSharedRecordRef[]; channel: string } | undefined {
    const options = events[0].options

    if (
      events.length < 2 ||
      options?.sharedDelivery !== 'immediate' ||
      !options.shared ||
      options.history?.mode !== 'replace-latest' ||
      options.history.key !== key ||
      options.undoable === false ||
      options.rollbackable === false ||
      this.inverters.has(EventTypes.UPDATE_PROPERTY)
    ) {
      return
    }

    const policy: EffectiveMutationOptions = {
      undoable: true,
      rollbackable: true,
      shared: options.shared,
      sharedDelivery: 'immediate',
      history: options.history
    }
    const refs: JournalSharedRecordRef[] = []

    for (let i = 0; i < events.length; i++) {
      const event = events[i]
      const evidence = event.canonicalEvidence
      const payload = event.payload as TransactionPayload

      if (
        event.options !== options ||
        event.eventName !== EventTypes.UPDATE_PROPERTY ||
        !evidence ||
        evidence.sharedRecords ||
        evidence.orderedIds.length !== 1 ||
        !evidence.orderedIds[0] ||
        !payload ||
        typeof payload !== 'object' ||
        !('before' in payload && 'after' in payload) ||
        'changes' in payload ||
        'undoType' in payload ||
        'undoAction' in payload
      ) {
        return
      }

      const orderedIds = evidence.orderedIds
      const change = toSharedChannelPayload(payload, options, projections)
      const entry = new StagedFieldEntry(
        this.journal.length + i,
        { type: EventTypes.UPDATE_PROPERTY, payload } as AllEvent,
        orderedIds,
        policy,
        'action',
        this.currentTransactionId
      )
      const record: JournalSharedRecord = {
        occurrence: 0,
        orderedIds,
        change,
        delivered: false,
        inverseEvents: undefined,
        evidence: undefined,
        batch: undefined,
        delivery: undefined,
        publicationId: undefined
      }

      entry.shared = {
        name: options.shared,
        change,
        orderedIds,
        recordInversesPrepared: false,
        inverseEvents: undefined,
        records: [record]
      }
      refs.push({ entry, record })
    }

    return { refs, channel: options.shared }
  }

  private stageReplaceLatestHistory(
    events: readonly UpdateTransactionEvent[],
    entries: readonly TransactionJournalEntry[]
  ): void {
    const firstEvent = events[0]

    if (!firstEvent) {
      return
    }

    const history = firstEvent.options?.history
    const candidate = firstEvent.historyCandidate

    if (!history && !candidate) {
      return
    }

    if (history?.mode !== 'replace-latest' || !candidate) {
      return
    }

    let stage = this.replaceLatestHistoryStages.get(history.key)

    if (!stage) {
      stage = {
        eventOrder: [],
        firstEventsByKey: new Map(),
        latestEventsByKey: new Map(),
        entryCount: 0
      }
      this.replaceLatestHistoryStages.set(history.key, stage)
    }

    // Membership follows the admitted entry. A long gesture needs no second
    // index proportional to the number of samples.
    for (const entry of entries) {
      const policy = entry.options.history

      if (policy?.mode === 'replace-latest' && policy.key === history.key) {
        entry.historyStaged = true
        stage.entryCount++
      }
    }

    const eventKeys =
      candidate.eventKeys ?? candidate.events.map((_event, index) => `${index}`)

    candidate.events.forEach((event, index) => {
      const eventKey = eventKeys[index] as string

      if (
        stage.eventOrder[index] !== eventKey &&
        !stage.firstEventsByKey.has(eventKey)
      ) {
        stage.eventOrder.push(eventKey)
        stage.firstEventsByKey.set(eventKey, event)
      }

      stage.latestEventsByKey.set(eventKey, event)
    })
  }

  private validateEventDeliveryEvidence(
    evidence: TransactionCanonicalEvidence,
    eventIndex: number
  ): void {
    if (evidence.orderedIds.length === 0) {
      throw new Error(
        `Factory mutation delivery evidence ${eventIndex} requires at least one canonical ordered id`
      )
    }

    if (evidence.orderedIds.length === 1 && !evidence.sharedRecords) {
      if (!evidence.orderedIds[0]) {
        throw new Error(
          `Factory mutation delivery evidence ${eventIndex} has an empty canonical ordered id`
        )
      }

      return
    }

    const canonicalIds = new Set<string>()

    evidence.orderedIds.forEach((orderedId) => {
      if (!orderedId) {
        throw new Error(
          `Factory mutation delivery evidence ${eventIndex} has an empty canonical ordered id`
        )
      }

      if (canonicalIds.has(orderedId)) {
        throw new Error(
          `Factory mutation delivery evidence ${eventIndex} has a duplicate canonical ordered id: ${orderedId}`
        )
      }

      canonicalIds.add(orderedId)
    })
    if (
      evidence.sharedRecords !== undefined &&
      evidence.sharedRecords.length === 0
    ) {
      throw new Error(
        `Factory mutation delivery evidence ${eventIndex} requires at least one shared record`
      )
    }

    if (!evidence.sharedRecords) {
      return
    }

    const firstOccurrences: string[] = []
    const seenOccurrences = new Set<string>()

    evidence.sharedRecords.forEach((record, recordIndex) => {
      if (record.orderedIds.length === 0) {
        throw new Error(
          `Factory mutation shared record ${eventIndex}:${recordIndex} requires at least one ordered id`
        )
      }

      const recordIds = new Set<string>()

      record.orderedIds.forEach((orderedId) => {
        if (!orderedId || !canonicalIds.has(orderedId)) {
          throw new Error(
            `Factory mutation shared record ${eventIndex}:${recordIndex} contains an unknown canonical ordered id: ${orderedId}`
          )
        }

        if (recordIds.has(orderedId)) {
          throw new Error(
            `Factory mutation shared record ${eventIndex}:${recordIndex} has a duplicate ordered id: ${orderedId}`
          )
        }

        recordIds.add(orderedId)
        if (!seenOccurrences.has(orderedId)) {
          seenOccurrences.add(orderedId)
          firstOccurrences.push(orderedId)
        }
      })
      if (!isPlainRecord(record.payload)) {
        throw new Error(
          `Factory mutation shared record ${eventIndex}:${recordIndex} requires a plain record payload`
        )
      }
    })
    if (seenOccurrences.size !== canonicalIds.size) {
      throw new Error(
        `Factory mutation shared records ${eventIndex} must cover every canonical ordered id`
      )
    }

    if (
      firstOccurrences.some(
        (orderedId, index) => evidence.orderedIds[index] !== orderedId
      )
    ) {
      throw new Error(
        `Factory mutation shared records ${eventIndex} must preserve canonical ordered id order`
      )
    }
  }

  private createJournalEntry(
    event: UpdateTransactionEvent,
    entryIndex: number,
    source: TransactionJournalEntry['source'],
    projections?: SharedOptionProjections,
    previous?: EffectiveMutationOptions,
    stagedKey?: string,
    origin = this.transactionOrigin()
  ): TransactionJournalEntry {
    const deliveryEvidence = event.canonicalEvidence
    const newPayload = event.payload as TransactionPayload
    const newType = event.eventName as AllEvent['type']

    if (deliveryEvidence) {
      this.validateEventDeliveryEvidence(deliveryEvidence, entryIndex)
      if (deliveryEvidence.sharedRecords && !event.options?.shared) {
        throw new Error(
          `Factory mutation shared record evidence ${entryIndex} requires a shared canonical event`
        )
      }
    }

    const newEvent: AllEvent = {
      type: newType,
      payload: newPayload
    } as AllEvent

    const isReplayOrigin = origin === 'undo' || origin === 'redo'
    const undoable =
      origin !== 'remote' &&
      !isReplayOrigin &&
      event.options?.undoable !== false
    const rollbackable =
      origin === 'remote' || event.options?.rollbackable !== false
    const shared = event.options?.shared
    const sharedDelivery = event.options?.sharedDelivery ?? 'transaction-end'
    const history = event.options?.history
    // Share the resolved policy only within this admission. Frontier promotion
    // and replay suppression replace the policy on the individual entry.
    const options: EffectiveMutationOptions =
      previous &&
      previous.undoable === undoable &&
      previous.rollbackable === rollbackable &&
      previous.shared === shared &&
      previous.sharedDelivery === sharedDelivery &&
      previous.history === history
        ? previous
        : { undoable, rollbackable, shared, sharedDelivery, history }

    if (
      (options.rollbackable || options.undoable) &&
      !this.hasInverseContract(event.eventName, newPayload)
    ) {
      throw new Error(
        `Reversible transaction event ${event.eventName} requires an inverter`
      )
    }

    // A staged field already contains both directions. A committed gesture
    // receives fresh history entries. Never defer validation of an inverter,
    // structural operation, explicit record mapping or ordinary history.
    const journalEntry: TransactionJournalEntry =
      stagedKey &&
      options.history?.mode === 'replace-latest' &&
      options.history.key === stagedKey &&
      source === 'action' &&
      origin !== 'remote' &&
      shared &&
      sharedDelivery === 'immediate' &&
      !deliveryEvidence?.sharedRecords &&
      newType === EventTypes.UPDATE_PROPERTY &&
      !this.inverters.has(newType) &&
      options.rollbackable &&
      options.undoable &&
      'before' in newPayload &&
      'after' in newPayload &&
      !(
        'changes' in newPayload ||
        'undoType' in newPayload ||
        'undoAction' in newPayload
      )
        ? new StagedFieldEntry(
            entryIndex,
            newEvent,
            deliveryEvidence?.orderedIds ?? [],
            options,
            source,
            this.currentTransactionId
          )
        : {
            index: entryIndex,
            event: newEvent,
            orderedIds:
              deliveryEvidence?.orderedIds ?? ([] as readonly string[]),
            options,
            source,
            historyStaged: false,
            inverseEvents: undefined,
            shared: undefined
          }

    const sharedChannelName = event.options?.shared

    if (sharedChannelName) {
      const sharedOptions =
        origin === 'remote'
          ? { ...event.options, undoable: false, rollbackable: true }
          : event.options
      const sharedChange = measureBrowserDragPhase(
        'factory:shared-payload-normalize',
        () => toSharedChannelPayload(newPayload, sharedOptions, projections)
      )
      const recordInputs = deliveryEvidence?.sharedRecords
      const orderedIds = journalEntry.orderedIds

      journalEntry.shared = {
        name: sharedChannelName,
        change: sharedChange,
        orderedIds,
        recordInversesPrepared: false,
        inverseEvents: undefined,
        records: recordInputs
          ? recordInputs.map((record, occurrence) => ({
              occurrence,
              orderedIds: record.orderedIds,
              change:
                record.payload === newPayload
                  ? sharedChange
                  : toSharedChannelPayload(
                      record.payload as TransactionPayload,
                      sharedOptions,
                      projections
                    ),
              delivered: false
            }))
          : [
              {
                occurrence: 0,
                orderedIds,
                change: sharedChange,
                delivered: false,
                inverseEvents: undefined,
                evidence: undefined,
                batch: undefined,
                delivery: undefined,
                publicationId: undefined
              }
            ]
      }
    }

    if (journalEntry instanceof StagedFieldEntry) {
      return journalEntry
    }

    this.prepareEntryInverses(journalEntry)

    return journalEntry
  }

  private mergeReplaceLatestHistoryPayload(
    firstPayload: unknown,
    latestPayload: unknown
  ): TransactionPayload | null {
    const firstRecord = firstPayload as Record<string, unknown>
    const latestRecord = latestPayload as Record<string, unknown>
    const before = firstRecord.before
    const after = latestRecord.after

    if (areHistoryValuesEqual(before, after)) {
      return null
    }

    return {
      ...latestRecord,
      before,
      after
    } as TransactionPayload
  }

  private materializeReplaceLatestHistoryStage(
    stage: ReplaceLatestHistoryStage,
    firstSyntheticIndex: number
  ): TransactionJournalEntry[] {
    const entries: TransactionJournalEntry[] = []

    stage.eventOrder.forEach((eventKey) => {
      const firstEvent = stage.firstEventsByKey.get(
        eventKey
      ) as UpdateTransactionEvent
      const latestEvent = stage.latestEventsByKey.get(
        eventKey
      ) as UpdateTransactionEvent
      const payload = this.mergeReplaceLatestHistoryPayload(
        firstEvent.payload,
        latestEvent.payload
      )

      if (!payload) {
        return
      }

      const { history: _history, ...options } = latestEvent.options ?? {}

      entries.push(
        this.createJournalEntry(
          {
            type: latestEvent.type,
            eventName: latestEvent.eventName,
            payload,
            options,
            canonicalEvidence: latestEvent.canonicalEvidence
          },
          firstSyntheticIndex + entries.length,
          'action'
        )
      )
    })

    return entries
  }

  private prepareReplaceLatestHistorySourceBatches(
    entries: readonly TransactionJournalEntry[]
  ): void {
    const sharedEntries = entries.filter((entry) => entry.shared)

    if (sharedEntries.length === 0) {
      return
    }

    const unsupportedEntry = sharedEntries.find(
      (entry) => entry.options.sharedDelivery !== 'immediate'
    )

    if (unsupportedEntry) {
      throw new Error(
        'Factory replace-latest shared History requires immediate delivery'
      )
    }

    const currentBatchCount = this.currentSharedDeliveryBatches.length
    const records = this.sharedRecordRefs(sharedEntries)
    const batches = this.prepareSharedDeliveryBatches(records)

    this.currentSharedDeliveryBatches.splice(currentBatchCount)
    batches.forEach((batch) =>
      this.preparedSharedBatchRecords.delete(batch.batchId)
    )
    records.forEach(({ record }) => {
      record.delivered = true
    })
  }

  private prepareCommittedActionHistoryEntries(): readonly TransactionJournalEntry[] {
    if (this.replaceLatestHistoryStages.size === 0) {
      return this.journal
    }

    const entries: TransactionJournalEntry[] = []

    if (this.replaceLatestHistoryStages.size === 1) {
      const stage = this.replaceLatestHistoryStages.values().next().value

      if (stage && stage.entryCount === this.journal.length) {
        const history = this.materializeReplaceLatestHistoryStage(
          stage,
          this.journal.length
        )

        this.prepareReplaceLatestHistorySourceBatches(history)

        return history
      }
    }

    const emittedKeys = new Set<string>()
    const syntheticEntries: TransactionJournalEntry[] = []
    let nextSyntheticIndex = this.journal.length

    this.journal.forEach((entry) => {
      const history = entry.options.history

      if (history?.mode !== 'replace-latest') {
        entries.push(entry)

        return
      }

      const stage = this.replaceLatestHistoryStages.get(history.key)

      if (!stage || !entry.historyStaged) {
        entries.push(entry)

        return
      }

      if (emittedKeys.has(history.key)) {
        return
      }

      emittedKeys.add(history.key)
      const materialized = this.materializeReplaceLatestHistoryStage(
        stage,
        nextSyntheticIndex
      )

      nextSyntheticIndex += materialized.length
      entries.push(...materialized)
      syntheticEntries.push(...materialized)
    })
    this.prepareReplaceLatestHistorySourceBatches(syntheticEntries)

    return entries
  }

  private prepareEntryInverses(entry: TransactionJournalEntry): void {
    if (entry instanceof StagedFieldEntry) {
      expandFieldInverse(entry)

      return
    }

    if (!entry.inverseEvents) {
      entry.inverseEvents =
        entry.options.rollbackable || entry.options.undoable
          ? this.createReplayEvents(
              entry.event,
              'inverse',
              'factory-owned-journal'
            )
          : []
    }

    if (
      entry.shared &&
      !entry.shared.inverseEvents &&
      !this.inverters.has(entry.event.type) &&
      entry.shared.change ===
        (entry.event as AllEvent & { payload: TransactionPayload }).payload
    ) {
      // No option projection was required. Built-in inversion preserves those
      // options, so delivery and canonical rollback share the admitted inverse.
      entry.shared.inverseEvents = entry.inverseEvents
    }

    if (entry.shared && !entry.shared.inverseEvents) {
      const sharedPayloadOptions = entry.shared.change.options
      const sharedInverseEvents =
        entry.options.rollbackable || entry.options.undoable
          ? (entry.inverseEvents ?? []).map((inverseEvent) => {
              const inversePayload = (
                inverseEvent as AllEvent & {
                  payload: TransactionPayload
                }
              ).payload
              const payload = { ...inversePayload }

              if (sharedPayloadOptions) {
                payload.options = sharedPayloadOptions
              } else {
                delete payload.options
              }

              return {
                type: inverseEvent.type,
                payload
              } as AllEvent
            })
          : []

      entry.shared.inverseEvents = sharedInverseEvents
    }

    if (entry.shared && !entry.shared.recordInversesPrepared) {
      let inverseCountMismatch:
        | {
            recordId: string
            canonicalCount: number
            recordCount: number
          }
        | undefined

      measureBrowserDragPhase('factory:prepare-shared-record-inverses', () => {
        entry.shared?.records.forEach((record) => {
          if (!record.inverseEvents) {
            const recordInverseEvents =
              record.change === entry.shared?.change
                ? entry.shared.inverseEvents
                : this.projectFrameworkRecordInverseEvents(entry, record)

            if (recordInverseEvents) {
              record.inverseEvents = recordInverseEvents
            } else {
              const recordEvent = {
                type: entry.event.type,
                payload: record.change
              } as AllEvent

              record.inverseEvents =
                entry.options.rollbackable || entry.options.undoable
                  ? this.createReplayEvents(
                      recordEvent,
                      'inverse',
                      'factory-owned-journal'
                    )
                  : []
            }
          }

          if (
            !inverseCountMismatch &&
            record.inverseEvents.length !== (entry.inverseEvents ?? []).length
          ) {
            inverseCountMismatch = {
              recordId: this.sharedRecordId(entry, record),
              canonicalCount: (entry.inverseEvents ?? []).length,
              recordCount: record.inverseEvents.length
            }
          }

          if (!record.evidence) {
            record.evidence = {
              recordId: this.sharedRecordId(entry, record),
              deliveryId: this.forwardDeliveryId(entry, record),
              occurrence: record.occurrence,
              orderedIds: record.orderedIds,
              payload: record.change,
              inverseEvents: record.inverseEvents
            }
          }
        })
      })
      entry.shared.recordInversesPrepared = true
      if (inverseCountMismatch) {
        throw new Error(
          `Factory mutation shared record inverse output count must match canonical inverse output count: ${inverseCountMismatch.recordId} (${inverseCountMismatch.recordCount} !== ${inverseCountMismatch.canonicalCount})`
        )
      }
    }
  }

  private projectFrameworkRecordInverseEvents(
    entry: TransactionJournalEntry,
    record: JournalSharedRecord
  ): readonly AllEvent[] | undefined {
    if (
      this.inverters.has(entry.event.type) ||
      (!entry.options.rollbackable && !entry.options.undoable)
    ) {
      return
    }

    const sharedInverseEvents = entry.shared?.inverseEvents

    if (sharedInverseEvents?.length !== 1) {
      return
    }

    const inverseEvent = sharedInverseEvents[0]

    if (!inverseEvent) {
      return
    }

    const inversePayload = (
      inverseEvent as AllEvent & { payload: Record<string, unknown> }
    ).payload
    const recordPayload = record.change as unknown as Record<string, unknown>

    let projectedCollection:
      { key: string; value: readonly unknown[] } | undefined

    if (
      Array.isArray(inversePayload.entries) &&
      Array.isArray(recordPayload.entries)
    ) {
      projectedCollection = { key: 'entries', value: recordPayload.entries }
    } else if (
      Array.isArray(inversePayload.data) &&
      Array.isArray(recordPayload.data)
    ) {
      projectedCollection = { key: 'data', value: recordPayload.data }
    } else if (
      Array.isArray(inversePayload.changes) &&
      Array.isArray(recordPayload.changes)
    ) {
      projectedCollection = {
        key: 'changes',
        value: [...recordPayload.changes].reverse().map((change) => {
          if (
            !isPlainRecord(change) ||
            !('before' in change) ||
            !('after' in change)
          ) {
            throw new Error(
              `Transaction event ${entry.event.type} has an invalid record change`
            )
          }

          return {
            ...change,
            before: change.after,
            after: change.before
          }
        })
      }
    } else if (
      Array.isArray(inversePayload.moves) &&
      Array.isArray(recordPayload.moves)
    ) {
      projectedCollection = {
        key: 'moves',
        value: recordPayload.moves.map((move) => {
          if (
            !isPlainRecord(move) ||
            !('before' in move) ||
            !('after' in move)
          ) {
            throw new Error(
              `Transaction event ${entry.event.type} has an invalid record move`
            )
          }

          return {
            ...move,
            before: move.after,
            after: move.before
          }
        })
      }
    }

    if (!projectedCollection) {
      return
    }

    return [
      {
        ...inverseEvent,
        payload: {
          ...inversePayload,
          [projectedCollection.key]: projectedCollection.value
        }
      } as AllEvent
    ]
  }

  private sharedRecordId(
    entry: TransactionJournalEntry,
    record: JournalSharedRecord
  ): string {
    return `${this.currentTransactionId}:${entry.index}:record:${record.occurrence}`
  }

  private forwardDeliveryId(
    entry: TransactionJournalEntry,
    record: JournalSharedRecord
  ): string {
    return record.occurrence === 0
      ? `${this.currentTransactionId}:${entry.index}:forward`
      : `${this.currentTransactionId}:${entry.index}:record:${record.occurrence}:forward`
  }

  private compensationDeliveryId(
    entry: TransactionJournalEntry,
    record: JournalSharedRecord,
    compensationIndex: number
  ): string {
    const deliveryPrefix =
      record.occurrence === 0
        ? `${this.currentTransactionId}:${entry.index}`
        : `${this.currentTransactionId}:${entry.index}:record:${record.occurrence}`

    return `${deliveryPrefix}:compensation:${compensationIndex}`
  }

  private nextDeliveryBatchId(): string {
    this.deliveryBatchSequence += 1

    return `${this.currentArtifactId}:batch:${this.deliveryBatchSequence}`
  }

  private createForwardSharedDelivery(
    { entry, record }: JournalSharedRecordRef,
    batchId: string
  ): SharedDelivery | undefined {
    const shared = entry.shared

    if (!shared) {
      return
    }

    const evidence = record.evidence

    if (!evidence) {
      return
    }

    return {
      deliveryId: evidence.deliveryId,
      artifactId: this.currentArtifactId,
      batchId,
      transactionId: this.currentTransactionId,
      origin: this.transactionOrigin(),
      kind: 'forward',
      channel: shared.name,
      eventName: entry.event.type,
      payload: record.change,
      recordId: evidence.recordId,
      record: evidence,
      sharedDelivery: entry.options.sharedDelivery,
      compensationDeliveryIds: evidence.inverseEvents.map(
        (_event, compensationIndex) =>
          this.compensationDeliveryId(entry, record, compensationIndex)
      )
    }
  }

  private configureActiveDeliverySequence(
    sequence: FactoryMutationDeliverySequence
  ): void {
    if (
      this.currentSharedDeliveryBatches.some(
        (batch) => batch.sharedDelivery !== 'immediate'
      )
    ) {
      throw new Error(
        'Factory mutation delivery sequence must be configured before shared delivery'
      )
    }

    const sliceIds = new Set<string>()
    const orderedIds = new Set<string>()
    const sliceByOrderedId = new Map<string, string>()
    const sliceOrder = new Map<string, number>()
    const boundaryBySliceId = new Map<
      string,
      FactoryMutationDeliverySequence['slices'][number]
    >()
    const orderedIdOrder = new Map<string, number>()
    let orderedIdIndex = 0

    sequence.slices.forEach((slice, sliceIndex) => {
      if (!slice.sliceId || sliceIds.has(slice.sliceId)) {
        throw new Error(
          `Factory mutation delivery sequence has an invalid slice at index ${sliceIndex}`
        )
      }

      sliceIds.add(slice.sliceId)
      sliceOrder.set(slice.sliceId, sliceIndex)
      boundaryBySliceId.set(slice.sliceId, slice)
      slice.orderedIds.forEach((orderedId) => {
        if (!orderedId || orderedIds.has(orderedId)) {
          throw new Error(
            `Factory mutation delivery sequence has a duplicate ordered id: ${orderedId}`
          )
        }

        orderedIds.add(orderedId)
        sliceByOrderedId.set(orderedId, slice.sliceId)
        orderedIdOrder.set(orderedId, orderedIdIndex)
        orderedIdIndex += 1
      })
    })
    if (sequence.mode === 'progressive' && sequence.slices.length === 0) {
      throw new Error(
        'Progressive Factory mutation delivery sequence requires at least one slice'
      )
    }

    if (sequence.mode === 'atomic' && sequence.slices.length > 1) {
      throw new Error(
        'Atomic Factory mutation delivery sequence accepts at most one slice'
      )
    }

    if (
      sequence.batchPublications !== undefined &&
      typeof sequence.batchPublications !== 'boolean'
    ) {
      throw new Error(
        'Factory mutation delivery sequence batchPublications must be boolean'
      )
    }

    const alreadyDeliveredImmediateOrderedId = this.currentSharedDeliveryBatches
      .filter((batch) => batch.sharedDelivery === 'immediate')
      .flatMap((batch) => batch.records)
      .flatMap((record) => record.orderedIds)
      .find((orderedId) => orderedIds.has(orderedId))

    if (alreadyDeliveredImmediateOrderedId) {
      throw new Error(
        `Factory mutation delivery sequence cannot include an already delivered immediate ordered id: ${alreadyDeliveredImmediateOrderedId}`
      )
    }

    this.activeDeliverySliceByOrderedId.clear()
    sliceByOrderedId.forEach((sliceId, orderedId) =>
      this.activeDeliverySliceByOrderedId.set(orderedId, sliceId)
    )
    this.activeDeliverySliceOrder.clear()
    sliceOrder.forEach((sliceIndex, sliceId) =>
      this.activeDeliverySliceOrder.set(sliceId, sliceIndex)
    )
    this.activeDeliveryBoundaryBySliceId.clear()
    boundaryBySliceId.forEach((boundary, sliceId) =>
      this.activeDeliveryBoundaryBySliceId.set(sliceId, boundary)
    )
    this.activeDeliveryOrderedIdOrder.clear()
    orderedIdOrder.forEach((index, orderedId) =>
      this.activeDeliveryOrderedIdOrder.set(orderedId, index)
    )
    this.activeDeliverySequence = sequence
    this.activeDeliverySequenceValidated = false
  }

  private sharedRecordRefs(
    entries: readonly TransactionJournalEntry[]
  ): JournalSharedRecordRef[] {
    const refs: JournalSharedRecordRef[] = []

    for (const entry of entries) {
      if (!entry.shared) {
        continue
      }

      for (const record of entry.shared.records) {
        refs.push({ entry, record })
      }
    }

    return refs
  }

  private validateActiveDeliverySequenceCoverage(
    entries: readonly TransactionJournalEntry[]
  ): void {
    if (
      this.activeDeliverySequenceValidated ||
      this.activeDeliverySequence?.mode !== 'progressive'
    ) {
      return
    }

    const seenAssignedOrderedIds = new Set<string>()

    entries.forEach((entry) => {
      let previousOrderedIdIndex = -1

      entry.orderedIds.forEach((orderedId) => {
        const orderedIdIndex = this.activeDeliveryOrderedIdOrder.get(orderedId)

        if (orderedIdIndex === undefined) {
          throw new Error(
            `Factory mutation ordered id is not assigned to a progressive delivery slice: ${orderedId}`
          )
        }

        if (orderedIdIndex <= previousOrderedIdIndex) {
          throw new Error(
            'Factory mutation delivery slices must preserve canonical order'
          )
        }

        previousOrderedIdIndex = orderedIdIndex
        seenAssignedOrderedIds.add(orderedId)
      })
    })
    if (
      seenAssignedOrderedIds.size !== this.activeDeliveryOrderedIdOrder.size
    ) {
      throw new Error(
        'Factory mutation delivery sequence must cover every canonical id exactly once'
      )
    }

    this.activeDeliverySequenceValidated = true
  }

  private orderSharedRecordsByActiveSlice(
    records: readonly JournalSharedRecordRef[]
  ): JournalSharedRecordRef[] {
    if (this.activeDeliverySequence?.mode !== 'progressive') {
      return [...records]
    }

    const recordsBySlice = new Map<string, JournalSharedRecordRef[]>()

    this.activeDeliverySequence.slices.forEach(({ sliceId }) =>
      recordsBySlice.set(sliceId, [])
    )
    records.forEach((recordRef) => {
      const sliceId = this.deliverySliceIdForRecord(recordRef)
      const sliceRecords = sliceId ? recordsBySlice.get(sliceId) : undefined

      if (!sliceId || !sliceRecords) {
        throw new Error(
          `Factory mutation shared record ${this.sharedRecordId(recordRef.entry, recordRef.record)} is not assigned to a progressive delivery slice`
        )
      }

      sliceRecords.push(recordRef)
    })

    return this.activeDeliverySequence.slices.flatMap(
      ({ sliceId }) => recordsBySlice.get(sliceId) ?? []
    )
  }

  private deliverySliceIdForRecord({
    entry,
    record
  }: JournalSharedRecordRef): string | undefined {
    if (entry.options.sharedDelivery === 'immediate') {
      return `${this.currentArtifactId}:immediate:${this.immediatePublicationToken}`
    }

    if (this.activeDeliverySequence?.mode === 'atomic') {
      return this.activeDeliverySequence.slices[0]?.sliceId
    }

    if (this.activeDeliverySequence?.mode !== 'progressive') {
      return
    }

    if (record.orderedIds.length === 0) {
      throw new Error(
        `Factory mutation shared record ${this.sharedRecordId(entry, record)} is not assigned to a progressive delivery slice`
      )
    }

    const sliceIds = new Set<string>()

    record.orderedIds.forEach((orderedId) => {
      const sliceId = this.activeDeliverySliceByOrderedId.get(orderedId)

      if (!sliceId) {
        throw new Error(
          `Factory mutation ordered id is not assigned to a progressive delivery slice: ${orderedId}`
        )
      }

      sliceIds.add(sliceId)
    })
    if (sliceIds.size > 1) {
      throw new Error(
        `Factory mutation shared record ${this.sharedRecordId(entry, record)} cannot span delivery slices`
      )
    }

    return [...sliceIds][0]
  }

  private prepareFieldDelivery(
    group: JournalSharedRecordRef[],
    channel: string,
    sliceId?: string,
    batchId = this.nextDeliveryBatchId()
  ): SharedDeliveryBatch {
    const batch = createStagedFieldBatch(group, {
      batchId,
      sliceId: sliceId ?? batchId,
      artifactId: this.currentArtifactId,
      transactionId: this.currentTransactionId,
      origin: this.transactionOrigin(),
      kind: 'forward',
      channel,
      sharedDelivery: 'immediate',
      compensationBatchId: batchId + ':compensation'
    })

    this.preparedSharedBatchRecords.set(batchId, group)
    this.currentSharedDeliveryBatches.push(batch)

    return batch
  }

  private prepareSharedDeliveryBatches(
    records: JournalSharedRecordRef[]
  ): SharedDeliveryBatch[] {
    const preparedBatches: SharedDeliveryBatch[] = []
    const seenBatchIds = new Set<string>()
    // One immediate publication token per preparation. Only progressive
    // delivery needs record-specific assignment and coverage validation.
    let immediateSlice: string | undefined
    const deliverySliceIds: (string | undefined)[] = []

    for (const ref of records) {
      const immediate = ref.entry.options.sharedDelivery === 'immediate'
      const sliceId =
        ref.record.batch?.sliceId ??
        (immediate
          ? (immediateSlice ??= this.deliverySliceIdForRecord(ref))
          : this.deliverySliceIdForRecord(ref))

      if (
        sliceId &&
        this.activeDeliverySequence &&
        !immediate &&
        !this.activeDeliverySliceOrder.has(sliceId)
      ) {
        throw new Error(
          `Factory mutation delivery slice is unknown: ${sliceId}`
        )
      }

      deliverySliceIds.push(sliceId || undefined)
    }

    let cursor = 0

    while (cursor < records.length) {
      const first = records[cursor]
      const shared = first?.entry.shared

      if (!first || !shared) {
        cursor += 1
        continue
      }

      if (first.record.batch) {
        if (!seenBatchIds.has(first.record.batch.batchId)) {
          seenBatchIds.add(first.record.batch.batchId)
          preparedBatches.push(first.record.batch)
        }

        cursor += 1
        continue
      }

      const start = cursor
      const deliverySliceId = deliverySliceIds[cursor]

      cursor += 1
      while (cursor < records.length) {
        const candidate = records[cursor]
        const candidateShared = candidate?.entry.shared

        if (
          !candidate ||
          !candidateShared ||
          candidate.record.batch ||
          candidateShared.name !== shared.name ||
          candidate.entry.options.sharedDelivery !==
            first.entry.options.sharedDelivery ||
          deliverySliceIds[cursor] !== deliverySliceId
        ) {
          break
        }

        cursor += 1
      }

      const group =
        start === 0 && cursor === records.length
          ? records
          : records.slice(start, cursor)

      const batchId = this.nextDeliveryBatchId()

      if (
        first.entry instanceof StagedFieldEntry &&
        first.entry.historyStaged &&
        group.every(
          ({ entry }) =>
            entry instanceof StagedFieldEntry && entry.historyStaged
        )
      ) {
        const batch = this.prepareFieldDelivery(
          group,
          shared.name,
          deliverySliceId,
          batchId
        )

        preparedBatches.push(batch)
        seenBatchIds.add(batchId)
        continue
      }

      const deliveries: SharedDelivery[] = []
      const evidence: FactoryMutationSharedRecordEvidence[] = []
      const changes: SharedDelivery['payload'][] = []

      for (const recordRef of group) {
        if (!recordRef.entry.inverseEvents) {
          this.prepareEntryInverses(recordRef.entry)
        }

        const delivery = this.createForwardSharedDelivery(recordRef, batchId)

        if (!delivery) {
          throw new Error('Missing admitted shared delivery evidence')
        }

        deliveries.push(delivery)
        evidence.push(delivery.record)
        changes.push(delivery.payload)
      }

      const batch: SharedDeliveryBatch = {
        batchId,
        sliceId: deliverySliceId ?? batchId,
        artifactId: this.currentArtifactId,
        transactionId: this.currentTransactionId,
        origin: this.transactionOrigin(),
        kind: 'forward',
        channel: shared.name,
        sharedDelivery: first.entry.options.sharedDelivery,
        deliveries,
        records: evidence,
        changes,
        compensationBatchId: `${batchId}:compensation`
      }

      group.forEach(({ record }, index) => {
        record.batch = batch
        record.delivery = deliveries[index]
      })
      this.preparedSharedBatchRecords.set(batch.batchId, group)
      this.currentSharedDeliveryBatches.push(batch)
      preparedBatches.push(batch)
      seenBatchIds.add(batch.batchId)
    }

    return preparedBatches
  }

  private deliverPreparedSharedBatch(batch: SharedDeliveryBatch): boolean {
    const historyReplayState =
      this.historyReplaySharedState?.batchStateById.get(batch.batchId)

    if (historyReplayState) {
      if (historyReplayState.delivered) {
        return true
      }

      if (
        historyReplayState.readyReadinessKeys.size !==
        historyReplayState.requiredReadinessKeys.size
      ) {
        return false
      }

      this.sharedEvidenceNotificationDepth += 1
      try {
        const delivered = pushFactoryOwnedBatchToSharedChannel(
          this.sharedDataChannelRegistry,
          batch.channel,
          batch.changes
        )

        if (!delivered) {
          return false
        }

        historyReplayState.delivered = true
        if (this.transactionOrigin() !== 'remote') {
          this.onSharedDeliveryBatch?.(batch)
        }

        return true
      } finally {
        this.sharedEvidenceNotificationDepth -= 1
      }
    }

    const records = this.preparedSharedBatchRecords.get(batch.batchId)

    if (!records?.some(({ record }) => !record.delivered)) {
      return true
    }

    this.sharedEvidenceNotificationDepth += 1
    try {
      const delivered = pushFactoryOwnedBatchToSharedChannel(
        this.sharedDataChannelRegistry,
        batch.channel,
        batch.changes
      )

      if (!delivered) {
        return false
      }

      records.forEach(({ record }) => {
        record.delivered = true
      })
      if (this.transactionOrigin() !== 'remote') {
        this.onSharedDeliveryBatch?.(batch)
      }

      return true
    } finally {
      this.sharedEvidenceNotificationDepth -= 1
    }
  }

  private deliverSharedEntries(
    entries: readonly TransactionJournalEntry[]
  ): JournalSharedRecordRef[] {
    const records = this.sharedRecordRefs(entries)

    this.prepareSharedDeliveryBatches(records).forEach((batch) =>
      this.deliverPreparedSharedBatch(batch)
    )

    return records
  }

  private prepareTransactionEndDeliveryIndex(
    pending?: TransactionJournalEntry[]
  ): readonly SharedDeliveryBatch[] {
    if (this.transactionEndDeliveryBatches) {
      return this.transactionEndDeliveryBatches
    }

    return measureBrowserDragPhase(
      'factory:index-shared-delivery-records',
      () => {
        if (this.historyReplaySharedState?.batchStates.length) {
          const batches = this.historyReplaySharedState.batchStates
            .filter(({ batch }) => batch.sharedDelivery === 'transaction-end')
            .map(({ batch }) => batch)
          const unreadyBatch = batches.find((batch) => {
            const state = this.historyReplaySharedState?.batchStateById.get(
              batch.batchId
            )

            return (
              !state ||
              state.readyReadinessKeys.size !== state.requiredReadinessKeys.size
            )
          })

          if (unreadyBatch) {
            throw new Error(
              `Factory history replay batch is not ready: ${unreadyBatch.batchId}`
            )
          }

          const batchesBySlice = new Map<string, SharedDeliveryBatch[]>()

          batches.forEach((batch) => {
            const sliceBatches = batchesBySlice.get(batch.sliceId) ?? []

            sliceBatches.push(batch)
            batchesBySlice.set(batch.sliceId, sliceBatches)
          })
          const immediateSliceIds = new Set(
            this.historyReplaySharedState.batchStates.flatMap(({ batch }) =>
              batch.sharedDelivery === 'immediate' ? [batch.sliceId] : []
            )
          )

          if (
            this.activeDeliverySequence?.mode === 'progressive' &&
            this.activeDeliverySequence.slices.some(
              ({ sliceId }) =>
                !batchesBySlice.has(sliceId) && !immediateSliceIds.has(sliceId)
            )
          ) {
            throw new Error(
              'Factory mutation delivery sequence contains an empty progressive slice'
            )
          }

          batchesBySlice.forEach((sliceBatches, sliceId) =>
            this.transactionEndBatchesBySlice.set(sliceId, sliceBatches)
          )
          this.transactionEndDeliveryBatches = batches

          return this.transactionEndDeliveryBatches
        }

        const canonicalTransactionEndEntries =
          pending ??
          this.journal.filter(
            (entry) => entry.options.sharedDelivery === 'transaction-end'
          )
        const transactionEndEntries = canonicalTransactionEndEntries.filter(
          (entry) => entry.shared !== undefined
        )
        const records = this.sharedRecordRefs(transactionEndEntries)

        this.validateActiveDeliverySequenceCoverage(
          canonicalTransactionEndEntries
        )
        const orderedRecords = this.orderSharedRecordsByActiveSlice(records)
        const batches = this.prepareSharedDeliveryBatches(orderedRecords)
        const batchesBySlice = new Map<string, SharedDeliveryBatch[]>()
        const recordsBySlice = new Map<string, JournalSharedRecordRef[]>()

        batches.forEach((batch) => {
          const sliceBatches = batchesBySlice.get(batch.sliceId) ?? []

          sliceBatches.push(batch)
          batchesBySlice.set(batch.sliceId, sliceBatches)
          const sliceRecords = recordsBySlice.get(batch.sliceId) ?? []

          sliceRecords.push(
            ...(this.preparedSharedBatchRecords.get(batch.batchId) ?? [])
          )
          recordsBySlice.set(batch.sliceId, sliceRecords)
        })
        if (
          records.length > 0 &&
          this.activeDeliverySequence?.mode === 'progressive' &&
          this.activeDeliverySequence.slices.some(
            ({ sliceId }) => !batchesBySlice.has(sliceId)
          )
        ) {
          throw new Error(
            'Factory mutation delivery sequence contains an empty progressive slice'
          )
        }

        batchesBySlice.forEach((sliceBatches, sliceId) =>
          this.transactionEndBatchesBySlice.set(sliceId, sliceBatches)
        )
        recordsBySlice.forEach((sliceRecords, sliceId) =>
          this.transactionEndRecordsBySlice.set(sliceId, sliceRecords)
        )
        this.transactionEndDeliveryBatches = batches

        return this.transactionEndDeliveryBatches
      }
    )
  }

  private *sharedRecordPublicationWorkItemKeys(
    records: readonly JournalSharedRecordRef[]
  ): IterableIterator<string> {
    for (const { entry, record } of records) {
      if (record.orderedIds.length) {
        for (const id of record.orderedIds) {
          yield `ordered:${id}`
        }
      } else {
        yield `delivery:${record.delivery?.deliveryId ?? record.evidence?.deliveryId ?? `${entry.index}:${record.occurrence}`}`
      }
    }
  }

  private sharedBatchPublicationWorkItemKeys(
    batches: readonly SharedDeliveryBatch[]
  ): readonly string[] {
    return batches.flatMap(({ deliveries }) =>
      deliveries.flatMap(({ deliveryId, record }) =>
        record.orderedIds.length > 0
          ? record.orderedIds.map((orderedId) => `ordered:${orderedId}`)
          : [`delivery:${deliveryId}`]
      )
    )
  }

  private publicationWindowWouldExceedTarget(
    pendingWorkItemKeys: ReadonlySet<string>,
    currentWorkItemKeys: Iterable<string>,
    maxItemsPerPublication = DEFAULT_SHARED_PUBLICATION_MAX_WORK_ITEMS
  ): boolean {
    if (pendingWorkItemKeys.size === 0) {
      return false
    }

    let distinctCount = pendingWorkItemKeys.size

    for (const workItemKey of currentWorkItemKeys) {
      if (!pendingWorkItemKeys.has(workItemKey)) {
        distinctCount += 1
        if (distinctCount > maxItemsPerPublication) {
          return true
        }
      }
    }

    return distinctCount > maxItemsPerPublication
  }

  private shouldFlushPublicationWindow(
    pendingWorkItemKeys: ReadonlySet<string>,
    finalSlice: boolean,
    maxItemsPerPublication = DEFAULT_SHARED_PUBLICATION_MAX_WORK_ITEMS
  ): boolean {
    return (
      this.activeDeliverySequence?.batchPublications === false ||
      pendingWorkItemKeys.size >= maxItemsPerPublication ||
      finalSlice
    )
  }

  private flushPendingProgressivePublication(): void {
    const records = this.pendingProgressivePublicationRecords.splice(0)

    this.pendingProgressivePublicationWorkItemKeys.clear()
    if (records.length === 0) {
      return
    }

    this.queueSharedPublication(
      this.createSharedPublicationFromRecords(records)
    )
    this.flushSharedPublications()
  }

  private queueProgressiveSlicePublication(
    records: readonly JournalSharedRecordRef[],
    sliceOrderedIds: readonly string[],
    finalSlice: boolean
  ): void {
    const publishableRecords = records.filter(
      ({ record }) => record.delivered && record.publicationId === undefined
    )
    const workItemKeys =
      sliceOrderedIds.length > 0
        ? sliceOrderedIds.map((orderedId) => `ordered:${orderedId}`)
        : [...this.sharedRecordPublicationWorkItemKeys(publishableRecords)]

    if (
      publishableRecords.length > 0 &&
      this.activeDeliverySequence?.batchPublications !== false &&
      this.publicationWindowWouldExceedTarget(
        this.pendingProgressivePublicationWorkItemKeys,
        workItemKeys
      )
    ) {
      this.flushPendingProgressivePublication()
    }

    this.pendingProgressivePublicationRecords.push(...publishableRecords)
    workItemKeys.forEach((workItemKey) =>
      this.pendingProgressivePublicationWorkItemKeys.add(workItemKey)
    )
    if (
      this.shouldFlushPublicationWindow(
        this.pendingProgressivePublicationWorkItemKeys,
        finalSlice
      )
    ) {
      this.flushPendingProgressivePublication()
    }
  }

  private deliverActiveSlice(sliceId: string): void {
    try {
      const sequence = this.activeDeliverySequence

      if (sequence?.mode !== 'progressive') {
        throw new Error(
          'Factory mutation delivery slice requires a progressive delivery sequence'
        )
      }

      const expectedSlice = sequence.slices[this.nextDeliverySliceIndex]

      if (!expectedSlice || expectedSlice.sliceId !== sliceId) {
        throw new Error(
          `Factory mutation delivery slice must follow sequence order: ${expectedSlice?.sliceId ?? 'complete'}`
        )
      }

      this.prepareTransactionEndDeliveryIndex()
      const batches = this.transactionEndBatchesBySlice.get(sliceId) ?? []

      if (!batches.every((batch) => this.deliverPreparedSharedBatch(batch))) {
        throw new Error(
          `Factory mutation delivery slice could not be delivered: ${sliceId}`
        )
      }

      const records = this.transactionEndRecordsBySlice.get(sliceId) ?? []

      this.queueProgressiveSlicePublication(
        records,
        expectedSlice.orderedIds,
        this.nextDeliverySliceIndex === sequence.slices.length - 1
      )
      this.nextDeliverySliceIndex += 1
    } catch (error) {
      this.rollbackOnly = true
      this.rollbackFailure ??= toReplayFailure(error)
      throw error
    }
  }

  private nextPublicationId(): string {
    this.publicationNamespace ??= Array.from(
      globalThis.crypto.getRandomValues(new Uint32Array(4)),
      (value) => value.toString(16).padStart(8, '0')
    ).join('')
    this.publicationSequence += 1

    return `${this.publicationNamespace}:${this.currentTransactionId}:publication:${this.publicationSequence}`
  }

  private createSharedPublication(
    entries: readonly TransactionJournalEntry[],
    origin: SharedDeliveryOrigin = this.transactionOrigin()
  ): SharedPublication | undefined {
    return this.createSharedPublicationFromRecords(
      this.sharedRecordRefs(entries),
      origin
    )
  }

  private createSharedPublicationFromRecords(
    records: readonly JournalSharedRecordRef[],
    origin: SharedDeliveryOrigin = this.transactionOrigin()
  ): SharedPublication | undefined {
    return measureBrowserDragPhase('factory:create-shared-publication', () => {
      if (this.transactionOrigin() === 'remote' || origin === 'remote') {
        return
      }

      const publishableRecords = records.filter(({ record }) => {
        if (!record.delivered || record.publicationId !== undefined) {
          return false
        }

        return true
      })
      const batches: SharedDeliveryBatch[] = []
      const seenBatchIds = new Set<string>()

      publishableRecords.forEach(({ record }) => {
        const batch = record.batch

        if (!batch || seenBatchIds.has(batch.batchId)) {
          return
        }

        seenBatchIds.add(batch.batchId)
        batches.push(batch)
      })
      if (batches.length === 0) {
        return
      }

      const publication = this.createSharedPublicationFromBatches(
        batches,
        origin
      )

      if (!publication) {
        return
      }

      const compensationId = `${publication.publicationId}:compensation`

      publishableRecords.forEach(({ record }) => {
        record.publicationId = publication.publicationId
        record.compensationPublicationId = compensationId
      })
      this.publicationAcknowledgements.set(publication, () => {
        publishableRecords.forEach(({ record }) => {
          record.acknowledgedPublicationId = publication.publicationId
        })
      })

      return publication
    })
  }

  private createSharedPublicationFromBatches(
    batches: readonly SharedDeliveryBatch[],
    origin: SharedDeliveryOrigin,
    identity: {
      publicationId?: string
      compensatesPublicationId?: string
    } = {}
  ): SharedPublication | undefined {
    if (
      batches.length === 0 ||
      origin === 'remote' ||
      this.transactionOrigin() === 'remote'
    ) {
      return
    }

    const deliverySequence = this.resolveDeliverySequence(batches, {
      includeActiveSequence: origin !== 'rollback-compensation',
      modeOverride:
        origin === 'rollback-compensation' &&
        this.activeDeliverySequence?.mode === 'progressive'
          ? 'progressive'
          : undefined,
      orderedIdsFromRecords:
        origin === 'rollback-compensation' &&
        this.activeDeliverySequence?.mode === 'progressive'
    })
    const publicationBatchesBySliceId = new Map<
      string,
      SharedPublicationBatch[]
    >()

    batches.forEach((batch) => {
      const deliveries: readonly SharedPublicationDelivery[] =
        stagedPublications.get(batch) ??
        batch.deliveries.map((delivery) => ({
          deliveryId: delivery.deliveryId,
          eventName: delivery.eventName,
          orderedIds: delivery.record.orderedIds,
          payload: delivery.payload,
          ...(delivery.compensatesDeliveryId
            ? { compensatesDeliveryId: delivery.compensatesDeliveryId }
            : {})
        }))
      const publicationBatch: SharedPublicationBatch = {
        batchId: batch.batchId,
        channel: batch.channel,
        deliveries
      }
      const sliceBatches = publicationBatchesBySliceId.get(batch.sliceId) ?? []

      sliceBatches.push(publicationBatch)
      publicationBatchesBySliceId.set(batch.sliceId, sliceBatches)
    })
    const slices: readonly SharedPublicationSlice[] =
      deliverySequence.slices.map((slice) => ({
        sliceId: slice.sliceId,
        orderedIds: slice.orderedIds,
        batches: [...(publicationBatchesBySliceId.get(slice.sliceId) ?? [])]
      }))
    const publicationId = identity.publicationId ?? this.nextPublicationId()

    return {
      publicationId,
      artifactId: this.currentArtifactId,
      transactionId: this.currentTransactionId,
      origin,
      mode: deliverySequence.mode,
      slices,
      ...(identity.compensatesPublicationId
        ? { compensatesPublicationId: identity.compensatesPublicationId }
        : {})
    }
  }

  private createHistoryReplaySharedPublication(
    batches: readonly SharedDeliveryBatch[]
  ): SharedPublication | undefined {
    const state = this.historyReplaySharedState

    if (!state) {
      return
    }

    const publishableBatches = batches.filter((batch) => {
      const batchState = state.batchStateById.get(batch.batchId)

      return (
        batchState?.delivered === true && batchState.publicationId === undefined
      )
    })
    const publication = this.createSharedPublicationFromBatches(
      publishableBatches,
      this.transactionOrigin()
    )

    if (!publication) {
      return
    }

    publishableBatches.forEach((batch) => {
      const batchState = state.batchStateById.get(batch.batchId)

      if (!batchState) {
        return
      }

      batchState.publicationId = publication.publicationId
      batchState.compensationPublicationId = `${publication.publicationId}:compensation`
    })
    this.publicationAcknowledgements.set(publication, () => {
      publishableBatches.forEach((batch) => {
        const batchState = state.batchStateById.get(batch.batchId)

        if (batchState) {
          batchState.acknowledgedPublicationId = publication.publicationId
        }
      })
    })

    return publication
  }

  private queueAcknowledgedCompensationPublications(
    items: readonly {
      batch: SharedDeliveryBatch
      publicationId: string
      compensatesPublicationId: string
    }[]
  ): void {
    const groups = new Map<
      string,
      {
        compensatesPublicationId: string
        batches: SharedDeliveryBatch[]
      }
    >()

    items.forEach(({ batch, publicationId, compensatesPublicationId }) => {
      const group = groups.get(publicationId)

      if (group) {
        group.batches.push(batch)

        return
      }

      groups.set(publicationId, {
        compensatesPublicationId,
        batches: [batch]
      })
    })
    groups.forEach(({ batches, compensatesPublicationId }, publicationId) => {
      this.queueSharedPublication(
        this.createSharedPublicationFromBatches(
          batches,
          'rollback-compensation',
          {
            publicationId,
            compensatesPublicationId
          }
        )
      )
    })
  }

  private resolveDeliverySequence(
    batches: readonly SharedDeliveryBatch[] = this.currentSharedDeliveryBatches,
    options: {
      includeActiveSequence?: boolean
      modeOverride?: FactoryMutationDeliverySequence['mode']
      orderedIdsFromRecords?: boolean
    } = {}
  ): FactoryMutationDeliverySequence {
    const activeSequenceBatches = batches.filter(
      (batch) => batch.sharedDelivery === 'transaction-end'
    )

    if (
      this.activeDeliverySequence &&
      this.activeDeliverySequence.slices.length > 0 &&
      options.includeActiveSequence !== false &&
      (batches.length === 0 || activeSequenceBatches.length > 0)
    ) {
      if (batches.length === 0) {
        return this.activeDeliverySequence
      }

      return measureBrowserDragPhase(
        'factory:select-delivery-sequence-boundaries',
        () => {
          const seenSliceIds = new Set<string>()
          const slices: FactoryMutationDeliverySequence['slices'][number][] = []

          activeSequenceBatches.forEach((batch) => {
            if (seenSliceIds.has(batch.sliceId)) {
              return
            }

            const boundary = this.activeDeliveryBoundaryBySliceId.get(
              batch.sliceId
            )

            if (!boundary) {
              throw new Error(
                `Factory mutation delivery slice is unknown: ${batch.sliceId}`
              )
            }

            seenSliceIds.add(batch.sliceId)
            slices.push(boundary)
          })

          return {
            mode: this.activeDeliverySequence?.mode ?? 'atomic',
            slices
          }
        }
      )
    }

    const slices = new Map<string, string[]>()
    const seenSliceOrderedIds = new Map<string, Set<string>>()

    batches.forEach((batch) => {
      const orderedIds = slices.get(batch.sliceId) ?? []

      if (options.orderedIdsFromRecords) {
        const seenOrderedIds =
          seenSliceOrderedIds.get(batch.sliceId) ?? new Set<string>()

        batch.records.forEach((record) =>
          [...record.orderedIds].reverse().forEach((orderedId) => {
            if (seenOrderedIds.has(orderedId)) {
              return
            }

            seenOrderedIds.add(orderedId)
            orderedIds.push(orderedId)
          })
        )
        seenSliceOrderedIds.set(batch.sliceId, seenOrderedIds)
      } else {
        for (const delivery of stagedPublications.get(batch) ??
          batch.deliveries) {
          orderedIds.push(delivery.deliveryId)
        }
      }

      slices.set(batch.sliceId, orderedIds)
    })

    return {
      mode:
        options.modeOverride ??
        (batches.some((batch) => batch.sharedDelivery === 'immediate')
          ? 'progressive'
          : 'atomic'),
      slices: [...slices].map(([sliceId, orderedIds]) => ({
        sliceId,
        orderedIds
      }))
    }
  }

  private resolveCommittedHistoryDeliverySequence():
    FactoryMutationDeliverySequence | undefined {
    if (this.activeDeliverySequence?.mode === 'progressive') {
      return this.activeDeliverySequence
    }

    if (this.activeDeliverySequence?.batchPublications !== false) {
      return
    }

    const deliveryIdsBySlice = new Map<string, string[]>()

    this.currentSharedDeliveryBatches.forEach((batch) => {
      const deliveryIds = deliveryIdsBySlice.get(batch.sliceId) ?? []

      // Commit only needs the IDs. Accessing full delivery evidence here
      // would eagerly expand the inverse of every intermediate gesture field.
      for (const delivery of stagedPublications.get(batch) ??
        batch.deliveries) {
        deliveryIds.push(delivery.deliveryId)
      }

      deliveryIdsBySlice.set(batch.sliceId, deliveryIds)
    })
    if (deliveryIdsBySlice.size === 0) {
      return
    }

    return {
      mode: 'progressive',
      batchPublications: false,
      slices: [...deliveryIdsBySlice].map(([sliceId, orderedIds]) => ({
        sliceId,
        orderedIds
      }))
    }
  }

  private queueImmediateDeliveries(
    records: readonly JournalSharedRecordRef[]
  ): void {
    // Retain the same ordered references that crossed the channel. A failed
    // delivery has no publication and cannot participate in compensation.
    for (const ref of records) {
      if (ref.record.delivered && ref.record.publicationId === undefined) {
        this.pendingImmediateDeliveries.push(ref)
      }
    }

    if (!this.pendingImmediateDeliveries.length) {
      return
    }

    const token = this.immediatePublicationToken

    if (this.scheduledImmediatePublicationToken === token) {
      return
    }

    this.scheduledImmediatePublicationToken = token
    queueMicrotask(() => {
      if (this.scheduledImmediatePublicationToken === token) {
        this.scheduledImmediatePublicationToken = null
      }

      if (token !== this.immediatePublicationToken) {
        return
      }

      this.queuePendingImmediatePublication()
      this.flushSharedPublications()
    })
  }

  private queuePendingImmediatePublication(): void {
    this.scheduledImmediatePublicationToken = null
    this.immediatePublicationToken += 1
    const records = this.pendingImmediateDeliveries

    if (!records.length) {
      return
    }

    this.pendingImmediateDeliveries = []

    const keys = this.pendingImmediatePublicationWorkItemKeys
    const atomic = this.activeDeliverySequence?.mode === 'atomic'
    const separate = this.activeDeliverySequence?.batchPublications === false

    if (
      !separate &&
      !atomic &&
      keys.size > 0 &&
      this.publicationWindowWouldExceedTarget(
        keys,
        this.sharedRecordPublicationWorkItemKeys(records)
      )
    ) {
      this.flushPendingImmediatePublication()
    }

    if (!this.pendingImmediatePublicationRecords.length) {
      this.pendingImmediatePublicationRecords = records
    } else {
      for (const ref of records) {
        this.pendingImmediatePublicationRecords.push(ref)
      }
    }

    if (separate) {
      this.flushPendingImmediatePublication()

      return
    }

    // Count only until the boundary is known. Publish the entire owner
    // handoff, including the remaining fields, as one ordered unit.
    for (const key of this.sharedRecordPublicationWorkItemKeys(records)) {
      keys.add(key)
      if (!atomic && keys.size >= DEFAULT_SHARED_PUBLICATION_MAX_WORK_ITEMS) {
        this.flushPendingImmediatePublication()

        return
      }
    }
  }

  private flushPendingImmediatePublication(): void {
    const records = this.pendingImmediatePublicationRecords

    this.pendingImmediatePublicationRecords = []

    this.pendingImmediatePublicationWorkItemKeys.clear()
    if (records.length === 0) {
      return
    }

    this.queueSharedPublication(
      this.createSharedPublicationFromRecords(records)
    )
    this.flushSharedPublications()
  }

  private discardPendingImmediatePublication(): void {
    this.scheduledImmediatePublicationToken = null
    this.immediatePublicationToken += 1
    this.pendingImmediateDeliveries.length = 0
    this.pendingImmediatePublicationRecords.length = 0
    this.pendingImmediatePublicationWorkItemKeys.clear()
  }

  private queueSharedPublication(
    publication: SharedPublication | undefined
  ): void {
    if (!publication) {
      return
    }

    this.pendingSharedPublications.push(publication)
  }

  private queueUnacknowledgedSharedPublications(): void {
    this.unacknowledgedSharedPublications.forEach((publication) => {
      if (!this.pendingSharedPublications.includes(publication)) {
        this.pendingSharedPublications.push(publication)
      }
    })
  }

  private removeUnacknowledgedSharedPublication(
    publication: SharedPublication
  ): void {
    const index = this.unacknowledgedSharedPublications.indexOf(publication)

    if (index >= 0) {
      this.unacknowledgedSharedPublications.splice(index, 1)
    }
  }

  private flushSharedPublications(): void {
    if (this.emittingSharedPublications) {
      return
    }

    this.emittingSharedPublications = true
    try {
      let publication: SharedPublication | undefined

      while ((publication = this.pendingSharedPublications.shift())) {
        this.sharedEvidenceNotificationDepth += 1
        let acknowledged = false

        try {
          const handoff = this.onSharedPublication?.(publication)

          if (this.onSharedPublication !== undefined && handoff !== false) {
            this.publicationAcknowledgements.get(publication)?.()
            acknowledged = true
            this.removeUnacknowledgedSharedPublication(publication)
          } else if (
            !this.unacknowledgedSharedPublications.includes(publication)
          ) {
            this.unacknowledgedSharedPublications.push(publication)
          }
        } finally {
          if (acknowledged) {
            this.publicationAcknowledgements.delete(publication)
          }

          this.sharedEvidenceNotificationDepth -= 1
        }
      }
    } finally {
      this.emittingSharedPublications = false
    }
  }

  private emitCompensationSharedDelivery(
    { entry, record }: JournalSharedRecordRef,
    eventName: string,
    payload: TransactionPayload,
    compensationIndex: number,
    batchId: string
  ): SharedDelivery | undefined {
    if (this.transactionOrigin() === 'remote') {
      return
    }

    const shared = entry.shared
    const evidence = record.evidence

    if (!shared || !evidence) {
      return
    }

    const forwardDelivery = record.delivery
    const deliveryId =
      forwardDelivery?.compensationDeliveryIds?.[compensationIndex] ??
      this.compensationDeliveryId(entry, record, compensationIndex)

    return {
      deliveryId,
      artifactId: this.currentArtifactId,
      batchId,
      transactionId: this.currentTransactionId,
      origin: 'rollback-compensation',
      kind: 'compensation',
      channel: shared.name,
      eventName,
      payload,
      recordId: evidence.recordId,
      record: evidence,
      sharedDelivery: entry.options.sharedDelivery,
      compensatesDeliveryId: this.forwardDeliveryId(entry, record)
    }
  }

  private createFactoryOwnedBuiltInInverse(event: AllEvent): AllEvent[] {
    const payload = (event as AllEvent & { payload: unknown }).payload

    if (!payload || typeof payload !== 'object') {
      throw new Error(
        `Transaction event ${event.type} has no invertible payload`
      )
    }

    if (
      event.type === EventTypes.MOVE_ELEMENTS &&
      'moves' in payload &&
      Array.isArray(payload.moves)
    ) {
      const movePayload = payload as MoveElementsChange

      return [
        {
          ...event,
          payload: {
            ...movePayload,
            moves: movePayload.moves.map((move) => ({
              ...move,
              before: move.after,
              after: move.before
            }))
          }
        } as AllEvent
      ]
    }

    if ('changes' in payload && Array.isArray(payload.changes)) {
      const inverseChanges = [...payload.changes]
        .reverse()
        .map((change, index) => {
          if (
            !change ||
            typeof change !== 'object' ||
            !('before' in change) ||
            !('after' in change)
          ) {
            throw new Error(
              `Transaction event ${event.type} has an invalid change at index ${index}`
            )
          }

          return {
            ...change,
            before: change.after,
            after: change.before
          }
        })

      return [
        {
          ...event,
          payload: {
            ...payload,
            changes: inverseChanges
          }
        } as AllEvent
      ]
    }

    let inverseType = event.type
    const inversePayload = { ...payload } as Record<PropertyKey, unknown>

    if ('undoType' in payload && payload.undoType !== undefined) {
      inverseType = payload.undoType as AllEvent['type']
      inversePayload.undoType = event.type
      if ('eventName' in payload) {
        inversePayload.eventName = inverseType
      }
    }

    if ('undoAction' in payload && payload.undoAction !== undefined) {
      inversePayload.action = (payload as { undoAction: unknown }).undoAction
      inversePayload.undoAction = (payload as { action?: unknown }).action
    }

    if ('after' in payload) {
      inversePayload.before = (payload as { after?: unknown }).after
      inversePayload.after = (payload as { before?: unknown }).before
    }

    return [
      {
        ...event,
        type: inverseType,
        payload: inversePayload
      } as AllEvent
    ]
  }

  private createReplayEvents(
    event: AllEvent,
    direction: 'forward' | 'inverse',
    _provenance: 'detached' | 'factory-owned-journal' = 'detached'
  ): AllEvent[] {
    if (direction === 'forward') {
      return [event]
    }

    const customInverter = this.inverters.get(event.type)

    if (!customInverter) {
      return this.createFactoryOwnedBuiltInInverse(event)
    }

    const result = customInverter(event)
    const events = Array.isArray(result) ? result : [result]

    if (!events.length) {
      throw new Error(
        `Transaction inverter ${event.type} produced no replay event`
      )
    }

    if (events.some((item) => !isReplayEvent(item))) {
      throw new Error(
        `Transaction inverter ${event.type} produced an invalid replay event`
      )
    }

    return events
  }

  applyForwardEvent(event: AllEvent, apply: CanonicalEventApply): boolean {
    return apply(event) !== false
  }

  private applyReplayEvent(
    event: AllEvent,
    mode: TransactionReplayMode
  ): { applied: boolean; restorationEvents?: readonly AllEvent[] } {
    const previousApplyingReplayEvent = this.applyingReplayEvent

    this.applyingReplayEvent = true
    try {
      return this.events.runInTransactionReplayMode(mode, () => {
        const result = this.onReplayEvent?.(event, mode)
        const handled =
          typeof result === 'object' ? result.handled : result === true
        const applied =
          typeof result === 'object' ? result.applied : result === true

        if (handled) {
          if (applied) {
            this.events.acknowledgeTransactionReplayApplied()
          }

          this.events.publishEventToObservers(event)
        } else {
          this.events.publishEvent(event)
        }

        return {
          applied: this.events.isTransactionReplayApplied(),
          restorationEvents: this.events.getTransactionReplayRestorationEvents()
        }
      })
    } finally {
      this.applyingReplayEvent = previousApplyingReplayEvent
    }
  }

  private applyReplayEventBatch(
    events: readonly AllEvent[],
    mode: TransactionReplayMode
  ): { applied: boolean; restorationEvents?: readonly AllEvent[] } {
    const previousApplyingReplayEvent = this.applyingReplayEvent

    this.applyingReplayEvent = true
    try {
      return this.events.runInTransactionReplayMode(mode, () => {
        this.events.applyEventBatchToSynchronousOwners(events)
        this.events.publishEventsToObservers(events)

        return {
          applied: this.events.isTransactionReplayApplied(),
          restorationEvents: this.events.getTransactionReplayRestorationEvents()
        }
      })
    } finally {
      this.applyingReplayEvent = previousApplyingReplayEvent
    }
  }

  private replayStepSourceSliceId(
    step: PreparedReplayStep
  ): string | undefined {
    if (!step.shared || 'suppress' in step.shared) {
      return
    }

    const sliceIds = new Set<string>()

    step.shared.records.forEach(({ readinessKey }) => {
      const states =
        this.historyReplaySharedState?.batchStatesByReadinessKey.get(
          readinessKey
        ) ?? []

      states.forEach(({ batch }) => sliceIds.add(batch.sliceId))
    })

    return sliceIds.size === 1 ? [...sliceIds][0] : undefined
  }

  private *replaySteps(
    events: readonly AllEvent[],
    direction: 'forward' | 'inverse',
    mode: TransactionReplayMode,
    maxItemsPerSlice: number,
    restorationBatches?: AllEvent[][],
    sharedReplay?: readonly (HistorySharedReplayOutputs | undefined)[],
    preparedReplayEvents?: readonly (readonly AllEvent[] | undefined)[]
  ): Generator<void, unknown[], undefined> {
    const failures: unknown[] = []
    const pendingSliceWorkItemKeys = new Set<string>()
    let hasPendingSlicePublication = false
    const entries = events.map((event, index) => ({
      event,
      shared: sharedReplay?.[index],
      preparedReplayEvents: preparedReplayEvents?.[index]
    }))
    const orderedEntries = direction === 'inverse' ? entries.reverse() : entries
    const preparedSteps: PreparedReplayStep[] = []

    for (const {
      event,
      shared: sharedOutputs,
      preparedReplayEvents
    } of orderedEntries) {
      let replayEvents: readonly AllEvent[]

      try {
        replayEvents = preparedReplayEvents
          ? preparedReplayEvents
          : this.createReplayEvents(event, direction)
      } catch (error) {
        failures.push(error)
        continue
      }

      for (
        let replayOutputIndex = 0;
        replayOutputIndex < replayEvents.length;
        replayOutputIndex += 1
      ) {
        const replayEvent = replayEvents[replayOutputIndex]

        if (!replayEvent) {
          continue
        }

        const shared = sharedOutputs?.[replayOutputIndex]
        let restorationEvents: AllEvent[] | undefined
        const mustValidateReplayOutput =
          restorationBatches !== undefined ||
          (direction === 'inverse' && this.inverters.has(event.type))
        const replayPayload = (replayEvent as AllEvent & { payload?: unknown })
          .payload

        if (
          mustValidateReplayOutput &&
          !this.hasInverseContract(replayEvent.type, replayPayload)
        ) {
          failures.push(
            new Error(
              `Replay output ${replayEvent.type} requires an inverse contract`
            )
          )
          continue
        }

        if (restorationBatches || this.inverters.has(replayEvent.type)) {
          try {
            const inverseOutputEvents = this.createReplayEvents(
              replayEvent,
              'inverse'
            )

            if (inverseOutputEvents.length === 0) {
              throw new Error(
                `Replay output ${replayEvent.type} produced no restoration event`
              )
            }

            if (restorationBatches) {
              restorationEvents = inverseOutputEvents
            }
          } catch (error) {
            failures.push(error)
            continue
          }
        }

        preparedSteps.push({
          replayEvent,
          restorationEvents,
          shared
        })
      }
    }

    for (let stepIndex = 0; stepIndex < preparedSteps.length; stepIndex += 1) {
      const firstStep = preparedSteps[stepIndex]

      if (!firstStep) {
        continue
      }

      const firstEventType = firstStep.replayEvent.type
      const firstSourceSliceId = this.replayStepSourceSliceId(firstStep)
      const mayUseOwnerBatch =
        this.events.hasSynchronousEventBatchHandler(firstEventType) &&
        (this.canReplayEventBatch?.(firstEventType) ??
          this.onReplayEvent === undefined)
      const ownerBatch = [firstStep]

      if (mayUseOwnerBatch) {
        while (ownerBatch.length < MAX_CANONICAL_REPLAY_OWNER_BATCH_ITEMS) {
          const candidate = preparedSteps[stepIndex + ownerBatch.length]

          if (
            !candidate ||
            candidate.replayEvent.type !== firstEventType ||
            this.replayStepSourceSliceId(candidate) !== firstSourceSliceId
          ) {
            break
          }

          ownerBatch.push(candidate)
        }
      }

      const appliedSteps =
        mayUseOwnerBatch && ownerBatch.length > 1 ? ownerBatch : [firstStep]
      const journalStart = this.journal.length
      const previousRetainingHistoryReplaySharedEvidence =
        this.retainingHistoryReplaySharedEvidence
      const isRetainedHistoryReplay =
        this.historyReplaySharedState?.ownsReplayEvidence === true

      this.retainingHistoryReplaySharedEvidence = isRetainedHistoryReplay
      let restorationRecorded = false

      const retainRestoration = (events?: readonly AllEvent[]) => {
        if (restorationRecorded) {
          return
        }

        restorationRecorded = true
        if (events) {
          restorationBatches?.push([...events])
        } else {
          appliedSteps.forEach(({ restorationEvents }) => {
            if (restorationEvents) {
              restorationBatches?.push(restorationEvents)
            }
          })
        }
      }

      try {
        const result =
          appliedSteps.length > 1
            ? this.applyReplayEventBatch(
                appliedSteps.map(({ replayEvent }) => replayEvent),
                mode
              )
            : this.applyReplayEvent(firstStep.replayEvent, mode)
        const recordedEntries = this.journal.slice(journalStart)

        if (isRetainedHistoryReplay) {
          this.suppressHistoryReplayOwnerSharedEntries(recordedEntries)
        }

        if (result.applied) {
          retainRestoration(result.restorationEvents)
        }

        // Successful replay settles retained shared evidence even when the local
        // owner already has the requested value. Only actual mutation needs rollback.
        if (isRetainedHistoryReplay) {
          appliedSteps.forEach(({ shared }) => {
            if (shared && !('suppress' in shared)) {
              this.markHistoryReplaySharedReady(shared)
            }
          })
          let settlement = this.flushNextReadyHistoryReplaySlice()

          while (settlement !== 'none') {
            hasPendingSlicePublication = true
            settlement.workItemKeys.forEach((workItemKey) =>
              pendingSliceWorkItemKeys.add(workItemKey)
            )
            if (
              settlement.explicitBoundary ||
              pendingSliceWorkItemKeys.size >= maxItemsPerSlice
            ) {
              hasPendingSlicePublication = false
              pendingSliceWorkItemKeys.clear()
              yield
            }

            settlement = this.flushNextReadyHistoryReplaySlice()
          }
        }
      } catch (error) {
        if (isRetainedHistoryReplay) {
          this.suppressHistoryReplayOwnerSharedEntries(
            this.journal.slice(journalStart)
          )
        }

        if (this.events.wasTransactionReplayApplied(error)) {
          retainRestoration(
            this.events.getFailedTransactionReplayRestorationEvents(error)
          )
        }

        failures.push(error)
      } finally {
        this.retainingHistoryReplaySharedEvidence =
          previousRetainingHistoryReplaySharedEvidence
      }

      stepIndex += appliedSteps.length - 1
    }

    if (hasPendingSlicePublication) {
      yield
    }

    return failures
  }

  private replay(
    events: readonly AllEvent[],
    direction: 'forward' | 'inverse',
    mode: TransactionReplayMode,
    restorationBatches?: AllEvent[][],
    sharedReplay?: readonly (HistorySharedReplayOutputs | undefined)[],
    preparedReplayEvents?: readonly (readonly AllEvent[] | undefined)[]
  ): unknown[] {
    const steps = this.replaySteps(
      events,
      direction,
      mode,
      Number.MAX_SAFE_INTEGER,
      restorationBatches,
      sharedReplay,
      preparedReplayEvents
    )
    let step = steps.next()

    while (!step.done) {
      step = steps.next()
    }

    return step.value
  }

  private async replayProgressively(
    events: readonly AllEvent[],
    direction: 'forward' | 'inverse',
    mode: TransactionReplayMode,
    yieldAfterSlice: () => Promise<void>,
    maxItemsPerSlice: number,
    restorationBatches?: AllEvent[][],
    sharedReplay?: readonly (HistorySharedReplayOutputs | undefined)[],
    preparedReplayEvents?: readonly (readonly AllEvent[] | undefined)[]
  ): Promise<unknown[]> {
    const steps = this.replaySteps(
      events,
      direction,
      mode,
      maxItemsPerSlice,
      restorationBatches,
      sharedReplay,
      preparedReplayEvents
    )
    let step = steps.next()

    try {
      while (!step.done) {
        await yieldAfterSlice()
        step = steps.next()
      }

      return step.value
    } catch (error) {
      steps.return([])
      throw error
    }
  }

  private restoreNestedReplay(): unknown[] {
    const failures: unknown[] = []

    ;[...this.nestedReplayRestorationBatches]
      .reverse()
      .forEach((restorationEvents) => {
        restorationEvents.forEach((event) => {
          try {
            this.applyReplayEvent(event, 'rollback')
          } catch (error) {
            failures.push(error)
          }
        })
      })

    return failures
  }

  private rollbackJournal(
    source?: TransactionJournalEntry['source']
  ): unknown[] {
    const failures: unknown[] = []
    const rollbackableEntries = this.journal.filter(
      (entry) =>
        entry.options.rollbackable &&
        (source === undefined || entry.source === source)
    )
    const preparedEntries = rollbackableEntries.filter((entry) => {
      try {
        this.prepareEntryInverses(entry)

        return true
      } catch (error) {
        failures.push(error)

        return false
      }
    })

    return [
      ...failures,
      ...this.replay(
        preparedEntries.map(({ event }) => event),
        'inverse',
        'rollback',
        undefined,
        undefined,
        preparedEntries.map((entry) => entry.inverseEvents)
      )
    ]
  }

  private compensateDeliveredHistoryReplayBatches(): unknown[] {
    const sharedState = this.historyReplaySharedState

    if (!sharedState) {
      return []
    }

    const failures: unknown[] = []
    const acknowledgedCompensationBatches: {
      batch: SharedDeliveryBatch
      publicationId: string
      compensatesPublicationId: string
    }[] = []

    ;[...sharedState.batchStates]
      .reverse()
      .filter(({ delivered }) => delivered)
      .forEach((state) => {
        const forwardBatch = state.batch

        try {
          const batchId =
            forwardBatch.compensationBatchId ??
            `${forwardBatch.batchId}:compensation`
          const inverseRecords = [...forwardBatch.deliveries]
            .reverse()
            .flatMap((forwardDelivery) =>
              forwardDelivery.record.inverseEvents.map(
                (inverseEvent, inverseIndex) => ({
                  forwardDelivery,
                  inverseEvent,
                  inverseIndex,
                  payload: (
                    inverseEvent as AllEvent & {
                      payload: TransactionPayload
                    }
                  ).payload
                })
              )
            )
          const deliveries = inverseRecords.map(
            ({ forwardDelivery, inverseEvent, inverseIndex, payload }) => ({
              deliveryId:
                forwardDelivery.compensationDeliveryIds?.[inverseIndex] ??
                `${forwardDelivery.deliveryId}:compensation:${inverseIndex}`,
              artifactId: this.currentArtifactId,
              batchId,
              transactionId: this.currentTransactionId,
              origin: 'rollback-compensation' as const,
              kind: 'compensation' as const,
              channel: forwardBatch.channel,
              eventName: inverseEvent.type,
              payload,
              recordId: forwardDelivery.recordId,
              record: forwardDelivery.record,
              sharedDelivery: forwardBatch.sharedDelivery,
              compensatesDeliveryId: forwardDelivery.deliveryId
            })
          )
          const compensationBatch = {
            batchId,
            sliceId: `${forwardBatch.sliceId}:compensation`,
            artifactId: this.currentArtifactId,
            transactionId: this.currentTransactionId,
            origin: 'rollback-compensation' as const,
            kind: 'compensation' as const,
            channel: forwardBatch.channel,
            sharedDelivery: forwardBatch.sharedDelivery,
            deliveries,
            records: inverseRecords.map(
              ({ forwardDelivery }) => forwardDelivery.record
            ),
            changes: deliveries.map((delivery) => delivery.payload),
            compensatesBatchId: forwardBatch.batchId
          } satisfies SharedDeliveryBatch

          this.sharedEvidenceNotificationDepth += 1
          try {
            const delivered = pushFactoryOwnedBatchToSharedChannel(
              this.sharedDataChannelRegistry,
              compensationBatch.channel,
              compensationBatch.changes
            )

            if (!delivered) {
              throw new Error(
                `Failed to compensate shared channel ${compensationBatch.channel}`
              )
            }

            this.onSharedDeliveryBatch?.(compensationBatch)
          } finally {
            this.sharedEvidenceNotificationDepth -= 1
          }

          if (
            state.acknowledgedPublicationId &&
            state.compensationPublicationId
          ) {
            acknowledgedCompensationBatches.push({
              batch: compensationBatch,
              publicationId: state.compensationPublicationId,
              compensatesPublicationId: state.acknowledgedPublicationId
            })
          }
        } catch (error) {
          failures.push(error)
        }
      })

    this.queueAcknowledgedCompensationPublications(
      acknowledgedCompensationBatches
    )
    this.flushSharedPublications()

    return failures
  }

  private compensateImmediateSharedChanges(): unknown[] {
    const failures: unknown[] = [
      ...this.compensateDeliveredHistoryReplayBatches()
    ]
    const acknowledgedCompensationBatches: {
      batch: SharedDeliveryBatch
      publicationId: string
      compensatesPublicationId: string
    }[] = []
    const inversePreparedEntries = new Set<TransactionJournalEntry>()
    const groupedRecords = new Map<
      string,
      {
        forwardBatch: SharedDeliveryBatch
        records: JournalSharedRecordRef[]
      }
    >()

    ;[...this.journal].reverse().forEach((entry) => {
      ;[...(entry.shared?.records ?? [])].reverse().forEach((record) => {
        const forwardBatch = record.batch

        if (!entry.options.rollbackable || !record.delivered || !forwardBatch) {
          return
        }

        const group = groupedRecords.get(forwardBatch.batchId)

        if (group) {
          group.records.push({ entry, record })
        } else {
          groupedRecords.set(forwardBatch.batchId, {
            forwardBatch,
            records: [{ entry, record }]
          })
        }
      })
    })

    groupedRecords.forEach(({ forwardBatch, records }) => {
      try {
        const inverseRecords = records.flatMap((recordRef) => {
          const { entry, record } = recordRef

          if (!inversePreparedEntries.has(entry)) {
            inversePreparedEntries.add(entry)
            this.prepareEntryInverses(entry)
          }

          const inverseEvents = record.inverseEvents ?? []

          return inverseEvents.map((inverseEvent, compensationIndex) => ({
            recordRef,
            inverseEvent,
            compensationIndex,
            payload: (
              inverseEvent as AllEvent & { payload: TransactionPayload }
            ).payload
          }))
        })
        const inverseChanges = inverseRecords.map(({ payload }) => payload)
        const isRemote = this.transactionOrigin() === 'remote'
        const batchId =
          forwardBatch.compensationBatchId ??
          `${forwardBatch.batchId}:compensation`
        const deliveries = isRemote
          ? []
          : inverseRecords.flatMap(
              ({ recordRef, inverseEvent, compensationIndex, payload }) => {
                const delivery = this.emitCompensationSharedDelivery(
                  recordRef,
                  inverseEvent.type,
                  payload,
                  compensationIndex,
                  batchId
                )

                return delivery ? [delivery] : []
              }
            )
        const compensationBatch: SharedDeliveryBatch = {
          batchId,
          sliceId: `${forwardBatch.sliceId}:compensation`,
          artifactId: this.currentArtifactId,
          transactionId: this.currentTransactionId,
          origin: 'rollback-compensation',
          kind: 'compensation',
          channel: forwardBatch.channel,
          sharedDelivery: forwardBatch.sharedDelivery,
          deliveries,
          records: records.flatMap(({ record }) =>
            record.evidence ? [record.evidence] : []
          ),
          changes: isRemote
            ? inverseChanges
            : deliveries.map((delivery) => delivery.payload),
          compensatesBatchId: forwardBatch.batchId
        }

        this.sharedEvidenceNotificationDepth += 1
        try {
          const delivered = pushFactoryOwnedBatchToSharedChannel(
            this.sharedDataChannelRegistry,
            compensationBatch.channel,
            compensationBatch.changes
          )

          if (!delivered) {
            throw new Error(
              `Failed to compensate shared channel ${compensationBatch.channel}`
            )
          }

          if (!isRemote) {
            this.onSharedDeliveryBatch?.(compensationBatch)
          }
        } finally {
          this.sharedEvidenceNotificationDepth -= 1
        }

        const acknowledgedRecord = records.find(
          ({ record }) =>
            record.acknowledgedPublicationId !== undefined &&
            record.compensationPublicationId !== undefined
        )?.record

        if (
          acknowledgedRecord?.acknowledgedPublicationId &&
          acknowledgedRecord.compensationPublicationId
        ) {
          acknowledgedCompensationBatches.push({
            batch: compensationBatch,
            publicationId: acknowledgedRecord.compensationPublicationId,
            compensatesPublicationId:
              acknowledgedRecord.acknowledgedPublicationId
          })
        }
      } catch (error) {
        failures.push(error)
      }
    })

    this.queueAcknowledgedCompensationPublications(
      acknowledgedCompensationBatches
    )
    this.flushSharedPublications()

    return failures
  }

  private transactionOrigin(): TransactionOrigin {
    if (this.isInUndo()) {
      return 'undo'
    }

    if (this.isInRedo()) {
      return 'redo'
    }

    return this.activeOrigin
  }

  private createStatusPayload(
    status: TransactionStatus,
    failure?: TransactionFailure,
    error?: unknown,
    counts?: TransactionValidationContext
  ): TransactionStatusPayload {
    return {
      transactionId: this.currentTransactionId,
      origin: this.transactionOrigin(),
      status,
      ...(counts && counts.changeCount === this.journal.length
        ? counts
        : this.validationContext()),
      ...(failure ? { failure } : {}),
      ...(error !== undefined ? { error } : {}),
      timestamp: Date.now()
    }
  }

  private queueStatus(payload: TransactionStatusPayload): void {
    this.pendingTransactionStatuses.push(payload)
  }

  private flushStatuses(): void {
    if (this.emittingTransactionStatuses) {
      return
    }

    this.emittingTransactionStatuses = true
    try {
      let payload: TransactionStatusPayload | undefined

      while ((payload = this.pendingTransactionStatuses.shift())) {
        this.onStatus?.(payload)
      }
    } finally {
      this.emittingTransactionStatuses = false
    }
  }

  private emitStatus(
    status: TransactionStatus,
    failure?: TransactionFailure,
    error?: unknown
  ) {
    this.queueStatus(this.createStatusPayload(status, failure, error))
    this.flushStatuses()
  }

  private emitCommitCapture(payload: TransactionStatusPayload): void {
    if (!['action', 'undo', 'redo'].includes(payload.origin)) {
      return
    }

    try {
      this.onCommitCapture?.(payload)
    } catch {
      // Persistence capture observers cannot alter canonical settlement.
    }
  }

  private emitReplayCommitted(events: readonly AllEvent[]) {
    const payload: TransactionStatusPayload = {
      transactionId: this.currentTransactionId,
      origin: this.transactionOrigin(),
      status: 'committed',
      changeCount: events.length,
      undoableChangeCount: events.length,
      rollbackableChangeCount: events.length,
      nonRollbackableChangeCount: 0,
      timestamp: Date.now()
    }

    this.emitCommitCapture(payload)
    this.onStatus?.(payload)
  }

  private commitNestedReplayHistory(history: FactoryHistoryEntry) {
    if (this.inUndo) {
      if (this.undoStack[this.undoStack.length - 1] !== history) {
        throw new Error('Nested undo source history changed before commit')
      }

      this.undoStack.pop()
      this.redoStack.push(history)

      return
    }

    if (this.inRedo) {
      if (this.redoStack[this.redoStack.length - 1] !== history) {
        throw new Error('Nested redo source history changed before commit')
      }

      this.redoStack.pop()
      this.undoStack.push(history)
    }
  }

  private ensureReplayTransactionId() {
    if (this.isTransacting > 0) {
      return
    }

    this.transactionId += 1
    this.currentTransactionId = this.transactionId
  }

  private settleRollback(
    failure?: TransactionFailure,
    precedingFailures: unknown[] = []
  ) {
    this.discardPendingImmediatePublication()
    if (failure?.cause instanceof MutationRecoveryError) {
      precedingFailures = [...precedingFailures, failure.cause]
    }

    if (this.nestedReplaySourceEvents) {
      this.restoringNestedReplay = true
      let failures: unknown[]

      try {
        failures = [
          ...this.rollbackJournal('action'),
          ...this.restoreNestedReplay()
        ]
      } finally {
        this.restoringNestedReplay = false
      }

      const rollbackFailures = [
        ...precedingFailures,
        ...failures,
        ...this.compensateImmediateSharedChanges()
      ]

      if (rollbackFailures.length > 0) {
        const rollbackError = new TransactionRollbackError(rollbackFailures)

        this.emitStatus('rollback-failed', failure, rollbackError)
        throw rollbackError
      }

      this.emitStatus('rolled-back', failure)

      return
    }

    if (this.journal.length === 0) {
      if (precedingFailures.length) {
        const rollbackError = new TransactionRollbackError(precedingFailures)

        this.emitStatus('rollback-failed', failure, rollbackError)
        throw rollbackError
      }

      this.emitStatus('discarded', failure)

      return
    }

    const failures = [
      ...precedingFailures,
      ...this.rollbackJournal(),
      ...this.compensateImmediateSharedChanges()
    ]

    if (failures.length > 0) {
      const rollbackError = new TransactionRollbackError(failures)

      this.emitStatus('rollback-failed', failure, rollbackError)
      throw rollbackError
    }

    this.emitStatus('rolled-back', failure)
  }

  private validationContext(): TransactionValidationContext {
    const undoableEntries = this.preparedActionHistoryEntries ?? this.journal
    let undoableChangeCount = 0
    let rollbackableChangeCount = 0

    for (const { options } of this.journal) {
      if (options.rollbackable) {
        rollbackableChangeCount++
      }

      if (undoableEntries === this.journal && options.undoable) {
        undoableChangeCount++
      }
    }

    if (undoableEntries !== this.journal) {
      for (const { options } of undoableEntries) {
        if (options.undoable) {
          undoableChangeCount++
        }
      }
    }

    return {
      changeCount: this.journal.length,
      undoableChangeCount,
      rollbackableChangeCount,
      nonRollbackableChangeCount: this.journal.length - rollbackableChangeCount
    }
  }

  private validateRequestedCommit() {
    if (this.validators.size === 0) {
      return
    }

    const context = this.validationContext()

    for (const [name, validator] of this.validators) {
      let result: ReturnType<TransactionValidator>

      try {
        result = validator(context)
      } catch (error) {
        throw new TransactionValidationError(
          name,
          'validator-threw',
          `Transaction validator ${name} threw an error`,
          error
        )
      }

      if (
        result &&
        typeof result === 'object' &&
        'then' in result &&
        typeof result.then === 'function'
      ) {
        void Promise.resolve(result).catch(() => undefined)
        throw new TransactionValidationError(
          name,
          'async-validator',
          `Transaction validator ${name} must be synchronous`
        )
      }

      if (result && result.valid === false) {
        throw new TransactionValidationError(name, result.code, result.message)
      }
    }
  }

  private prepareHistoryTransition(
    history?: FactoryHistoryEntry,
    counts?: TransactionValidationContext
  ): PreparedHistoryTransition | null {
    if (this.nestedReplaySourceHistory && this.nestedReplaySourceEvents) {
      const sourceHistory = this.nestedReplaySourceHistory
      const events = this.nestedReplaySourceEvents

      this.commitNestedReplayHistory(sourceHistory)

      return {
        complete: () => this.emitReplayCommitted(events),

        rollback: () => {
          if (this.inUndo) {
            if (this.redoStack[this.redoStack.length - 1] !== sourceHistory) {
              throw new Error('Undo target history changed before rollback')
            }

            this.redoStack.pop()
            this.undoStack.push(sourceHistory)

            return
          }

          if (this.inRedo) {
            if (this.undoStack[this.undoStack.length - 1] !== sourceHistory) {
              throw new Error('Redo target history changed before rollback')
            }

            this.undoStack.pop()
            this.redoStack.push(sourceHistory)
          }
        }
      }
    }

    if (this.isInUndo() || this.isInRedo()) {
      return null
    }

    if (!history) {
      throw new Error(
        'Committed transaction journal is required for local history'
      )
    }

    const committedCount =
      counts?.undoableChangeCount ?? this.historyChanges(history).length

    if (committedCount === 0) {
      return null
    }

    const previousRedoStack = this.redoStack
    const group = this.enrollingHistoryGroup

    if (group) {
      this.redoStack = []

      return {
        complete: () => {
          group.members.push(history)
          const changeCount = group.status.changeCount + committedCount

          group.status = {
            state: 'open',
            memberCount: group.status.memberCount + 1,
            changeCount,
            warningReached:
              group.options.warningChangeCount !== undefined &&
              changeCount >= group.options.warningChangeCount
          }
        },

        rollback: () => {
          this.redoStack = previousRedoStack
        }
      }
    }

    this.undoStack.push(history)
    this.redoStack = []

    return {
      complete: () => {
        this.actionId += 1
        this.onUserActionCompleted?.({
          actionId: this.actionId,
          changeCount: committedCount,
          timestamp: Date.now()
        })
      },

      rollback: () => {
        if (this.undoStack[this.undoStack.length - 1] !== history) {
          throw new Error('Action undo history changed before rollback')
        }

        this.undoStack.pop()
        this.redoStack = previousRedoStack
      }
    }
  }

  end(options: EndTransactionOptions = {}) {
    this.assertSharedEvidenceCanonicalControlAllowed()
    if (this.isTransacting <= 0) {
      return
    }

    if (options.outcome === 'rollback') {
      this.rollbackOnly = true
      this.rollbackFailure ??= options.failure
    }

    this.isTransacting--

    if (this.isTransacting === 0) {
      this.transactionSettlementDepth += 1
      try {
        if (this.rollbackOnly) {
          this.settleRollback(this.rollbackFailure)
        } else {
          try {
            if (
              this.journal.length > 0 &&
              !this.isInUndo() &&
              !this.isInRedo()
            ) {
              this.preparedActionHistoryEntries =
                this.prepareCommittedActionHistoryEntries()
              this.validateRequestedCommit()
            }
          } catch (error) {
            this.rollbackFailure = {
              kind: 'validation-failed',
              message: error instanceof Error ? error.message : undefined,
              cause: error
            }
            this.settleRollback(this.rollbackFailure)
            throw error
          }

          if (
            this.journal.length === 0 &&
            !this.historyReplaySharedState?.batchStates.length
          ) {
            if (this.nestedReplaySourceEvents) {
              this.prepareHistoryTransition()?.complete()
            } else if (!this.isInUndo() && !this.isInRedo()) {
              this.emitStatus('discarded')
            }
          } else {
            let historyTransition: PreparedHistoryTransition | null = null
            let counts: TransactionValidationContext | undefined
            const sharedPublications: SharedPublication[] = []

            try {
              this.queueUnacknowledgedSharedPublications()
              this.queuePendingImmediatePublication()
              this.flushPendingImmediatePublication()
              this.flushSharedPublications()
              const transactionEndEntries = this.journal.filter(
                (entry) => entry.options.sharedDelivery === 'transaction-end'
              )
              const transactionEndBatches =
                this.prepareTransactionEndDeliveryIndex(transactionEndEntries)
              const historyDeliverySequence =
                this.resolveCommittedHistoryDeliverySequence()
              const history: FactoryHistoryEntry = {
                entries: this.preparedActionHistoryEntries ?? this.journal,
                ...(historyDeliverySequence
                  ? {
                      progressiveDeliverySequence: historyDeliverySequence
                    }
                  : {})
              }

              if (
                !this.nestedReplaySourceEvents &&
                !this.isInUndo() &&
                !this.isInRedo()
              ) {
                counts = this.validationContext()
              }

              historyTransition = this.prepareHistoryTransition(history, counts)
              measureBrowserDragPhase('factory:flush-shared-channels', () => {
                if (this.activeDeliverySequence?.mode === 'progressive') {
                  const { slices } = this.activeDeliverySequence

                  while (this.nextDeliverySliceIndex < slices.length) {
                    const sliceId = slices[this.nextDeliverySliceIndex]?.sliceId

                    if (!sliceId) {
                      throw new Error(
                        'Factory mutation delivery sequence contains an empty progressive slice'
                      )
                    }

                    const sliceBatches =
                      this.transactionEndBatchesBySlice.get(sliceId) ?? []

                    sliceBatches.forEach((batch) => {
                      this.deliverPreparedSharedBatch(batch)
                    })
                    this.queueProgressiveSlicePublication(
                      this.transactionEndRecordsBySlice.get(sliceId) ?? [],
                      slices[this.nextDeliverySliceIndex]?.orderedIds ?? [],
                      this.nextDeliverySliceIndex === slices.length - 1
                    )
                    this.nextDeliverySliceIndex += 1
                  }

                  return
                }

                transactionEndBatches.forEach((batch) => {
                  this.deliverPreparedSharedBatch(batch)
                })
                const publication = this.historyReplaySharedState?.batchStates
                  .length
                  ? this.createHistoryReplaySharedPublication(
                      transactionEndBatches
                    )
                  : this.createSharedPublication(transactionEndEntries)

                if (publication) {
                  sharedPublications.push(publication)
                }
              })
            } catch (error) {
              this.rollbackFailure = toReplayFailure(error)
              const historyFailures: unknown[] = []

              try {
                historyTransition?.rollback()
              } catch (historyError) {
                historyFailures.push(historyError)
              }

              this.settleRollback(this.rollbackFailure, historyFailures)
              throw error
            }

            sharedPublications.forEach((publication) =>
              this.queueSharedPublication(publication)
            )
            const committedStatus =
              !this.nestedReplaySourceEvents &&
              !this.isInUndo() &&
              !this.isInRedo()
                ? this.createStatusPayload(
                    'committed',
                    undefined,
                    undefined,
                    counts
                  )
                : undefined

            if (committedStatus) {
              this.queueStatus(committedStatus)
              this.emitCommitCapture(committedStatus)
            }

            historyTransition?.complete()
            this.flushSharedPublications()
            this.flushStatuses()
          }
        }
      } finally {
        this.discardPendingImmediatePublication()
        this.unacknowledgedSharedPublications.length = 0
        this.publicationAcknowledgements.clear()
        this.journal = []
        this.nextImmediateDeliveryJournalIndex = 0
        this.replaceLatestHistoryStages.clear()
        this.preparedActionHistoryEntries = null
        this.rollbackOnly = false
        this.rollbackFailure = undefined
        this.activeOrigin = 'action'
        this.activeDeliverySequence = undefined
        this.activeDeliverySliceByOrderedId.clear()
        this.activeDeliverySliceOrder.clear()
        this.activeDeliveryBoundaryBySliceId.clear()
        this.activeDeliveryOrderedIdOrder.clear()
        this.activeDeliverySequenceValidated = false
        this.nextDeliverySliceIndex = 0
        this.activeStagedDeliveryController = undefined
        this.activeDeliveryHandle = undefined
        this.activeDeliveryHandleToken = undefined
        this.currentSharedDeliveryBatches = []
        this.preparedSharedBatchRecords.clear()
        this.transactionEndDeliveryBatches = null
        this.transactionEndBatchesBySlice.clear()
        this.transactionEndRecordsBySlice.clear()
        this.pendingProgressivePublicationRecords.length = 0
        this.pendingProgressivePublicationWorkItemKeys.clear()
        this.pendingHistoryReplayPublicationBatches.length = 0
        this.pendingHistoryReplayPublicationWorkItemKeys.clear()
        this.historyReplaySharedState = undefined
        this.retainingHistoryReplaySharedEvidence = false
        if (this.nestedReplaySourceEvents) {
          this.nestedReplaySourceEvents = null
          this.nestedReplaySourceHistory = null
          this.nestedReplayRestorationBatches = []
          this.inUndo = false
          this.inRedo = false
        }

        this.transactionSettlementDepth -= 1
        if (this.transactionSettlementDepth === 0) {
          this.flushSharedPublications()
          this.flushStatuses()
        }
      }
    }
  }

  flushPendingSharedChannelChanges() {
    measureBrowserDragPhase('factory:flush-shared-channels', () => {
      this.deliverSharedEntries(
        this.journal.filter((entry) =>
          entry.shared?.records.some((record) => !record.delivered)
        )
      )
    })
  }

  private historyChanges(history: FactoryHistoryEntry) {
    return history.entries.filter(({ options }) => options.undoable)
  }

  private deliveredHistoryRecords(
    history: FactoryHistoryEntry
  ): readonly JournalSharedRecordRef[] {
    return this.historyChanges(history).flatMap((entry) =>
      (entry.shared?.records ?? []).flatMap((record) =>
        record.delivered && record.delivery && record.batch
          ? [{ entry, record }]
          : []
      )
    )
  }

  private historySourceBatches(
    records: readonly JournalSharedRecordRef[]
  ): readonly SharedDeliveryBatch[] {
    const batches: SharedDeliveryBatch[] = []
    const seenBatchIds = new Set<string>()

    records.forEach(({ record }) => {
      const batch = record.batch

      if (!batch || seenBatchIds.has(batch.batchId)) {
        return
      }

      seenBatchIds.add(batch.batchId)
      batches.push(batch)
    })

    return batches
  }

  private orderHistorySourceBatchesByDeliverySequence(
    history: FactoryHistoryEntry,
    batches: readonly SharedDeliveryBatch[]
  ): readonly SharedDeliveryBatch[] {
    if (history.sourceBatches) {
      return history.sourceBatches
    }

    const sequence = history.progressiveDeliverySequence

    if (!sequence) {
      return batches
    }

    const batchesBySlice = new Map<string, SharedDeliveryBatch[]>()

    batches.forEach((batch) => {
      const sliceBatches = batchesBySlice.get(batch.sliceId) ?? []

      sliceBatches.push(batch)
      batchesBySlice.set(batch.sliceId, sliceBatches)
    })
    const orderedBatches = sequence.slices.flatMap(
      ({ sliceId }) => batchesBySlice.get(sliceId) ?? []
    )
    const orderedBatchIds = new Set(
      orderedBatches.map(({ batchId }) => batchId)
    )

    orderedBatches.push(
      ...batches.filter(({ batchId }) => !orderedBatchIds.has(batchId))
    )

    return orderedBatches
  }

  private historyReplayReadinessKey(
    sourceRecordId: string,
    outputIndex: number
  ): string {
    return `${sourceRecordId}:output:${outputIndex}`
  }

  private configureHistoryReplayProgressiveSequence(
    history: FactoryHistoryEntry,
    direction: 'forward' | 'inverse',
    deliveredOrderedIds: ReadonlySet<string>
  ): void {
    const deliverySequence = history.progressiveDeliverySequence

    if (
      this.activeDeliverySequence ||
      !deliverySequence ||
      deliveredOrderedIds.size === 0
    ) {
      return
    }

    const slices =
      direction === 'forward'
        ? deliverySequence.slices.flatMap((slice) => {
            const orderedIds = slice.orderedIds.filter((orderedId) =>
              deliveredOrderedIds.has(orderedId)
            )

            return orderedIds.length > 0
              ? [{ sliceId: slice.sliceId, orderedIds }]
              : []
          })
        : [...deliverySequence.slices].reverse().flatMap((slice) => {
            const orderedIds = [...slice.orderedIds]
              .reverse()
              .filter((orderedId) => deliveredOrderedIds.has(orderedId))

            return orderedIds.length > 0
              ? [{ sliceId: `${slice.sliceId}:inverse`, orderedIds }]
              : []
          })
    const deliveryOrderedIds = new Set(
      slices.flatMap(({ orderedIds }) => orderedIds)
    )

    if (
      deliveryOrderedIds.size !== deliveredOrderedIds.size ||
      [...deliveredOrderedIds].some(
        (orderedId) => !deliveryOrderedIds.has(orderedId)
      )
    ) {
      return
    }

    this.configureActiveDeliverySequence({
      mode: 'progressive',
      ...(deliverySequence.batchPublications === undefined
        ? {}
        : { batchPublications: deliverySequence.batchPublications }),
      slices
    })
  }

  private prepareHistoryReplaySharedState(
    history: FactoryHistoryEntry,
    direction: 'forward' | 'inverse'
  ): void {
    if (this.historyReplaySharedState) {
      throw new Error('Factory history replay shared state already exists')
    }

    const historyChanges = this.historyChanges(history)
    const deliveredRecords = this.deliveredHistoryRecords(history)
    const deliveredSourceIds = new Set(
      deliveredRecords.flatMap(({ record }) =>
        record.delivery ? [record.delivery.deliveryId] : []
      )
    )
    const committedSourceBatches =
      this.orderHistorySourceBatchesByDeliverySequence(
        history,
        this.historySourceBatches(deliveredRecords)
      )
    const sourceBatches =
      direction === 'forward'
        ? committedSourceBatches
        : [...committedSourceBatches].reverse()
    const batchStates: HistoryReplaySharedBatchState[] = []
    const batchStatesByReadinessKey = new Map<
      string,
      HistoryReplaySharedBatchState[]
    >()
    const deliveredOrderedIds = new Set<string>()
    const historyDeliveryOrderedIds = new Set(
      history.progressiveDeliverySequence?.slices.flatMap(
        ({ orderedIds }) => orderedIds
      ) ?? []
    )

    sourceBatches.forEach((sourceBatch) => {
      const sourceDeliveries = (
        direction === 'forward'
          ? sourceBatch.deliveries
          : [...sourceBatch.deliveries].reverse()
      ).filter((delivery) => deliveredSourceIds.has(delivery.deliveryId))

      if (sourceDeliveries.length === 0) {
        return
      }

      const batchId = this.nextDeliveryBatchId()
      let replayRecordOccurrence = 0
      const replayRecords = sourceDeliveries.flatMap((sourceDelivery) => {
        const sourceRecord = sourceDelivery.record
        const replayEvents =
          direction === 'forward'
            ? [
                {
                  event: {
                    type: sourceDelivery.eventName,
                    payload: sourceDelivery.payload
                  } as AllEvent,
                  outputIndex: 0
                }
              ]
            : sourceRecord.inverseEvents.map((event, outputIndex) => ({
                event,
                outputIndex
              }))

        return replayEvents.map(({ event, outputIndex }) => {
          const readinessKey = this.historyReplayReadinessKey(
            sourceRecord.recordId,
            outputIndex
          )
          const recordIndex = replayRecordOccurrence

          replayRecordOccurrence += 1
          const recordId = `${this.currentTransactionId}:history:${sourceRecord.recordId}:${outputIndex}`
          const deliveryId = `${recordId}:forward`
          const orderedIds =
            direction === 'forward'
              ? sourceRecord.orderedIds
              : [...sourceRecord.orderedIds].reverse()

          orderedIds.forEach((orderedId) => {
            if (historyDeliveryOrderedIds.has(orderedId)) {
              deliveredOrderedIds.add(orderedId)
            }
          })
          if (historyDeliveryOrderedIds.has(sourceDelivery.deliveryId)) {
            deliveredOrderedIds.add(sourceDelivery.deliveryId)
          }

          const replaySharedOptions = {
            undoable: false,
            rollbackable: true,
            sharedDelivery: sourceBatch.sharedDelivery
          }
          const payload = toSharedChannelPayload(
            (event as AllEvent & { payload: TransactionPayload }).payload,
            replaySharedOptions
          )
          const inverseEvents = (
            direction === 'forward'
              ? sourceRecord.inverseEvents
              : this.createReplayEvents(
                  event,
                  'inverse',
                  'factory-owned-journal'
                )
          ).map(
            (inverseEvent) =>
              ({
                ...inverseEvent,
                payload: toSharedChannelPayload(
                  (
                    inverseEvent as AllEvent & {
                      payload: TransactionPayload
                    }
                  ).payload,
                  replaySharedOptions
                )
              }) as AllEvent
          )
          const record = {
            recordId,
            deliveryId,
            occurrence: recordIndex,
            orderedIds,
            payload,
            inverseEvents: inverseEvents
          } satisfies FactoryMutationSharedRecordEvidence

          return { event, readinessKey, record }
        })
      })
      const deliveries = replayRecords.map(({ event, record }) => ({
        deliveryId: record.deliveryId,
        artifactId: this.currentArtifactId,
        batchId,
        transactionId: this.currentTransactionId,
        origin: this.transactionOrigin(),
        kind: 'forward' as const,
        channel: sourceBatch.channel,
        eventName: event.type,
        payload: record.payload,
        recordId: record.recordId,
        record,
        sharedDelivery: sourceBatch.sharedDelivery,
        compensationDeliveryIds: record.inverseEvents.map(
          (_event, inverseIndex) =>
            `${record.deliveryId}:compensation:${inverseIndex}`
        )
      }))
      const sourceSliceId =
        history.sourceSliceIds?.get(sourceBatch.batchId) ?? sourceBatch.sliceId
      const batch = {
        batchId,
        sliceId:
          direction === 'forward' ? sourceSliceId : `${sourceSliceId}:inverse`,
        artifactId: this.currentArtifactId,
        transactionId: this.currentTransactionId,
        origin: this.transactionOrigin(),
        kind: 'forward' as const,
        channel: sourceBatch.channel,
        sharedDelivery: sourceBatch.sharedDelivery,
        deliveries,
        records: deliveries.map((delivery) => delivery.record),
        changes: deliveries.map((delivery) => delivery.payload),
        compensationBatchId: `${batchId}:compensation`
      } satisfies SharedDeliveryBatch
      const requiredReadinessKeys = new Set(
        replayRecords.map(({ readinessKey }) => readinessKey)
      )
      const state: HistoryReplaySharedBatchState = {
        batch,
        requiredReadinessKeys,
        readyReadinessKeys: new Set(),
        delivered: false
      }

      batchStates.push(state)
      requiredReadinessKeys.forEach((readinessKey) => {
        const states = batchStatesByReadinessKey.get(readinessKey) ?? []

        states.push(state)
        batchStatesByReadinessKey.set(readinessKey, states)
      })
    })

    this.configureHistoryReplayProgressiveSequence(
      history,
      direction,
      deliveredOrderedIds
    )
    const sharedState: HistoryReplaySharedState = {
      direction,
      ownsReplayEvidence: historyChanges.some(
        (change) => change.shared !== undefined
      ),
      batchStates: [...batchStates],
      batchStateById: new Map(
        batchStates.map((state) => [state.batch.batchId, state] as const)
      ),
      batchStatesByReadinessKey: new Map(
        [...batchStatesByReadinessKey].map(([readinessKey, states]) => [
          readinessKey,
          [...states]
        ])
      )
    }

    this.historyReplaySharedState = sharedState
    this.currentSharedDeliveryBatches.push(
      ...sharedState.batchStates.map(({ batch }) => batch)
    )
  }

  private flushNextReadyHistoryReplaySlice():
    'none' | HistoryReplaySliceSettlement {
    const sharedState = this.historyReplaySharedState

    if (!sharedState) {
      return 'none'
    }

    const firstUndeliveredIndex = sharedState.batchStates.findIndex(
      (state) => !state.delivered
    )

    if (firstUndeliveredIndex < 0) {
      return 'none'
    }

    const firstUndeliveredState = sharedState.batchStates[firstUndeliveredIndex]

    if (!firstUndeliveredState) {
      return 'none'
    }

    const isProgressive = this.activeDeliverySequence?.mode === 'progressive'

    if (
      !isProgressive &&
      firstUndeliveredState.batch.sharedDelivery !== 'immediate' &&
      !sharedState.batchStates
        .slice(firstUndeliveredIndex + 1)
        .some(
          (state) =>
            !state.delivered &&
            state.batch.sharedDelivery === 'immediate' &&
            state.readyReadinessKeys.size === state.requiredReadinessKeys.size
        )
    ) {
      this.flushPendingHistoryReplayPublication()

      return 'none'
    }

    const sliceId = firstUndeliveredState.batch.sliceId
    let sliceEnd = firstUndeliveredIndex

    while (sharedState.batchStates[sliceEnd + 1]?.batch.sliceId === sliceId) {
      sliceEnd += 1
    }

    const states = sharedState.batchStates.slice(
      firstUndeliveredIndex,
      sliceEnd + 1
    )

    if (
      states.some(
        (state) =>
          state.readyReadinessKeys.size !== state.requiredReadinessKeys.size
      )
    ) {
      return 'none'
    }

    const isFormalProgressiveSlice =
      isProgressive && this.activeDeliveryBoundaryBySliceId.has(sliceId)
    const activeSlice = isFormalProgressiveSlice
      ? this.activeDeliverySequence?.slices[this.nextDeliverySliceIndex]
      : undefined

    if (
      isFormalProgressiveSlice &&
      (!activeSlice || activeSlice.sliceId !== sliceId)
    ) {
      throw new Error(
        `Factory history replay delivery slice must follow sequence order: ${activeSlice?.sliceId ?? 'complete'}`
      )
    }

    const workItemKeys = new Set(
      this.sharedBatchPublicationWorkItemKeys(states.map(({ batch }) => batch))
    )
    const pendingDeliveryMode =
      this.pendingHistoryReplayPublicationBatches[0]?.sharedDelivery
    const currentDeliveryMode = states[0]?.batch.sharedDelivery

    if (
      this.pendingHistoryReplayPublicationBatches.length > 0 &&
      (pendingDeliveryMode !== currentDeliveryMode ||
        this.activeDeliverySequence?.batchPublications === false ||
        this.publicationWindowWouldExceedTarget(
          this.pendingHistoryReplayPublicationWorkItemKeys,
          [...workItemKeys]
        ))
    ) {
      this.flushPendingHistoryReplayPublication()
    }

    states.forEach((state) => {
      if (!this.deliverPreparedSharedBatch(state.batch)) {
        throw new Error(
          `Factory history replay batch could not be delivered: ${state.batch.batchId}`
        )
      }
    })
    this.pendingHistoryReplayPublicationBatches.push(
      ...states.map(({ batch }) => batch)
    )
    workItemKeys.forEach((workItemKey) =>
      this.pendingHistoryReplayPublicationWorkItemKeys.add(workItemKey)
    )
    const finalSlice = sharedState.batchStates.every((state) => state.delivered)

    if (
      this.shouldFlushPublicationWindow(
        this.pendingHistoryReplayPublicationWorkItemKeys,
        finalSlice
      )
    ) {
      this.flushPendingHistoryReplayPublication()
    }

    if (isFormalProgressiveSlice) {
      this.nextDeliverySliceIndex += 1
    }

    return {
      explicitBoundary: isFormalProgressiveSlice,
      workItemKeys: [...workItemKeys]
    }
  }

  private flushPendingHistoryReplayPublication(): void {
    const batches = this.pendingHistoryReplayPublicationBatches.splice(0)

    this.pendingHistoryReplayPublicationWorkItemKeys.clear()
    if (batches.length === 0) {
      return
    }

    const publication = this.createHistoryReplaySharedPublication(batches)

    this.queueSharedPublication(publication)
    this.flushSharedPublications()
  }

  private markHistoryReplaySharedReady(
    sharedReplay: HistorySharedReplay
  ): void {
    const sharedState = this.historyReplaySharedState

    if (!sharedState) {
      return
    }

    sharedReplay.records.forEach(({ readinessKey }) => {
      const states =
        sharedState.batchStatesByReadinessKey.get(readinessKey) ?? []

      states.forEach((state) => state.readyReadinessKeys.add(readinessKey))
    })
  }

  private suppressHistoryReplayOwnerSharedEntries(
    entries: readonly TransactionJournalEntry[]
  ): void {
    entries.forEach((entry) => {
      entry.options = { ...entry.options, shared: undefined }
      entry.shared = undefined
    })
  }

  private historySharedReplay(
    history: FactoryHistoryEntry,
    direction: 'forward' | 'inverse'
  ): readonly (HistorySharedReplayOutputs | undefined)[] {
    const historyChanges = this.historyChanges(history)
    const deliveredRecordsByChange = historyChanges.map((change) => {
      if (!change.shared) {
        return []
      }

      return change.shared.records.filter(
        (record) => record.delivered && record.delivery && record.evidence
      )
    })

    return historyChanges.map((change, changeIndex) => {
      if (!change.shared) {
        return
      }

      const deliveredRecords = deliveredRecordsByChange[changeIndex] ?? []
      const outputCount =
        direction === 'forward' ? 1 : (change.inverseEvents?.length ?? 0)

      if (deliveredRecords.length === 0) {
        return Array.from(
          { length: outputCount },
          (): SuppressedHistorySharedReplay => ({ suppress: true })
        )
      }

      const sourceRecords =
        direction === 'forward'
          ? deliveredRecords
          : [...deliveredRecords].reverse()

      return Array.from({ length: outputCount }, (_, outputIndex) => {
        const records = sourceRecords.map((record) => ({
          readinessKey: this.historyReplayReadinessKey(
            record.evidence?.recordId ?? '',
            outputIndex
          ),
          orderedIds:
            direction === 'forward'
              ? record.orderedIds
              : [...record.orderedIds].reverse(),
          payload:
            direction === 'forward'
              ? record.change
              : (
                  record.inverseEvents?.[outputIndex] as AllEvent & {
                    payload: TransactionPayload
                  }
                ).payload
        }))
        const orderedIds: string[] = []
        const seenOrderedIds = new Set<string>()

        records.forEach((record) =>
          record.orderedIds.forEach((orderedId) => {
            if (seenOrderedIds.has(orderedId)) {
              return
            }

            seenOrderedIds.add(orderedId)
            orderedIds.push(orderedId)
          })
        )

        return {
          name: change.shared?.name ?? '',
          sharedDelivery: change.options.sharedDelivery,
          orderedIds: orderedIds,
          records: records
        }
      })
    })
  }

  private async replayHistoryProgressively(
    direction: 'forward' | 'inverse',
    yieldAfterSlice: () => Promise<void>,
    options: CooperativeRenderBatchOptions = {}
  ): Promise<void> {
    if (this.isTransacting > 0 && this.activeOrigin === 'remote') {
      throw new Error(
        `Remote transaction cannot consume local ${
          direction === 'inverse' ? 'undo' : 'redo'
        } history`
      )
    }

    const sourceStack =
      direction === 'inverse' ? this.undoStack : this.redoStack

    if (!sourceStack.length) {
      return
    }

    if (this.isTransacting <= 0) {
      throw new Error(
        `Progressive ${
          direction === 'inverse' ? 'Undo' : 'Redo'
        } requires an active outer transaction`
      )
    }

    if (this.journal.length > 0 || this.nestedReplaySourceEvents) {
      throw new Error(
        `${
          direction === 'inverse' ? 'Undo' : 'Redo'
        } cannot join a non-empty transaction journal`
      )
    }

    const sourceHistory = sourceStack[sourceStack.length - 1]

    if (!sourceHistory) {
      return
    }

    const maxItemsPerSlice = resolveCooperativeRenderMaxItemsPerSlice(options)
    const sourceChanges = this.historyChanges(sourceHistory)
    const lastChanges = sourceChanges.map(({ event }) => event)

    if (direction === 'inverse') {
      this.inUndo = true
      this.events.updateUndoRedoStatus(UNDO.UNDO)
    } else {
      this.inRedo = true
      this.events.updateUndoRedoStatus(UNDO.REDO)
    }

    try {
      this.ensureReplayTransactionId()
      this.nestedReplaySourceEvents = lastChanges
      this.nestedReplaySourceHistory = sourceHistory
      this.nestedReplayRestorationBatches = []
      this.prepareHistoryReplaySharedState(sourceHistory, direction)
      const failures = await this.replayProgressively(
        lastChanges,
        direction,
        direction === 'inverse' ? 'undo' : 'redo',
        yieldAfterSlice,
        maxItemsPerSlice,
        this.nestedReplayRestorationBatches,
        this.historySharedReplay(sourceHistory, direction),
        direction === 'inverse'
          ? sourceChanges.map(({ inverseEvents }) => inverseEvents)
          : undefined
      )

      if (failures.length > 0) {
        throw new TransactionRollbackError(failures)
      }
    } catch (error) {
      this.rollbackOnly = true
      this.rollbackFailure ??= toReplayFailure(error)
      throw error
    } finally {
      this.events.updateUndoRedoStatus(UNDO.NONE)
    }
  }

  undoProgressively(
    yieldAfterSlice: () => Promise<void>,
    options?: CooperativeRenderBatchOptions
  ): Promise<void> {
    return this.replayHistoryProgressively('inverse', yieldAfterSlice, options)
  }

  redoProgressively(
    yieldAfterSlice: () => Promise<void>,
    options?: CooperativeRenderBatchOptions
  ): Promise<void> {
    return this.replayHistoryProgressively('forward', yieldAfterSlice, options)
  }

  undo() {
    if (this.enrollingHistoryGroup) {
      throw new Error('Cannot replay history inside a group member')
    }

    if (this.isTransacting > 0 && this.activeOrigin === 'remote') {
      throw new Error('Remote transaction cannot consume local undo history')
    }

    if (!this.undoStack.length) {
      return
    }

    const hasOuterBoundary = this.isTransacting > 0

    if (
      hasOuterBoundary &&
      (this.journal.length > 0 || this.nestedReplaySourceEvents)
    ) {
      throw new Error('Undo cannot join a non-empty transaction journal')
    }

    const sourceHistory = this.undoStack[this.undoStack.length - 1]

    if (!sourceHistory) {
      return
    }

    const sourceChanges = this.historyChanges(sourceHistory)
    const lastChanges = sourceChanges.map(({ event }) => event)
    let openedBoundary = false

    this.inUndo = true
    this.events.updateUndoRedoStatus(UNDO.UNDO)

    try {
      if (!hasOuterBoundary) {
        this.events.startTransaction()
        openedBoundary = true
      }

      this.ensureReplayTransactionId()

      this.nestedReplaySourceEvents = lastChanges
      this.nestedReplaySourceHistory = sourceHistory
      this.nestedReplayRestorationBatches = []
      this.prepareHistoryReplaySharedState(sourceHistory, 'inverse')
      const failures = this.replay(
        lastChanges,
        'inverse',
        'undo',
        this.nestedReplayRestorationBatches,
        this.historySharedReplay(sourceHistory, 'inverse'),
        sourceChanges.map(({ inverseEvents }) => inverseEvents)
      )

      if (failures.length > 0) {
        throw new TransactionRollbackError(failures)
      }

      if (!hasOuterBoundary) {
        this.events.endTransaction()
        openedBoundary = false
      }
    } catch (error) {
      const failure = toReplayFailure(error)

      if (hasOuterBoundary) {
        this.rollbackOnly = true
        this.rollbackFailure ??= failure
      } else if (openedBoundary) {
        this.events.endTransaction({ outcome: 'rollback', failure })
        openedBoundary = false
      }

      throw error
    } finally {
      this.events.updateUndoRedoStatus(UNDO.NONE)
      if (!hasOuterBoundary) {
        this.journal = []
        this.nextImmediateDeliveryJournalIndex = 0
        this.inUndo = false
      }
    }
  }

  redo() {
    if (this.enrollingHistoryGroup) {
      throw new Error('Cannot replay history inside a group member')
    }

    if (this.isTransacting > 0 && this.activeOrigin === 'remote') {
      throw new Error('Remote transaction cannot consume local redo history')
    }

    if (!this.redoStack.length) {
      return
    }

    const hasOuterBoundary = this.isTransacting > 0

    if (
      hasOuterBoundary &&
      (this.journal.length > 0 || this.nestedReplaySourceEvents)
    ) {
      throw new Error('Redo cannot join a non-empty transaction journal')
    }

    const sourceHistory = this.redoStack[this.redoStack.length - 1]

    if (!sourceHistory) {
      return
    }

    const sourceChanges = this.historyChanges(sourceHistory)
    const lastChanges = sourceChanges.map(({ event }) => event)
    let openedBoundary = false

    this.inRedo = true
    this.events.updateUndoRedoStatus(UNDO.REDO)

    try {
      if (!hasOuterBoundary) {
        this.events.startTransaction()
        openedBoundary = true
      }

      this.ensureReplayTransactionId()

      this.nestedReplaySourceEvents = lastChanges
      this.nestedReplaySourceHistory = sourceHistory
      this.nestedReplayRestorationBatches = []
      this.prepareHistoryReplaySharedState(sourceHistory, 'forward')
      const failures = this.replay(
        lastChanges,
        'forward',
        'redo',
        this.nestedReplayRestorationBatches,
        this.historySharedReplay(sourceHistory, 'forward')
      )

      if (failures.length > 0) {
        throw new TransactionRollbackError(failures)
      }

      if (!hasOuterBoundary) {
        this.events.endTransaction()
        openedBoundary = false
      }
    } catch (error) {
      const failure = toReplayFailure(error)

      if (hasOuterBoundary) {
        this.rollbackOnly = true
        this.rollbackFailure ??= failure
      } else if (openedBoundary) {
        this.events.endTransaction({ outcome: 'rollback', failure })
        openedBoundary = false
      }

      throw error
    } finally {
      this.events.updateUndoRedoStatus(UNDO.NONE)
      if (!hasOuterBoundary) {
        this.journal = []
        this.nextImmediateDeliveryJournalIndex = 0
        this.inRedo = false
      }
    }
  }

  isInUndo() {
    return this.inUndo
  }

  getUndoHistoryDepth(): number {
    return this.undoStack.length
  }

  isInRedo() {
    return this.inRedo
  }

  /** Full lifecycle reset; ordinary dispose/reset keep their legacy scope. */
  resetRuntime(): void {
    if (
      this.isTransacting !== 0 ||
      this.inUndo ||
      this.inRedo ||
      this.transactionSettlementDepth !== 0 ||
      this.emittingSharedPublications ||
      this.emittingTransactionStatuses ||
      this.sharedEvidenceNotificationDepth !== 0 ||
      this.applyingReplayEvent ||
      this.restoringNestedReplay
    ) {
      throw new Error(
        'Factory runtime cannot reset during active transaction or delivery settlement'
      )
    }

    this.dispose()
    this.replaceLatestHistoryStages.clear()
    this.preparedActionHistoryEntries = null
    this.pendingTransactionStatuses.length = 0
    this.inverters.clear()
    this.validators.clear()
  }

  dispose() {
    this.historyGroups = new WeakMap()
    this.enrollingHistoryGroup = undefined
    this.discardPendingImmediatePublication()
    this.pendingSharedPublications.length = 0
    this.unacknowledgedSharedPublications.length = 0
    this.publicationAcknowledgements.clear()
    this.transactionSettlementDepth = 0
    this.publicationSequence = 0
    this.journal = []
    this.nextImmediateDeliveryJournalIndex = 0
    this.undoStack = []
    this.redoStack = []
    this.isTransacting = 0
    this.inUndo = false
    this.inRedo = false
    this.applyingReplayEvent = false
    this.restoringNestedReplay = false
    this.nestedReplaySourceEvents = null
    this.nestedReplaySourceHistory = null
    this.nestedReplayRestorationBatches = []
    this.actionId = 0
    this.transactionId = 0
    this.currentTransactionId = 0
    this.currentArtifactId = ''
    this.activeOrigin = 'action'
    this.deliveryBatchSequence = 0
    this.currentSharedDeliveryBatches = []
    this.preparedSharedBatchRecords.clear()
    this.transactionEndDeliveryBatches = null
    this.transactionEndBatchesBySlice.clear()
    this.transactionEndRecordsBySlice.clear()
    this.pendingProgressivePublicationRecords.length = 0
    this.pendingProgressivePublicationWorkItemKeys.clear()
    this.pendingHistoryReplayPublicationBatches.length = 0
    this.pendingHistoryReplayPublicationWorkItemKeys.clear()
    this.historyReplaySharedState = undefined
    this.retainingHistoryReplaySharedEvidence = false
    this.activeDeliverySequence = undefined
    this.activeDeliverySliceByOrderedId.clear()
    this.activeDeliverySliceOrder.clear()
    this.activeDeliveryBoundaryBySliceId.clear()
    this.activeDeliveryOrderedIdOrder.clear()
    this.activeDeliverySequenceValidated = false
    this.nextDeliverySliceIndex = 0
    this.activeStagedDeliveryController = undefined
    this.activeDeliveryHandle = undefined
    this.activeDeliveryHandleToken = undefined
    this.sharedEvidenceNotificationDepth = 0
    this.rollbackOnly = false
    this.rollbackFailure = undefined
  }

  reset() {
    this.dispose()
  }
}

export default DataTransact
