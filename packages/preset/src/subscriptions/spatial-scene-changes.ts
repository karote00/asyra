import {
  EventTypes,
  type AllEvent,
  type SceneTreeChangedEvent,
  type UpdateComputedDataEvent,
  type UpdateComputedDataBatchEvent,
  type UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'
import {
  SCENE_TREE_ACTIONS as Actions,
  type SceneTreeChange
} from '@asyra/utils'

const isComputed = (change: SceneTreeChange): boolean =>
  change.action === Actions.UPDATE_ELEMENT_COMPUTED_DATA ||
  change.action === Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH ||
  change.action === Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH

/** Adapt public event shapes; canonical detail already has the required envelope. */
export function spatialSceneChanges(
  events: readonly AllEvent[],
  projectionOwner: symbol
): SceneTreeChange[] {
  const changes: SceneTreeChange[] = []

  for (const event of events) {
    if (event.type === EventTypes.SCENE_TREE_CHANGED) {
      const payload = (event as SceneTreeChangedEvent).payload

      if (payload.projectionOwner === projectionOwner) {
        for (const change of payload.changes) {
          if (!isComputed(change)) {
            changes.push(change)
          }
        }
      }

      continue
    }

    if (
      event.type !== EventTypes.UPDATE_COMPUTED_DATA &&
      event.type !== EventTypes.UPDATE_COMPUTED_DATA_PATCH
    ) {
      continue
    }

    if (
      'projectionOwner' in event &&
      event.projectionOwner !== undefined &&
      event.projectionOwner !== projectionOwner
    ) {
      continue
    }

    const { payload, options } = event as
      | UpdateComputedDataEvent
      | UpdateComputedDataBatchEvent
      | UpdateComputedDataPatchEvent
    const patch = 'patch' in payload
    const batch = 'changes' in payload

    if (
      !patch &&
      (batch
        ? payload.changes.some(({ owner }) => owner !== 'computed')
        : payload.owner !== 'computed')
    ) {
      continue
    }

    let action = Actions.UPDATE_ELEMENT_COMPUTED_DATA

    if (patch) {
      action = Actions.UPDATE_ELEMENT_COMPUTED_DATA_PATCH
    } else if (batch) {
      action = Actions.UPDATE_ELEMENT_COMPUTED_DATA_BATCH
    }

    const eventName = patch
      ? EventTypes.UPDATE_COMPUTED_DATA_PATCH
      : EventTypes.UPDATE_COMPUTED_DATA

    if (
      'action' in payload &&
      payload.action === action &&
      'eventName' in payload &&
      payload.eventName === eventName
    ) {
      const change = payload as SceneTreeChange

      changes.push(
        options && change.options !== options ? { ...change, options } : change
      )
    } else if (patch) {
      changes.push({
        ...(options && { options }),
        action,
        eventName,
        id: payload.id,
        patch: payload.patch
      } as SceneTreeChange)
    } else if (batch) {
      changes.push({
        ...(options && { options }),
        action,
        eventName,
        id: payload.id,
        changes: payload.changes
      } as SceneTreeChange)
    } else {
      changes.push({
        ...(options && { options }),
        action,
        eventName,
        id: payload.id,
        owner: payload.owner,
        key: payload.key,
        before: payload.before,
        after: payload.after
      } as SceneTreeChange)
    }
  }

  return changes
}

interface ProjectionSource {
  readonly projectionOwner: symbol
}
interface SpatialReaders {
  order: Set<symbol>
  batches: WeakMap<readonly AllEvent[], SceneTreeChange[]>
}

const readers = new WeakMap<ProjectionSource, SpatialReaders>()

/** Keep the bus registrations independent. The first active reader starts a
 * fresh result on every dispatch, including re-publication of the same array. */
export function createSpatialSceneReader(source: ProjectionSource) {
  const group: SpatialReaders = readers.get(source) ?? {
    order: new Set(),
    batches: new WeakMap()
  }
  const reader = Symbol()

  readers.set(source, group)
  group.order.add(reader)

  return {
    read(events: readonly AllEvent[]) {
      if (group.order.size === 1) {
        return spatialSceneChanges(events, source.projectionOwner)
      }

      if (group.order.values().next().value !== reader) {
        const batch = group.batches.get(events)

        if (batch) {
          return batch
        }
      }

      const changes = spatialSceneChanges(events, source.projectionOwner)

      group.batches.set(events, changes)

      return changes
    },

    unsubscribe() {
      if (group.order.delete(reader) && !group.order.size) {
        readers.delete(source)
      }
    }
  }
}
