/* global performance */
import { subscribeToEventBatches } from '@asyra/reactive-events'
import { subscribeToBrowserDragPhases } from '@asyra/utils'

// Benchmark-only, opt in with PROFILE_DRAG=1. Durations are inclusive.
// Keep instrumented runs separate from qualification to avoid timer overhead.
export function profileDrag({
  core,
  projection,
  interactionCommands: commands
}) {
  let phase
  const results = {}

  const record = (key, ms) => {
    if (!phase) {
      return
    }

    const row = (results[phase][key] ??= { ms: 0, calls: 0 })

    row.ms += ms
    row.calls++
  }

  const restore = []

  const observe = (owner, key) => {
    const original = owner[key]

    restore.push(() => {
      owner[key] = original
    })
    owner[key] = function (...args) {
      const start = performance.now()

      try {
        return original.apply(this, args)
      } finally {
        record(key, performance.now() - start)
      }
    }
  }

  for (const name of [
    'getElementIdsInBounds',
    'getElementIdAtClientPos',
    'readElementPropertyTargets',
    'updateElementProperties',
    'syncComputedToProperty',
    'updateLocalComputedData',
    'projectLocalComputedDataForElements'
  ]) {
    observe(core, name)
  }

  for (const name of ['translate', 'refresh']) {
    observe(projection, name)
  }

  for (const name of ['move', 'preview', 'restorePreview']) {
    observe(commands, name)
  }

  // Sample only the batch length. Walking each pending event here would
  // add observer work to the very latency we are trying to explain.
  let releaseStart
  const delivery = { largestBatch: 0, observedAtMs: 0 }
  const batches = subscribeToEventBatches((events) => {
    if (phase === 'release' && events.length > delivery.largestBatch) {
      delivery.largestBatch = events.length
      delivery.observedAtMs = performance.now() - releaseStart
    }
  })
  const detach = subscribeToBrowserDragPhases(record)

  return {
    start(key) {
      if (key === 'release') {
        releaseStart = performance.now()
      }

      phase = key
      results[phase] = {}
    },

    finish() {
      detach()
      batches.unsubscribe()
      for (const undo of restore) {
        undo()
      }

      const phases = Object.fromEntries(
        Object.entries(results).map(([key, values]) => [
          key,
          Object.fromEntries(
            Object.entries(values)
              .sort((a, b) => b[1].ms - a[1].ms)
              .slice(0, 20)
              .map(([name, row]) => [name, [+row.ms.toFixed(2), row.calls]])
          )
        ])
      )

      return { ...phases, delivery }
    }
  }
}
