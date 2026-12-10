import { renderScale } from '../geometry/scale.js'
import { MemberBoundsFields, MemberSpatialFields } from '../domain/member.js'
import { HierarchyProjection } from './hierarchy.js'
import {
  EventTypes,
  subscribeToEventBatches,
  type Core,
  type AllEvent
} from '@asyra/core'
import {
  subscribeToAppliedEventBatches,
  type UpdateComputedDataEvent,
  type UpdateComputedDataBatchEvent,
  type UpdateComputedDataPatchEvent
} from '@asyra/reactive-events'
import { SCENE_TREE_ACTIONS, type SceneTreeChange } from '@asyra/utils'
import { readSpatialDescriptor } from '@asyra/preset/spatial-contract'
import {
  SpatialBoundsOwner,
  type SpatialBounds,
  type SpatialMesh
} from '@asyra/preset/spatial'
import {
  MemberKeys,
  admitMember,
  memberPropertyFields,
  memberPropertyAdmission,
  type MemberPropertyField,
  type Member
} from '../domain/member.js'
import {
  GeometryPreparation,
  type PreparedMember
} from '../geometry/prepare.js'

export interface ModelRow extends PreparedMember {
  readonly id: string
  readonly descriptor: SpatialMesh
  readonly bounds: SpatialBounds
}
export class ModelProjection {
  readonly rows = new Map<string, ModelRow>()

  private readonly bounds = new SpatialBoundsOwner()

  readonly preparation = new GeometryPreparation()

  readonly prepared = new Map<string, PreparedMember>()

  readonly listeners = new Set<
    (
      ids: readonly string[],
      membership: boolean,
      fields: ReadonlyMap<string, ReadonlySet<keyof Member>>
    ) => void
  >()

  triangleCount = 0

  reads = 0

  notifications = 0

  private connected = false

  private sceneSubscription?: ReturnType<typeof subscribeToEventBatches>

  private computedSubscription?: ReturnType<
    typeof subscribeToAppliedEventBatches
  >

  private disposed = false

  readonly hierarchy: HierarchyProjection

  constructor(private readonly core: Core) {
    this.hierarchy = new HierarchyProjection(core)
  }

  read(
    id: string,
    changedFields?: ReadonlySet<keyof Member>,
    applied?: Partial<Member>
  ): Member | undefined {
    this.reads++
    const previous = changedFields ? this.rows.get(id) : undefined

    if (previous && changedFields) {
      const keys = memberPropertyFields.filter((key) => changedFields.has(key))
      const values =
        applied ??
        (keys.length ? this.core.getElementComputedData(id, keys) : {})

      if (!values) {
        return undefined
      }

      const admitted = Object.fromEntries(
        keys.map((key) => [key, memberPropertyAdmission[key](values[key])])
      )
      const name = changedFields.has('name')
        ? this.core.getElementMetadata(id)?.name
        : previous.member.name

      return Object.freeze({ ...previous.member, ...admitted, name }) as Member
    }

    const raw = this.core.getElementData(id)

    if (!raw || raw.type !== MemberKeys.component) {
      return undefined
    }

    const computed = this.core.getElementComputedData(id, [
      ...memberPropertyFields
    ])

    return admitMember({ ...computed, name: raw.name })
  }

  readBounds(id: string): SpatialBounds | null {
    const row = this.rows.get(id)

    if (row) {
      return row.bounds
    }

    if (this.core.getElementMetadata(id)?.type !== MemberKeys.group) {
      return null
    }

    let result: {
      min: [number, number, number]
      max: [number, number, number]
    } | null = null

    for (const memberId of this.hierarchy.rows.get(id)?.members ?? []) {
      const bounds = this.rows.get(memberId)?.bounds

      if (!bounds) {
        continue
      }

      if (!result) {
        result = { min: [...bounds.min], max: [...bounds.max] }
      } else {
        for (let axis = 0; axis < 3; axis++) {
          result.min[axis] = Math.min(result.min[axis], bounds.min[axis])
          result.max[axis] = Math.max(result.max[axis], bounds.max[axis])
        }
      }
    }

    return result
  }

