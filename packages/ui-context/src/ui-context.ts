import { BehaviorSubject } from 'rxjs'
import {
  ComputedProjection,
  type ComputedProjectionSource
} from './computed-projection.js'
import { ComputedAttrs, MIXED_STRING } from '@asyra/utils'
import * as lodashModule from 'lodash'
import {
  PropertyRegistry,
  propertyRegistry,
  PropertyValue,
  PropertyComputeContext,
  PropertyRegistration
} from './property-registry.js'

const lodash =
  (
    lodashModule as unknown as {
      readonly default?: typeof lodashModule
    }
  ).default ?? lodashModule
const { isEqual } = lodash

class UIContext {
  constructor(readonly registry = new PropertyRegistry()) {}

  createComputedProjection(
    source: ComputedProjectionSource
  ): ComputedProjection {
    return new ComputedProjection(this, source)
  }

  registerProperty<
    T extends PropertyValue,
    TElementData extends object = Record<never, never>
  >(key: string, config: PropertyRegistration<T, TElementData>): void {
    this.registry.register<T, TElementData>(key, config)
  }

  get<T extends PropertyValue>(key: string): T | undefined {
    return this.registry.get<T>(key)
  }

  set<T extends PropertyValue>(key: string, value: T): void {
    this.registry.set<T>(key, value)
  }

  getSubject<T extends PropertyValue>(
    key: string
  ): BehaviorSubject<T> | undefined {
    return this.registry.getSubject(key) as BehaviorSubject<T> | undefined
  }

  onChange<T extends PropertyValue>(
    key: string,
    callback: (value: T) => void
  ): () => void {
    return this.registry.onChange(key, callback)
  }

  recomputeSelectionProperties(context: PropertyComputeContext): void {
    const keys = this.registry.getSelectionTriggeredKeys()

    if (keys.length === 0) {
      return
    }

    this.recomputeProperties(keys, context)
  }

  recomputeProperties(keys: string[], context: PropertyComputeContext): void {
    keys.forEach((key) => {
      const nextValue = this.computePropertyValue(key, context)

      if (nextValue !== SKIP_UPDATE) {
        this.registry.set(key, nextValue as PropertyValue)
      }
    })
  }

  private computePropertyValue(
    key: string,
    context: PropertyComputeContext
  ): PropertyValue | typeof SKIP_UPDATE {
    const registration = this.registry.getRegistration(key)

    if (!registration) {
      return SKIP_UPDATE
    }

    if (registration.source$) {
      return SKIP_UPDATE
    }

    const emptyValue = registration.emptyValue ?? registration.defaultValue

    if (context.selectedIds.size === 0) {
      return emptyValue
    }

    if (registration.compute) {
      return registration.compute(context)
    }

    if (registration.aggregate) {
      const aggregateKey =
        registration.aggregateKey ?? (key as keyof ComputedAttrs)
      let first: unknown

      // Undefined fields do not participate. Once two defined values disagree,
      // the rest of this selection cannot change this property's result.
      for (const element of context.elements) {
        const value = element[aggregateKey]

        if (value === undefined) {
          continue
        }

        if (first === undefined) {
          first = value
        } else if (!isEqual(value, first)) {
          return MIXED_STRING
        }
      }

      return first === undefined ? emptyValue : (first as PropertyValue)
    }

    return SKIP_UPDATE
  }
}

const uiContext = new UIContext(propertyRegistry)

export default uiContext
export { UIContext }

const SKIP_UPDATE = Symbol('skip-ui-property-update')
