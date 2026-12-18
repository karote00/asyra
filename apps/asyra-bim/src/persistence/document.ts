import { migrateLegacyTransform } from './legacy-transform.js'
import { IdentityDeformation } from '../geometry/affine.js'
import {
  toRuntimeMemberProperties,
  toStoredMemberProperties
} from './member-properties.js'
import { solidFill } from '../domain/fill.js'
import type { Core } from '@asyra/core'
import type { CoreRawData } from '@asyra/utils'
import {
  MemberKeys,
  admitMember,
  admitMemberData,
  admitGeometry,
  memberPropertyFields
} from '../domain/member.js'
import {
  assertModelBudget,
  ModelLimits,
  type PreparedMember
} from '../geometry/prepare.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

/** Compact detached publication snapshots without changing canonical member data. */
export function serializeDocument(core: CoreRawData): string {
  return serializeStoredDocument(toStoredMemberProperties(core))
}

export function serializeStoredDocument(core: CoreRawData): string {
  const geometryTable: unknown[] = []
  const indices = new Map<string, number>()
  const props = Object.fromEntries(
    Object.entries(core.props ?? {}).map(([id, raw]) => {
      const property = raw as unknown as Record<string, unknown>

      if (
        property.type !== MemberKeys.storedProperty ||
        !record(property.geometry)
      ) {
        return [id, raw]
      }

      const key = JSON.stringify(property.geometry)
      let index = indices.get(key)

      if (index === undefined) {
        index = geometryTable.length
        indices.set(key, index)
        geometryTable.push(property.geometry)
      }

      return [id, { ...property, geometry: index }]
    })
  )

  return JSON.stringify({
    version: MemberKeys.version,
    geometryTable,
    core: { ...core, props }
  })
}

export function admitDocument(
  serialized: string,
  model: MemberGeometry
): {
  core: CoreRawData
  prepared: Map<string, PreparedMember>
} {
  if (serialized.length > ModelLimits.documentCharacters) {
    throw new Error('Document exceeds 20 MB')
  }

  const envelope: unknown = JSON.parse(serialized)

  if (
    !record(envelope) ||
    ![
      MemberKeys.version,
      '7.0.0',
      '6.0.0',
      '5.0.0',
      '4.0.0',
      '3.0.0',
      '2.0.0',
      '1.0.0'
    ].includes(envelope.version as string) ||
    !record(envelope.core)
  ) {
    throw new Error('Unsupported model document')
  }

  const raw = envelope.core

  if (
    !record(raw.sceneTree) ||
    !record(raw.sceneTree.elements) ||
    !record(raw.props) ||
    !Array.isArray(raw.sceneTree.workspaceList)
  ) {
    throw new Error('Invalid model graph')
  }

  if (
    raw.sceneTree.workspaceList.length !== 1 ||
    raw.sceneTree.workspaceList[0] !== raw.sceneTree.workspace
  ) {
    throw new Error('A model document requires exactly one active workspace')
  }

  if (
    envelope.version !== MemberKeys.version &&
    envelope.version !== '7.0.0' &&
    envelope.version !== '6.0.0' &&
    envelope.version !== '5.0.0'
  ) {
    for (const [propertyId, property] of Object.entries(raw.props)) {
      if (!record(property) || !record(property.data)) {
        throw new Error('Invalid legacy model property')
      }

      const data = {
        ...property.data,
        deformation: IdentityDeformation
      } as Record<string, unknown>

      if (envelope.version === '1.0.0') {
        data.fill = solidFill(data.color as number)
        delete data.color
      }

      if (envelope.version === '4.0.0') {
        if (Object.hasOwn(data, 'position')) {
          throw new Error('Unexpected legacy position field')
        }

        data.position = property.position
      }

      if (
        Object.keys(data).length !== memberPropertyFields.length ||
        memberPropertyFields.some(
          (key) => !Object.hasOwn(data, key === 'scale' ? 'deformation' : key)
        )
      ) {
        throw new Error('Unsupported legacy member fields')
      }

      const { id, type } = property

      raw.props[propertyId] = { id, type, ...data }
    }
  }

  if (
    [MemberKeys.version, '7.0.0', '6.0.0', '5.0.0', '4.0.0', '3.0.0'].includes(
      envelope.version as string
    )
  ) {
    if (
      !Array.isArray(envelope.geometryTable) ||
      envelope.geometryTable.length > ModelLimits.members
    ) {
      throw new Error('Invalid model geometry table')
    }

    const table = envelope.geometryTable.map(admitGeometry)
    const lengths = table.map((g) => JSON.stringify(g).length)
    let expanded = serialized.length

    for (const property of Object.values(raw.props)) {
      if (!record(property)) {
        throw new Error('Invalid model property')
      }

      const index = property.geometry

      if (
        typeof index !== 'number' ||
        !Number.isSafeInteger(index) ||
        index < 0 ||
        index >= table.length
      ) {
        throw new Error('Invalid geometry table reference')
      }

      expanded += lengths[index]
      if (expanded > ModelLimits.documentCharacters) {
        throw new Error('Expanded model exceeds document budget')
      }

      property.geometry = table[index]
    }
  }

  if (envelope.version === '5.0.0') {
    for (const property of Object.values(raw.props)) {
      if (!record(property) || Object.hasOwn(property, 'deformation')) {
        throw new Error('Invalid version 5 member')
      }

      property.deformation = IdentityDeformation
    }
  }

  if (envelope.version !== MemberKeys.version) {
    for (const [propertyId, property] of Object.entries(raw.props)) {
      if (!record(property)) {
        throw new Error('Invalid legacy property')
      }

      const { id, type, ...data } = property

      raw.props[propertyId] = { id, type, ...migrateLegacyTransform(data) }
    }
  }

  const properties = raw.props
  const entries = Object.entries(raw.sceneTree.elements)

  if (entries.length > ModelLimits.members * 2 + 1) {
    throw new Error('Model exceeds 10000 members')
  }

  const workspaces = new Set(raw.sceneTree.workspaceList)
  const prepared = new Map<string, PreparedMember>(),
    used = new Set<string>()

  const elements = raw.sceneTree.elements
  const groups = new Set(
    entries
      .filter(([, e]) => record(e) && e.type === MemberKeys.group)
      .map(([id]) => id)
  )

  if (entries.length - groups.size - 1 > ModelLimits.members) {
    throw new Error('Model exceeds 10000 members')
  }

  for (const [id, element] of entries) {
    if (workspaces.has(id)) {
      continue
    }

    if (!record(element)) {
      throw new Error('Invalid hierarchy node')
    }

    let parent = element.parentId
    const visited = new Set([id])

    while (!workspaces.has(parent)) {
      if (
        typeof parent !== 'string' ||
        !groups.has(parent) ||
        visited.has(parent) ||
        visited.size > 8
      ) {
        throw new Error('Invalid group hierarchy')
      }

      visited.add(parent)
      parent = (elements[parent] as Record<string, unknown>).parentId
    }
  }

  assertModelBudget(
    (function* () {
      for (const [id, element] of entries) {
        if (!record(element) || element.id !== id) {
          throw new Error('Invalid member identity')
        }

        if (workspaces.has(id)) {
          continue
        }

        if (groups.has(id)) {
          if (
            !record(element.props) ||
            Object.keys(element.props).length ||
            typeof element.name !== 'string'
          ) {
            throw new Error('Invalid group data')
          }

          continue
        }

        if (
          element.type !== MemberKeys.component ||
          !record(element.props) ||
          Object.keys(element.props).length !== 1 ||
          !(
            workspaces.has(element.parentId) ||
            groups.has(element.parentId as string)
          )
        ) {
          throw new Error('Unsupported member graph')
        }

        const propertyId = element.props[MemberKeys.storedSlot]

        if (typeof propertyId !== 'string' || used.has(propertyId)) {
          throw new Error('Invalid member property relation')
        }

        const property = properties[propertyId]

        if (
          !record(property) ||
          property.type !== MemberKeys.storedProperty ||
          property.id !== propertyId
        ) {
          throw new Error('Missing member data')
        }

        const { id: _propertyId, type: _type, ...data } = property
        const member = admitMember({
          ...admitMemberData(data),
          name: element.name
        })

        used.add(propertyId)
        const receipt = model.preparation.prepare(member)

        prepared.set(id, receipt)
        yield receipt
      }
    })()
  )

  for (const id of Object.keys(properties)) {
    if (!used.has(id)) {
      throw new Error('Orphan or unsupported model property')
    }
  }

  return {
    core: toRuntimeMemberProperties(raw as unknown as CoreRawData),
    prepared
  }
}

