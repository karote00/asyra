import type { CoreRawData } from '@asyra/utils'
import { MemberKeys, memberPropertyFields } from '../domain/member.js'
import {
  MemberPropertyOwners,
  ownerValues,
  positionTuple,
  coordinateKeys
} from '../domain/member-properties.js'

/** Split validated stored members once at load; runtime owner IDs never enter the file. */
export function toRuntimeMemberProperties(core: CoreRawData): CoreRawData {
  const props: Record<string, unknown> = { ...core.props }
  const elements: Record<string, unknown> = { ...core.sceneTree.elements }

  for (const [elementId, element] of Object.entries(core.sceneTree.elements)) {
    if (element.type !== MemberKeys.component) {
      continue
    }

    const propertyId = element.props?.[MemberKeys.storedSlot]

    if (typeof propertyId !== 'string' || !Object.hasOwn(props, propertyId)) {
      throw new Error('Missing stored member property')
    }

    const property = props[propertyId] as Record<string, unknown>
    const relations: Record<string, string> = {}

    for (const key of memberPropertyFields) {
      const owner = MemberPropertyOwners[key]
      let ownerId = propertyId

      if (key !== 'geometry') {
        let suffix = 0

        ownerId = `${propertyId}:${key}`
        while (Object.hasOwn(props, ownerId)) {
          ownerId = `${propertyId}:${key}:${++suffix}`
        }
      }

      props[ownerId] = {
        id: ownerId,
        type: owner.type,
        ...ownerValues(key, property[key])
      }
      relations[owner.slot] = ownerId
    }

    elements[elementId] = { ...element, props: relations }
  }

  return {
    ...core,
    props,
    sceneTree: { ...core.sceneTree, elements }
  } as unknown as CoreRawData
}

/** Join detached owners only for durable output, preserving element and stored property identities. */
export function toStoredMemberProperties(core: CoreRawData): CoreRawData {
  const props: Record<string, unknown> = { ...core.props }
  const elements: Record<string, unknown> = { ...core.sceneTree.elements }
  const owned = new Set<string>()

  for (const [elementId, element] of Object.entries(core.sceneTree.elements)) {
    if (element.type !== MemberKeys.component) {
      continue
    }

    const relations: Readonly<Record<string, string | undefined>> =
      element.props ?? {}
    const propertyId = relations[MemberPropertyOwners.geometry.slot]

    if (
      typeof propertyId !== 'string' ||
      Object.keys(relations).length !== memberPropertyFields.length
    ) {
      throw new Error('Invalid runtime member property relations')
    }

    const data: Record<string, unknown> = {
      id: propertyId,
      type: MemberKeys.storedProperty
    }

    for (const key of memberPropertyFields) {
      const owner = MemberPropertyOwners[key]
      const ownerId = relations[owner.slot]
      const property = (typeof ownerId === 'string'
        ? core.props[ownerId]
        : undefined) as unknown as Record<string, unknown> | undefined

      if (
        typeof ownerId !== 'string' ||
        !property ||
        property.id !== ownerId ||
        property.type !== owner.type ||
        owned.has(ownerId) ||
        Object.keys(property).length !== (key === 'position' ? 5 : 3) ||
        !(key === 'position'
          ? coordinateKeys.every((axis) => Object.hasOwn(property, axis))
          : Object.hasOwn(property, key))
      ) {
        throw new Error('Invalid runtime member property ownership')
      }

      owned.add(ownerId)
      data[key] = key === 'position' ? positionTuple(property) : property[key]
      Reflect.deleteProperty(props, ownerId)
    }

    props[propertyId] = data
    elements[elementId] = {
      ...element,
      props: { [MemberKeys.storedSlot]: propertyId }
    }
  }

  if (owned.size !== Object.keys(core.props).length) {
    throw new Error('Invalid runtime member property ownership')
  }

  return {
    ...core,
    props,
    sceneTree: { ...core.sceneTree, elements }
  } as unknown as CoreRawData
}
