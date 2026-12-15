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

  // A full subtree collapses to a selected root. Its movement targets can
  // therefore be in a different order than the original pointer selection.
  interface PoseUpdate {
    elementId: string
    values: Record<string, number>
  }
  let previews: PoseUpdate[] = []

  wrap(r.core, 'updateLocalComputedData', 'preview', (args) => {
    const updates = args[0] as PoseUpdate[]

    previews = updates

    remember('previewFields', updates[0].values)
    remember('preview', updates[0].values.x)
  })
  wrap(sceneTree, 'updateLocalComputedData', 'preview-targets', (args) => {
    const updates = args[0] as { values: Record<string, unknown> }[]

    remember('previewTargets', updates[0].values)
  })
  wrap(r.core, 'updateElementProperties', 'command', (args) => {
    const updates = args[0] as { values: Record<string, unknown> }[]

    updates.forEach(({ values }) => {
      for (const [key, value] of Object.entries(values)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error('Expected a scalar movement field')
        }

        requestedKeys.add(key)
      }
    })
    remember('command', updates[0].values.x)
    remember('requestedFields', updates[0].values)
  })
  wrap(
    sceneTree,
    'resolveElementPropertyTargets',
    'targets',
    undefined,
    (result) => {
      const targets = result as {
        mutations: { values: { x: number } }[]
      }

      remember('resolved', targets.mutations[0].values.x)
      remember('resolvedFields', targets.mutations[0].values)
    }
  )
  wrap(sceneTree, 'resolveElementPropertyBindings', 'bindings')
  wrap(manager, 'prepareOwnerPropertyMutations', 'owner-intent', (args) => {
    const updates = args[0] as { target: { sharedRoot: boolean } }[]

    for (const { target } of updates) {
      if (target.sharedRoot) {
        sharedRoots++
      }
    }
  })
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
    if (counts.command || counts.targets || counts.prepare || counts.apply) {
      throw new Error('Preview entered the authored property pipeline')
    }

    armed = false
    const current = required(r.model.rows.get(input.ids[0]))

    const expected = new Set(input.ids)

    for (const { elementId, values } of previews) {
      if (!expected.delete(elementId)) {
        throw new Error('Unexpected or repeated preview target')
      }

      const position = required(r.model.rows.get(elementId)).member.position

      if (
        position[0] !== values.x ||
        position[1] !== values.y ||
        position[2] !== values.z
      ) {
        throw new Error('Preview did not reach the corresponding member')
      }
    }

    if (expected.size) {
      throw new Error('Missing selected member preview')
    }

    remember(
      'presented',
      required(r.model.rows.get(previews[0].elementId)).member.position[0]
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
