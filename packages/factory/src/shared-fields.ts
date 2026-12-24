import {
  EventTypes,
  type AllEvent,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import {
  StagedFieldEntry,
  type EffectiveMutationOptions,
  type JournalSharedRecord,
  type TransactionPayload
} from './transaction-journal.js'

import { cloneValue } from './value-clone.js'

type TransactionPayloadOptions = NonNullable<TransactionPayload['options']>
export type SharedOptionProjections = Map<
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

export const toSharedChannelPayload = (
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

export function copyFieldValues<T extends { before: unknown; after: unknown }>(
  field: T
): T {
  const copy = { ...field }
  let seen: WeakMap<object, unknown> | undefined

  for (const name in copy) {
    const value = copy[name]

    if (value !== null && typeof value === 'object') {
      seen ??= new WeakMap()
      copy[name] = cloneValue(value, seen)
    }
  }

  return copy
}

// Only the built-in, single-record swap is fully described by its two
// values. Other event shapes still require ordinary admission and inversion.
export function prepareReversibleFields(
  events: readonly UpdateTransactionEvent[],
  key: string | undefined,
  projections: SharedOptionProjections,
  firstIndex: number,
  transactionId: number,
  inverters: ReadonlyMap<string, unknown>
): { entries: StagedFieldEntry[]; channel: string } | undefined {
  const options = events[0]?.options

  if (
    events.length < 2 ||
    !options?.shared ||
    options.undoable === false ||
    options.rollbackable === false ||
    (key
      ? options.sharedDelivery !== 'immediate' ||
        options.history?.mode !== 'replace-latest' ||
        options.history.key !== key
      : (options.sharedDelivery ?? 'transaction-end') !== 'transaction-end' ||
        options.history !== undefined ||
        events[0].historyCandidate !== undefined) ||
    events[0].eventName !== EventTypes.UPDATE_PROPERTY ||
    inverters.has(EventTypes.UPDATE_PROPERTY)
  ) {
    return
  }

  const policy: EffectiveMutationOptions = {
    undoable: true,
    rollbackable: true,
    shared: options.shared,
    sharedDelivery: options.sharedDelivery ?? 'transaction-end',
    history: options.history
  }
  const entries: StagedFieldEntry[] = []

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

    // A reversible field owns both directions. Detach its input once before
    // building the lazy forward and inverse evidence from that same value.
    const orderedIds = [evidence.orderedIds[0]]
    const owned = copyFieldValues(payload)
    const change = toSharedChannelPayload(owned, options, projections)
    const entry = new StagedFieldEntry(
      firstIndex + i,
      { type: EventTypes.UPDATE_PROPERTY, payload: owned } as AllEvent,
      orderedIds,
      policy,
      'action',
      transactionId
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
    entries.push(entry)
  }

  return { entries, channel: options.shared }
}
