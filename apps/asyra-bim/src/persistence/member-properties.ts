import { memberPropertySchemas } from '../domain/member-property-schema.js'
import type { CoreRawData } from '@asyra/utils'
import { MemberKeys, memberPropertyFields } from '../domain/member.js'
import {
  MemberPropertyOwners,
  ownerValues,
  memberValue
} from '../domain/member-properties.js'

/** Sample/import sources may have no authored IDs yet. Live files carry all slots. */
export function toRuntimeMemberProperties(
  core: CoreRawData,
  propertyOwners?: Readonly<Record<string, unknown>>
): CoreRawData {
  const props: Record<string, unknown> = Object.assign(
    Object.create(null),
    core.props
  )
  const elements: Record<string, unknown> = { ...core.sceneTree.elements }
  let members = 0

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
    const stored = propertyOwners?.[propertyId]

    members++
    if (
      propertyOwners &&
      (!Object.hasOwn(propertyOwners, propertyId) ||
        !stored ||
        typeof stored !== 'object' ||
        Array.isArray(stored) ||
        Object.keys(stored).length !== memberPropertyFields.length)
    ) {
      throw new Error('Invalid stored member slots')
    }

    for (const key of memberPropertyFields) {
      const owner = MemberPropertyOwners[key]
      let ownerId = propertyId

      if (stored) {
        const id = (stored as Record<string, unknown>)[owner.slot]

        if (
          typeof id !== 'string' ||
          !id.trim() ||
          (key === 'geometry' ? id !== propertyId : Object.hasOwn(props, id))
        ) {
          throw new Error('Invalid stored member property identity')
        }

        ownerId = id
      } else if (key !== 'geometry') {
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

  if (propertyOwners && Object.keys(propertyOwners).length !== members) {
    throw new Error('Orphan stored member slots')
  }

  return {
    ...core,
    props,
    sceneTree: { ...core.sceneTree, elements }
  } as unknown as CoreRawData
}

/** Join detached owners only for durable output, preserving element and stored property identities. */
export function toStoredMemberProperties(
  core: CoreRawData,
  indexGeometry?: (geometry: unknown) => unknown,
  propertyOwners?: Record<string, unknown>
): CoreRawData {
  // Each valid stored property has one member owner. Emit the compact
  // document directly instead of copying every runtime slot and deleting it.
  const props: Record<string, unknown> = Object.create(null)
  const elements: Record<string, unknown> = Object.create(null)
  const owned = new Set<string>()

  for (const elementId of Object.keys(core.sceneTree.elements)) {
    const element = core.sceneTree.elements[elementId]

    if (element.type !== MemberKeys.component) {
      elements[elementId] = element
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
      const { fields } = memberPropertySchemas[key]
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
        Object.keys(property).length !== fields.length + 2 ||
        !fields.every((field) => Object.hasOwn(property, field.key))
      ) {
        throw new Error('Invalid runtime member property ownership')
      }

      owned.add(ownerId)
      if (key === 'geometry' && indexGeometry) {
        data[key] = indexGeometry(property.geometry)
      } else {
        data[key] = memberValue(key, property)
      }
    }

    props[propertyId] = data
    if (propertyOwners) {
      propertyOwners[propertyId] = relations
    }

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
