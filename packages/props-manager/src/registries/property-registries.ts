import {
  createPropertySchemaRegistry,
  propertySchemaRegistry
} from './property-schema.js'
import {
  createPropertyComponentRegistry,
  propertyComponentRegistry
} from './property-component.js'

/** Pair schema and constructor revisions for one property owner. */
export class PropertyRegistries {
  constructor(
    readonly schemas = createPropertySchemaRegistry(),
    readonly components = createPropertyComponentRegistry()
  ) {}
}

export const defaultPropertyRegistries = new PropertyRegistries(
  propertySchemaRegistry,
  propertyComponentRegistry
)
