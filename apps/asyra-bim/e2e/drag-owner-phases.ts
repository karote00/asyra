interface OwnerTiming {
  calls: number
  total: number
  maximum: number
  durations: number[]
}

/** Diagnostic wrappers surround whole batches; no per-member timers are installed. */
export function observeDragOwners(runtime: typeof window.modelStudio) {
  const phases: Record<string, OwnerTiming> = {}
  const restore: (() => void)[] = []
  const { core } = runtime
  const { sceneTree, render, uiContext } = core.getPresetDependencies()
  const { props, factory } = core.deps

  const observe = (owner: object, key: string, label: string) => {
    const methods = owner as Record<string, (...args: unknown[]) => unknown>
    const original = methods[key]

    if (typeof original !== 'function') {
      throw new Error(`Missing measured operation ${label}`)
    }

    methods[key] = function (this: unknown, ...args: unknown[]) {
      const started = performance.now()

      try {
        return original.apply(this, args)
      } finally {
        const duration = performance.now() - started
        const result = (phases[label] ??= {
          calls: 0,
          total: 0,
          maximum: 0,
          durations: []
        })

        result.calls++
        result.total += duration
        result.maximum = Math.max(result.maximum, duration)
        result.durations.push(duration)
      }
    }

    restore.push(() => {
      methods[key] = original
    })
  }

  try {
    observe(core, 'updateElementProperties', 'commands')
    observe(core, 'syncComputedToProperty', 'commands')
    observe(sceneTree, 'resolveElementPropertyTargets', 'targets')
    observe(sceneTree, 'resolveElementPropertyBindings', 'bindings')
    observe(props, 'prepareOwnerPropertyMutations', 'prepare')
    observe(props, 'applyPreparedPropertyMutationBatch', 'apply')
    observe(factory.transact, 'updateBatch', 'transaction')
    observe(sceneTree, 'updateLocalComputedData', 'preview')
    observe(sceneTree, 'projectLocalComputedDataFromChanges', 'computed')
    observe(sceneTree, 'applyLocalComputedChanges', 'computedApply')
    observe(uiContext, 'recomputeProperties', 'uiProperties')
    observe(render, 'flushFrame', 'frame')
    observe(render, 'updateLayers', 'layers')
  } catch (error) {
    restore.reverse().forEach((release) => release())
    throw error
  }

  return {
    phases,

    dispose() {
      restore.reverse().forEach((release) => release())
      restore.length = 0
    }
  }
}
