import {
  acknowledgeTransactionReplayApplied,
  EventTypes,
  getTransactionReplayMode,
  subscribeToSynchronousEvent,
  subscribeToSynchronousEventBatch,
  updateTransactionBatch,
  type AllEvent,
  subscribeToEndTransaction,
  type AddPropertyEvent,
  type RemovePropertyEvent,
  type UpdatePropertyEvent
} from '@asyra/reactive-events'
import type {
  PropertyComponentInstanceDataTypes,
  PropertyComponentInstanceTypes
} from '@asyra/utils'
import propsManager from './props-manager.js'

interface UpdatePropertyChangePayload {
  id: string
  key: keyof PropertyComponentInstanceDataTypes
  after: PropertyComponentInstanceDataTypes[keyof PropertyComponentInstanceDataTypes]
}

const isUpdatePropertyChangePayload = (
  payload: unknown
): payload is UpdatePropertyChangePayload =>
  typeof payload === 'object' &&
  payload !== null &&
  'id' in payload &&
  typeof payload.id === 'string' &&
  'key' in payload &&
  typeof payload.key === 'string' &&
  'after' in payload

function settlePropertyReplay() {
  const changes = propsManager.prepareTransactionEvents()

  propsManager.cleanChanges()
  if (changes.length) {
    const restoration: AllEvent[] = []

    for (let i = changes.length - 1; i >= 0; i--) {
      const { payload } = changes[i]

      if (!('before' in payload && 'after' in payload)) {
        throw new Error('Unexpected structural change during field replay')
      }

      restoration.push({
        type: EventTypes.UPDATE_PROPERTY,
        payload: {
          ...payload,
          before: payload.after,
          after: payload.before
        }
      } as AllEvent)
    }

    acknowledgeTransactionReplayApplied(restoration)
    updateTransactionBatch(changes, propsManager)
  }

  return changes.length > 0
}

export const initPropXSubscribes = () => {
  subscribeToSynchronousEvent<AddPropertyEvent>(
    EventTypes.ADD_PROPERTY,
    ({ payload, options }) => {
      const replayMode = getTransactionReplayMode()

      if (payload.data.length === 0) {
        propsManager.commitChanges(options)

        return false
      }

      if (replayMode === null) {
        const preparedCreationBatch =
          propsManager.preflightNormalizedPropertyCreationBatch(
            payload.data,
            payload.data.map(({ id }) => id)
          )
        const creationBatch = propsManager.runInPropertyCreationBatch(() =>
          propsManager.applyPropertyCreationBatch(preparedCreationBatch)
        )

        try {
          acknowledgeTransactionReplayApplied()
          propsManager.commitChanges(options)
          creationBatch.complete()

          return true
        } catch (error) {
          creationBatch.rollback()
          throw error
        }
      }

      const previousProperties: (PropertyComponentInstanceTypes | undefined)[] =
        payload.data.map(({ id }) =>
          typeof id === 'string' ? propsManager.getPropertyById(id) : undefined
        )
      const propComponents = payload.data.map((propData) => {
        let newProperty = propsManager.getRestoreComponentById(
          propData.id as string
        )

        if (newProperty) {
          propsManager.addChangeForAddProperty(newProperty)
        } else {
          newProperty = propsManager.createProperty(propData)
        }

        return newProperty
      })

      propsManager.addProperty(propComponents)
      const applied = propComponents.some(
        (property, index) => property !== previousProperties[index]
      )

      if (applied) {
        acknowledgeTransactionReplayApplied()
      }

      propsManager.commitChanges(options)

      return applied
    }
  )

  subscribeToSynchronousEvent<RemovePropertyEvent>(
    EventTypes.REMOVE_PROPERTY,
    ({ payload, options }) => {
      const removedPropertyIds = payload.data.map(
        (propertyData) => propertyData.id as string
      )
      const applied = removedPropertyIds.some((id) =>
        propsManager.getPropertyById(id)
      )

      propsManager.removeProperty(removedPropertyIds, options)
      if (applied) {
        acknowledgeTransactionReplayApplied()
      }

      propsManager.commitChanges(options)

      return applied
    }
  )

  subscribeToSynchronousEventBatch<UpdatePropertyEvent>(
    EventTypes.UPDATE_PROPERTY,
    (events) => {
      if (!getTransactionReplayMode() || propsManager.changes.length) {
        throw new Error('Property replay requires a clean owner')
      }

      let applied = false

      // Run the registered setters in occurrence order. A setter can report
      // a write before throwing. Only completed writes belong to restoration.
      try {
        for (const { payload, options } of events) {
          if (!isUpdatePropertyChangePayload(payload) || 'layer' in payload) {
            throw new Error('Expected a field replay')
          }

          propsManager.updatePropertyById(
            payload.id,
            payload.key,
            payload.after,
            options
          )
        }
      } finally {
        applied = settlePropertyReplay()
      }

      return applied
    },
    'atomic'
  )

  subscribeToSynchronousEvent<UpdatePropertyEvent>(
    EventTypes.UPDATE_PROPERTY,
    ({ payload, options }) => {
      if (!isUpdatePropertyChangePayload(payload)) {
        return false
      }

      if ('layer' in payload) {
        const result = propsManager.applyPreparedPropertyMutationBatch(
          propsManager.preparePropertyMutationBatch({
            operations: [
              {
                kind: 'layers',
                propertyId: payload.id,
                changes: [
                  {
                    layer: payload.layer,
                    key: payload.key,
                    state: payload.after
                  }
                ]
              }
            ],
            options
          })
        )

        return result.evidence.length > 0
      }

      const previousChangeCount = propsManager.changes.length

      propsManager.updatePropertyById(
        payload.id,
        payload.key,
        payload.after,
        options
      )
      const applied = propsManager.changes.length > previousChangeCount

      propsManager.commitChanges(options)

      return applied
    }
  )

  // Property updates can be tracked via scene-tree transaction commits.
  // Ensure stale pending props changes never leak across action boundaries.
  subscribeToEndTransaction(() => {
    propsManager.cleanChanges()
  })
}
