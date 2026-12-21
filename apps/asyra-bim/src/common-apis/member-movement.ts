import type { Core, ComputedUpdateBatch } from '@asyra/core'
import type { Point } from '../geometry/solids.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import {
  coordinateKeys,
  MemberPropertyOwners,
  type MemberCoordinates
} from '../domain/member-properties.js'

export interface MemberPositionUpdate {
  readonly elementId: string
  readonly values: Partial<MemberCoordinates>
}

export interface MovementOrigins {
  readonly elementIds: readonly string[]
  readonly authored: readonly Float64Array[]
}

function assertUnlocked(model: MemberGeometry, elementId: string) {
  if (model.hierarchy.isLocked(elementId)) {
    throw new Error('The element or its parent is locked')
  }
}

export function assertMovable(model: MemberGeometry, elementId: string) {
  assertUnlocked(model, elementId)
  if (!model.rows.has(elementId)) {
    throw new Error('Member is no longer available')
  }
}

export function movementOrigins(
  core: Core,
  model: MemberGeometry,
  ids: readonly string[]
): MovementOrigins {
  for (const id of ids) {
    assertMovable(model, id)
  }

  const authored = core.readElementPropertyValues(
    ids,
    MemberPropertyOwners.position.slot,
    coordinateKeys
  )

  return { elementIds: ids, authored }
}

// The current effective sample may contain restored axes. The retained
// authored fields only contain net changes and are handed off in schema order.
export function previewPositions(
  targets: MovementOrigins,
  start: Point,
  previous: Point,
  end: Point,
  edits: Map<number, Float64Array>,
  batch?: ComputedUpdateBatch
) {
  const axes = coordinateKeys
    .map((_, i) => i)
    .filter((i) => end[i] !== previous[i])

  if (!targets.elementIds.length || !axes.length) {
    return
  }

  if (
    !batch ||
    batch.fields.length !== axes.length ||
    axes.some((a, i) => batch?.fields[i].key !== coordinateKeys[a])
  ) {
    batch = {
      elementIds: targets.elementIds,
      fields: axes.map((a) => ({
        key: coordinateKeys[a],
        values: edits.get(a) ?? new Float64Array(targets.elementIds.length)
      }))
    }
  }

  for (let j = 0; j < axes.length; j++) {
    const a = axes[j],
      delta = end[a] - start[a],
      values = batch.fields[j].values

    if (!delta) {
      values.set(targets.authored[a])
      edits.delete(a)
    } else {
      const base = targets.authored[a]

      for (let i = 0; i < base.length; i++) {
        values[i] = base[i] + delta
      }

      edits.set(a, values)
    }
  }

  return batch
}

export function movementEdits(
  targets: MovementOrigins,
  edits: ReadonlyMap<number, Float64Array>
): MemberPositionUpdate[] {
  const fields = coordinateKeys.flatMap((key, i) => {
    const values = edits.get(i)

    return values ? [{ key, values }] : []
  })

  return targets.elementIds.map((elementId, i) => {
    const values: Partial<MemberCoordinates> = {}

    for (const field of fields) {
      values[field.key] = field.values[i]
    }

    return { elementId, values }
  })
}
