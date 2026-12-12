import { SpatialFieldKeys } from '@asyra/preset/spatial'
import {
  EventTypes,
  subscribeToAppliedEventBatches,
  type UpdateComputedDataEvent,
  type UpdateComputedDataBatchEvent
} from '@asyra/reactive-events'

/** Observe the same event stream as the consumers, without intercepting their calls. */
export async function moveAndObserve(point: {
  x: number
  y: number
  ids: string[]
}) {
  const { core, model, actions } = window.modelStudio
  const builds = model.preparation.builds
  const eventsByBatch: Record<string, number>[] = []
  const deliveries = new Map<string, unknown>()
  let positionChanges = 0
  let unexpected = 0

  const subscription = subscribeToAppliedEventBatches((events) => {
    const counts: Record<string, number> = {}

    for (const event of events) {
      counts[event.type] = (counts[event.type] ?? 0) + 1
      if (event.type === EventTypes.UPDATE_COMPUTED_DATA_PATCH) {
        unexpected++
      }

      if (event.type !== EventTypes.UPDATE_COMPUTED_DATA) {
        continue
      }

      const { payload } = event as
        UpdateComputedDataEvent | UpdateComputedDataBatchEvent

      for (const field of 'changes' in payload ? payload.changes : [payload]) {
        if (field.owner !== 'computed' || field.key !== 'position') {
          unexpected++
          continue
        }

        deliveries.set(payload.id, field.after)
        positionChanges++
      }
    }

    eventsByBatch.push(counts)
  })
  let release: (() => void) | undefined

  try {
    const frame = new Promise<void>((resolve) => {
      release = core.subscribeToFrameComplete(() => resolve())
    })

    await actions.updateGesture({ x: point.x + 25, y: point.y + 12 })
    await frame
  } finally {
    release?.()
    subscription.unsubscribe()
  }

  // The caller collects coverage before reading back render state.
  return () => {
    const { render } = core.getPresetDependencies()
    let retained = 0
    let rendered = 0

    for (const id of point.ids) {
      const position = deliveries.get(id)

      if (!position) {
        continue
      }

      if (model.rows.get(id)?.member.position === position) {
        retained++
      }

      const mesh = render.getElementById(id)?.children[0]

      if (mesh?.getEngineProperties()[SpatialFieldKeys.position] === position) {
        rendered++
      }
    }

    return {
      eventsByBatch,
      positionChanges,
      unexpected,
      distinct: deliveries.size,
      builds: model.preparation.builds - builds,
      retained,
      rendered
    }
  }
}
