import { migrateTextFills } from '../../collaboration/migrate-text-fills'
import type { Core } from '@asyra/core'
import {
  DEFAULT_TEXT_DATA,
  TEXT_COMPONENT_DEFINITION,
  TEXT_COMPONENT_TYPE,
  TEXT_PROPERTY_DEFINITION,
  TEXT_PROPERTY_SCHEMA,
  TEXT_PROPERTY_TYPE,
  TEXT_RENDER_STRATEGY,
  type TextData
} from '@asyra/preset'
import {
  PropertyTypes,
  SCENE_TREE_ACTIONS,
  type ComputedAttrs
} from '@asyra/utils'

const typographyKeys = Object.keys(DEFAULT_TEXT_DATA).filter(
  (key) => key !== 'text'
)

export const initText = (
  core: Pick<
    Core,
    | 'registerLoadHook'
    | 'registerPropertySchema'
    | 'definePropertyComponent'
    | 'defineComponent'
    | 'registerRenderStrategy'
    | 'defineUIProperty'
  >
): void => {
  core.registerLoadHook(migrateTextFills)
  core.registerPropertySchema(TEXT_PROPERTY_SCHEMA)
  core.definePropertyComponent(TEXT_PROPERTY_DEFINITION)
  core.defineComponent(TEXT_COMPONENT_DEFINITION)
  core.registerRenderStrategy(TEXT_COMPONENT_TYPE, TEXT_RENDER_STRATEGY, {
    relations: [
      PropertyTypes.POSITION,
      PropertyTypes.DIMENSION,
      PropertyTypes.FILLS,
      TEXT_PROPERTY_TYPE
    ].map((key) => ({
      name: `property:${key}`,
      target: { kind: 'property', key },
      onTargetUnregister: 'unregister-source'
    }))
  })
  core.defineUIProperty<(TextData & Record<string, unknown>) | null>(
    TEXT_PROPERTY_TYPE,
    {
      defaultValue: null,
      emptyValue: null,
      aggregate: true,
      triggers: {
        action: SCENE_TREE_ACTIONS.UPDATE_ELEMENT_COMPUTED_DATA,
        onSelectionChange: true
      },

      collect: ({ selectedIds }) => {
        let result: (TextData & Record<string, unknown>) | null = null

        return {
          add(input) {
            if (selectedIds.size !== 1) {
              return false
            }

            const read = (key: string) =>
              'get' in input
                ? input.get(key as keyof ComputedAttrs, true)
                : input[key as keyof ComputedAttrs]

            const text = read('text')

            if (typeof text === 'string') {
              const data: Record<string, unknown> = { text }

              for (const key of typographyKeys) {
                data[key] = read(key)
              }

              result = data as TextData & Record<string, unknown>
            }

            return false
          },

          result: () => result
        }
      }
    }
  )
}
