import type { ComputedUpdateBatch } from '../computed-batch.js'
import propsManager, { type PropsManager } from '@asyra/props-manager'
import {
  arePropertyValuesEqual,
  setOwnEnumerableValue,
  ComputedAttrs,
  IComputed,
  IProps,
  Setter,
  type ElementInstanceTypes,
  type DataTypes,
  type EVENT_OPTIONS,
  type SetterChangeRecord,
  type UpdateElementBatchChange
} from '@asyra/utils'

export type PreparedField = UpdateElementBatchChange['changes'][number]

export interface AcceptedField {
  values: Float64Array
  spare: Float64Array
  sample: object
}

class Computed<T extends ComputedAttrs>
  extends Setter<T>
  implements IComputed<T>
{
  // This identity is evidence of a completed built-in write, never a value
  // source for a different element, key layout, listener or custom setter.
  private sample?: object

  private member = -1

  ownsSample(token: object, member: number) {
    return (
      this.sample === token &&
      this.member === member &&
      this.get === Computed.prototype.get
    )
  }

  static stillOwnsSamples(
    targets: readonly ElementInstanceTypes[],
    membership: object,
    reversed: boolean
  ) {
    for (let i = 0; i < targets.length; i++) {
      const source = targets[i].computed

      if (!(
        source instanceof Computed &&
        source.ownsSample(membership, reversed ? targets.length - 1 - i : i)
      )) {
        return false
      }
    }

    return true
  }

  // Compute the transition once, before any member is changed. Each field owns
  // two buffers. The last accepted values become the next before image.
  static prepareSamples(
    targets: readonly ElementInstanceTypes[],
    fields: ComputedUpdateBatch['fields'],
    previous: Map<string, AcceptedField> | undefined,
    membership: object,
    reversed: boolean
  ) {
    const n = targets.length

    if (previous && !Computed.stillOwnsSamples(targets, membership, reversed)) {
      previous = undefined
    }

    const retained = previous ?? new Map<string, AcceptedField>()
    const missing = fields.filter(({ key }) => !retained.has(key))
    const initial = missing.map(() => new Float64Array(n))

    if (missing.length) {
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < missing.length; j++) {
          const old = readComputedField(targets[i].computed, missing[j].key)

          if (typeof old !== 'number' || !Number.isFinite(old)) {
            return
          }

          initial[j][i] = old
        }
      }
    }

    const keys: string[] = []
    const before: Float64Array[] = []
    const after: Float64Array[] = []
    const offsets: number[] = []
    let partial: Map<number, Uint8Array> | undefined
    let uniform = true
    let cursor = 0

    for (const { key, values, offset } of fields) {
      const prior = retained.get(key)
      const base = prior?.values ?? initial[cursor++]
      const differs = values[0] !== base[0]
      const delta = offset ? offset.to - offset.from : values[0] - base[0]

      if (!Number.isFinite(delta)) {
        uniform = false
      }

      let changed: Uint8Array | undefined

      for (let i = 0; i < n; i++) {
        const value = values[i]

        if (!Number.isFinite(value)) {
          throw new Error('[SceneTree] Expected finite local computed samples')
        }

        const effective = value !== base[i]

        if (effective !== differs) {
          if (!changed) {
            changed = new Uint8Array(n)
            if (differs) {
              changed.fill(1)
            }
          }

          changed[i] = Number(effective)
        }

        // Subtraction loses precision at different magnitudes. Prove both
        // absolute samples against the same origin without an epsilon.
        if (
          uniform &&
          (offset
            ? offset.origins[i] + offset.from !== base[i] ||
              offset.origins[i] + offset.to !== value
            : value - base[i] !== delta)
        ) {
          uniform = false
        }
      }

      if (changed) {
        partial ??= new Map()
        partial.set(keys.length, changed)
      } else if (!differs) {
        continue
      }

      const accepted = prior?.spare ?? new Float64Array(n)

      accepted.set(values)
      keys.push(key)
      offsets.push(delta)
      before.push(base)
      after.push(accepted)
    }

    // A sparse transition still owns its original before images. Deliver
    // ordinary ordered rows without running admission or getters a second time.
    if (partial) {
      const changesFor = (i: number) => {
        const changes: PreparedField[] = []

        for (let j = 0; j < keys.length; j++) {
          if (partial.get(j)?.[i] === 0) {
            continue
          }

          changes.push({
            owner: 'computed',
            key: keys[j],
            before: before[j][i],
            after: after[j][i]
          })
        }

        return changes
      }

      return { changesFor }
    }

    return {
      keys,
      before,
      after,
      retained,
      translation: uniform ? offsets : undefined
    }
  }

  applySample(
    keys: readonly string[],
    before: readonly Float64Array[],
    after: readonly Float64Array[],
    i: number,
    token: object,
    member: number,
    options?: EVENT_OPTIONS
  ) {
    if (this.hasChangeListeners) {
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j]
        const value = after[j][i]

        this.applyValue(
          key as keyof T,
          value as T[keyof T],
          {
            key,
            owner: 'computed',
            before: before[j][i],
            after: value
          },
          options
        )
      }

      return
    }

    for (let j = 0; j < keys.length; j++) {
      this.data[keys[j] as keyof T] = after[j][i] as T[keyof T]
    }

    if (this.sample !== token || this.member !== member) {
      this.sample = token
      this.member = member
    }
  }

  _idType!: string

  _nameType!: string

  constructor(
    elementId: string,
    props: IProps,
    propertyNames: string[],
    private readonly propsManagerOwner: PropsManager = propsManager,
    initialOwnerValues?: Readonly<Record<string, unknown>>
  ) {
    super(() => undefined)

    this._init()
    this.data.id = elementId
    this.setup(props, propertyNames, initialOwnerValues)
  }

  _init() {
    this.sample = undefined
    this.data = {
      id: ''
    } as T
  }

  get<K extends keyof T>(key: K): T[K]
  get<K extends keyof T>(key: K, optional: true): T[K] | undefined
  get<K extends keyof T>(key: K, optional = false): T[K] | undefined {
    const value = this.data[key]

    // Computed fields can be introduced by the first presentation update.
    // Preserve Setter's missing-key error for an ordinary read.
    return value !== undefined || optional ? value : super.get(key)
  }

  setup(
    props: IProps,
    propertyNames: string[],
    initialOwnerValues?: Readonly<Record<string, unknown>>
  ): void {
    this.sample = undefined
    propertyNames.forEach((propName) => {
      const initialOwnerValue = initialOwnerValues?.[propName]

      if (
        initialOwnerValues &&
        Object.prototype.hasOwnProperty.call(initialOwnerValues, propName) &&
        initialOwnerValue !== undefined &&
        !Array.isArray(initialOwnerValue)
      ) {
        ;(this.data as unknown as Record<string, unknown>)[propName] =
          initialOwnerValue

        return
      }

      const propId = props.getPropId(propName)

      if (!propId) {
        return
      }

      const propComponent = this.propsManagerOwner.getPropertyById(propId)

      if (!propComponent) {
        return
      }

      const values = propComponent.getValue()

      Object.assign(this.data, values)
    })
  }

  set<K extends keyof T>(key: K, data: T[K], options?: EVENT_OPTIONS) {
    this.applyValue(key, data, undefined, options)
  }

  hasField(key: string) {
    return key in this.data
  }

  applyValue<K extends keyof T>(
    key: K,
    data: T[K],
    field?: PreparedField,
    options?: EVENT_OPTIONS
  ) {
    this.sample = undefined
    if (!this.hasChangeListeners) {
      this.data[key] = data

      return
    }

    const before = this.data[key]

    this.data[key] = data

    // An earlier listener may have replaced this value since admission.
    // Reuse the decision only while the exact transition still holds.
    const admitted =
      field &&
      field.key === key &&
      Object.is(field.before, before) &&
      Object.is(field.after, data)

    if (admitted || !arePropertyValuesEqual(before, data)) {
      const change: SetterChangeRecord = {
        id: this.data.id,
        key: key as string,
        before: before as DataTypes,
        after: data as DataTypes
      }

      if (options) {
        change.options = options
      }

      this.emitChange(change)
    }
  }

  dispose() {
    // Computed owns no subscriptions; Element cleanup retains this lifecycle hook.
  }

  save(fields?: readonly string[]) {
    if (fields === undefined) {
      return { ...this.data }
    }

    const result: Record<string, unknown> = {}
    const source = this.data as Record<string, unknown>

    for (const key of fields) {
      if (
        Object.prototype.hasOwnProperty.call(result, key) ||
        !Object.prototype.propertyIsEnumerable.call(source, key)
      ) {
        continue
      }

      if (key in result) {
        setOwnEnumerableValue(result, key, source[key])
      } else {
        result[key] = source[key]
      }
    }

    return result
  }
}

// Dynamic presentation fields need an absent before image on their first
// write. A custom getter owns its own missing-field and validation semantics.
export function readComputedField(
  component: IComputed<ComputedAttrs>,
  key: string
) {
  const name = key as keyof ComputedAttrs

  return component instanceof Computed &&
    component.get === Computed.prototype.get
    ? component.get(name, true)
    : component.get(name)
}

export default Computed
