import type { DataTypes, EvnetOptions } from './types/index.js'

/** Change record passed to Setter callback */
export interface SetterChangeRecord {
  id: string
  key: string
  before: DataTypes
  after: DataTypes
  options?: EvnetOptions
}
import * as lodashModule from 'lodash'
import { ElementInstanceDataTypes } from './sceneTree/index.js'
import { PropertyComponentInstanceDataTypes } from './propsManager/index.js'

const lodash =
  (
    lodashModule as unknown as {
      readonly default?: typeof lodashModule
    }
  ).default ?? lodashModule
const { cloneDeep, isEqual } = lodash

type InstanceDataType =
  ElementInstanceDataTypes | PropertyComponentInstanceDataTypes

export class Setter<T extends InstanceDataType> {
  data!: T

  private addChangeCallback: (data: SetterChangeRecord) => void

  private onCanonicalWrite?: () => void

  private listeners?: Set<(data: SetterChangeRecord) => void>

  constructor(
    addChangeCallback: (data: SetterChangeRecord) => void,
    onCanonicalWrite?: () => void
  ) {
    this.addChangeCallback = addChangeCallback
    this.onCanonicalWrite = onCanonicalWrite
  }

  on(listener: (data: SetterChangeRecord) => void): () => void {
    const listeners = (this.listeners ??= new Set())

    listeners.add(listener)

    return () => {
      listeners.delete(listener)
    }
  }

  protected get hasChangeListeners(): boolean {
    return (
      !!this.listeners?.size || this.emitChange !== Setter.prototype.emitChange
    )
  }

  emitChange(change: SetterChangeRecord): void {
    this.listeners?.forEach((listener) => listener(change))
  }

  get<K extends keyof T>(key: K): T[K] {
    if (key in this.data) {
      return this.data[key]
    }

    throw new Error('Not allow to get value which is not in entity data.')
  }

  set<K extends keyof T>(key: K, value: T[K], options?: EvnetOptions): void {
    if (key in this.data) {
      const current = this.data[key]
      const before = typeof current === 'number' ? current : cloneDeep(current)

      this.data[key] = value
      const after = typeof value === 'number' ? value : cloneDeep(value)
      // Numeric values are immutable. Preserve SameValueZero for signed zero
      // and NaN, and the original deep comparison for all other pairs.
      const equal =
        typeof before === 'number' && typeof after === 'number'
          ? before === after || (Number.isNaN(before) && Number.isNaN(after))
          : isEqual(before, after)

      if (!equal) {
        this.onCanonicalWrite?.()
        const change: SetterChangeRecord = {
          id: this.get('id' as keyof T) as string,
          key: key as string,
          before: before as DataTypes,
          after: after as DataTypes,
          options
        }

        this.addChangeCallback(change)
        this.listeners?.forEach((listener) => listener(change))
      }
    }
  }
}

export interface ISetter<T> {
  get<K extends keyof T>(key: K): T[K]
  set<K extends keyof T>(key: K, value: T[K], options?: EvnetOptions): void
  on(listener: (data: SetterChangeRecord) => void): () => void
  emitChange(change: SetterChangeRecord): void
}
