import { canvasFeatures } from '../constants/features.js'
import type { CanvasFeature } from '../constants/features.js'
import type { DesignTools, WorkspaceTools } from '../index.js'

interface Action<T> {
  label: string
  run(tools: T): void | Promise<void>
}
type Actions<T> = Record<string, Action<T> | undefined>

const commands: Record<CanvasFeature, Action<DesignTools<string>>> = {
  rectangle: {
    label: 'Rectangle',

    run: (tools) => tools.setTool('rectangle')
  },
  select: {
    label: 'Select',

    run: (tools) => tools.setTool('select')
  },
  undo: {
    label: 'Undo',

    run: (tools) => tools.undo()
  },
  redo: {
    label: 'Redo',

    run: (tools) => tools.redo()
  }
}

export function createActions<T extends DesignTools<string> = WorkspaceTools>(
  options: {
    actions?: Actions<T>
    extensions?: readonly { id?: string; actions?: Actions<T> }[]
    disabledFeatures?: readonly string[]
  } = {},
  extra: Record<string, Action<T>> = {},
  features: readonly string[] = canvasFeatures,
  defaults: Record<string, Action<T>> = {}
) {
  const { actions: custom = {}, extensions = [] } = options
  const actions = new Map<string, Action<T>>(
    Object.entries({ ...commands, ...extra, ...defaults })
  )

  const supported = new Set<string>(features)
  const sources = new Map<string, string>()

  function register(entries: Actions<T>, source: string) {
    for (const [id, action] of Object.entries(entries)) {
      if (actions.has(id) || features.includes(id)) {
        const previous = sources.get(id) ?? 'built-in Design commands'

        throw new TypeError(
          `Conflicting Design action "${id}" in ${previous} and ${source}`
        )
      }

      if (
        !id.trim() ||
        !action ||
        typeof action.label !== 'string' ||
        !action.label.trim() ||
        typeof action.run !== 'function'
      ) {
        throw new TypeError(
          `Invalid Design action "${id}" in ${source}: expected a label and run function`
        )
      }

      supported.add(id)
      actions.set(id, action)
      sources.set(id, source)
    }
  }

  for (const [index, extension] of extensions.entries()) {
    register(
      extension.actions ?? {},
      extension.id === undefined
        ? `extensions[${index}]`
        : `extension "${extension.id}"`
    )
  }

  register(custom, 'board actions')

  const owners = new Map<string, string>()

  for (const extension of extensions) {
    if (extension.id === undefined) {
      continue
    }

    if (
      typeof extension.id !== 'string' ||
      !extension.id.trim() ||
      supported.has(extension.id)
    ) {
      throw new TypeError('Expected a unique extension ID')
    }

    supported.add(extension.id)
    for (const id of Object.keys(extension.actions ?? {})) {
      owners.set(id, extension.id)
    }
  }

  const validateDisabled = (ids?: readonly string[]) =>
    disabledActions(ids, supported)

  const disabled = validateDisabled(options.disabledFeatures)

  function disabledBy(id: string, mask: ReadonlySet<string>) {
    if (mask.has(id)) {
      return id
    }

    const owner = owners.get(id)

    return owner !== undefined && mask.has(owner) ? owner : undefined
  }

  const isEnabled = (id: string, mask = disabled) =>
    supported.has(id) && disabledBy(id, mask) === undefined

  function runtimePolicy(mask: Set<string>) {
    return [
      ...new Set([
        ...mask,
        ...[...owners.keys()].filter((id) => !isEnabled(id, mask))
      ])
    ]
  }

  async function runAction(id: string, tools: T) {
    const action = actions.get(id)

    if (!action) {
      throw new TypeError('Unknown Design action: ' + id)
    }

    const blocker = disabledBy(id, disabled)

    if (blocker !== undefined) {
      throw new Error(`Disabled Design feature: ${blocker} (action: ${id})`)
    }

    await action.run(tools)
  }

  return {
    actions,

    features: Object.freeze([...supported]),

    disabled,
    runAction,
    validateDisabled,
    isEnabled,
    runtimePolicy
  }
}

function disabledActions(
  ids: readonly string[] = [],
  supported: ReadonlySet<string>
) {
  if (!Array.isArray(ids)) {
    throw new TypeError('Expected a disabledFeatures list')
  }

  for (const id of ids) {
    if (!supported.has(id)) {
      throw new TypeError('Unknown Design feature: ' + id)
    }
  }

  return new Set<string>(ids)
}
