import type { Core } from '@asyra/core'
import { MIXED_STRING } from '@asyra/utils'
import type { BoardValues } from '../domain/model'
import {
  inspectorFields,
  INSPECTOR_SELECTION,
  supportsInspectorField,
  type InspectorField,
  type InspectorSelection
} from '../init/inspector-properties'

type InspectorValue<K extends InspectorField> =
  | { state: 'unavailable' }
  | { state: 'mixed' }
  | { state: 'value'; value: BoardValues[K] }

export function readInspectorValue<K extends InspectorField>(
  core: Core,
  field: K
): InspectorValue<K> {
  if (!inspectorFields.includes(field)) {
    throw new Error('Unknown inspector field: ' + field)
  }

  const selection = core.getUIProperty<InspectorSelection>(INSPECTOR_SELECTION)

  if (!supportsInspectorField(selection, field)) {
    return { state: 'unavailable' }
  }

  const value = core.getUIProperty<BoardValues[K] | typeof MIXED_STRING>(field)

  if (value === undefined) {
    return { state: 'unavailable' }
  }

  if (value === MIXED_STRING) {
    return { state: 'mixed' }
  }

  return { state: 'value', value }
}

export function observeInspectorValue(
  core: Core,
  field: InspectorField,
  notify: () => void
) {
  let previous = readInspectorValue(core, field)

  function refresh() {
    const next = readInspectorValue(core, field)

    if (
      previous.state === next.state &&
      (previous.state !== 'value' ||
        (next.state === 'value' && Object.is(next.value, previous.value)))
    ) {
      return
    }

    previous = next
    notify()
  }

  const stopField = core.onUIPropertyChange(field, refresh)
  const stopSelection = core.onUIPropertyChange(INSPECTOR_SELECTION, refresh)

  return () => {
    stopField()
    stopSelection()
  }
}
