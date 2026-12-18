import type { Core } from '@asyra/core'
import { RECTANGLE_COMPONENT_DEFINITION } from '@asyra/preset'
import { PropertyTypes } from '@asyra/utils'
import {
  BOARD_PROPERTY,
  DEFAULT_VALUES,
  VALIDATORS,
  type BoardValues
} from '../domain/model'

const geometry = RECTANGLE_COMPONENT_DEFINITION.properties.filter(
  ({ type }) =>
    type === PropertyTypes.POSITION || type === PropertyTypes.DIMENSION
)
const aliases = new Set(geometry.flatMap(({ alias }) => alias ?? []))
const fields = Object.entries(DEFAULT_VALUES).filter(
  ([key]) => !aliases.has(key)
)
const keys = fields.map(([key]) => key)

export function registerBoardProperties(core: Core) {
  core.registerPropertySchema({
    type: BOARD_PROPERTY,
    fields: fields.map(([key, defaultValue]) => ({
      key,
      kind: 'custom' as const,
      defaultValue,
      validate: VALIDATORS[key as keyof BoardValues]
    }))
  })
  core.definePropertyComponent({
    type: BOARD_PROPERTY,
    defaults: Object.fromEntries(fields),
    persistKeys: keys,
    valueKeys: keys
  })

  return [
    ...geometry,
    { name: BOARD_PROPERTY, type: BOARD_PROPERTY, alias: keys }
  ]
}
