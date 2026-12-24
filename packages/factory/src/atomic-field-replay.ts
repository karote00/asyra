import { EventTypes, type AllEvent } from '@asyra/reactive-events'
import type { UpdatePropertyChange } from '@asyra/utils'
import {
  stagedPublications,
  StagedFieldEntry,
  type TransactionJournalEntry,
  type TransactionPayload
} from './transaction-journal.js'
import type {
  SharedDelivery,
  SharedDeliveryBatch,
  SharedPublicationDelivery
} from './shared-delivery.js'
import {
  copyFieldValues,
  toSharedChannelPayload,
  type SharedOptionProjections
} from './shared-fields.js'

function swap(change: UpdatePropertyChange): UpdatePropertyChange {
  return { ...change, before: change.after, after: change.before }
}

// Prepare in occurrence order. No ID is consumed and nothing escapes until
// every record proves that it belongs to the single original publication.
export function prepareAtomicFieldReplay(
  entries: readonly TransactionJournalEntry[],
  origin: 'undo' | 'redo',
  transactionId: number,
  artifactId: string,
  nextBatchId: () => string
) {
  if (entries.length < 2) {
    return
  }

  const source = entries[0].shared?.records[0]?.batch

  if (
    !source ||
    source.sharedDelivery !== 'transaction-end' ||
    stagedPublications.get(source)?.length !== entries.length
  ) {
    return
  }

  const undo = origin === 'undo'
  const options = {
    undoable: false,
    rollbackable: true,
    sharedDelivery: source.sharedDelivery
  }
  const projections: SharedOptionProjections = new Map()
  const events: AllEvent[] = []
  const changes: TransactionPayload[] = []
  const forward: SharedPublicationDelivery<TransactionPayload>[] = []
  const recordIds: string[] = []

  for (let i = 0; i < entries.length; i++) {
    const index = undo ? entries.length - i - 1 : i
    const entry = entries[index]
    const record = entry.shared?.records[0]
    const change = (entry.event as { payload?: Partial<UpdatePropertyChange> })
      .payload

    if (
      !(entry instanceof StagedFieldEntry) ||
      !entry.options.undoable ||
      !record?.delivered ||
      record.change !== source.changes[index] ||
      record.batch !== source ||
      !change ||
      typeof change.key !== 'string' ||
      change.id !== entry.orderedIds[0] ||
      'layer' in change ||
      !('before' in change) ||
      !('after' in change)
    ) {
      return
    }

    const canonical = (entry.event as { payload: UpdatePropertyChange }).payload
    const shared = source.changes[index] as UpdatePropertyChange
    const replay = copyFieldValues(canonical)

    if (undo) {
      const after = replay.after

      replay.after = replay.before
      replay.before = after
    }

    const event = { type: entry.event.type, payload: replay } as AllEvent
    const channelSource = shared === canonical ? replay : shared
    const payload = toSharedChannelPayload(
      undo && shared !== canonical ? swap(shared) : channelSource,
      options,
      projections
    )
    const recordId = `${transactionId}:history:${entry.transactionId}:${entry.index}:record:0:0`

    recordIds.push(recordId)
    events.push(event)
    changes.push(payload)
    forward.push({
      deliveryId: recordId + ':forward',
      eventName: event.type,
      orderedIds: entry.orderedIds,
      payload
    })
  }

  let deliveries: SharedDelivery[] | undefined
  let records: SharedDeliveryBatch['records'] | undefined
  const batchId = nextBatchId()
  const batch: SharedDeliveryBatch = {
    batchId,
    transactionId,
    origin,
    artifactId,
    sharedDelivery: source.sharedDelivery,
    sliceId: undo ? source.sliceId + ':inverse' : source.sliceId,
    channel: source.channel,
    compensationBatchId: batchId + ':compensation',
    kind: 'forward',
    changes,

    get records() {
      return (records ??= forward.map(
        ({ deliveryId, orderedIds, payload }, occurrence) => ({
          recordId: recordIds[occurrence],
          deliveryId,
          orderedIds,
          payload,
          occurrence,
          inverseEvents: [
            {
              type: EventTypes.UPDATE_PROPERTY,
              payload: swap(payload as UpdatePropertyChange)
            } as AllEvent
          ]
        })
      ))
    },

    get deliveries() {
      return (deliveries ??= batch.records.map((record) => ({
        deliveryId: record.deliveryId,
        artifactId,
        batchId,
        transactionId,
        origin,
        kind: 'forward',
        channel: source.channel,
        eventName: EventTypes.UPDATE_PROPERTY,
        payload: record.payload,
        recordId: record.recordId,
        record,
        sharedDelivery: source.sharedDelivery,
        compensationDeliveryIds: [record.deliveryId + ':compensation:0']
      })))
    }
  }

  stagedPublications.set(batch, forward)

  return { batch, events }
}
