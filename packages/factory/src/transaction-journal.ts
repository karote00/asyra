import type { AllEvent, UpdateTransactionEvent } from '@asyra/reactive-events'
import type {
  PropsChange,
  SceneTreeChange,
  ElementSelectionChange,
  ReplaceLatestHistoryOptions,
  SharedDeliveryMode
} from '@asyra/utils'
import type { FactoryMutationSharedRecordEvidence } from './mutation-batch.js'
import type {
  SharedDelivery,
  SharedDeliveryBatch,
  SharedPublicationDelivery
} from './shared-delivery.js'

export type TransactionPayload =
  PropsChange | SceneTreeChange | ElementSelectionChange
export interface EffectiveMutationOptions {
  undoable: boolean
  rollbackable: boolean
  shared?: string
  sharedDelivery: SharedDeliveryMode
  history?: ReplaceLatestHistoryOptions
}

export interface JournalSharedRecord {
  occurrence: number
  orderedIds: readonly string[]
  change: TransactionPayload
  delivered: boolean
  publicationId?: string
  batch?: SharedDeliveryBatch
  delivery?: SharedDelivery
  inverseEvents?: readonly AllEvent[]
  evidence?: FactoryMutationSharedRecordEvidence
}

interface JournalSharedChange {
  name: string
  change: TransactionPayload
  orderedIds: readonly string[]
  records: JournalSharedRecord[]
  recordInversesPrepared: boolean
  inverseEvents?: readonly AllEvent[]
}

export interface TransactionJournalEntry {
  /** Original public batch on its first journal entry, released at settlement. */
  appliedBatch?: readonly UpdateTransactionEvent[]
  index: number
  event: AllEvent
  orderedIds: readonly string[]
  options: EffectiveMutationOptions
  historyStaged: boolean
  source: 'action' | 'replay'
  inverseEvents?: readonly AllEvent[]
  shared?: JournalSharedChange
}
export interface JournalSharedRecordRef {
  entry: TransactionJournalEntry
  record: JournalSharedRecord
}
// Forward publication needs only the ordered wire fields. Consumers asking
// for the full evidence still see one stable batch, including after settlement.
export const stagedPublications = new WeakMap<
  SharedDeliveryBatch,
  readonly SharedPublicationDelivery[]
>()

export class StagedFieldEntry implements TransactionJournalEntry {
  historyStaged = false

  shared?: JournalSharedChange

  canonical?: AllEvent[]

  constructor(
    readonly index: number,
    readonly event: AllEvent,
    readonly orderedIds: readonly string[],
    public options: EffectiveMutationOptions,
    readonly source: TransactionJournalEntry['source'],
    readonly transactionId: number
  ) {}

  get inverseEvents() {
    if (!this.canonical) {
      expandFieldInverse(this)
    }

    return this.canonical
  }
}

export function expandFieldInverse(
  entry: TransactionJournalEntry
): FactoryMutationSharedRecordEvidence {
  if (!(entry instanceof StagedFieldEntry) || !entry.shared) {
    throw new Error('Expected an admitted reversible shared field')
  }

  const shared = entry.shared
  const transactionId = entry.transactionId
  const record = shared.records[0]

  if (record.evidence) {
    return record.evidence
  }

  const swap = (source: unknown) => {
    const payload = source as { before: unknown; after: unknown }

    return [
      {
        type: entry.event.type,
        payload: { ...payload, before: payload.after, after: payload.before }
      } as AllEvent
    ]
  }

  const payload = (entry.event as { payload: unknown }).payload

  entry.canonical = swap(payload)
  const inverseEvents =
    record.change === payload ? entry.canonical : swap(record.change)

  shared.inverseEvents = inverseEvents
  record.inverseEvents = inverseEvents
  const prefix = transactionId + ':' + entry.index

  return (record.evidence = {
    recordId: prefix + ':record:0',
    deliveryId: prefix + ':forward',
    occurrence: 0,
    orderedIds: record.orderedIds,
    payload: record.change,
    inverseEvents
  })
}

export function createStagedFieldBatch(
  group: JournalSharedRecordRef[],
  identity: Omit<SharedDeliveryBatch, 'deliveries' | 'records' | 'changes'>
): SharedDeliveryBatch {
  const forward: SharedPublicationDelivery[] = []
  const changes: TransactionPayload[] = []
  let records: FactoryMutationSharedRecordEvidence[] | undefined
  let deliveries: SharedDelivery[] | undefined
  const batch: SharedDeliveryBatch = {
    ...identity,

    get records() {
      return (records ??= group.map(({ entry }) => expandFieldInverse(entry)))
    },

    get deliveries() {
      return (deliveries ??= group.map(({ entry, record }, index) => {
        const evidence = batch.records[index]
        const delivery: SharedDelivery = {
          deliveryId: evidence.deliveryId,
          artifactId: identity.artifactId,
          batchId: identity.batchId,
          transactionId: identity.transactionId,
          origin: identity.origin,
          kind: 'forward',
          channel: identity.channel,
          eventName: entry.event.type,
          payload: record.change,
          recordId: evidence.recordId,
          record: evidence,
          sharedDelivery: identity.sharedDelivery,
          compensationDeliveryIds: [
            identity.transactionId + ':' + entry.index + ':compensation:0'
          ]
        }

        record.delivery = delivery

        return delivery
      }))
    },

    changes
  }

  for (const { entry, record } of group) {
    record.batch = batch
    changes.push(record.change)
    forward.push({
      deliveryId: identity.transactionId + ':' + entry.index + ':forward',
      eventName: entry.event.type,
      orderedIds: record.orderedIds,
      payload: record.change
    })
  }

  stagedPublications.set(batch, forward)

  return batch
}
