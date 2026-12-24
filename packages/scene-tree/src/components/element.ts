import type {
  EvnetOptions,
  ElementRawData,
  ElementAttrs,
  IElement,
  IProps,
  PropsRawData,
  ComputedAttrs
} from '@asyra/utils'
import { acknowledgeTransactionReplayApplied } from '@asyra/reactive-events'
import {
  Setter,
  IDTypes,
  NameTypes,
  EntityTypes,
  PropertyTypes,
  id,
  loadId,
  name,
  loadName
} from '@asyra/utils'
import Props from './props.js'
import Computed, { type PreparedField } from './computed.js'
import ElementChangeHandler from './element-change-handler.js'
import type { PropertyDefinition, PropsManager } from '@asyra/props-manager'
import {
  getSceneTreeInitialOwnerValues,
  getSceneTreePropsManager
} from '../props-manager-context.js'

const elementChangeHandler = new ElementChangeHandler()

type ElementDataType = Partial<ElementRawData>

const ElementProps: (keyof ElementAttrs)[] = [
  'id',
  'name',
  'parentId',
  'visible',
  'lock'
]

class Element<T extends ElementAttrs = ElementAttrs>
  extends Setter<T>
  implements IElement<T>
{
  static readonly ordinaryPropertyDefinitions: readonly PropertyDefinition[] =
    Object.freeze([
      Object.freeze({
        name: PropertyTypes.POSITION,
        type: PropertyTypes.POSITION
      }),
      Object.freeze({
        name: PropertyTypes.DIMENSION,
        type: PropertyTypes.DIMENSION
      })
    ])

  _idType: string = ''

  _nameType: string = ''

  protected computedPropertyNames: string[] = ['position', 'dimension', 'fills']

  props!: IProps

  computed!: Computed<ComputedAttrs>

  constructor(
    data?: Partial<ElementRawData>,
    idPrefix?: string,
    namePrefix?: string,
    protected readonly propsManagerOwner: PropsManager = getSceneTreePropsManager()
  ) {
    super(elementChangeHandler.addChange, acknowledgeTransactionReplayApplied)
    this._idType = idPrefix || IDTypes.ELEMENT
    this._nameType = namePrefix || NameTypes.ELEMENT

    this._init()

    if (data && Object.keys(data).length) {
      this.load(data)
    }

    this.setupProps(data?.props, getSceneTreeInitialOwnerValues())
  }

  _init(): void {
    this.data = {
      id: id(this._idType),
      type: EntityTypes.UNDEFINED,
      name: name(this._nameType),
      parentId: '',
      visible: true,
      lock: false
    } as T
  }

  load(data: ElementDataType): void {
    if (!data) {
      return
    }

    if (data.type !== EntityTypes.WORKSPACE) {
      ElementProps.forEach((propName) => {
        switch (propName) {
          case 'id': {
            const id = data.id

            if (id) {
              this.data.id = id
              loadId(id, this._idType)
            }

            break
          }

          case 'name': {
            const name = data.name

            if (name) {
              this.data.name = name
              loadName(name, this._nameType)
            }

            break
          }

          default: {
            const key = propName as keyof ElementAttrs
            const newValue = data[key] as T[keyof T]

            if (newValue !== undefined) {
              this.data[propName as keyof T] = newValue
            }
          }
        }
      })
    }
  }

  save(): ElementRawData {
    const data = {} as ElementRawData

    data.id = this.get('id')
    data.type = this.get('type')
    data.name = this.get('name')
    data.parentId = this.get('parentId')
    data.visible = this.get('visible')
    data.lock = this.get('lock')

    if (this.data.type !== EntityTypes.WORKSPACE) {
      data.props = this.props.save()
    }

    return data
  }

  assignCanonicalParentId(parentId: string): void {
    this.data.parentId = parentId
  }

  /**
   * Scene Tree canonical owner write. The matching immutable
   * UPDATE_ELEMENT_DATA evidence is prepared and delivered by SceneTree.
   */
  assignCanonicalElementData(
    values: Readonly<Partial<Pick<ElementRawData, 'name' | 'visible' | 'lock'>>>
  ): void {
    if (values.name !== undefined) {
      this.data.name = values.name as T['name']
    }

    if (values.visible !== undefined) {
      this.data.visible = values.visible as T['visible']
    }

    if (values.lock !== undefined) {
      this.data.lock = values.lock as T['lock']
    }
  }

  setupProps(
    propsData?: Partial<PropsRawData>,
    initialOwnerValues?: Readonly<Record<string, unknown>>
  ) {
    const elementId = this.get('id') as string

    if (this.data.type !== EntityTypes.WORKSPACE) {
      if (propsData) {
        this.props = new Props(elementId, propsData, this.propsManagerOwner)
      } else {
        this.props = new Props(elementId, undefined, this.propsManagerOwner)
      }

      this.computed = new Computed(
        elementId,
        this.props,
        this.computedPropertyNames,
        this.propsManagerOwner,
        initialOwnerValues
      )
    }
  }

  updateComputedData<K extends keyof ComputedAttrs>(
    key: K,
    data: ComputedAttrs[K],
    options?: EvnetOptions
  ) {
    writeComputedValue(this, key, data, undefined, options)
  }

  getAllComputedData(fields?: readonly string[]) {
    if (this.get('type') !== EntityTypes.WORKSPACE) {
      return this.computed.save(fields)
    }

    return {}
  }

  cleanup(options?: EvnetOptions) {
    this.props.cleanup(options)
    this.computed.dispose()
  }
}

