import propsManager, { type PropsManager } from '@asyra/props-manager'
import {
  arePropertyValuesEqual,
  ComputedAttrs,
  IComputed,
  IProps,
  Setter,
  type DataTypes
} from '@asyra/utils'

class Computed<T extends ComputedAttrs>
  extends Setter<T>
  implements IComputed<T>
{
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
    this.data = {
      id: ''
    } as T
  }

  private ensureKey(key: string) {
    if (key in this.data) {
      return
    }

    ;(this.data as unknown as Record<string, unknown>)[key] = undefined
  }

  setup(
    props: IProps,
    propertyNames: string[],
    initialOwnerValues?: Readonly<Record<string, unknown>>
  ): void {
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

  set<K extends keyof T>(key: K, data: T[K]) {
    this.ensureKey(key as string)
    const before = this.data[key]

    this.data[key] = data
    if (!arePropertyValuesEqual(before, data)) {
      this.emitChange({
        id: this.data.id,
        key: key as string,
        before: before as DataTypes,
        after: data as DataTypes
      })
    }
  }

  dispose() {
    // Computed owns no subscriptions; Element cleanup retains this lifecycle hook.
  }

  save(fields?: readonly string[]) {
    if (fields === undefined) {
      return { ...this.data }
    }

    return Object.fromEntries(
      [...new Set(fields)]
        .filter((field) =>
          Object.prototype.propertyIsEnumerable.call(this.data, field)
        )
        .map((field) => [field, (this.data as Record<string, unknown>)[field]])
    )
  }
}

export default Computed
