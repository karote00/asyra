import { SpatialCoordinateKeys } from '@asyra/preset/spatial'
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
  const deliveries = new Map<string, Map<string, number>>()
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
        if (
          field.owner !== 'computed' ||
          (field.key !== 'x' && field.key !== 'y' && field.key !== 'z') ||
          typeof field.after !== 'number' ||
          field.after === field.before
        ) {
          unexpected++
          continue
        }

        let axes = deliveries.get(payload.id)

        if (!axes) {
          axes = new Map()
          deliveries.set(payload.id, axes)
        }

        if (axes.has(field.key)) {
          unexpected++
        }

        axes.set(field.key, field.after)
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
      const axes = deliveries.get(id)
      const keys = ['x', 'y', 'z'] as const

      if (axes?.size !== keys.length) {
        continue
      }

      const position = model.rows.get(id)?.member.position

      if (keys.every((key, i) => position?.[i] === axes.get(key))) {
        retained++
      }

      const mesh = render.getElementById(id)?.children[0]

      const engine = mesh?.getEngineProperties()

      if (
        keys.every(
          (key) => engine?.[SpatialCoordinateKeys[key]] === axes.get(key)
        )
      ) {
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
