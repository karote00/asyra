import propsManager, { type PropsManager } from '@asyra/props-manager'
import {
  arePropertyValuesEqual,
  setOwnEnumerableValue,
  ComputedAttrs,
  IComputed,
  IProps,
  Setter,
  type DataTypes,
  type EVENT_OPTIONS,
  type SetterChangeRecord,
  type UpdateElementBatchChange
} from '@asyra/utils'

export type PreparedField = UpdateElementBatchChange['changes'][number]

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

  applySample(
    keys: readonly string[],
    after: readonly Float64Array[],
    i: number,
    token: object,
    member: number,
    options?: EVENT_OPTIONS
  ) {
    if (this.hasChangeListeners) {
      for (let j = 0; j < keys.length; j++) {
        this.set(keys[j] as keyof T, after[j][i] as T[keyof T], options)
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