export function createDocumentStorage(
  core: Core,
  model: MemberGeometry,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  alive: () => boolean,
  revision: () => number,
  acknowledge: (revision: number) => void,
  afterLoad: () => void
) {
  let queue: Promise<void> = Promise.resolve()

  const preflight = (serialized: string) => {
    if (!alive()) {
      throw new Error('Document session is closed')
    }

    const admitted = admitDocument(serialized, model)
    const diagnostics = core.preflightLoad(admitted.core)

    if (diagnostics.length) {
      throw new Error(diagnostics.map((d) => d.message).join('; '))
    }

    return admitted
  }

  return {
    preflight,

    save(): Promise<void> {
      if (!alive()) {
        return Promise.reject(new Error('Document session is closed'))
      }

      if (!storage) {
        return Promise.reject(new Error('Local storage is disabled'))
      }

      const captured = revision()
      // Core captures synchronously in this calling turn; serialize writes, not captures.
      const snapshot = core.save().then(serializeDocument)

      void snapshot.catch(() => undefined)
      const write = queue
        .catch(() => undefined)
        .then(async () => {
          storage.setItem(MemberKeys.storage, await snapshot)
          if (alive()) {
            acknowledge(captured)
          }
        })

      queue = write

      return write
    },

    settled: () => queue.catch(() => undefined),

    reopen(): void {
      const serialized = storage?.getItem(MemberKeys.storage)

      if (!serialized) {
        throw new Error('No saved model on this browser')
      }

      this.load(serialized, true)
    },

    load(serialized: string, alreadyStored = false): void {
      const admitted = preflight(serialized)

      model.reset()
      core.load(admitted.core)
      model.hierarchy.reset()
      afterLoad()
      if (alreadyStored) {
        acknowledge(revision())
      }
    }
  }
}