  refresh(
    ids?: Iterable<string>,
    requested?: ReadonlyMap<string, ReadonlySet<keyof Member>>,
    applied?: ReadonlyMap<string, Partial<Member>>
  ): void {
    if (this.disposed) {
      return
    }

    if (!ids) {
      this.hierarchy.reset()
    }

    const targets = ids
      ? [...new Set(ids)]
      : [
          ...new Set([
            ...this.rows.keys(),
            ...(this.hierarchy.rows.get(this.core.getCurrentWorkspaceId())
              ?.members ?? [])
          ])
        ]
    const changed: string[] = []
    let membership = false
    const detail = new Map<string, ReadonlySet<keyof Member>>()

    for (const id of targets) {
      const member = this.read(id, requested?.get(id), applied?.get(id)),
        old = this.rows.get(id)

      if (!member) {
        this.prepared.delete(id)
        if (old && this.rows.delete(id)) {
          this.triangleCount -= old.shape.indices.length / 3
          changed.push(id)
          membership = true
        }

        continue
      }

      const fields = new Set<keyof Member>(
        (requested?.get(id)
          ? [...(requested.get(id) ?? [])]
          : ['name', ...memberPropertyFields]
        ).filter(
          (key) =>
            !old ||
            JSON.stringify(old.member[key as keyof Member]) !==
              JSON.stringify(member[key as keyof Member])
        ) as (keyof Member)[]
      )

      if (old && !fields.size) {
        continue
      }

      detail.set(id, fields)

      const pending = this.prepared.get(id)
      const receipt =
        old && !fields.has('geometry') && !fields.has('scale')
          ? { member, shape: old.shape, geometryKey: old.geometryKey }
          : this.preparation.prepare(member, pending ?? old)

      this.prepared.delete(id)
      const spatial =
        !old ||
        MemberSpatialFields.some((key) => fields.has(key as keyof Member))
      const descriptor = spatial
        ? (readSpatialDescriptor({
            kind: 'mesh',
            shape: receipt.shape,
            position: member.position,
            rotation: member.rotation,
            scale: renderScale(member.scale),
            color: parseInt(member.fill.color.slice(1), 16),
            opacity: member.fill.opacity,
            wireframe: false,
            selectable: true
          }) as SpatialMesh)
        : old.descriptor

      const bounds =
        !old ||
        MemberBoundsFields.some((key) => fields.has(key as keyof Member))
          ? this.bounds.measure([descriptor])
          : old.bounds

      if (!bounds) {
        throw new Error('Missing member bounds')
      }

      this.triangleCount +=
        (receipt.shape.indices.length - (old?.shape.indices.length ?? 0)) / 3
      this.rows.set(
        id,
        Object.freeze({
          ...receipt,
          id,
          descriptor,
          bounds
        })
      )
      membership ||= !old
      changed.push(id)
    }

    if (changed.length) {
      this.notifications++
      this.listeners.forEach((fn) => fn(changed, membership, detail))
    }
  }

  connect(): void {
    if (this.connected || this.disposed) {
      throw new Error('Model projection is already connected or disposed')
    }

    this.computedSubscription = subscribeToAppliedEventBatches((events) => {
      if (!this.disposed) {
        this.applyComputedChanges(events)
      }
    })
    const { projectionOwner } = this.core.getPresetDependencies().sceneTree

    this.sceneSubscription = subscribeToEventBatches((events) => {
      if (this.disposed) {
        return
      }

      const changes = events.flatMap((event) => {
        if (event.type !== EventTypes.SCENE_TREE_CHANGED) {
          return []
        }

        const payload = (
          event as {
            payload: {
              projectionOwner: symbol
              changes: readonly SceneTreeChange[]
            }
          }
        ).payload

        return payload.projectionOwner === projectionOwner
          ? payload.changes
          : []
      })

      if (changes.length) {
        this.applySceneChanges(changes)
      }
    })
    this.connected = true
  }

