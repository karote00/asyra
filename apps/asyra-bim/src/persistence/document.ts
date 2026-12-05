import { solidFill } from '../domain/fill.js'
import type { Core } from '@asyra/core'
import type { CoreRawData } from '@asyra/utils'
import { MemberKeys, admitMember } from '../domain/member.js'
import {
  assertModelBudget,
  ModelLimits,
  type PreparedMember
} from '../geometry/prepare.js'
import type { ModelProjection } from '../derived-state/model.js'

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)

export function admitDocument(
  serialized: string,
  model: ModelProjection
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
    (envelope.version !== MemberKeys.version && envelope.version !== '1.0.0') ||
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

  const properties = raw.props
  const entries = Object.entries(raw.sceneTree.elements)

  if (entries.length > ModelLimits.members + 1) {
    throw new Error('Model exceeds 10000 members')
  }

  const workspaces = new Set(raw.sceneTree.workspaceList)
  const prepared = new Map<string, PreparedMember>(),
    used = new Set<string>()

  assertModelBudget(
    (function* () {
      for (const [id, element] of entries) {
        if (!record(element) || element.id !== id) {
          throw new Error('Invalid member identity')
        }

        if (workspaces.has(id)) {
          continue
        }

        if (
          element.type !== MemberKeys.component ||
          !record(element.props) ||
          Object.keys(element.props).length !== 1 ||
          !workspaces.has(element.parentId)
        ) {
          throw new Error('Unsupported member graph')
        }

        const propertyId = element.props[MemberKeys.slot]

        if (typeof propertyId !== 'string' || used.has(propertyId)) {
          throw new Error('Invalid member property relation')
        }

        const property = properties[propertyId]

        if (
          !record(property) ||
          property.type !== MemberKeys.property ||
          property.id !== propertyId
        ) {
          throw new Error('Missing member data')
        }

        if (envelope.version === '1.0.0' && record(property.data)) {
          const { color, ...data } = property.data

          property.data = { ...data, fill: solidFill(color as number) }
        }

        const member = admitMember({
          ...(property.data as object),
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

  return { core: raw as unknown as CoreRawData, prepared }
}

export function createDocumentStorage(
  core: Core,
  model: ModelProjection,
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  alive: () => boolean,
  revision: () => number,
  acknowledge: (revision: number) => void,
  afterLoad: () => void
) {
  let queue: Promise<void> = Promise.resolve()

  return {
    save(): Promise<void> {
      if (!alive()) {
        return Promise.reject(new Error('Document session is closed'))
      }

      const captured = revision()
      // Core captures synchronously in this calling turn; serialize writes, not captures.
      const snapshot = core
        .save()
        .then((document) =>
          JSON.stringify({ version: MemberKeys.version, core: document })
        )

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
      const serialized = storage.getItem(MemberKeys.storage)

      if (!serialized) {
        throw new Error('No saved model on this browser')
      }

      this.load(serialized, true)
    },

    load(serialized: string, alreadyStored = false): void {
      if (!alive()) {
        throw new Error('Document session is closed')
      }

      const admitted = admitDocument(serialized, model)
      const diagnostics = core.preflightLoad(admitted.core)

      if (diagnostics.length) {
        throw new Error(diagnostics.map((d) => d.message).join('; '))
      }

      core.load(admitted.core)
      model.prepared.clear()
      admitted.prepared.forEach((value, id) => model.prepared.set(id, value))
      model.refresh()
      afterLoad()
      if (alreadyStored) {
        acknowledge(revision())
      }
    }
  }
}
