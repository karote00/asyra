import type { Core, SharedPublication } from '@asyra/core'
import { SharedDataChannelNames, type PropsChange } from '@asyra/utils'
import { readSpatialDescriptor } from '@asyra/preset/spatial-contract'
import type { SpatialMesh } from '@asyra/preset/spatial'
import { MemberKeys, admitMember, type Member } from '../domain/member.js'
import {
  GeometryPreparation,
  ModelLimits,
  type PreparedMember
} from '../geometry/prepare.js'

export interface ModelRow extends PreparedMember {
  readonly id: string
  readonly descriptor: SpatialMesh
}
export class ModelProjection {
  readonly rows = new Map<string, ModelRow>()

  readonly preparation = new GeometryPreparation()

  readonly prepared = new Map<string, PreparedMember>()

  readonly listeners = new Set<
    (ids: readonly string[], membership: boolean) => void
  >()

  reads = 0

  notifications = 0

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

  refresh(ids?: Iterable<string>): void {
    if (this.disposed) {
      return
    }

    const targets = ids
      ? [...new Set(ids)]
      : [
          ...new Set([
            ...this.rows.keys(),
            ...this.core.getElementChildren(
              this.core.getCurrentWorkspaceId(),
              0,
              ModelLimits.members
            ).elementIds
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
        color: member.color,
        opacity: 1,
        wireframe: false,
        selectable: true
      }) as SpatialMesh

      this.rows.set(id, Object.freeze({ ...receipt, id, descriptor }))
      membership ||= !old
      changed.push(id)
    }

    if (changed.length) {
      this.notifications++
      this.listeners.forEach((fn) => fn(changed, membership))
    }
  }

  publish(publications: readonly SharedPublication[]): void {
    const ids = new Set<string>(),
      props = new Set<string>()

    for (const publication of publications) {
      for (const slice of publication.slices) {
        for (const batch of slice.batches) {
          for (const delivery of batch.deliveries) {
            if (batch.channel === SharedDataChannelNames.SCENE_TREE) {
              delivery.orderedIds.forEach((id) => ids.add(id))
            } else if (batch.channel === SharedDataChannelNames.PROPS) {
              const change = delivery.payload as PropsChange

              if ('id' in change) {
                props.add(change.id)
              } else {
                change.data.forEach((value) => props.add(value.id))
                if (change.parentId) {
                  props.add(change.parentId)
                }
              }
            }
          }
        }
      }
    }

    this.core
      .getPropertyOwnerElementIds([...props], { includeRetired: true })
      .forEach((id) => ids.add(id))
    this.refresh(ids)
  }

  dispose(): void {
    this.disposed = true
    this.listeners.clear()
    this.rows.clear()
    this.prepared.clear()
  }
}
