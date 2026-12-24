import type { Core } from '@asyra/core'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
import type { Point } from '../geometry/solids.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import {
  coordinateKeys,
  MemberPropertyOwners
} from '../domain/member-properties.js'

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

// Include each changed axis, including those that returned to the starting point.
export function previewPositions(
  targets: MovementOrigins,
  start: Point,
  previous: Point,
  end: Point,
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
        values: new Float64Array(targets.elementIds.length)
      }))
    }
  }

  for (let j = 0; j < axes.length; j++) {
    const a = axes[j],
      delta = end[a] - start[a],
      values = batch.fields[j].values

    if (!delta) {
      values.set(targets.authored[a])
    } else {
      const base = targets.authored[a]

      for (let i = 0; i < base.length; i++) {
        values[i] = base[i] + delta
      }
    }
  }

  return batch
}
