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

    const payload = (
      event as
        | UpdateComputedDataEvent
        | UpdateComputedDataBatchEvent
        | UpdateComputedDataPatchEvent
    ).payload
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
      changes.push(payload as SceneTreeChange)
    } else if (patch) {
      changes.push({
        action,
        eventName,
        id: payload.id,
        patch: payload.patch
      } as SceneTreeChange)
    } else if (batch) {
      changes.push({
        action,
        eventName,
        id: payload.id,
        changes: payload.changes
      } as SceneTreeChange)
    } else {
      changes.push({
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
