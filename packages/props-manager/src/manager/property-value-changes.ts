import {
  arePropertyValuesEqual,
  isRecord,
  PROPS_ACTIONS,
  SharedDataChannelNames,
  type PropertyFieldSchema,
  type PropertyComponentInstanceTypes,
  type UpdatePropertyChange
} from '@asyra/utils'
import {
  EventTypes,
  TransactionEventTypes,
  updateTransactionBatch,
  type UpdateTransactionEvent
} from '@asyra/reactive-events'
import {
  getPropertyComponent,
  getPropertyComponentCanonicalChildRelation,
  getPropertyComponentRegistrationRevision
} from '../registries/property-component.js'
import {
  getPropertySchema,
  getPropertySchemaRegistrationRevision
} from '../registries/property-schema.js'
import { isRuntimePropertyFieldValueValid } from '../registries/property-value-kind.js'
import type {
  PropsManager,
  PropertyMutationBatchRequest,
  PreparedPropertyMutationBatch,
  PropertyMutationBatchResult,
  PropertyValuesMutation
} from './props-manager.js'

interface ValueTypeContract {
  Constructor: ReturnType<typeof getPropertyComponent>
  fields: ReadonlyMap<string, PropertyFieldSchema>
  relation: ReturnType<typeof getPropertyComponentCanonicalChildRelation>
  registration: number
  schemaRegistration: number
}

const historyKeysByProperty = new WeakMap<
  object,
  { id: string; fields: Map<string, string> }
>()

const fieldHistoryKey = (instance: object, change: UpdatePropertyChange) => {
  let owner = historyKeysByProperty.get(instance)

  if (!owner || owner.id !== change.id) {
    owner = { id: change.id, fields: new Map() }
    historyKeysByProperty.set(instance, owner)
  }

  let key = owner.fields.get(change.key)

  if (key === undefined) {
    key = JSON.stringify([change.eventName, change.id, null, change.key])
    owner.fields.set(change.key, key)
  }

  return key
}

