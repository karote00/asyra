import type { Core } from '@asyra/core'
import type { ComputedUpdateBatch } from '@asyra/scene-tree'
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

export interface MovementTarget {
  readonly elementId: string
  readonly authored: Point
  readonly presented: Point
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

/** Session inputs only. Computed overrides can differ from the editable base. */
export function movementTargets(
  core: Core,
  model: MemberGeometry,
  ids: readonly string[]
): MovementTarget[] {
  const targets: MovementTarget[] = []
  const [x, y, z] = core.readElementPropertyValues(
    ids,
    MemberPropertyOwners.position.slot,
    coordinateKeys
  )

  for (let i = 0; i < ids.length; i++) {
    const elementId = ids[i]

    assertUnlocked(model, elementId)
    const row = model.rows.get(elementId)

    if (!row) {
      throw new Error('Member is no longer available')
    }

    const authored: Point = [x[i], y[i], z[i]]
    const presented = row.member.position

    if (!presented) {
      throw new Error('Missing movement position')
    }

    targets.push({
      elementId,
      authored,
      presented: presented.every((value, i) => value === authored[i])
        ? authored
        : presented
    })
  }

  return targets
}

/**
 * Preview compares successive points. Commit compares the final point with
 * the start, so a late one-axis sample cannot drop an earlier axis. Returning
 * to the start restores that axis's evaluated value without authoring it.
 */
export function positionChanges(
  targets: readonly MovementTarget[],
  start: Point,
  previous: Point,
  end: Point
): MemberPositionUpdate[] {
  const moveX = end[0] !== previous[0],
    moveY = end[1] !== previous[1],
    moveZ = end[2] !== previous[2]
  const updates: MemberPositionUpdate[] = []

  if (!moveX && !moveY && !moveZ) {
    return updates
  }

  const dx = end[0] - start[0],
    dy = end[1] - start[1],
    dz = end[2] - start[2]

  for (const { elementId, authored, presented } of targets) {
    const values: MemberPositionUpdate['values'] = {}

    if (moveX) {
      values.x = dx === 0 ? presented[0] : authored[0] + dx
    }

    if (moveY) {
      values.y = dy === 0 ? presented[1] : authored[1] + dy
    }

    if (moveZ) {
      values.z = dz === 0 ? presented[2] : authored[2] + dz
    }

    updates.push({ elementId, values })
  }

  return updates
}

/** A drag owns a stable target order. Reuse the buffers only for the two
 * axes that actually moved. Release still compares every axis to the origin. */
export function previewPositions(
  targets: readonly MovementTarget[],
  start: Point,
  previous: Point,
  end: Point,
  batch?: ComputedUpdateBatch
) {
  const axes = coordinateKeys
    .map((_, i) => i)
    .filter((i) => end[i] !== previous[i])

  if (!targets.length || axes.length !== 2) {
    return positionChanges(targets, start, previous, end)
  }

  const [a, b] = axes

  if (
    !batch ||
    batch.fields[0].key !== coordinateKeys[a] ||
    batch.fields[1].key !== coordinateKeys[b]
  ) {
    batch = {
      elementIds: targets.map((t) => t.elementId),
      fields: [
        { key: coordinateKeys[a], values: new Float64Array(targets.length) },
        { key: coordinateKeys[b], values: new Float64Array(targets.length) }
      ]
    }
  }

  for (let j = 0; j < axes.length; j++) {
    const axis = axes[j],
      delta = end[axis] - start[axis],
      values = batch.fields[j].values

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i]

      values[i] =
        delta === 0 ? target.presented[axis] : target.authored[axis] + delta
    }
  }

  return batch
}
