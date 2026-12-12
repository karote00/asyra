import type { Core } from '@asyra/core'
import { MIXED_STRING } from '@asyra/utils'
import type { MemberField } from './property-edits.js'
import { inspectorFieldKey, type InspectorValue } from '../derived-state/ui.js'
import { ViewKeys } from '../init/view-keys.js'

/** Narrow existing UI Context values before notifying an individual control. */
export function createInspectorAPIs(core: Core) {
  const keyFor = (name: string, field: MemberField) => {
    if (field.property === 'geometry') {
      return ViewKeys.inspectorGeometry
    }

    if (field.property === 'scale') {
      return ViewKeys.inspectorExtents
    }

    return inspectorFieldKey(name)
  }

  const select = (field: MemberField, value: unknown): unknown => {
    if (field.property === 'geometry') {
      for (const part of field.path) {
        value = (value as Record<string, unknown> | null)?.[part]
      }
    } else if (field.property === 'scale') {
      value = (value as Record<string, unknown> | null)?.[field.axis]
    }

    return value
  }

  const present = (value: unknown): InspectorValue => ({
    value:
      value === MIXED_STRING || value === undefined || value === null
        ? ''
        : String(value),
    mixed: value === MIXED_STRING
  })

  return {
    readInspectorField: (name: string, field: MemberField) =>
      present(select(field, core.getUIProperty(keyFor(name, field)))),

    observeInspectorField: (
      name: string,
      field: MemberField,
      receive: (value: InspectorValue) => void
    ) => {
      let initialized = false
      let previous: unknown

      return core.onUIPropertyChange(keyFor(name, field), (value) => {
        const next = select(field, value)

        if (initialized && Object.is(previous, next)) {
          return
        }

        initialized = true
        previous = next
        receive(present(next))
      })
    }
  }
}
