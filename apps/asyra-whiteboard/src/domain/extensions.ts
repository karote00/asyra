import { MapRegistry, type CoreRawData } from '@asyra/utils'
import type { CanonicalChange, Core } from '@asyra/core'
import {
  BOARD_PROPERTY,
  NODE_KINDS,
  validatePatch,
  type BoardValues,
  type NodeFields
} from './model'

export interface NodeDefinition {
  id: string
  name: string
  shape?: 'rectangle' | 'ellipse' | 'note'
  style?: Partial<
    Pick<
      BoardValues,
      | 'fill'
      | 'fillOpacity'
      | 'fillVisible'
      | 'border'
      | 'borderWidth'
      | 'borderStyle'
      | 'radius'
      | 'fontSize'
      | 'textColor'
      | 'textAlign'
      | 'verticalAlign'
    >
  >
  fields: Readonly<NodeFields>
}

const identifier = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
const styleKeys = new Set([
  'fill',
  'fillOpacity',
  'fillVisible',
  'border',
  'borderWidth',
  'borderStyle',
  'radius',
  'fontSize',
  'textColor',
  'textAlign',
  'verticalAlign'
])

export function createNodeRegistry(
  definitions: readonly NodeDefinition[] = []
) {
  const registry = new MapRegistry<string, NodeDefinition>()

  if (!Array.isArray(definitions) || definitions.length > 128) {
    throw new Error('Provide at most 128 node definitions')
  }

  for (const definition of definitions) {
    if (
      !definition ||
      typeof definition.id !== 'string' ||
      !identifier.test(definition.id) ||
      definition.id in Object.prototype ||
      NODE_KINDS.includes(definition.id as never) ||
      typeof definition.name !== 'string' ||
      !definition.name.trim() ||
      definition.name.length > 120 ||
      (definition.shape !== undefined &&
        !['rectangle', 'ellipse', 'note'].includes(definition.shape))
    ) {
      throw new Error('Invalid node definition')
    }

    validatePatch({ fields: definition.fields })
    if (definition.style) {
      validatePatch(definition.style)
      if (Object.keys(definition.style).some((key) => !styleKeys.has(key))) {
        throw new Error('Invalid node style')
      }
    }

    registry.register(definition.id, {
      ...definition,
      fields: Object.freeze({ ...definition.fields }),
      style: Object.freeze({ ...definition.style })
    })
  }

  function requireNode(id: string) {
    const definition = registry.get(id)

    if (!definition) {
      throw new Error('Unknown node type: ' + id)
    }

    return definition
  }

  function validate(values: Partial<BoardValues>) {
    const id = values.nodeType ?? ''
    const fields = values.fields ?? {}

    validatePatch({ nodeType: id, fields })
    if (!id) {
      if (Object.keys(fields).length) {
        throw new Error('Builtin nodes cannot have extension fields')
      }

      return
    }

    const definition = requireNode(id)

    if (values.kind !== (definition.shape ?? 'rectangle')) {
      throw new Error('Node shape does not match its definition')
    }

    for (const key of new Set([
      ...Object.keys(definition.fields),
      ...Object.keys(fields)
    ])) {
      if (
        !Object.hasOwn(definition.fields, key) ||
        typeof fields[key] !== typeof definition.fields[key]
      ) {
        throw new Error('Invalid node field: ' + key)
      }
    }
  }

  return {
    require: requireNode,
    validate,

    document(document: CoreRawData) {
      for (const property of Object.values(document.props)) {
        if (property.type === BOARD_PROPERTY) {
          validate(property as unknown as Partial<BoardValues>)
        }
      }
    },

    changes(core: Core, slices: readonly (readonly CanonicalChange[])[]) {
      const pending = new Map<string, Partial<BoardValues>>()

      const admitProperties = (
        properties: readonly { id: string; type: string }[]
      ) => {
        for (const property of properties) {
          if (property.type === BOARD_PROPERTY) {
            const values = property as unknown as Partial<BoardValues>

            validate(values)
            pending.set(property.id, values)
          }
        }
      }

      for (const slice of slices) {
        for (const change of slice) {
          if (change.kind === 'subtree-restore') {
            admitProperties(change.propsSnapshot.components)
          }

          if (change.kind === 'element-creation') {
            admitProperties(change.properties)
          }

          if (change.kind === 'property-components') {
            admitProperties(change.creations ?? [])
            for (const update of change.updates) {
              if (!Object.hasOwn(update.values, 'fields')) {
                continue
              }

              let before = pending.get(update.propertyId)

              if (!before) {
                const [owner] = core.getPropertyOwnerElementIds([
                  update.propertyId
                ])

                before = owner
                  ? (core.getElementComputedData(owner, [
                      'kind',
                      'nodeType',
                      'fields'
                    ]) as Partial<BoardValues>)
                  : undefined
              }

              if (!before) {
                throw new Error('Missing custom field owner')
              }

              const after = { ...before, ...update.values }

              validate(after)
              pending.set(update.propertyId, after)
            }
          }
        }
      }
    }
  }
}

export type NodeRegistry = ReturnType<typeof createNodeRegistry>
