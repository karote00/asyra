import { EventTypes, type AllEvent } from '@asyra/reactive-events'

const hasMatchingField = (fields: unknown, keys: ReadonlySet<string>) =>
  typeof fields === 'object' &&
  fields !== null &&
  Object.keys(fields).some((key) => keys.has(key))

// Most committed computed events only carry movement. Test dependencies
// directly without materializing key arrays for every row of every frame.
export const readVectorChangeId = (
  event: AllEvent,
  keys: ReadonlySet<string>
): string | undefined => {
  if (
    (event.type !== EventTypes.UPDATE_COMPUTED_DATA &&
      event.type !== EventTypes.UPDATE_COMPUTED_DATA_PATCH) ||
    !('payload' in event) ||
    typeof event.payload !== 'object' ||
    event.payload === null
  ) {
    return
  }

  const payload = event.payload as unknown as Record<string, unknown>

  if (typeof payload.key === 'string') {
    if (!keys.has(payload.key)) {
      return
    }
  } else if (Array.isArray(payload.changes)) {
    let matched = false

    for (const change of payload.changes) {
      if (change && keys.has(change.key)) {
        matched = true
        break
      }
    }

    if (!matched) {
      return
    }
  } else {
    const patch = payload.patch as Record<string, unknown> | undefined

    if (
      !hasMatchingField(patch?.values, keys) &&
      !hasMatchingField(patch?.records, keys)
    ) {
      return
    }
  }

  const id = payload.id

  return typeof id === 'string' ? id : undefined
}
