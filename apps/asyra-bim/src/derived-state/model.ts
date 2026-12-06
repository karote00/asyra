import type { Core } from '@asyra/core'
import {
  SharedDataChannelNames,
  type PropsChange,
  type SceneTreeChange
} from '@asyra/utils'
import { readSpatialDescriptor } from '@asyra/preset/spatial-contract'
import {
  SpatialBoundsOwner,
  type SpatialBounds,
  type SpatialMesh
} from '@asyra/preset/spatial'
import { MemberKeys, admitMember, type Member } from '../domain/member.js'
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
    (ids: readonly string[], membership: boolean) => void
  >()

  reads = 0

  notifications = 0

  private releaseScene: (() => void) | undefined

  private disposed = false

  constructor(private readonly core: Core) {}

  read(id: string): Member | undefined {
    this.reads++
    const raw = this.core.getElementData(id)

    if (!raw || raw.type !== MemberKeys.component) {
      return undefined
    }

    const data = this.core.getElementComputedData(id)?.data

    return admitMember({ ...(data as object), name: raw.name })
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

    for (const memberId of this.memberIds(id)) {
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

  private memberIds(parent: string): string[] {
    const children = this.core.getElementChildren(
      parent,
      0,
      Math.max(1, this.core.getElementMetadata(parent)?.childCount ?? 0)
    ).elementIds

    return children.flatMap((id) =>
      this.core.getElementMetadata(id)?.type === MemberKeys.group
        ? this.memberIds(id)
        : [id]
    )
  }

  refresh(ids?: Iterable<string>): void {
    if (this.disposed) {
      return
    }

    const targets = ids
      ? [...new Set(ids)]
      : [
          ...new Set([
            ...this.rows.keys(),
            ...this.memberIds(this.core.getCurrentWorkspaceId())
          ])
        ]
    const changed: string[] = []
    let membership = false

    for (const id of targets) {
      const member = this.read(id),
        old = this.rows.get(id)

      if (!member) {
        this.prepared.delete(id)
        if (this.rows.delete(id)) {
          changed.push(id)
          membership = true
        }

        continue
      }

      if (old && JSON.stringify(old.member) === JSON.stringify(member)) {
        continue
      }

      const pending = this.prepared.get(id)
      const receipt = this.preparation.prepare(member, pending ?? old)

      this.prepared.delete(id)
      const descriptor = readSpatialDescriptor({
        kind: 'mesh',
        shape: receipt.shape,
        position: member.position,
        rotation: member.rotation,
        color: parseInt(member.fill.color.slice(1), 16),
        opacity: member.fill.opacity,
        wireframe: false,
        selectable: true
      }) as SpatialMesh

      const bounds = this.bounds.measure([descriptor])

      if (!bounds) {
        throw new Error('Missing member bounds')
      }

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
      this.listeners.forEach((fn) => fn(changed, membership))
    }
  }

  connect(): void {
    this.core.registerDataChannelObserver<PropsChange>({
      name: 'model.properties',
      channel: SharedDataChannelNames.PROPS,

      onBatch: (changes) => this.applyPropertyChanges(changes)
    })
    this.releaseScene = this.core.subscribeToAppliedSceneChanges((changes) =>
      this.applySceneChanges(changes)
    )
  }

  applyPropertyChanges(changes: readonly PropsChange[]): void {
    const props = new Set<string>()

    for (const change of changes) {
      if ('id' in change) {
        props.add(change.id)
      } else {
        change.data.forEach((value) => props.add(value.id))
        if (change.parentId) {
          props.add(change.parentId)
        }
      }
    }

    const ids = this.core.getPropertyOwnerElementIds([...props], {
      includeRetired: true
    })

    this.core.projectLocalComputedDataFromPropertyIds([...props])
    this.refresh(ids)
  }

  applySceneChanges(changes: readonly SceneTreeChange[]): void {
    const ids = new Set<string>()

    for (const change of changes) {
      if ('id' in change) {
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

    this.refresh(ids)
  }

  dispose(): void {
    this.disposed = true
    this.releaseScene?.()
    this.releaseScene = undefined
    this.bounds.dispose()
    this.preparation.dispose()
    this.listeners.clear()
    this.rows.clear()
    this.prepared.clear()
  }
}
