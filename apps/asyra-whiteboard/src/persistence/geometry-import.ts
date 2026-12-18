import type { CanonicalChange } from '@asyra/core/contracts'
import {
  DefaultDimensionData,
  DefaultPositionData,
  PropertyTypes,
  type CoreRawData,
  type PropertyComponentRawData
} from '@asyra/utils'
import { identity, record } from '../domain/admission'
import {
  BOARD_PROPERTY,
  BOARD_COMPONENT,
  BOARD_FRAME,
  validatePatch
} from '../domain/model'

type Element = CoreRawData['sceneTree']['elements'][string]
const positionFields = ['x', 'y', 'rotation']
const dimensionFields = ['width', 'height']
const geometry = [...positionFields, ...dimensionFields]

function geometryIds(id: string) {
  return { position: 'position:' + id, dimension: 'dimension:' + id }
}

function originalFields(property: Record<string, unknown>) {
  const count = geometry.filter((key) => Object.hasOwn(property, key)).length

  if (count && count !== geometry.length) {
    throw new Error('Incomplete board geometry')
  }

  return count !== 0
}

export function validateGeometry(
  refs: Record<string, unknown>,
  properties: Record<string, unknown>,
  board: Record<string, unknown>
) {
  if (originalFields(board)) {
    if ('position' in refs || 'dimension' in refs) {
      throw new Error('Duplicate geometry owners')
    }

    return
  }

  const position = record(properties[String(refs.position)])
  const dimension = record(properties[String(refs.dimension)])

  if (
    position.type !== PropertyTypes.POSITION ||
    dimension.type !== PropertyTypes.DIMENSION
  ) {
    throw new Error('Invalid board geometry')
  }

  validatePatch({
    x: position.x,
    y: position.y,
    rotation: position.rotation,
    width: dimension.width,
    height: dimension.height
  })
}

// Version 1 originally stored all five geometry fields on board-data. Only
// checkpoint and journal import know that layout. Core owns all live bindings.
export function createGeometryImport() {
  const original = new Set<string>()

  function split(
    component: PropertyComponentRawData
  ): PropertyComponentRawData[] {
    if (component.type !== BOARD_PROPERTY) {
      return [component]
    }

    const data = record(component)

    if (!originalFields(data)) {
      return [component]
    }

    const { x, y, rotation, width, height, ...board } = data

    validatePatch({ x, y, rotation, width, height })
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof rotation !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number'
    ) {
      throw new Error('Invalid board geometry')
    }

    const ids = geometryIds(component.id)

    identity(ids.position)
    identity(ids.dimension)
    original.add(component.id)

    return [
      { ...board, id: component.id, type: component.type },
      {
        ...DefaultPositionData,
        id: ids.position,
        type: PropertyTypes.POSITION,
        x,
        y,
        rotation,
        scaleX: 1,
        scaleY: 1
      },
      {
        ...DefaultDimensionData,
        id: ids.dimension,
        type: PropertyTypes.DIMENSION,
        width,
        height
      }
    ]
  }

  function element(data: Element) {
    const id = data.props?.[BOARD_PROPERTY]

    if (!id || !original.has(id)) {
      return data
    }

    if (data.props?.position || data.props?.dimension) {
      throw new Error('Duplicate geometry owners')
    }

    return { ...data, props: { ...data.props, ...geometryIds(id) } }
  }

  function entry<T extends { data: Element }>(item: T) {
    return { ...item, data: element(item.data) }
  }

  function checkpoint(data: CoreRawData) {
    let props: CoreRawData['props'] | undefined

    for (const id in data.sceneTree.elements) {
      const node = data.sceneTree.elements[id]

      if (node.type !== BOARD_COMPONENT && node.type !== BOARD_FRAME) {
        continue
      }

      const key = node.props?.[BOARD_PROPERTY]

      if (!key || original.has(key)) {
        continue
      }

      const component = data.props[key]

      if (!component || !originalFields(record(component))) {
        continue
      }

      if (component.id !== key || component.type !== BOARD_PROPERTY) {
        throw new Error('Invalid board property')
      }

      props ??= { ...data.props }
      for (const value of split(component)) {
        if (value.id !== key && Object.hasOwn(props, value.id)) {
          throw new Error('Duplicate geometry identity')
        }

        props[value.id] = value
      }
    }

    if (!props) {
      return data
    }

    const elements = { ...data.sceneTree.elements }

    for (const id in elements) {
      elements[id] = element(elements[id])
    }

    return { ...data, props, sceneTree: { ...data.sceneTree, elements } }
  }

  function change(value: CanonicalChange): CanonicalChange {
    if (value.kind === 'property-components') {
      const creations = value.creations?.flatMap(split)
      const removals = value.removals?.flatMap(split)

      if (!original.size) {
        return value
      }

      const updates = value.updates.map((update) => {
        if (!original.has(update.propertyId)) {
          return update
        }

        // The journal adapter emits one field per update in delivery order.
        const [key] = Object.keys(update.values)
        const ids = geometryIds(update.propertyId)

        if (positionFields.includes(key)) {
          return { ...update, propertyId: ids.position }
        }

        if (dimensionFields.includes(key)) {
          return { ...update, propertyId: ids.dimension }
        }

        return update
      })

      return { ...value, creations, removals, updates }
    }

    if (value.kind === 'subtree-restore') {
      const components = value.propsSnapshot.components.flatMap(split)

      if (!original.size) {
        return value
      }

      return {
        ...value,
        propsSnapshot: { components },
        sceneSnapshot: {
          ...value.sceneSnapshot,
          removed: value.sceneSnapshot.removed.map(entry)
        }
      }
    }

    if (!original.size) {
      return value
    }

    if (value.kind === 'element-creation') {
      return { ...value, entries: value.entries.map(entry) }
    }

    if (value.kind === 'element-removal') {
      return { ...value, removals: value.removals.map(entry) }
    }

    if (value.kind === 'subtree-removal') {
      return {
        ...value,
        change: { ...value.change, removed: value.change.removed.map(entry) }
      }
    }

    return value
  }

  return { checkpoint, change }
}
