/* global performance */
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
    'updateElementProperties',
    'updateLocalComputedData',
    'projectLocalComputedDataFromPropertyIds'
  ]) {
    observe(core, name)
  }

  for (const name of ['publication', 'refresh']) {
    observe(projection, name)
  }

  for (const name of ['move', 'preview', 'restorePreview']) {
    observe(commands, name)
  }

  const detach = subscribeToBrowserDragPhases(record)

  return {
    start(key) {
      phase = key
      results[phase] = {}
    },

    finish() {
      detach()
      for (const undo of restore) {
        undo()
      }

      return Object.fromEntries(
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
    }
  }
}
