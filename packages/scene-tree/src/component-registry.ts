import { MapRegistry } from '@asyra/utils'
import type { ElementRawData } from '@asyra/utils'
import type Element from './components/element.js'
import type { PropertyDefinition } from '@asyra/props-manager'

interface ComponentRegistration {
  type: string
  idPrefix: string
  namePrefix: string
  constructor: new (data?: Partial<ElementRawData>) => Element
  properties: PropertyDefinition[]
  defaults: Record<string, unknown>
  isContainer?: boolean
}

class ComponentRegistry {
  private registry = new MapRegistry<string, ComponentRegistration>()

  private propertyInputs = new WeakMap<
    ComponentRegistration,
    ReadonlyMap<string, PropertyDefinition>
  >()

  getPropertyInputs(
    registration: ComponentRegistration
  ): ReadonlyMap<string, PropertyDefinition> {
    const retained = this.propertyInputs.get(registration)

    if (retained) {
      return retained
    }

    const constructor =
      registration.constructor as typeof registration.constructor & {
        ordinaryPropertyDefinitions?: readonly PropertyDefinition[]
      }
    const definitions = registration.properties.length
      ? registration.properties
      : (constructor.ordinaryPropertyDefinitions ?? [])
    const inputs = new Map<string, PropertyDefinition>()

    for (const definition of definitions) {
      for (const key of [definition.name, ...(definition.alias ?? [])]) {
        if (typeof key !== 'string' || !key.length || inputs.has(key)) {
          throw new Error(
            `[SceneTree] Element type "${registration.type}" has an ambiguous property alias "${String(key)}"`
          )
        }

        inputs.set(key, definition)
      }
    }

    this.propertyInputs.set(registration, inputs)

    return inputs
  }

  register(registration: ComponentRegistration): void {
    this.registry.register(registration.type, registration, {
      duplicateErrorMessage: `Component "${registration.type}" is already registered`
    })
  }

  unregister(type: string): boolean {
    const registration = this.registry.get(type)

    if (registration) {
      this.propertyInputs.delete(registration)
    }

    return this.registry.delete(type)
  }

  get(type: string): ComponentRegistration | undefined {
    return this.registry.get(type)
  }

  has(type: string): boolean {
    return this.registry.has(type)
  }

  getAll(): Map<string, ComponentRegistration> {
    return this.registry.cloneMap()
  }
}

export const componentRegistry = new ComponentRegistry()

export default componentRegistry
export type { ComponentRegistration }