  applyComputedChanges(events: readonly AllEvent[]): void {
    const fields = new Map<string, Set<keyof Member>>()
    const applied = new Map<string, Partial<Member>>()

    for (const event of events) {
      if (
        event.type !== EventTypes.UPDATE_COMPUTED_DATA &&
        event.type !== EventTypes.UPDATE_COMPUTED_DATA_PATCH
      ) {
        continue
      }

      const payload = (
        event as
          | UpdateComputedDataEvent
          | UpdateComputedDataBatchEvent
          | UpdateComputedDataPatchEvent
      ).payload

      // Add/load owns row initialization. Never seed a partial member from an update.
      if (!this.rows.has(payload.id)) {
        continue
      }

      const keys = fields.get(payload.id) ?? new Set<keyof Member>()
      const values = applied.get(payload.id) ?? {}

      const accept = (key: string, after: unknown, replacement: boolean) => {
        if (!memberPropertyFields.includes(key as MemberPropertyField)) {
          return
        }

        keys.add(key as MemberPropertyField)
        if (replacement) {
          Object.assign(values, { [key]: after })
        } else {
          Reflect.deleteProperty(values, key)
        }
      }

      if ('key' in payload) {
        if (payload.owner !== 'computed') {
          continue
        }

        accept(payload.key, payload.after, true)
      } else if ('changes' in payload) {
        if (payload.changes.some((change) => change.owner !== 'computed')) {
          continue
        }

        payload.changes.forEach(({ key, after }) => accept(key, after, true))
      } else {
        Object.entries(payload.patch.values ?? {}).forEach(([key, value]) =>
          accept(key, value.after, true)
        )
        Object.keys(payload.patch.records ?? {}).forEach((key) =>
          accept(key, undefined, false)
        )
      }

      if (keys.size) {
        fields.set(payload.id, keys)
        applied.set(payload.id, values)
      }
    }

    for (const [id, keys] of fields) {
      const values = applied.get(id)

      if (!values) {
        throw new Error('Missing applied computed fields')
      }

      const patched = [...keys].filter((key) => !Object.hasOwn(values, key))

      if (patched.length) {
        Object.assign(values, this.core.getElementComputedData(id, patched))
      }
    }

    if (fields.size) {
      this.refresh(fields.keys(), fields, applied)
    }
  }

  applySceneChanges(changes: readonly SceneTreeChange[]): void {
    this.hierarchy.apply(changes)
    const ids = new Set<string>()
    const fields = new Map<string, ReadonlySet<keyof Member>>()

    for (const change of changes) {
      if ('id' in change) {
        if (
          change.action === SCENE_TREE_ACTIONS.UPDATE_ELEMENT_DATA &&
          'changes' in change &&
          change.changes.every(
            ({ key }) => key === 'name' || key === 'lock' || key === 'visible'
          )
        ) {
          if (!change.changes.some(({ key }) => key === 'name')) {
            continue
          }

          fields.set(change.id, new Set(['name']))
        }

        ids.add(change.id)
      } else if ('entries' in change) {
        change.entries.forEach(({ data }) => ids.add(data.id))
      } else if ('removed' in change) {
        change.removed.forEach(({ elementId }) => ids.add(elementId))
      } else if ('moves' in change) {
        change.moves.forEach(({ elementId }) => ids.add(elementId))
      } else if ('data' in change) {
        ids.add(change.data.id)
      }
    }

    this.refresh(ids, fields)
  }

  dispose(): void {
    this.disposed = true
    if (this.connected) {
      this.sceneSubscription?.unsubscribe()
      this.sceneSubscription = undefined
      this.computedSubscription?.unsubscribe()
      this.computedSubscription = undefined
      this.connected = false
    }

    this.hierarchy.dispose()
    this.bounds.dispose()
    this.preparation.dispose()
    this.listeners.clear()
    this.rows.clear()
    this.triangleCount = 0
    this.prepared.clear()
  }
}