function writeComputedValue<K extends keyof ComputedAttrs>(
  element: Element<ElementAttrs>,
  key: K,
  data: ComputedAttrs[K],
  field?: PreparedField,
  options?: EvnetOptions
) {
  const existing =
    field?.before !== undefined &&
    element.computed.get === Computed.prototype.get

  if (existing || element.computed.hasField(key) || !(key in element.data)) {
    if (element.computed.set === Computed.prototype.set) {
      element.computed.applyValue(key, data, field, options)
    } else {
      element.computed.set(key, data, options)
    }
  }
}

// The prepared transition belongs to the built-in setter. Custom elements
// receive optional local context and control their own notifications.
export function applyComputedFields(
  element: IElement,
  fields: readonly PreparedField[],
  options?: EvnetOptions
) {
  const builtin =
    element instanceof Element &&
    element.updateComputedData === Element.prototype.updateComputedData

  for (const field of fields) {
    const key = field.key as keyof ComputedAttrs
    const data = field.after as ComputedAttrs[keyof ComputedAttrs]

    if (builtin) {
      writeComputedValue(element, key, data, field, options)
    } else if (options) {
      element.updateComputedData(key, data, options)
    } else {
      element.updateComputedData(key, data)
    }
  }
}

// Admission has already checked each effective field. Custom setters and
// listeners still own their per-field delivery and any nested mutation.
export function applyComputedSample(
  element: IElement,
  keys: readonly string[],
  before: readonly Float64Array[],
  after: readonly Float64Array[],
  index: number,
  token: object,
  member: number,
  options?: EvnetOptions
) {
  const builtin =
    element instanceof Element &&
    element.updateComputedData === Element.prototype.updateComputedData
  const component = element.computed

  if (
    builtin &&
    component instanceof Computed &&
    component.get === Computed.prototype.get &&
    component.set === Computed.prototype.set &&
    component.applyValue === Computed.prototype.applyValue
  ) {
    component.applySample(keys, before, after, index, token, member, options)

    return true
  }

  for (let j = 0; j < keys.length; j++) {
    const key = keys[j] as keyof ComputedAttrs
    const value = after[j][index]

    if (builtin) {
      writeComputedValue(element, key, value, undefined, options)
    } else if (options) {
      element.updateComputedData(key, value, options)
    } else {
      element.updateComputedData(key, value)
    }
  }

  return false
}

export default Element
