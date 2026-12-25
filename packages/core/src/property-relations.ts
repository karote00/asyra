import type {
  PropertyChildRelationDefinition,
  PropertyTypeDefinition,
  PropsManager
} from '@asyra/props-manager'
import {
  RegistrationRelationError,
  type RegistrationGraph,
  type RegistrationRef
} from '@asyra/utils'
import {
  getComponentPropertyRelations,
  type ComponentDefinition
} from './define-component.js'
import { getPropertyChildRelations } from './define-property-component.js'

type Definition = Readonly<PropertyTypeDefinition> | undefined
type Property = ComponentDefinition['properties'][number]

function dangling(
  source: RegistrationRef,
  relationName: string,
  target: RegistrationRef,
  message: string
): never {
  throw new RegistrationRelationError({
    ok: false,
    code: 'DANGLING_RELATION',
    operation: 'validate-relations',
    message,
    source,
    relationName,
    target
  })
}

export function validatePropertyAlias(
  component: string,
  property: Property,
  definition: Definition
): void {
  const { type, name } = property

  property.alias?.forEach((alias) => {
    const field = definition?.fields.find((item) => item.key === alias)
    const projected = field
      ? field.project
      : definition?.allowDynamicKeys &&
        alias !== 'id' &&
        alias !== 'type' &&
        !definition.dynamicReservedKeys.includes(alias)

    if (!projected) {
      dangling(
        { kind: 'component', key: component },
        name,
        { kind: 'property', key: type },
        `Component property alias "${component}/${name}.${alias}" is not projected by "${type}"`
      )
    }
  })
}

export function validatePropertyChild(
  type: string,
  relation: PropertyChildRelationDefinition,
  definition: Definition
): void {
  if (
    !definition?.fields.some(
      (field) => field.key === relation.key && field.project
    )
  ) {
    dangling(
      { kind: 'property', key: type },
      relation.key,
      { kind: 'property', key: relation.childType },
      `Property child key "${type}.${relation.key}" is not projected by its redefined type`
    )
  }
}

export function validatePropertyRelations(
  graph: RegistrationGraph,
  type: string,
  definition: Definition,
  manager: PropsManager
): void {
  const target = { kind: 'property', key: type }

  if (!definition) {
    dangling(
      target,
      type,
      target,
      `Redefined property type "${type}" is no longer registered`
    )
  }

  for (const { source, name } of graph.getIncomingRelations(target)) {
    if (source.kind !== 'component') {
      continue
    }

    const relation = getComponentPropertyRelations(source.key).find(
      (candidate) => candidate.name === name && candidate.property.type === type
    )

    if (!relation) {
      dangling(
        source,
        name,
        target,
        `Component property relation "${source.key}/${name}" no longer resolves to "${type}"`
      )
    }

    validatePropertyAlias(source.key, relation.property, definition)
  }

  getPropertyChildRelations(type, manager).forEach((relation) =>
    validatePropertyChild(type, relation, definition)
  )
}
