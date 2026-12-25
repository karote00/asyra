import type { ComputedUpdateBatch } from '@asyra/scene-tree'

/** Counts canonical handoff work, not frame time. All instrumentation is restored. */
export async function measurePositionHandoff(input: {
  point: { x: number; y: number }
  ids: string[]
  sampleStacks: boolean
}) {
  const r = window.modelStudio
  const { sceneTree } = r.core.getPresetDependencies()
  // Read the existing owner only for diagnostics; all writes use the App session.
  const manager = r.core.deps.props
  const counts: Record<string, Record<string, number>> = {}
  const stacks: Record<string, number> = {}
  const references: Record<string, number> = {}
  const identities = new Map<unknown, number>()
  const restore: (() => void)[] = []
  const requestedKeys = new Set<string>()
  const loadedKeys = new Set<string>()
  let phase = 'session'
  let armed = false
  let sharedRoots = 0
  let inheritedRoots = 0

  const required = <T>(value: T | undefined): T => {
    if (value === undefined) {
      throw new Error('Missing handoff probe target')
    }

    return value
  }

  const remember = (name: string, value: unknown) => {
    if (!identities.has(value)) {
      identities.set(value, identities.size + 1)
    }

    references[name] = required(identities.get(value))
  }

  const count = (operation: string, value?: unknown) => {
    if (!armed) {
      return
    }

    const row = (counts[phase] ??= {})

    row[operation] = (row[operation] ?? 0) + 1
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value.every((item) => typeof item === 'number')
    ) {
      const key = `${operation}:numeric-triple`

      row[key] = (row[key] ?? 0) + 1
    }

    if (input.sampleStacks) {
      const stack = `${operation}\n${new Error().stack?.split('\n').slice(3, 9).join('\n')}`

      stacks[stack] = (stacks[stack] ?? 0) + 1
    }
  }

  const wrap = (
    owner: object,
    key: string,
    name: string,
    before?: (args: unknown[]) => void,
    after?: (result: unknown) => void
  ) => {
    const object = owner as Record<string, (...args: unknown[]) => unknown>
    const descriptor = Object.getOwnPropertyDescriptor(owner, key)
    const original = object[key]

    if (typeof original !== 'function') {
      throw new Error(`Missing ${name}`)
    }

    object[key] = (...args) => {
      const parent = phase

      phase = name
      count('calls')
      try {
        before?.(args)
        const result = Reflect.apply(original, owner, args)

        after?.(result)

        return result
      } finally {
        phase = parent
      }
    }

    restore.push(() => {
      if (descriptor) {
        Object.defineProperty(owner, key, descriptor)
      } else {
        Reflect.deleteProperty(owner, key)
      }
    })
  }

  const first = required(r.model.rows.get(input.ids[0]))
  const originalPosition = first.member.position
  const originalShape = first.shape

  let preview: ComputedUpdateBatch | undefined
  const axes = ['x', 'y', 'z']

  wrap(r.core, 'updateLocalComputedData', 'preview', (args) => {
    const batch = args[0] as ComputedUpdateBatch

    if (
      batch.fields.length !== axes.length ||
      axes.some(
        (key, axis) =>
          batch.fields[axis].key !== key ||
          batch.fields[axis].values.length !== batch.elementIds.length
      )
    ) {
      throw new Error('Expected all axes of the perspective gesture')
    }

    preview = batch
    remember('previewFields', batch.fields)
    remember('preview', batch.fields[0].values[0])
  })
  wrap(sceneTree, 'updateLocalComputedData', 'preview-targets', (args) => {
    const batch = args[0] as ComputedUpdateBatch

    remember('previewTargets', batch.fields)
  })
  wrap(r.core, 'getElementComputedReader', 'computed-reader')
  wrap(r.core, 'updateElementProperties', 'value-command')
  wrap(r.core, 'syncComputedToProperty', 'command', (args) => {
    const ids = args[0] as readonly string[]
    const keys = args[1] as readonly string[]
    const batch = required(preview)

    if (
      ids.length !== batch.elementIds.length ||
      ids.some((id, i) => id !== batch.elementIds[i]) ||
      keys.length !== axes.length ||
      keys.some((key, i) => key !== axes[i])
    ) {
      throw new Error(
        'Movement submission differs from preview membership or axes'
      )
    }

    keys.forEach((key) => requestedKeys.add(key))
    remember('command', batch.fields[0].values[0])
    remember('requestedFields', keys)
  })
  wrap(
    sceneTree,
    'resolveElementPropertyTargets',
    'targets',
    (args) =>
      remember('admittedFields', (args[0] as { keys: readonly string[] }).keys),
    (result) => {
      const targets = result as {
        mutations: { propertyId: string; values: Record<string, number> }[]
      }
      const batch = required(preview)

      if (targets.mutations.length !== batch.elementIds.length) {
        throw new Error('Missing resolved member')
      }

      for (const [i, mutation] of targets.mutations.entries()) {
        if (
          Object.keys(mutation.values).length !== axes.length ||
          batch.fields.some(
            ({ key, values }) =>
              !Number.isFinite(mutation.values[key]) ||
              mutation.values[key] !== values[i]
          )
        ) {
          throw new Error('Resolved member differs from its last preview')
        }

        if (
          sceneTree.getElementPropertyRelations(mutation.propertyId).length > 1
        ) {
          sharedRoots++
        }
      }

      remember('resolved', targets.mutations[0].values.x)
    }
  )
  wrap(sceneTree, 'resolveElementPropertyBindings', 'bindings')
  wrap(manager, 'prepareOwnerPropertyMutations', 'owner-intent')
  wrap(manager, 'preparePropertyMutationBatch', 'prepare')
  wrap(
    manager,
    'applyPreparedPropertyMutationBatch',
    'apply',
    undefined,
    (result) => {
      const receipt = result as { evidence: { after?: unknown }[] }

      remember('applied', receipt.evidence[0]?.after)
    }
  )

  const elementLookup = sceneTree.getElementById
  const propertyLookup = manager.getPropertyById

  sceneTree.getElementById = function (...args) {
    count('element-lookup')

    return elementLookup.apply(this, args)
  }

  manager.getPropertyById = function (...args) {
    count('property-lookup')

    return propertyLookup.apply(this, args)
  }

  restore.push(() => {
    sceneTree.getElementById = elementLookup
    manager.getPropertyById = propertyLookup
  })

  for (const id of input.ids) {
    const propertyId = required(
      required(sceneTree.getElementById(id)).props.getPropId('memberPosition')
    )
    const property = required(manager.getPropertyById(propertyId))
    const raw = property.save()

    if (raw.inheritance) {
      inheritedRoots++
    }

    wrap(property, 'save', 'property-save')
    wrap(property, 'getValue', 'property-reread')
    wrap(property, 'load', 'property-load', (args) => {
      Object.keys(args[0] as object).forEach((key) => loadedKeys.add(key))
    })
  }

  const clone = globalThis.structuredClone
  const freeze = Object.freeze

  globalThis.structuredClone = (value, options) => {
    count('structuredClone', value)

    return clone(value, options)
  }

  Object.freeze = ((value: unknown) => {
    count('freeze', value)

    return freeze(value)
  }) as typeof Object.freeze
  restore.push(() => {
    globalThis.structuredClone = clone
    Object.freeze = freeze
  })

  try {
    armed = true
    await r.actions.updateGesture(input.point)
    if (
      counts.command ||
      counts['value-command'] ||
      counts.targets ||
      counts.prepare ||
      counts.apply
    ) {
      throw new Error('Preview entered the authored property pipeline')
    }

    armed = false
    const current = required(r.model.rows.get(input.ids[0]))

    const expected = new Set(input.ids)

    const batch = required<ComputedUpdateBatch>(preview)

    for (const [index, elementId] of batch.elementIds.entries()) {
      if (!expected.delete(elementId)) {
        throw new Error('Unexpected or repeated preview target')
      }

      const position = required(r.model.rows.get(elementId)).member.position

      if (
        batch.fields.some(
          ({ values }, axis) => position[axis] !== values[index]
        )
      ) {
        throw new Error('Preview did not reach the corresponding member')
      }
    }

    if (expected.size) {
      throw new Error('Missing selected member preview')
    }

    remember(
      'presented',
      required(r.model.rows.get(batch.elementIds[0])).member.position[0]
    )
    armed = true
    await r.actions.finishGesture(true)
    armed = false

    return {
      selected: input.ids.length,
      counts,
      references,
      requestedKeys: [...requestedKeys],
      loadedKeys: [...loadedKeys],
      sharedRoots,
      inheritedRoots,
      moved: current.member.position.some(
        (value, i) => value !== originalPosition[i]
      ),
      sameShape: current.shape === originalShape,
      stacks
    }
  } finally {
    armed = false
    restore.reverse().forEach((release) => release())
  }
}
