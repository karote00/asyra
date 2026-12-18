import { MIXED_STRING } from '@asyra/utils'
import { inspectorFieldKey } from '../derived-state/ui.js'
import { ViewKeys, type ModelRuntime } from '../init/runtime.js'
import type { Observations } from './types.js'

const properties = {
  tool: ViewKeys.tool,
  selection: ViewKeys.selectedIds,
  treeIds: ViewKeys.treeIds,
  hovered: ViewKeys.hovered,
  x: inspectorFieldKey('position-0'),
  y: inspectorFieldKey('position-1'),
  z: inspectorFieldKey('position-2'),
  revision: ViewKeys.revision,
  dirty: ViewKeys.dirty,
  saved: ViewKeys.saved,
  saveError: ViewKeys.saveError,
  status: ViewKeys.status
} satisfies Record<keyof Observations, string>

function property(key: keyof Observations) {
  if (!Object.hasOwn(properties, key)) {
    throw new RangeError('Unknown model observation')
  }

  return properties[key]
}

function present<K extends keyof Observations>(
  key: K,
  value: unknown
): Observations[K] {
  if (key === 'x' || key === 'y' || key === 'z') {
    if (value === MIXED_STRING) {
      return 'mixed' as Observations[K]
    }

    return (typeof value === 'number' ? value : null) as Observations[K]
  }

  return value as Observations[K]
}

/** Subscribe directly to the same UI Context fields as the built-in inspector. */
export function observations(apis: ModelRuntime['apis']) {
  const read = <K extends keyof Observations>(key: K) =>
    present(key, apis.getUIProperty(property(key)))

  return {
    read,

    observe<K extends keyof Observations>(
      key: K,
      receive: (value: Observations[K]) => void
    ) {
      return apis.onUIPropertyChange(property(key), (value) =>
        receive(present(key, value))
      )
    }
  }
}
