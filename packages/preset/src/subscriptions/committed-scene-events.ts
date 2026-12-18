import {
  EventTypes,
  type AllEvent,
  type UpdateComputedDataEvent,
  type UpdateComputedDataBatchEvent,
  type UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'

export const toLocalComputedProjectionEvent = (
  event: AllEvent
):
  | UpdateComputedDataEvent
  | UpdateComputedDataBatchEvent
  | UpdateComputedDataPatchEvent
  | undefined => {
  if (
    event.type !== EventTypes.UPDATE_COMPUTED_DATA &&
    event.type !== EventTypes.UPDATE_COMPUTED_DATA_PATCH
  ) {
    return
  }

  return event as
    | UpdateComputedDataEvent
    | UpdateComputedDataBatchEvent
    | UpdateComputedDataPatchEvent
}

// Live projections already consumed gesture fields. Only list dependencies,
// structure and replay still need UI delivery at commit.
export function committedSceneEvents(
  events: readonly AllEvent[],
  replayFields: WeakSet<AllEvent> | undefined,
  isElementListKey: (key: string) => boolean
) {
  const remaining: AllEvent[] = []
  // Reuse only negative decisions within this batch. A changed column, even
  // in a shorter or reordered row, must be checked before it can be skipped.
  const nonListKeys: string[] = []

  for (const event of events) {
    const computed = toLocalComputedProjectionEvent(event)

    if (!computed || replayFields?.delete(event)) {
      remaining.push(event)
      continue
    }

    const { payload } = computed

    if ('changes' in payload) {
      let index = 0

      for (const { key } of payload.changes) {
        if (nonListKeys[index] !== key) {
          if (isElementListKey(key)) {
            remaining.push(event)
            break
          }

          nonListKeys[index] = key
        }

        index++
      }
    } else if (
      'patch' in payload
        ? Object.keys(payload.patch.values ?? {}).some(isElementListKey)
        : isElementListKey(payload.key)
    ) {
      remaining.push(event)
    }
  }

  return remaining
}
