import type { Core } from '@asyra/core'
import { PropertyTypes } from '@asyra/utils'
import type { Point } from '../domain/model'
import type { BoardProjection } from '../projections/board'

interface Target {
  id: string
  x: number
  y: number
  sample?: Point
  presented?: Point
  cosine: number
  sine: number
}

export function movementTargets(
  core: Core,
  board: BoardProjection,
  ids: readonly string[]
) {
  const targets: Target[] = []
  let parentId: string | undefined
  let cosine = 1,
    sine = 0

  if (!ids.length) {
    return targets
  }

  const positions = core.readElementPropertyTargets(
    ids.map((elementId) => ({
      elementId,
      propertyName: PropertyTypes.POSITION,
      path: []
    }))
  )

  for (let i = 0; i < ids.length; i++) {
    const id = ids[i]
    const { x, y } = positions[i].effective
    const node = board.nodes.read(id)

    if (!node || typeof x !== 'number' || typeof y !== 'number') {
      throw new Error('Missing move target position')
    }

    if (parentId !== node.parentId) {
      parentId = node.parentId
      const angle = board.worldNodes.get(parentId)?.rotation ?? 0

      cosine = Math.cos(angle)
      sine = Math.sin(angle)
    }

    targets.push({
      id,
      x,
      y,
      cosine,
      sine,
      sample: undefined,
      presented:
        node.x === x && node.y === y ? undefined : { x: node.x, y: node.y }
    })
  }

  return targets
}

// Only an independent projection change invalidates the parent transform.
// Retain the drag origin even if an intervening preview changed the local pose.
function refreshMovementTarget(board: BoardProjection, target: Target) {
  const node = board.get(target.id)

  if (!node) {
    throw new Error('Unknown board object')
  }

  const angle = board.worldNodes.get(node.parentId)?.rotation ?? 0

  target.cosine = Math.cos(angle)
  target.sine = Math.sin(angle)

  return node
}

export function moved(
  target: Target,
  dx: number,
  dy: number,
  mode: 'preview' | 'commit' | 'nudge' = 'preview'
): Point {
  const { cosine, sine } = target
  const x = target.x + cosine * dx + sine * dy
  const y = target.y - sine * dx + cosine * dy

  if (mode === 'nudge') {
    return { x, y }
  }

  if (mode === 'commit') {
    return {
      x: x === target.x ? x : Math.round(x / 5) * 5,
      y: y === target.y ? y : Math.round(y / 5) * 5
    }
  }

  return {
    x: x === target.x && target.presented ? target.presented.x : x,
    y: y === target.y && target.presented ? target.presented.y : y
  }
}

export function movementPreview(
  board: BoardProjection,
  targets: Target[],
  start: Point,
  previous: Point,
  next: Point,
  invalidated: boolean
) {
  const updates: { id: string; values: Partial<Point> }[] = []

  if (!invalidated && previous.x === next.x && previous.y === next.y) {
    return updates
  }

  const dx = next.x - start.x,
    dy = next.y - start.y
  const changeX = next.x !== previous.x
  const changeY = next.y !== previous.y

  for (const target of targets) {
    // Compare in pointer space only when the parent's axes match the canvas.
    // A single world direction can change both coordinates in a rotated frame.
    let current: Pick<Point, 'x' | 'y'> | undefined

    if (invalidated) {
      current = refreshMovementTarget(board, target)
    } else if (target.sine !== 0) {
      current = moved(target, previous.x - start.x, previous.y - start.y)
    }

    const values = moved(target, dx, dy)

    target.sample = values
    const sendX = current ? values.x !== current.x : changeX
    const sendY = current ? values.y !== current.y : changeY

    if (!sendX && !sendY) {
      continue
    }

    if (sendX && sendY) {
      updates.push({ id: target.id, values })
    } else {
      updates.push({
        id: target.id,
        values: sendX ? { x: values.x } : { y: values.y }
      })
    }
  }

  return updates
}

export function movementCommit(
  board: BoardProjection,
  targets: Target[],
  start: Point,
  latest: Point | undefined,
  revision: number | undefined,
  dx: number,
  dy: number
) {
  const updates: { id: string; x?: number; y?: number }[] = []
  const returned: { id: string; values: Partial<Point> }[] = []

  const invalidated = revision !== board.revision

  for (const target of targets) {
    const { id } = target

    if (invalidated) {
      refreshMovementTarget(board, target)
    }

    const sampled =
      !invalidated &&
      !target.presented &&
      latest &&
      latest.x - start.x === dx &&
      latest.y - start.y === dy
        ? target.sample
        : undefined
    const values = sampled
      ? {
          x: sampled.x === target.x ? target.x : Math.round(sampled.x / 5) * 5,
          y: sampled.y === target.y ? target.y : Math.round(sampled.y / 5) * 5
        }
      : moved(target, dx, dy, 'commit')

    if (
      board.frameIds.size ||
      invalidated ||
      values.x !== target.x ||
      values.y !== target.y
    ) {
      updates.push(
        board.frameIds.size || invalidated
          ? { id, ...values }
          : {
              id,
              ...(values.x !== target.x && { x: values.x }),
              ...(values.y !== target.y && { y: values.y })
            }
      )
    }

    // As in Design, an axis returning to its authored value won't
    // produce a publication. Correct only those local preview rows.
    if (latest && (values.x === target.x || values.y === target.y)) {
      const previous =
        target.sample ?? moved(target, latest.x - start.x, latest.y - start.y)
      const base = target.presented ?? target
      const restoreX = values.x === target.x && previous.x !== base.x
      const restoreY = values.y === target.y && previous.y !== base.y

      if (restoreX || restoreY) {
        returned.push({
          id,
          values: {
            ...(restoreX ? { x: base.x } : {}),
            ...(restoreY ? { y: base.y } : {})
          }
        })
      }
    }
  }

  return { updates, returned }
}
