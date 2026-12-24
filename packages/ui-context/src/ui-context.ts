import { BehaviorSubject } from 'rxjs'
import { SelectionUpdates, type BindSelection } from './selection-updates.js'
import {
  ComputedProjection,
  type ComputedProjectionSource
} from './computed-projection.js'
import { ComputedAttrs, MIXED_STRING, type SelectionDelta } from '@asyra/utils'
import * as lodashModule from 'lodash'
import {
  type PropertyAggregate,
  type SelectionInput,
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

interface AggregateState {
  registration: object
  collector: PropertyAggregate<PropertyValue>
  complete: boolean
  missing: boolean
}

export type SelectionAggregates = Map<string, AggregateState>

class UIContext {
  constructor(readonly registry = new PropertyRegistry()) {}

  observeSelection(bind: BindSelection) {
    return new SelectionUpdates(this, bind)
  }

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

  recomputeSelectionProperties(
    context: PropertyComputeContext,
    retained?: SelectionAggregates,
    delta?: SelectionDelta
  ): void {
    const keys = this.registry.getSelectionTriggeredKeys()

    if (keys.length === 0) {
      return
    }

    this.recomputeProperties(keys, context, retained, delta)
  }

  recomputeProperties(
    keys: string[],
    context: PropertyComputeContext,
    retained?: SelectionAggregates,
    delta?: SelectionDelta
  ): void {
    const aggregates: SelectionAggregates = new Map()
    const full: AggregateState[] = []
    const additions: AggregateState[] = []

    if (context.selectedIds.size) {
      for (const key of keys) {
        const registration = this.registry.getRegistration(key)

        if (
          !registration?.aggregate ||
          registration.source$ ||
          registration.compute
        ) {
          continue
        }

        const prior = delta && retained?.get(key)

        if (
          prior &&
          prior.registration === registration &&
          !prior.missing &&
          (prior.complete
            ? !delta.removed.length
            : prior.collector.canExtend?.(delta))
        ) {
          if (!prior.complete && delta.added.length) {
            additions.push(prior)
            aggregates.set(key, prior)
          }

          continue
        }

        const aggregate =
          registration.collect?.(context) ??
          commonValue(
            registration.aggregateKey ?? (key as keyof ComputedAttrs),
            registration.emptyValue ?? registration.defaultValue
          )

        const state = {
          registration,
          collector: aggregate,
          complete: false,
          missing: false
        }

        aggregates.set(key, state)
        full.push(state)
        if (aggregate.canExtend && context.getComputed) {
          retained?.set(key, state)
        } else {
          retained?.delete(key)
        }
      }

      if (full.length || additions.length) {
        collectValues(context, full, additions, delta)
      }
    } else {
      retained?.clear()
    }

    for (const key of keys) {
      const registration = this.registry.getRegistration(key)

      if (!registration || registration.source$) {
        continue
      }

      if (!context.selectedIds.size) {
        this.registry.set(
          key,
          registration.emptyValue ?? registration.defaultValue
        )
      } else if (registration.compute) {
        this.registry.set(key, registration.compute(context))
      } else {
        const aggregate = aggregates.get(key)

        if (aggregate) {
          this.registry.set(key, aggregate.collector.result())
        }
      }
    }
  }
}

function commonValue(
  key: keyof ComputedAttrs,
  empty: PropertyValue
): PropertyAggregate<PropertyValue> {
  let first: unknown
  let uniform = true

  return {
    canExtend: (delta) => !delta.removed.length || uniform,

    add(input) {
      const value = 'get' in input ? input.get(key, true) : input[key]

      if (value === undefined) {
        uniform = false

        return
      }

      if (first === undefined) {
        first = value
        uniform &&= value === null || typeof value !== 'object'
      } else if (!isEqual(first, value)) {
        first = MIXED_STRING

        return false
      }
    },

    result: () => (first === undefined ? empty : (first as PropertyValue))
  }
}

function collectValues(
  context: PropertyComputeContext,
  full: AggregateState[],
  additions: AggregateState[],
  delta?: SelectionDelta
) {
  const visit = (
    pending: AggregateState[],
    input: SelectionInput | undefined,
    id: string
  ) => {
    for (let i = 0; i < pending.length;) {
      const state = pending[i]

      if (!input) {
        state.missing = true
      } else if (state.collector.add(input, id) === false) {
        state.complete = true
        pending.splice(i, 1)
        continue
      }

      i++
    }
  }

  if (context.getComputed) {
    // Added IDs are ordered by current membership. Preserve the order of
    // custom collectors and stop visiting retained IDs when they finish.
    let next = 0
    const added = delta?.added

    if (full.length) {
      for (const id of context.selectedIds) {
        const input = context.getComputed(id)

        visit(full, input, id)
        if (additions.length && added?.[next] === id) {
          visit(additions, input, id)
          next++
        }

        if (!full.length) {
          break
        }
      }
    }

    if (added) {
      while (additions.length && next < added.length) {
        const id = added[next++]

        visit(additions, context.getComputed(id), id)
      }
    }
  } else {
    for (const input of context.elements) {
      visit(full, input, input.id)
      if (!full.length) {
        break
      }
    }
  }
}

const uiContext = new UIContext(propertyRegistry)

export default uiContext
export { UIContext }