/** Ordinary field changes retain values; structural graph operations have their own owner. */
export function preparePropertyValueChanges(
  manager: PropsManager,
  request: PropertyMutationBatchRequest,
  admitted?: readonly PropertyComponentInstanceTypes[],
  admittedRevision?: number
) {
  const contracts = new Map<string, ValueTypeContract>()

  const contractFor = (type: string): ValueTypeContract => {
    const existing = contracts.get(type)

    if (existing) {
      return existing
    }

    const fields = new Map<string, PropertyFieldSchema>()

    for (const field of getPropertySchema(type)?.fields ?? []) {
      if (!fields.has(field.key)) {
        fields.set(field.key, field)
      }
    }

    const contract = {
      Constructor: getPropertyComponent(type),
      fields,
      relation: getPropertyComponentCanonicalChildRelation(type),
      registration: getPropertyComponentRegistrationRevision(type),
      schemaRegistration: getPropertySchemaRegistrationRevision(type)
    }

    contracts.set(type, contract)

    return contract
  }

  const components: ReturnType<PropsManager['getPropertyById']>[] = []

  if (
    !request.operations.every((operation, index) => {
      if (operation.kind !== 'values') {
        return false
      }

      const component = admitted
        ? admitted[index]
        : manager.getPropertyById(operation.propertyId)

      if (!admitted) {
        components.push(component)
      }

      const relation = component && contractFor(component.get('type')).relation

      return (
        !relation ||
        !Object.prototype.hasOwnProperty.call(operation.values, relation.key)
      )
    })
  ) {
    return
  }

  const ids = new Set<string>()
  const changes: UpdatePropertyChange[] = []
  const fields: UpdatePropertyChange[] = []
  const writes: Record<string, unknown>[] = []
  const groups: {
    instance: PropertyComponentInstanceTypes
    data: Record<string, unknown>
    end: number
    ownerIndex: number
  }[] = []
  const operations = request.operations as readonly PropertyValuesMutation[]

  for (let index = 0; index < operations.length; index++) {
    const operation = operations[index]
    const { propertyId, values } = operation

    if (
      typeof propertyId !== 'string' ||
      !propertyId ||
      ids.has(propertyId) ||
      !isRecord(values)
    ) {
      throw new Error(
        '[PropsManager] Invalid or duplicate property value target'
      )
    }

    ids.add(propertyId)
    const instance = (admitted ?? components)[index]

    if (!instance) {
      throw new Error(`[PropsManager] Missing active property "${propertyId}"`)
    }

    const data = (instance as unknown as { data: Record<string, unknown> }).data
    const type = instance.get('type')
    const contract = contractFor(type)
    const { Constructor } = contract

    if (
      !Constructor ||
      !(instance instanceof Constructor) ||
      data.inheritance
    ) {
      throw new Error('[PropsManager] Invalid or inherited value target')
    }

    if (
      'owner' in operation ||
      'ownerElementId' in operation ||
      'ownerPropertyName' in operation
    ) {
      throw new Error(
        '[PropsManager] Property-source mutation cannot accept an initiating owner'
      )
    }

    const start = fields.length

    for (const key of Object.keys(values)) {
      const after = values[key]
      const field = contract.fields.get(key)

      if (
        ['id', 'type', 'inheritance', 'sharedSource'].includes(key) ||
        (!Object.prototype.hasOwnProperty.call(data, key) && !field) ||
        (field && !isRuntimePropertyFieldValueValid(field, after))
      ) {
        throw new Error(
          `[PropsManager] Invalid runtime property field "${propertyId}.${key}"`
        )
      }

      const before = data[key]
      const change = {
        action: PROPS_ACTIONS.UPDATE_PROPERTY,
        eventName: EventTypes.UPDATE_PROPERTY,
        id: propertyId,
        key,
        before,
        after
      } as UpdatePropertyChange

      const changed = !arePropertyValuesEqual(before, after)

      if (changed) {
        changes.push(change)
        writes.push(data)
      }

      fields.push(change)
    }

    if (fields.length !== start) {
      groups.push({ instance, data, end: fields.length, ownerIndex: index })
    }
  }

  const orderedPropertyIds = [...ids]
  const prepared: PreparedPropertyMutationBatch = {
    kind: 'prepared-property-mutation-batch',
    owners: orderedPropertyIds.map((id) => ({
      orderedId: id,
      rootPropertyIds: [id]
    })),
    ownerRelations: [],
    orderedPropertyIds
  }
  const options = {
    ...request.options,
    shared: request.options?.shared ?? SharedDataChannelNames.PROPS
  }

  const historyOptions =
    changes.length && options.history?.mode === 'replace-latest'
      ? options.history
      : undefined
  const events: UpdateTransactionEvent[] = []
  const historyEvents: UpdateTransactionEvent[] = []
  const eventKeys: string[] = []

  // Changes are ordered by owner. Only the canonical event and its values
  // vary between aliases. Their ordered target evidence is identical.
  let cursor = 0

  for (const { instance, end, ownerIndex } of groups) {
    const canonicalEvidence = {
      orderedIds: prepared.owners[ownerIndex].rootPropertyIds
    }

    for (; cursor < end; cursor++) {
      const change = fields[cursor]
      const changed = changes[events.length] === change

      if (!changed && !historyOptions) {
        continue
      }

      const accepted: UpdateTransactionEvent = {
        type: TransactionEventTypes.UPDATE_TRANSACTION,
        eventName: change.eventName,
        payload: change,
        options,
        canonicalEvidence
      }

      if (changed) {
        events.push(accepted)
      }

      if (historyOptions) {
        historyEvents.push(accepted)
        eventKeys.push(fieldHistoryKey(instance, change))
      }
    }
  }

  if (historyOptions) {
    // Keep the candidate outside its own evidence; both reference accepted values.
    events[0] = {
      ...events[0],
      historyCandidate: {
        key: historyOptions.key,
        events: historyEvents,
        eventKeys
      }
    }
  }

  return {
    prepared,

    apply(): PropertyMutationBatchResult {
      for (const [type, contract] of contracts) {
        if (
          getPropertyComponentRegistrationRevision(type) !==
            contract.registration ||
          getPropertySchemaRegistrationRevision(type) !==
            contract.schemaRegistration
        ) {
          throw new Error(
            `[PropsManager] Property registration changed for "${type}"`
          )
        }
      }

      // Membership covers identity only. Values and registration can change
      // without replacing a component and still require their own checks.
      const stable =
        admittedRevision !== undefined &&
        manager.activeMembershipRevision === admittedRevision
      let first = 0

      for (const { instance, data, end } of groups) {
        if (!stable && manager.getPropertyById(fields[first].id) !== instance) {
          throw new Error(
            '[PropsManager] Property mutation prepared no longer matches active state'
          )
        }

        for (; first < end; first++) {
          const change = fields[first]

          if (!arePropertyValuesEqual(data[change.key], change.before)) {
            throw new Error(
              '[PropsManager] Property mutation prepared no longer matches active state'
            )
          }
        }
      }

      let applied = 0

      try {
        for (; applied < changes.length; applied++) {
          const change = changes[applied]

          writes[applied][change.key] = change.after
        }

        updateTransactionBatch(events, manager)
      } catch (error) {
        if (
          applied < changes.length ||
          !(isRecord(error) && error.batchAccepted === true)
        ) {
          // A setter can fail after changing the field, before the loop advances.
          const last = Math.min(applied, changes.length - 1)

          for (let index = last; index >= 0; index--) {
            const change = changes[index],
              data = writes[index]

            if (!Object.is(data[change.key], change.before)) {
              data[change.key] = change.before
            }
          }
        }

        throw error
      }

      return {
        owners: prepared.owners,
        ownerRelations: prepared.ownerRelations,
        orderedPropertyIds,
        evidence: changes
      }
    }
  }
}
