import type { Core } from '@asyra/core'
import type { Point } from '../geometry/solids.js'
import type { MemberGeometry } from '../render-layers/member-geometry.js'
import type { MemberCoordinates } from '../domain/member-properties.js'
import { readMemberSource } from './member-source.js'

export interface MemberPositionUpdate {
  readonly elementId: string
  readonly values: Partial<MemberCoordinates>
}

export interface MovementTarget {
  readonly elementId: string
  readonly authored: Point
  readonly presented: Point
}

export function assertMovable(model: MemberGeometry, elementId: string) {
  if (model.hierarchy.isLocked(elementId)) {
    throw new Error('The element or its parent is locked')
  }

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
  const source = readMemberSource(core, ids, ['position'])

  for (const elementId of ids) {
    assertMovable(model, elementId)
    const authored = source.get(elementId)?.position
    const presented = model.rows.get(elementId)?.member.position

    if (!authored || !presented) {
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
